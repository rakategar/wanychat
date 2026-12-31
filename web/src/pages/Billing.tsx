import { useCallback, useEffect, useState } from 'react'
import { api, type Billing, type Payment } from '../api'
import { planFeatures, rupiah, rupiahShort, fmt, type Plan, type Topup, planLabel } from '../plans'
import { Confirm, Loader, Spinner, useToast } from '../components/ui'
import { TrialCard } from '../components/Trial'
import { planTone } from '../components/PlanCard'
import { byLang, L, locale } from '../i18n'

const STATUS: Record<string, { label: string; color: string }> = byLang(() => ({
  settlement: { label: L('lunas', 'paid'), color: 'green' },
  capture: { label: L('lunas', 'paid'), color: 'green' },
  pending: { label: L('menunggu', 'pending'), color: 'yellow' },
  expire: { label: L('kedaluwarsa', 'expired'), color: '' },
  cancel: { label: L('batal', 'cancelled'), color: '' },
  deny: { label: L('ditolak', 'declined'), color: 'red' },
  failure: { label: L('gagal', 'failed'), color: 'red' },
  refund: { label: 'refund', color: 'purple' },
  amount_mismatch: { label: L('perlu dicek', 'to check'), color: 'red' },
}))
type Method = { id: string; label: string; totals: Record<string, number> }
// Yang sedang dibayar: paket langganan atau top-up kredit AI
type Item = { kind: 'plan' | 'topup'; id: string; name: string; price: number }
const date = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '-')

export default function BillingPage({ billing: initial, reload }: { billing: Billing | null; reload: () => Promise<unknown> }) {
  const toast = useToast()
  const [billing, setBilling] = useState<Billing | null>(initial)
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [enabled, setEnabled] = useState(true)
  const [payments, setPayments] = useState<Payment[] | null>(null)
  const [methods, setMethods] = useState<Method[]>([])
  const [topups, setTopups] = useState<Topup[]>([])
  const [choose, setChoose] = useState<Item | null>(null)
  const [method, setMethod] = useState('')
  const [busy, setBusy] = useState(false)
  const [gateway, setGateway] = useState('')
  const [waiting, setWaiting] = useState(() => window.location.hash.includes('paid=1'))

  const load = useCallback(async () => {
    const [b, p] = await Promise.all([
      api<{ billing: Billing; plans: Plan[]; topups: Topup[]; payments_enabled: boolean; methods: Method[]; gateway?: string }>('billing.get'),
      api<{ payments: Payment[] }>('billing.payments'),
    ])
    setBilling(b.billing)
    setPlans(b.plans)
    setTopups(b.topups || [])
    setEnabled(b.payments_enabled && b.methods.length > 0)
    setMethods(b.methods)
    setGateway(b.gateway || '')
    setPayments(p.payments)
    return { billing: b.billing, payments: p.payments }
  }, [])

  useEffect(() => { load().catch((e) => toast(e.message, 'error')) }, [load, toast])

  // Dari onboarding / landing: #/billing?plan=pro langsung membuka pilihan cara bayar paket itu
  useEffect(() => {
    const want = new URLSearchParams(window.location.hash.split('?')[1] || '').get('plan')
    const p = want && plans?.find((x) => x.id === want && x.price > 0)
    if (!p || !methods.length) return
    setChoose({ kind: 'plan', id: p.id, name: L('Langganan ', 'Subscription: ') + planLabel(p.name), price: p.price })
    setMethod(methods[0].id)
    window.history.replaceState(null, '', '#/billing')
  }, [plans, methods])

  // Kembali dari halaman pembayaran (DOKU/Midtrans): tunggu notifikasi pembayaran diproses (maks ±1 menit)
  useEffect(() => {
    if (!waiting) return
    let n = 0
    const t = setInterval(async () => {
      n++
      try {
        const r = await load()
        const last = r.payments[0]
        if (last && ['settlement', 'capture'].includes(last.status)) {
          clearInterval(t); setWaiting(false); reload(); toast(L('Pembayaran berhasil, paket aktif.', 'Payment received, your plan is active.'))
          window.history.replaceState(null, '', '#/billing')
        }
      } catch { /* coba lagi */ }
      if (n >= 24) { clearInterval(t); setWaiting(false); window.history.replaceState(null, '', '#/billing') }
    }, 5000)
    return () => clearInterval(t)
  }, [waiting, load, reload, toast])

  // Kembali dari halaman pembayaran dengan tombol Back: browser memulihkan halaman dari back/forward cache apa adanya
  // (tombol masih berputar, data lama). Tutup pilihan bayar & muat ulang status pembayaran.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      setBusy(false)
      setChoose(null)
      load().catch(() => { /* toast muncul saat aksi berikutnya */ })
    }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [load])

  const checkout = async (item: Item, method: string) => {
    setBusy(true)
    try {
      const r = await api<{ redirect_url: string }>('billing.checkout', item.kind === 'topup' ? { topup: item.id, method } : { plan: item.id, method })
      window.location.href = r.redirect_url
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
      setChoose(null)
    }
  }

  if (!billing) return <Loader />
  const plan = billing.plan
  const paid = plan.id !== 'free'
  // Pembayaran yang belum selesai (link bayar masih berlaku ±2 jam sejak checkout)
  const open = payments?.find((x) => x.pay_url)
  const itemName = (x: Payment) => (x.kind === 'topup' ? L(`${fmt(x.credits || 0)} kredit AI`, `${fmt(x.credits || 0)} AI credits`) : plans?.find((p) => p.id === x.plan)?.name || x.plan)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{L('Langganan', 'Subscription')}</h1>
          <p>{L('Paket kamu, pemakaian bulan ini, dan riwayat pembayaran.', 'Your plan, this month\'s usage, and payment history.')}</p>
        </div>
      </div>

      {waiting && <div className="callout yellow" style={{ marginBottom: 20 }}><Spinner />{L('  Menunggu konfirmasi pembayaran', '  Waiting for payment confirmation')}{gateway ? L(' dari ', ' of ') + gateway : ''}{L('… (pembayaran VA/minimarket bisa dibayar nanti; paket aktif otomatis begitu lunas)', '… (VA/convenience store payments can be paid later; the plan starts as soon as it is paid)')}</div>}

      {open && !waiting && (
        <div className="callout yellow row between" style={{ marginBottom: 20, gap: 12, flexWrap: 'wrap' }}>
          <span>{L('Ada pembayaran yang belum selesai: ', 'You have an unfinished payment: ')}<b>{itemName(open)}</b> {rupiah(open.amount)}.</span>
          <a className="btn sm" href={open.pay_url}>{L('Lanjutkan pembayaran', 'Continue payment')}</a>
        </div>
      )}

      <div style={{ marginBottom: 20 }}><TrialCard billing={billing} hasAccount={billing.accounts_used + billing.tt_used > 0} onStarted={async () => { await load(); await reload() }} /></div>

      <div className="grid two">
        <section className={'card stack plan-hero tone-' + planTone(billing)}>
          <div className="row between">
            <div>
              <div className="small">{billing.trial?.active ? 'Free trial' : L('Paket sekarang', 'Current plan')}</div>
              <div className="plan-now">{planLabel(plan.name)}</div>
            </div>
            <div className="plan-price">{rupiahShort(plan.price)}<span>{L('/bulan', '/month')}</span></div>
          </div>
          <div className="small">
            {!paid && L('Paket gratis selamanya. Upgrade kapan saja untuk kuota lebih besar, follow-up, dan AI.', 'Free forever. Upgrade any time for a bigger quota, follow-ups, and AI.')}
            {paid && billing.trial?.active && <>{L('Free trial sampai ', 'Free trial until ')}<b>{date(billing.period_end)}</b>{L(', lalu kembali ke Gratis. Berlangganan ', ', then back to Free. Subscribing to ')}{planLabel(plan.name)}{L(' sekarang tidak menghapus sisa trial: 1 bulan dihitung setelah trial selesai.', ' now does not cut your trial short: the month starts after the trial ends.')}</>}
            {paid && !billing.trial?.active && <>{L('Aktif sampai ', 'Active until ')}<b>{date(billing.period_end)}</b>.{billing.source === 'beta' && L(' Hadiah peserta early access Wanychat.', ' A gift for Wanychat early access members.')}{billing.source !== 'manual' && L(' Bayar lagi sebelum tanggal itu untuk memperpanjang 1 bulan (sisa masa aktif tidak hilang).', ' Pay again before that date to extend by 1 month (you keep the remaining days).')}</>}
            {billing.accounts_limit > 1 && <div style={{ marginTop: 6 }}>{billing.accounts_used}{L(' dari ', ' of ')}{billing.accounts_limit}{L(' akun Instagram terpakai. ', ' Instagram accounts used. ')}<a href="#/settings">{L('Kelola akun', 'Manage accounts')}</a></div>}
            {!billing.is_owner && billing.owner_username && <div style={{ marginTop: 6 }}>{L('Langganan grup milik ', 'Group subscription owned by ')}<b>@{billing.owner_username}</b>{L('. Pembayaran dari akun ini memperpanjang paket grup.', '. Payments from this account extend the group plan.')}</div>}
            {billing.status === 'past_due' && <div className="callout pink" style={{ marginTop: 10 }}>{L('Tagihan bulan ini gagal. Perbarui pembayaran supaya paket tidak turun ke Gratis.', 'This month\'s payment failed. Update it so your plan does not drop to Free.')}</div>}
          </div>
        </section>

        <section className="card stack">
          <h2 className="card-title">{L('Pemakaian ', 'Usage in ')}{new Date(billing.month + '-01').toLocaleDateString(locale(), { month: 'long', year: 'numeric' })}</h2>
          <Meter label={L('DM otomatis', 'Automated DMs')} used={billing.usage.dm} limit={plan.dm} />
          <Meter label={L('Balasan AI', 'AI replies')} used={billing.usage.ai} limit={plan.ai} none={billing.credits > 0 ? L('Memakai kredit top-up', 'Uses top-up credits') : L('Tidak termasuk paket', 'Not included in the plan')} />
          {billing.credits > 0 && <div className="small"><b>+ {fmt(billing.credits)}{L(' kredit AI', ' AI credits')}</b>{L(' dipakai setelah kuota bulanan habis.', ' are used once the monthly quota runs out.')}</div>}
          <Meter label={L('Automasi', 'Automations')} used={billing.rules_used} limit={plan.rules} unlimited={L('Tanpa batas', 'Unlimited')} />
          <p className="hint">{L('Kuota direset setiap tanggal 1', 'The quota resets on the 1st of each month')}{billing.accounts_limit > 1 ? L(' dan dipakai bersama semua akun di langganan ini', ' and is shared by all accounts on this subscription') : ''}{L('. Balasan komentar publik tidak dihitung.', '. Public comment replies are not counted.')}</p>
        </section>
      </div>

      <h2 className="section-title">{L('Pilih paket', 'Choose a plan')}</h2>
      {!enabled && <div className="callout" style={{ marginBottom: 16 }}>{L('Pembayaran online sedang disiapkan. Hubungi admin Wanychat untuk upgrade.', 'Online payment is being set up. Contact the Wanychat admin to upgrade.')}</div>}
      {!plans ? <Loader /> : (
        <div className="grid lp-plans">
          {plans.map((p) => {
            const current = p.id === plan.id
            return (
              <article key={p.id} className={'card plan' + (current ? ' current' : '')}>
                {current && <span className="badge dark plan-tag">{L('Paket kamu', 'Your plan')}</span>}
                <h3>{planLabel(p.name)}</h3>
                <div className="plan-price">{rupiahShort(p.price)}<span>{p.price ? L('/bulan', '/month') : ''}</span></div>
                <ul className="plan-list">{planFeatures(p).map((f) => <li key={f}>{f}</li>)}</ul>
                {p.price > 0 && (
                  <button className={'btn ' + (current ? '' : 'dark')} style={{ marginTop: 'auto' }}
                    disabled={!enabled || busy} onClick={() => { setChoose({ kind: 'plan', id: p.id, name: L('Langganan ', 'Subscription: ') + planLabel(p.name), price: p.price }); setMethod(methods[0]?.id || '') }}>
                    {current ? L('Perpanjang', 'Renew') : plan.price > p.price ? L('Turun ke ', 'Downgrade to ') + planLabel(p.name) : L('Upgrade ke ', 'Upgrade to ') + planLabel(p.name)}
                  </button>
                )}
              </article>
            )
          })}
        </div>
      )}
      <p className="hint" style={{ marginTop: 12 }}>
        {L('Pembayaran diproses ', 'Payments are processed by ')}{gateway || 'payment gateway'}{L(' (Virtual Account, minimarket, e-wallet). Tiap pembayaran = 1 bulan, tanpa tagihan otomatis. Biaya layanan metode bayar ditambahkan ke total. Ganti paket berlaku langsung tanpa prorata.', ' (Virtual Account, convenience store, e-wallet). Each payment covers 1 month, with no automatic billing. The payment method fee is added to the total. Plan changes apply immediately, without proration.')}
      </p>

      {topups.length > 0 && (
        <section className="card stack tint-green" style={{ marginTop: 28 }}>
          <div className="row between">
            <div>
              <h2 className="card-title" style={{ margin: 0 }}>{L('Top-up kredit balasan AI', 'Top up AI reply credits')}</h2>
              <p className="small" style={{ margin: '4px 0 0' }}>{L('Kredit tidak hangus dan dipakai otomatis setelah kuota AI bulanan habis.', 'Credits never expire and are used automatically once the monthly AI quota runs out.')}{plan.ai === 0 && L(' Di paket Gratis, kredit membuka fitur Balasan AI.', ' On the Free plan, credits unlock AI replies.')}</p>
            </div>
            <div className="plan-price">{fmt(billing.credits)}<span>{L(' kredit', ' credits')}</span></div>
          </div>
          <div className="topups">
            {topups.map((t) => (
              <button key={t.id} className="card plan topup" disabled={!enabled || busy}
                onClick={() => { setChoose({ kind: 'topup', id: t.id, name: fmt(t.credits) + L(' kredit AI', ' AI credits'), price: t.price }); setMethod(methods[0]?.id || '') }}>
                <b style={{ fontSize: 22 }}>{fmt(t.credits)}{L(' kredit', ' credits')}</b>
                <span>{rupiah(t.price)}</span>
                <span className="small muted">{rupiah(t.price / t.credits)}{L(' / balasan', ' / reply')}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card" style={{ marginTop: 28 }}>
        <h2 className="card-title">{L('Riwayat pembayaran', 'Payment history')}</h2>
        {!payments ? <Loader label={L('Memuat riwayat…', 'Loading history…')} /> : payments.length === 0 ? <p className="muted" style={{ margin: 0 }}>{L('Belum ada pembayaran.', 'No payments yet.')}</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{L('Tanggal', 'Date')}</th><th>{L('Paket', 'Plan')}</th><th>{L('Jumlah', 'Amount')}</th><th>Status</th><th>Order</th><th></th></tr></thead>
              <tbody>
                {payments.map((x) => {
                  // Link bayar sudah lewat batas waktu tapi status belum disinkron gateway
                  const st = x.status === 'pending' && !x.pay_url ? STATUS.expire : STATUS[x.status] || { label: x.status, color: '' }
                  return (
                    <tr key={x.order_id}>
                      <td>{date(x.paid_at || x.createdAt)}</td>
                      <td>{itemName(x)}</td>
                      <td>{rupiah(x.amount)}</td>
                      <td><span className={'badge ' + st.color}>{st.label}</span></td>
                      <td className="mono">{x.order_id}</td>
                      <td>{x.pay_url && <a className="btn sm" href={x.pay_url}>{L('Bayar', 'Pay')}</a>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {choose && (
        <Confirm
          title={choose.name}
          tone="primary"
          body={<>
            <p style={{ marginTop: 0 }}>{choose.kind === 'plan' ? <>{choose.name} <b>{rupiah(choose.price)}</b>{L(' untuk 1 bulan.', ' for 1 month.')}</> : <>{choose.name} <b>{rupiah(choose.price)}</b>{L(', tidak hangus.', ', never expires.')}</>}{L(' Pilih cara bayar:', ' Choose how to pay:')}</p>
            <div className="pay-methods" role="radiogroup">
              {methods.map((m) => (
                <label key={m.id} className={'pay-method' + (m.id === method ? ' on' : '')}>
                  <input type="radio" name="pay-method" checked={m.id === method} onChange={() => setMethod(m.id)} />
                  <span>{m.label}</span>
                  <b>{rupiah(m.totals[choose.id] ?? choose.price)}</b>
                </label>
              ))}
            </div>
            <p className="small" style={{ marginBottom: 0 }}>{L('Total sudah termasuk biaya layanan pembayaran', 'The total includes the payment service fee')}
              {method && <> (<b>{rupiah((methods.find((m) => m.id === method)?.totals[choose.id] ?? choose.price) - choose.price)}</b>)</>}{L('. Kamu akan diarahkan ke halaman pembayaran aman ', '. You will be taken to a secure payment page ')}{gateway || 'payment gateway'}.</p>
          </>}
          confirmLabel={busy ? L('Membuka…', 'Opening…') : method ? L('Bayar ', 'Pay ') + rupiah(methods.find((m) => m.id === method)?.totals[choose.id] ?? choose.price) : L('Pilih metode', 'Choose a method')}
          onConfirm={() => method && !busy && checkout(choose, method)}
          onCancel={() => !busy && setChoose(null)}
        />
      )}
    </>
  )
}

export function Meter({ label, used, limit, none, unlimited }: { label: string; used: number; limit: number; none?: string; unlimited?: string }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  const tone = pct >= 100 ? 'red' : pct >= 80 ? 'orange' : 'green'
  return (
    <div className="meter">
      <div className="row between small">
        <b>{label}</b>
        <span>{limit > 0 ? `${fmt(used)} / ${fmt(limit)}` : limit === 0 && unlimited ? `${fmt(used)} · ${unlimited}` : none}</span>
      </div>
      {limit > 0 && <div className="meter-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span className={tone} style={{ width: pct + '%' }} /></div>}
    </div>
  )
}
