import { useCallback, useEffect, useRef, useState } from 'react'
import type { Page } from '../App'
import { api, ApiError, emptyRule, switchAccount, type Billing, type Rule, type SocialAccount, type WhatsAppNumber } from '../api'
import { Confirm, Empty, Field, Loader, Segmented, Spinner, Switch, timeAgo, useToast } from '../components/ui'
import { TemplateInput, TemplateText, VARS } from '../components/TemplateInput'
import { Icon } from '../components/Icon'
import { ChannelLogo } from '../components/Connect'
import { ActivityLog } from './Activity'
import { OrdersCheck } from './RuleEditor'
import WaProfile from './WaProfile'
import { byLang, L, S } from '../i18n'
import { planLabel } from '../plans'

export type WaView = 'dashboard' | 'automations' | 'activity' | 'profile'

interface Status {
  connected: boolean
  ready: boolean
  whatsapp?: WhatsAppNumber
  profile: { display_phone_number?: string; verified_name?: string; quality_rating?: string; name_status?: string; messaging_limit_tier?: string; code_verification_status?: string; status?: string } | null
  error: string
  subscribed: boolean | null
  registered?: boolean | null // nomor sudah terdaftar di Cloud API (server lama: tidak ada, dihitung dari profile.status)
  health?: { code: number; entity: string; text: string }[] // hambatan kirim pesan menurut Meta
  active: boolean
  rules_used: number
  webhook_url: string
  own_app?: boolean
  verify_token?: string
}

// Jumlah nomor WhatsApp paket ini (server lama tanpa wa_limit: ikut jumlah akun)
export const waLimitOf = (b: Billing | null) => (b ? b.wa_limit ?? b.accounts_limit : 1)

const QUALITY: Record<string, [string, string]> = byLang(() => ({ GREEN: ['green', L('Kualitas tinggi', 'High quality')], YELLOW: ['yellow', L('Kualitas sedang', 'Medium quality')], RED: ['red', L('Kualitas rendah', 'Low quality')] }))

// Kanal WhatsApp Business (Cloud API resmi Meta): dasbor, automasi pesan, aktivitas
export default function WhatsAppPage({ wa, accounts, billing, view, go, reload }: {
  wa: WhatsAppNumber; accounts: SocialAccount[]; billing: Billing | null; view: WaView; go: (p: Page) => void; reload: () => Promise<unknown>
}) {
  const inactive = accounts.some((a) => a.type === 'whatsapp' && a.id === wa.phone_number_id && !a.active)
  const banner = inactive && (
    <div className="callout pink announce" role="status">
      {waLimitOf(billing) === 0
        ? <>{L('Automasi nomor ini berhenti: WhatsApp hanya tersedia di paket Bisnis. Pesan masuk tetap tercatat, tapi tidak dibalas. ', 'Automations for this number are stopped: WhatsApp is only on the Business plan. Incoming messages are still logged, but get no reply. ')}<a href={'#/billing?plan=' + (billing?.wa_plan || 'bisnis')}>{L('Upgrade ke Bisnis', 'Upgrade to Business')}</a></>
        : <>{L('Automasi nomor ini berhenti: paket ', 'Automations for this number are stopped: the ')}{planLabel(billing?.plan.name)}{L(' hanya untuk ', ' plan only covers ')}{waLimitOf(billing)}{L(' nomor WhatsApp. Naikkan paket atau lepas nomor lain. ', ' WhatsApp number(s). Upgrade or disconnect another number. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a></>}
    </div>
  )
  if (view === 'automations') return <>{banner}<WaAutomations key={wa.phone_number_id} billing={billing} /></>
  if (view === 'activity') return <>{banner}<ActivityLog key={wa.phone_number_id} type="whatsapp" /></>
  if (view === 'profile') return <>{banner}<WaProfile key={wa.phone_number_id} wa={wa} /></>
  return <>{banner}<Dashboard wa={wa} billing={billing} go={go} reload={reload} /></>
}

function Dashboard({ wa, billing, go, reload }: { wa: WhatsAppNumber; billing: Billing | null; go: (p: Page) => void; reload: () => Promise<unknown> }) {
  const toast = useToast()
  const [st, setSt] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [pin, setPin] = useState<string | null>(null) // diisi hanya bila nomor sudah punya PIN dua langkah

  const load = useCallback(() => { api<Status>('wa.status').then(setSt).catch((e) => toast(e.message, 'error')) }, [toast])
  useEffect(load, [load])

  const subscribe = async () => {
    setBusy(true)
    try { await api('wa.subscribe'); toast(L('Webhook WhatsApp aktif.', 'WhatsApp webhook is active.')); setSt((s) => s && { ...s, subscribed: true }) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const register = async () => {
    setBusy(true)
    try {
      await api('wa.register', { phone_number_id: wa.phone_number_id, ...(pin ? { pin } : {}) })
      setPin(null)
      toast(L('Nomor terdaftar di WhatsApp Cloud API.', 'The number is registered on the WhatsApp Cloud API.'))
      load()
    } catch (e) {
      if (e instanceof ApiError && e.data?.need_pin) setPin((x) => x ?? '')
      toast((e as Error).message, 'error')
    } finally { setBusy(false) }
  }
  const w = st?.whatsapp || wa
  const broken = !!(st?.error || w.token_error)
  // Nomor hasil Embedded Signup harus didaftarkan ke Cloud API (status CONNECTED) sebelum bisa mengirim/menerima pesan
  const unregistered = st?.registered === undefined
    ? !!st?.profile?.status && !['CONNECTED', 'FLAGGED', 'RESTRICTED'].includes(st.profile.status)
    : st.registered === false
  const q = QUALITY[st?.profile?.quality_rating || w.quality || '']

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{L('Dasbor WhatsApp', 'WhatsApp dashboard')}</h1>
          <p>{L('Pesan WhatsApp Business dijawab otomatis lewat keyword, tombol, dan AI yang membaca katalog toko.', 'WhatsApp Business messages are answered automatically with keywords, buttons, and AI that reads your store catalog.')}</p>
        </div>
      </div>
      <div className="stack" style={{ gap: 20 }}>
        <section className="card tt-profile">
          <div className="row" style={{ flexWrap: 'nowrap', gap: 14 }}>
            <span className="avatar wa-avatar" style={{ width: 64, height: 64 }}><ChannelLogo type="whatsapp" size={34} /></span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }} className="ellipsis">{w.verified_name || w.display_phone}</div>
              <div className="muted small row" style={{ gap: 6 }}><ChannelLogo type="whatsapp" size={14} /> {w.display_phone || 'WhatsApp Business'} <a href="#/profile">{L('Edit profil', 'Edit profile')}</a></div>
              {q && <div className="row small" style={{ gap: 8, marginTop: 4 }}><span className={'badge ' + q[0]}>{q[1]}</span>
                {st?.profile?.messaging_limit_tier && <span className="muted">{L('Batas ', 'Limit ')}{st.profile.messaging_limit_tier.replace('TIER_', '').toLowerCase()}{L(' percakapan/hari', ' conversations/day')}</span>}</div>}
            </div>
          </div>
          <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
            {!st ? <Spinner />
              : broken ? <><span className="badge orange">{L('Perlu dihubungkan ulang', 'Needs reconnecting')}</span><a className="btn sm wa-btn" href="#/whatsapp">{L('Perbarui token', 'Update token')}</a></>
              : unregistered ? <><span className="badge orange">{L('Nomor belum terdaftar', 'Number not registered yet')}</span><button className="btn sm" onClick={register} disabled={busy}>{busy ? <Spinner /> : L('Daftarkan nomor', 'Register number')}</button></>
              : st.subscribed === false ? <><span className="badge orange">{L('Webhook belum aktif', 'Webhook not active yet')}</span><button className="btn sm" onClick={subscribe} disabled={busy}>{busy ? <Spinner /> : L('Aktifkan', 'Activate')}</button></>
              : <span className="badge green">{L('● Terhubung', '● Connected')}</span>}
            {w.connected_at && <span className="small muted">{L('Terhubung ', 'Connected ')}{timeAgo(w.connected_at)}</span>}
          </div>
        </section>
        {broken && <div className="callout pink" role="alert" style={{ margin: 0 }}>{S(st?.error || w.token_error)}</div>}
        {pin !== null && unregistered && (
          <section className="card stack" style={{ maxWidth: 640 }}>
            <Field label={L('PIN verifikasi dua langkah nomor ini', 'Two-step verification PIN of this number')} hint={L('6 angka yang dulu dibuat untuk nomor ini. Lupa PIN? Matikan verifikasi dua langkah di WhatsApp Manager → Nomor telepon, lalu daftarkan lagi.', 'The 6 digits created for this number earlier. Forgot the PIN? Turn off two-step verification in WhatsApp Manager → Phone numbers, then register again.')}>
              <input className="input" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder={L('6 angka', '6 digits')} />
            </Field>
            <div className="row"><button className="btn primary" disabled={busy || pin.length !== 6} onClick={register}>{busy ? <Spinner /> : L('Daftarkan nomor', 'Register number')}</button></div>
          </section>
        )}
        {!!st?.health?.length && (
          <div className="callout yellow" role="status" style={{ margin: 0 }}>
            <b>{L('Catatan dari Meta untuk nomor ini', 'Notes from Meta about this number')}</b>
            <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
              {st.health.map((h) => <li key={h.code + h.entity}>{h.text}</li>)}
            </ul>
          </div>
        )}

        <div className="grid three">
          {([['automations', 'flow', L('Automasi', 'Automations'), L(`Keyword → balasan, tombol balasan cepat, dan AI yang menjawab stok & harga dari katalog.${st ? L(` ${st.rules_used} automasi.`, ` ${st.rules_used} automation${st.rules_used === 1 ? '' : 's'}.`) : ''}`, `Keyword → reply, quick reply buttons, and AI that answers stock & prices from your catalog.${st ? L(` ${st.rules_used} automasi.`, ` ${st.rules_used} automation${st.rules_used === 1 ? '' : 's'}.`) : ''}`)],
            ['catalog', 'box', L('Katalog', 'Catalog'), L('Produk, harga, dan stok yang dipakai AI untuk menjawab pelanggan.', 'Products, prices, and stock the AI uses to answer customers.')],
            ['activity', 'inbox', L('Aktivitas', 'Activity'), L('Pesan masuk, balasan terkirim, dan pesan yang gagal terkirim.', 'Incoming messages, sent replies, and messages that failed to send.')]] as const).map(([id, icon, title, desc]) => (
            <button key={id} className="card stack tt-shortcut" onClick={() => go(id)}>
              <b className="row" style={{ fontSize: 15, fontWeight: 600, gap: 8 }}><Icon name={icon} /> {title}<Icon name="right" size={16} className="push" /></b>
              <span className="small muted">{desc}</span>
            </button>
          ))}
        </div>

        {st?.own_app && (
          <section className="card stack">
            <div>
              <h2 className="card-title">{L('Webhook app Meta kamu', 'Your Meta app webhook')}</h2>
              <p className="card-sub" style={{ margin: 0 }}>{L('Nomor ini memakai app Meta milikmu. Pesan baru masuk ke Wanychat hanya bila webhook app itu (WhatsApp → Configuration) memakai alamat dan verify token ini, field ', 'This number uses your own Meta app. New messages reach Wanychat only if that app\'s webhook (WhatsApp → Configuration) uses this address and verify token, the field ')}<code>messages</code>{L(' aktif, dan app dalam mode Live.', ' is on, and the app is in Live mode.')}</p>
            </div>
            <span className="small muted">Callback URL</span><Copy value={st.webhook_url} />
            <span className="small muted">Verify token</span><Copy value={st.verify_token || ''} />
          </section>
        )}

        <AiSettings wa={w} billing={billing} reload={reload} />

        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>{L('Aturan WhatsApp yang perlu diketahui', 'WhatsApp rules to know')}</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
            <li>{L('Bot hanya membalas dalam ', 'The bot only replies within ')}<b>{L('24 jam', '24 hours')}</b>{L(' setelah pelanggan mengirim pesan (jendela layanan WhatsApp). Pesan di luar jendela butuh template yang disetujui Meta, belum didukung.', ' of the customer\'s message (the WhatsApp service window). Messages outside the window need a Meta-approved template, which is not supported yet.')}</li>
            <li>{L('Foto dari pelanggan yang punya pesanan belum lunas dianggap bukti bayar dan masuk ke menu ', 'A photo from a customer with an unpaid order counts as payment proof and goes to ')}<a href="#/orders">{L('Pesanan', 'Orders')}</a>{L('. Bot tidak pernah menyatakan lunas: pembayaran selalu kamu cek manual.', '. The bot never marks an order as paid: you always check payments yourself.')}</li>
            <li>{L('Biaya: percakapan yang dimulai pelanggan gratis. Untuk pesan template (di luar 24 jam) Meta meminta metode pembayaran di WhatsApp Manager.', 'Cost: conversations started by customers are free. For template messages (outside 24 hours) Meta asks for a payment method in WhatsApp Manager.')}</li>
            <li>{L('Kalau pelanggan menanyakan cara bayar, AI menyebut rekening dari menu ', 'When a customer asks how to pay, AI gives the accounts from ')}<a href="#/payments">{L('Pembayaran', 'Payments')}</a>{L(' dan mengirim gambar QRIS bila ada.', ' and sends the QRIS image if there is one.')}</li>
          </ul>
        </section>
      </div>
    </>
  )
}

function AiSettings({ wa, billing, reload }: { wa: WhatsAppNumber; billing: Billing | null; reload: () => Promise<unknown> }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [ai, setAi] = useState(wa.ai_enabled)
  const [persona, setPersona] = useState(wa.ai_persona)
  const canPersona = !billing || billing.plan.persona
  const save = async () => {
    setBusy(true)
    try {
      await api('settings.save', canPersona ? { type: 'whatsapp', ai_enabled: ai, ai_persona: persona } : { type: 'whatsapp', ai_enabled: ai })
      await reload()
      toast(L('Pengaturan AI tersimpan', 'AI settings saved'))
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <section className="card stack">
      <div>
        <h2 className="card-title">{L('Balasan AI', 'AI replies')}</h2>
        <p className="card-sub" style={{ margin: 0 }}>{L('Menjawab pesan yang tidak cocok keyword, bila ada automasi yang menyalakan "Balasan AI".', 'Answers messages that match no keyword, if an automation has "AI replies" on.')}</p>
      </div>
      <Switch checked={ai} onChange={setAi} label={ai ? L('AI aktif di nomor ini', 'AI is on for this number') : L('AI dimatikan', 'AI is off')} />
      <Field label={L('Gaya bahasa AI', 'AI tone of voice')} hint={canPersona
        ? L("Contoh: sapa dengan 'kak', maksimal 3 kalimat, tawarkan produk lain kalau stok habis.", 'Example: greet with \'kak\', 3 sentences at most, offer another product when something is out of stock.')
        : <>{L('Persona sendiri tersedia mulai paket Pro. Sekarang memakai gaya bawaan Wanychat. ', 'Your own persona is available from the Pro plan. The Wanychat default style is in use now. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a></>}>
        <textarea className="input" rows={4} value={persona} disabled={!canPersona} onChange={(e) => setPersona(e.target.value)} />
      </Field>
      <div className="row"><button className="btn primary" disabled={busy} onClick={save}>{busy ? <Spinner /> : L('Simpan', 'Save')}</button></div>
    </section>
  )
}

// ---------- Automasi pesan WhatsApp (keyword -> balasan / tombol, atau AI) ----------
const emptyWaRule = (): Rule => ({ ...emptyRule(), channel: 'dm', keywords: '', comment_replies: '', dm_message: '', dm_button_title: '', followup_enabled: false })

function WaAutomations({ billing }: { billing: Billing | null }) {
  const toast = useToast()
  const [rules, setRules] = useState<Rule[] | null>(null)
  const [editing, setEditing] = useState<Rule | null>(null)
  const [deleting, setDeleting] = useState<Rule | null>(null)
  const scope = { type: 'whatsapp' }

  const load = useCallback(() => {
    api<{ rules: Rule[] }>('rules.list', scope)
      .then((r) => setRules(r.rules.sort((a, b) => (b.id || 0) - (a.id || 0))))
      .catch((e) => { setRules([]); toast(e.message, 'error') })
  }, [toast]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load])

  const toggle = async (rule: Rule, active: boolean) => {
    setRules((rs) => rs && rs.map((r) => (r.id === rule.id ? { ...r, active } : r)))
    try { await api('rules.save', { ...scope, rule: { ...rule, active } }); toast(active ? L(`"${rule.name}" aktif`, `"${rule.name}" is on`) : L(`"${rule.name}" dimatikan`, `"${rule.name}" is off`)) }
    catch (e) { toast((e as Error).message, 'error'); load() }
  }
  const remove = async () => {
    if (!deleting) return
    const r = deleting
    setDeleting(null)
    try { await api('rules.delete', { ...scope, id: r.id }); toast(L(`"${r.name}" dihapus`, `"${r.name}" deleted`)); load() } catch (e) { toast((e as Error).message, 'error') }
  }

  if (editing) return <WaRuleEditor initial={editing} billing={billing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />

  const limit = billing?.plan.rules || 0
  const full = !!limit && !!rules && rules.length >= limit
  const create = (r?: Partial<Rule>) => (full ? toast(L(`Paket ${planLabel(billing?.plan.name)} maksimal ${limit} automasi. Upgrade di menu Langganan.`, `The ${planLabel(billing?.plan.name)} plan allows up to ${limit} automations. Upgrade in the Subscription menu.`), 'error') : setEditing({ ...emptyWaRule(), ...r }))
  const hasAi = !!rules?.some((r) => r.ai_fallback)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{L('Automasi WhatsApp', 'WhatsApp automations')}</h1>
          <p>{L('Keyword di pesan pelanggan jadi balasan otomatis, tombol balasan cepat, atau jawaban AI dari katalog.', 'Turn keywords in customer messages into automatic replies, quick reply buttons, or AI answers from your catalog.')}
            {limit > 0 && rules && <> <b>{rules.length}/{limit}</b>{L(' automasi terpakai.', ' automations used.')}</>}</p>
        </div>
        <button className="btn primary" onClick={() => create()}><Icon name="plus" size={16} />{L(' Automasi baru', ' New automation')}</button>
      </div>
      {rules && !hasAi && (
        <div className="callout announce" role="status" style={{ marginBottom: 16 }}>
          {L('Belum ada automasi AI. ', 'No AI automation yet. ')}<button className="btn sm" onClick={() => create({ name: 'Jawab pertanyaan pelanggan (AI)', ai_fallback: true, ai_context: '' })}>{L('Buat automasi AI', 'Create AI automation')}</button>
          <span className="small muted">{L(' AI menjawab stok, harga, dan cara bayar dari Katalog & Pembayaran.', ' AI answers stock, prices, and payment methods from Catalog & Payments.')}</span>
        </div>
      )}
      {!rules ? <Loader /> : rules.length === 0 ? (
        <Empty art="/lp/ic/tombol-dm.svg" title={L('Belum ada automasi', 'No automations yet')}>
          <p>{L('Contoh: pelanggan kirim ', 'Example: a customer sends ')}<code>harga</code>{L(', lalu otomatis dapat daftar harga dan tombol "Lihat katalog".', 'and automatically gets the price list and a "See catalog" button.')}</p>
          <button className="btn primary" onClick={() => create()}>{L('Buat automasi pertama', 'Create your first automation')}</button>
        </Empty>
      ) : (
        <div className="grid two">
          {rules.map((r) => {
            const kws = r.keywords.split(',').map((s) => s.trim()).filter(Boolean)
            return (
              <article key={r.id} className={'card rule-card' + (r.active ? '' : ' off')}>
                <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      {r.dm_message && <span className="badge blue">{L('Balasan', 'Reply')}</span>}
                      {r.dm_button_title && r.dm_content && <span className="badge yellow">{L('Tombol', 'Button')}</span>}
                      {r.ai_fallback && <span className="badge green">AI</span>}
                    </div>
                    <h3>{r.name}</h3>
                  </div>
                  <Switch checked={r.active} onChange={(v) => toggle(r, v)} />
                </div>
                <div className="small">
                  <span className="label">{L('Pemicu: ', 'Trigger: ')}</span>
                  {kws.length === 0 ? L('pesan yang tidak cocok automasi lain', 'messages that match no other automation') : (
                    <span className="row" style={{ display: 'inline-flex', gap: 6 }}>
                      {kws.slice(0, 6).map((k) => <span key={k} className="chip" style={{ cursor: 'default', padding: '2px 8px' }}>{k}</span>)}
                      {kws.length > 6 && <span className="muted">+{kws.length - 6}</span>}
                      {r.match_mode === 'exact' && <span className="muted">{L('(persis)', '(exact)')}</span>}
                    </span>
                  )}
                </div>
                <p className="small muted" style={{ margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                  {r.dm_message ? <><Icon name="mail" size={14} /> <TemplateText text={r.dm_message} vars={VARS.wa} /></> : <><Icon name="spark" size={14} />{L(' Dijawab AI dari katalog', ' Answered by AI from the catalog')}{r.ai_context ? ': ' + r.ai_context : ''}</>}
                </p>
                <div className="row" style={{ marginTop: 'auto' }}>
                  <button className="btn sm" onClick={() => setEditing(r)}>Edit</button>
                  <span className="spacer" />
                  <button className="btn sm danger" onClick={() => setDeleting(r)}>{L('Hapus', 'Delete')}</button>
                </div>
              </article>
            )
          })}
        </div>
      )}
      {deleting && (
        <Confirm title={L('Hapus automasi?', 'Delete this automation?')} body={<>{L('Automasi ', 'The automation ')}<b>{deleting.name}</b>{L(' akan dihapus permanen. Log aktivitasnya tetap tersimpan.', ' will be permanently deleted. Its activity log is kept.')}</>}
          confirmLabel={L('Hapus', 'Delete')} onConfirm={remove} onCancel={() => setDeleting(null)} />
      )}
    </>
  )
}

function WaRuleEditor({ initial, billing, onCancel, onSaved }: { initial: Rule; billing: Billing | null; onCancel: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [r, setR] = useState<Rule>(initial)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<Rule>) => setR((x) => ({ ...x, ...patch }))
  const aiOnly = r.ai_fallback && !r.dm_message.trim()
  const aiAllowed = !billing || billing.plan.ai > 0 || (billing.credits || 0) > 0
  const save = async () => {
    if (r.dm_message.length > 1000 || r.dm_content.length > 1000) return toast(L('Balasan maksimal 1000 karakter.', 'Replies are limited to 1000 characters.'), 'error')
    setBusy(true)
    try { await api('rules.save', { type: 'whatsapp', rule: r }); toast(L('Automasi tersimpan', 'Automation saved')); onSaved() }
    catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{initial.id ? L('Edit automasi', 'Edit automation') : L('Automasi baru', 'New automation')}</h1>
          <p>{L('Automasi WhatsApp membalas pesan masuk dalam jendela layanan 24 jam.', 'WhatsApp automations reply to incoming messages within the 24-hour service window.')}</p>
        </div>
      </div>
      <section className="card stack" style={{ maxWidth: 720 }}>
        <Field label={L('Nama automasi', 'Automation name')}><input className="input" value={r.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} placeholder={L('Daftar harga', 'Price list')} /></Field>
        <Field label="Keyword" hint={aiOnly ? L('Boleh kosong untuk automasi AI: AI menjawab pesan yang tidak cocok automasi lain.', 'Can be empty for an AI automation: AI answers messages that match no other automation.') : L('Pisahkan dengan koma. Contoh: harga, pricelist, katalog', 'Separate with commas. Example: price, pricelist, catalog')}>
          <input className="input" value={r.keywords} maxLength={1000} onChange={(e) => set({ keywords: e.target.value })} placeholder={L('harga, pricelist', 'price, pricelist')} />
        </Field>
        <label className="row small" style={{ gap: 8 }}>
          <input type="checkbox" checked={r.match_mode === 'exact'} onChange={(e) => set({ match_mode: e.target.checked ? 'exact' : 'contains' })} />{L(' Pesan harus persis sama dengan keyword', ' The message must be exactly the keyword')}
        </label>
        <Field label={L('Balasan', 'Reply')} hint={L(`Kosongkan bila hanya ingin dijawab AI. ${r.dm_message.length}/1000 karakter.`, `Leave empty if you only want AI to answer. ${r.dm_message.length}/1000 characters.`)}>
          <TemplateInput label={L('Balasan', 'Reply')} rows={4} value={r.dm_message} vars={VARS.wa} onChange={(v) => set({ dm_message: v })} placeholder={L('Halo kak, ini daftar harga kami…', 'Hi, here is our price list…')} />
        </Field>
        {!!r.dm_message.trim() && (
          <div className="grid two">
            <Field label={L('Tombol balasan cepat (opsional)', 'Quick reply button (optional)')} hint={L('Maksimal 20 karakter.', '20 characters max.')}>
              <input className="input" value={r.dm_button_title} maxLength={20} onChange={(e) => set({ dm_button_title: e.target.value })} placeholder={L('Lihat katalog', 'See catalog')} />
            </Field>
            <Field label={L('Pesan setelah tombol ditekan', 'Message after the button is tapped')}>
              <TemplateInput label={L('Pesan setelah tombol ditekan', 'Message after the button is tapped')} rows={2} value={r.dm_content} vars={VARS.wa} disabled={!r.dm_button_title} onChange={(v) => set({ dm_content: v })} placeholder="https://toko.id/katalog" />
            </Field>
          </div>
        )}
        <div className="stack" style={{ gap: 8 }}>
          <Switch checked={r.ai_fallback} disabled={!aiAllowed && !r.ai_fallback} onChange={(v) => set({ ai_fallback: v })}
            label={<>{L('Balasan AI untuk pesan yang tidak cocok keyword ', 'AI replies for messages that match no keyword ')}{!aiAllowed && <a href="#/billing" className="small">{L('(butuh paket Kreator / kredit AI)', '(needs the Creator plan / AI credits)')}</a>}</>} />
          {r.ai_fallback && (
            <Field label={L('Konteks untuk AI', 'Context for the AI')} hint={<>{L('Info toko yang tidak ada di katalog: jam buka, ongkir, alamat, garansi. Stok & harga otomatis dari ', 'Store info that is not in the catalog: opening hours, shipping, address, warranty. Stock & prices come from ')}<a href="#/catalog">{L('Katalog', 'Catalog')}</a>{L(', rekening dari ', ', bank accounts from ')}<a href="#/payments">{L('Pembayaran', 'Payments')}</a>.</>}>
              <textarea className="input" rows={4} maxLength={4000} value={r.ai_context} onChange={(e) => set({ ai_context: e.target.value })} placeholder={L('Buka 09.00-21.00. Kirim dari Bandung, ongkir dihitung saat checkout.', 'Open 9 am-9 pm. Ships from Bandung, shipping is calculated at checkout.')} />
            </Field>
          )}
          {r.ai_fallback && <OrdersCheck checked={!!r.ai_orders} onChange={(v) => set({ ai_orders: v })} />}
        </div>
        <Switch checked={r.active} onChange={(v) => set({ active: v })} label={r.active ? L('Aktif', 'On') : L('Nonaktif', 'Off')} />
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? <Spinner /> : L('Simpan', 'Save')}</button>
          <button className="btn" onClick={onCancel}>{L('Batal', 'Cancel')}</button>
        </div>
      </section>
    </>
  )
}

// ---------- Hubungkan nomor (token System User dari Meta Business Suite) ----------
interface Setup { ready: boolean; webhook_url: string; verify_token: string; wanychat_app_id: string; signup: { app_id: string; config_id: string; version: string; open?: boolean } | null }

// ---------- Embedded Signup: popup Facebook resmi (penjual memilih / membuat akun WhatsApp Business & nomor tanpa Meta for Developers) ----------
interface FbSdk {
  init: (o: Record<string, unknown>) => void
  login: (cb: (r: { authResponse?: { code?: string } | null; status?: string }) => void, o: Record<string, unknown>) => void
}
declare global { interface Window { FB?: FbSdk; fbAsyncInit?: () => void } }
let sdkPromise: Promise<FbSdk> | null = null
function loadFbSdk(appId: string, version: string): Promise<FbSdk> {
  if (sdkPromise) return sdkPromise
  sdkPromise = new Promise<FbSdk>((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: false, xfbml: false, version })
      resolve(window.FB!)
    }
    const el = document.createElement('script')
    el.src = 'https://connect.facebook.net/en_US/sdk.js'
    el.async = true
    el.crossOrigin = 'anonymous'
    const failed = () => { sdkPromise = null; reject(new Error(L('Tombol Facebook gagal dimuat. Matikan pemblokir iklan untuk situs ini, lalu muat ulang halaman.', 'The Facebook button failed to load. Turn off your ad blocker for this site, then reload the page.'))) }
    el.onerror = failed
    // Pemblokir iklan bisa mengganti SDK dengan berkas kosong: onerror tidak terpanggil dan FB tidak pernah siap
    setTimeout(() => { if (!window.FB) failed() }, 15000)
    document.body.appendChild(el)
  })
  return sdkPromise
}
type Session = { phone_number_id?: string; waba_id?: string }

// Pesan galat popup dalam bahasa penjual. 2655111 / 2494091 = app Wanychat belum punya akses lanjutan / verifikasi bisnis belum selesai.
function explainSignupError(message: string, code?: string) {
  if (/2655111|2494091/.test(String(code || '')) || /onboard|advanced access|akses lanjutan|business verification|verifikasi bisnis/i.test(message))
    return L('Meta belum mengizinkan Wanychat menghubungkan nomor lewat Facebook. Pakai cara manual di halaman ini. (Facebook: ', 'Meta does not let Wanychat connect numbers through Facebook yet. Use the manual way on this page. (Facebook: ') + message + ')'
  return 'Facebook: ' + (message || L('pendaftaran gagal', 'sign-up failed'))
}

function WaSignup({ setup, disabled, onDone }: { setup: NonNullable<Setup['signup']>; disabled: boolean; onDone: (n: WhatsAppNumber) => Promise<unknown> }) {
  const toast = useToast()
  const [fb, setFb] = useState<FbSdk | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const session = useRef<Session | null>(null)
  const code = useRef('')
  const sent = useRef(false)
  const failed = useRef(false)
  useEffect(() => { loadFbSdk(setup.app_id, setup.version).then(setFb).catch((e) => setProblem(e.message)) }, [setup.app_id, setup.version])

  // Kegagalan di popup tidak pernah sampai ke server, jadi dilaporkan supaya penyebabnya bisa dicari di log
  const stop = useCallback((text: string, report: Record<string, unknown>) => {
    if (failed.current) return
    failed.current = true
    setBusy(false)
    setProblem(text)
    api('wa.report', { ...report, ...session.current }).catch(() => {})
  }, [])

  // ID nomor / WABA boleh kosong (mode coexistence, atau event popup tidak sampai): server mencarinya dari kode Facebook
  const finish = useCallback(async () => {
    if (sent.current || failed.current || !code.current) return
    sent.current = true
    try {
      const r = await api<{ whatsapp: WhatsAppNumber; warning?: string }>('wa.signup', { code: code.current, ...session.current })
      if (r.warning) toast(r.warning, 'error')
      else toast('WhatsApp ' + (r.whatsapp.display_phone || '') + L(' terhubung.', ' connected.'))
      await onDone(r.whatsapp)
    } catch (e) { setProblem((e as Error).message); setBusy(false) }
  }, [onDone, toast])

  // Data sesi (nomor & WABA terpilih) dikirim popup Facebook lewat postMessage
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      let host = ''
      try { host = new URL(ev.origin).hostname } catch { return }
      if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return
      let d: { type?: string; event?: string; data?: Record<string, string> }
      try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data } catch { return }
      if (!d || d.type !== 'WA_EMBEDDED_SIGNUP') return
      const x = d.data || {}
      if (String(d.event || '').startsWith('FINISH')) {
        session.current = { phone_number_id: x.phone_number_id, waba_id: x.waba_id }
        finish()
      } else if (d.event === 'CANCEL' || d.event === 'ERROR') {
        const report = { event: d.event, step: x.current_step, error: x.error_message, error_code: x.error_code || x.error_id, session_id: x.session_id }
        if (x.error_message || d.event === 'ERROR') stop(explainSignupError(x.error_message || '', x.error_code || x.error_id), report)
        else stop(L('Pendaftaran dibatalkan', 'Sign-up cancelled') + (x.current_step ? L(' di langkah ', ' at step ') + x.current_step.toLowerCase().replace(/_/g, ' ') : '') + L('. Klik tombolnya lagi untuk mengulang.', '. Click the button again to retry.'), report)
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [finish, stop])

  // FB.login dipanggil langsung dari klik supaya popup tidak diblokir browser
  const start = () => {
    if (!fb) return
    session.current = null; code.current = ''; sent.current = false; failed.current = false
    setProblem('')
    setBusy(true)
    fb.login((r) => {
      if (!r.authResponse?.code) {
        if (session.current) stop(L('Nomornya sudah dibuat di Facebook, tapi popup ditutup sebelum tombol Selesai diklik. Ulangi, pilih akun dan nomor yang sama, lalu klik Selesai.', 'The number was created on Facebook, but the popup was closed before Finish was clicked. Try again, choose the same account and number, then click Finish.'), { event: 'CLOSED_BEFORE_FINISH', status: r.status })
        else stop(L('Popup Facebook tertutup sebelum selesai.', 'The Facebook popup was closed before it finished.') + (setup.open ? L(' Kalau popup tidak muncul sama sekali, izinkan popup untuk situs ini di browser.', ' If the popup never appeared, allow popups for this site in your browser.')
          : L(' Kalau di popup tertulis Wanychat "tidak bisa melakukan onboarding pelanggan saat ini", itu karena Meta masih meninjau bisnis Wanychat: pakai cara manual di halaman ini.', ' If the popup says Wanychat cannot onboard customers right now, that is because Meta is still reviewing Wanychat\'s business: use the manual way on this page.')), { event: 'CLOSED', status: r.status })
        return
      }
      // Kode diterima = penjual tetap menyelesaikan popup walau sempat ada galat di tengah jalan
      code.current = r.authResponse.code
      failed.current = false
      setProblem('')
      setBusy(true)
      if (session.current) finish()
      else setTimeout(finish, 3000)
    }, { config_id: setup.config_id, response_type: 'code', override_default_response_type: true, extras: { setup: {} } })
  }

  return (
    <>
      <button className="btn wa-btn" style={{ alignSelf: 'flex-start' }} disabled={disabled || busy || !fb} onClick={start}>
        {busy || (!fb && !problem) ? <Spinner /> : <ChannelLogo type="whatsapp" size={20} />}{L(' Hubungkan dengan Facebook', ' Connect with Facebook')}
      </button>
      {problem && <div className="callout pink" role="alert" style={{ margin: 0 }}>{problem}</div>}
    </>
  )
}
type Mode = 'own' | 'wanychat'

function Copy({ value }: { value: string }) {
  const toast = useToast()
  return (
    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <code className="ellipsis" style={{ minWidth: 0, wordBreak: 'break-all' }}>{value || '-'}</code>
      {value && <button className="btn sm" type="button" onClick={() => navigator.clipboard?.writeText(value).then(() => toast(L('Disalin', 'Copied')), () => toast(L('Gagal menyalin', 'Could not copy'), 'error'))}>{L('Salin', 'Copy')}</button>}
    </span>
  )
}

export function WhatsAppConnect({ accounts, billing }: { accounts: SocialAccount[]; billing: Billing | null }) {
  const toast = useToast()
  const [setup, setSetup] = useState<Setup | null>(null)
  const [manual, setManual] = useState(false)
  const [popup, setPopup] = useState(false)
  const numbers = accounts.filter((a) => a.type === 'whatsapp')
  const limit = waLimitOf(billing)
  const full = numbers.length >= limit
  useEffect(() => {
    if (limit === 0) return
    api<Setup>('wa.setup').then((s) => { setSetup(s); setManual(!s.signup?.open); setPopup(!!s.signup?.open) }).catch((e) => toast(e.message, 'error'))
  }, [toast, limit])
  const done = useCallback((n: WhatsAppNumber) => switchAccount({ type: 'whatsapp', id: n.phone_number_id }), [])
  // Popup Facebook menunggu Meta (verifikasi bisnis + App Review Wanychat): cara manual didahulukan
  const waiting = !!setup?.signup && !setup.signup.open
  if (limit === 0) return <WaUpgrade billing={billing} />
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="row" style={{ gap: 10 }}><ChannelLogo type="whatsapp" size={28} />{L(' Hubungkan WhatsApp Business', ' Connect WhatsApp Business')}</h1>
          <p>{L('Memakai WhatsApp Business Platform resmi dari Meta. Pelanggan chat ke nomor tokomu, Wanychat yang membalas.', 'Uses Meta\'s official WhatsApp Business Platform. Customers message your store number, and Wanychat replies.')}</p>
        </div>
      </div>
      {!setup ? <Loader /> : (
        <div className="stack" style={{ gap: 20 }}>
          {waiting && (
            <div className="callout yellow" role="status" style={{ margin: 0 }}>
              <b>{L('Hubungkan lewat Facebook belum dibuka.', 'Connecting through Facebook is not open yet.')}</b>{L(' Meta masih meninjau bisnis Wanychat, jadi popup Facebook menolak nomor baru. Sementara ini hubungkan nomormu dengan cara manual di bawah: memakai app Meta milikmu sendiri, tidak perlu menunggu peninjauan Wanychat.', ' Meta is still reviewing Wanychat\'s business, so the Facebook popup rejects new numbers. For now, connect your number the manual way below: it uses your own Meta app, so you do not have to wait for Wanychat\'s review.')}
            </div>
          )}
          {setup.signup && popup && (
            <section className="card stack" style={waiting ? { order: 3 } : undefined}>
              <h2 className="card-title" style={{ margin: 0 }}>{L('Hubungkan lewat Facebook', 'Connect through Facebook')}</h2>
              <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
                <li>{L('Klik tombol di bawah, lalu masuk dengan akun Facebook pemilik bisnis.', 'Click the button below, then log in with the business owner\'s Facebook account.')}</li>
                <li>{L('Pilih atau buat ', 'Choose or create a ')}<b>{L('portofolio bisnis', 'business portfolio')}</b>{L(' dan ', ' and ')}<b>{L('akun WhatsApp Business', 'WhatsApp Business account')}</b>.</li>
                <li>{L('Masukkan ', 'Enter the ')}<b>{L('nomor HP toko', 'store\'s phone number')}</b>{L(' dan nama tampilan, lalu ketik kode verifikasi yang dikirim lewat SMS/telepon.', ' and display name, then type the verification code sent by SMS/call.')}</li>
                <li>{L('Klik ', 'Click ')}<b>{L('Selesai', 'Finish')}</b>{L('. Wanychat otomatis mengaktifkan webhook dan mendaftarkan nomormu.', '. Wanychat activates the webhook and registers your number automatically.')}</li>
              </ol>
              <div className="callout" style={{ margin: 0 }}>
                <b>{L('Penting:', 'Important:')}</b>{L(' nomor yang dipakai tidak bisa sekaligus dipakai di aplikasi WhatsApp/WA Business di HP. Kalau nomor itu masih aktif di aplikasi, hapus dulu akun WhatsApp-nya di HP (Setelan → Akun → Hapus akun), atau pakai nomor baru.', ' the number cannot be used in the WhatsApp/WA Business phone app at the same time. If it is still active in the app, delete its WhatsApp account on the phone first (Settings → Account → Delete account), or use a new number.')}
              </div>
              <WaSignup setup={setup.signup} disabled={full} onDone={done} />
              <p className="hint" style={{ margin: 0 }}>
                {full ? <>{L('Paket ', 'Plan ')}{planLabel(billing?.plan.name)}{L(' maksimal ', ' allows up to ')}{limit}{L(' nomor WhatsApp. ', ' WhatsApp numbers. ')}<a href="#/billing">{L('Naikkan paket', 'Upgrade')}</a>{L(' atau lepas nomor lain.', ' or disconnect another number.')}</>
                  : <>{L('Paket ', 'Plan ')}{planLabel(billing?.plan.name)}: {limit}{L(' nomor WhatsApp (', ' WhatsApp numbers (')}{numbers.length}{L(' terpakai). Percakapan yang dimulai pelanggan gratis dari Meta.', ' used). Conversations started by customers are free from Meta.')}</>}
              </p>
            </section>
          )}
          {setup.signup?.open && (
            <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setManual(!manual)}>
              {manual ? L('Sembunyikan cara manual', 'Hide the manual way') : L('Sudah punya app Meta sendiri? Hubungkan manual', 'Have your own Meta app? Connect manually')}
            </button>
          )}
          {waiting && (
            <button className="btn ghost sm" style={{ alignSelf: 'flex-start', order: 2 }} onClick={() => setPopup(!popup)}>
              {popup ? L('Sembunyikan cara lewat Facebook', 'Hide the Facebook way') : L('Tim Wanychat: uji hubungkan lewat Facebook', 'Wanychat team: test connecting through Facebook')}
            </button>
          )}
          {manual && <WaManual setup={setup} accounts={accounts} billing={billing} />}
        </div>
      )}
    </>
  )
}

// Paket tanpa WhatsApp: ajak upgrade ke Bisnis (server juga menolak wa.connect / wa.signup)
function WaUpgrade({ billing }: { billing: Billing | null }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="row" style={{ gap: 10 }}><ChannelLogo type="whatsapp" size={28} /> WhatsApp Business</h1>
          <p>{L('Balas chat WhatsApp pelanggan otomatis dengan keyword, tombol, dan AI, lewat WhatsApp Business Platform resmi dari Meta.', 'Answer customers\' WhatsApp chats automatically with keywords, buttons, and AI, through Meta\'s official WhatsApp Business Platform.')}</p>
        </div>
      </div>
      <section className="card stack" style={{ maxWidth: 640 }}>
        <span className="badge" style={{ alignSelf: 'flex-start' }}>{L('Khusus paket Bisnis', 'Business plan only')}</span>
        <h2 className="card-title" style={{ margin: 0 }}>{L('WhatsApp tersedia di paket Bisnis', 'WhatsApp is on the Business plan')}</h2>
        <p className="small" style={{ margin: 0 }}>
          {L('Paket ', 'Plan ')}{planLabel(billing?.plan.name) || L('kamu', 'yours')}{L(' sudah mencakup Instagram, Page Facebook, dan TikTok. Untuk menghubungkan nomor WhatsApp Business, balas chat otomatis, mencatat pesanan, dan mengirim QRIS dari WhatsApp, naikkan langganan ke paket Bisnis (hingga 5 nomor).', ' already covers Instagram, Facebook Page, and TikTok. To connect a WhatsApp Business number, answer chats automatically, take orders, and send QRIS on WhatsApp, upgrade to the Business plan (up to 5 numbers).')}
        </p>
        <a className="btn primary" style={{ alignSelf: 'flex-start' }} href={'#/billing?plan=' + (billing?.wa_plan || 'bisnis')}>{L('Upgrade ke Bisnis', 'Upgrade to Business')}</a>
      </section>
    </>
  )
}

// Cara manual (developer): token System User + Phone number ID + WABA ID (app Meta sendiri, atau app Wanychat untuk bisnis pemilik app)
function WaManual({ setup, accounts, billing }: { setup: Setup; accounts: SocialAccount[]; billing: Billing | null }) {
  const toast = useToast()
  const [mode, setMode] = useState<Mode>('own')
  const [f, setF] = useState({ phone_number_id: '', waba_id: '', access_token: '', app_secret: '', pin: '' })
  const [busy, setBusy] = useState(false)
  const numbers = accounts.filter((a) => a.type === 'whatsapp')
  const limit = waLimitOf(billing)
  const own = mode === 'own'
  const ready = !!f.phone_number_id && !!f.waba_id && !!f.access_token && (!own || /^[a-f0-9]{32}$/i.test(f.app_secret.trim())) && (!f.pin || f.pin.length === 6)
  const connect = async () => {
    setBusy(true)
    try {
      const r = await api<{ whatsapp: WhatsAppNumber; warning?: string }>('wa.connect', { ...f, app_secret: own ? f.app_secret.trim() : '' })
      if (r.warning) toast(r.warning, 'error')
      else toast('WhatsApp ' + (r.whatsapp.display_phone || '') + L(' terhubung.', ' connected.'))
      await switchAccount({ type: 'whatsapp', id: r.whatsapp.phone_number_id })
    } catch (e) { toast((e as Error).message, 'error'); setBusy(false) }
  }
  const webhook = setup.webhook_url || window.location.origin + '/webhook/wany-wa'
  return (
    <>
      <div className="grid two" style={{ alignItems: 'start' }}>
        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>{L('Data nomor', 'Number details')}</h2>
          <Segmented<Mode> value={mode} onChange={setMode} options={[
            { value: 'own', label: L('App Meta sendiri', 'Your own Meta app') },
            { value: 'wanychat', label: L('App Wanychat', 'Wanychat app') },
          ]} />
          <p className="hint" style={{ margin: 0 }}>{own
            ? L('Untuk penjual: kamu membuat app di Meta for Developers, lalu webhook app itu diarahkan ke Wanychat.', 'For sellers: you create an app on Meta for Developers, then point its webhook to Wanychat.')
            : !setup.ready ? L('Mode ini belum disiapkan admin Wanychat. Pakai "App Meta sendiri".', 'The Wanychat admin has not set up this mode yet. Use "Your own Meta app".')
            : L('Hanya untuk nomor di bisnis yang punya akses ke app Wanychat (token System User dibuat untuk app Wanychat).', 'Only for numbers in a business that has access to the Wanychat app (the System User token is made for the Wanychat app).')}</p>
          <Field label="Phone number ID" hint="Meta for Developers → app → WhatsApp → API Setup.">
            <input className="input" inputMode="numeric" value={f.phone_number_id} onChange={(e) => setF({ ...f, phone_number_id: e.target.value.trim() })} placeholder="1060000000000001" />
          </Field>
          <Field label="WhatsApp Business Account ID" hint={L('Di halaman yang sama, di bawah nomor telepon.', 'On the same page, below the phone number.')}>
            <input className="input" inputMode="numeric" value={f.waba_id} onChange={(e) => setF({ ...f, waba_id: e.target.value.trim() })} placeholder="2000000000001" />
          </Field>
          <Field label={L('Access token permanen', 'Permanent access token')} hint={L('Token System User (bukan token sementara 24 jam) dengan izin whatsapp_business_messaging dan whatsapp_business_management.', 'A System User token (not the temporary 24-hour one) with the whatsapp_business_messaging and whatsapp_business_management permissions.')}>
            <input className="input" type="password" autoComplete="off" value={f.access_token} onChange={(e) => setF({ ...f, access_token: e.target.value.trim() })} placeholder="EAA…" />
          </Field>
          {own && (
            <Field label="App Secret" hint={L('App settings → Basic → App secret (32 karakter). Dipakai untuk memastikan webhook benar-benar dari app kamu.', 'App settings → Basic → App secret (32 characters). Used to make sure the webhook really comes from your app.')}>
              <input className="input" type="password" autoComplete="off" value={f.app_secret} onChange={(e) => setF({ ...f, app_secret: e.target.value.trim() })} placeholder={L('32 karakter', '32 characters')} />
            </Field>
          )}
          <Field label={L('PIN verifikasi dua langkah (opsional)', 'Two-step verification PIN (optional)')} hint={L('Isi hanya kalau nomor ini sudah punya PIN 6 angka. Kosongkan untuk nomor baru: Wanychat yang membuatnya.', 'Only fill this in if the number already has a 6-digit PIN. Leave empty for a new number: Wanychat creates it.')}>
            <input className="input" inputMode="numeric" autoComplete="off" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '') })} placeholder={L('6 angka', '6 digits')} />
          </Field>
          <div className="row">
            <button className="btn wa-btn" disabled={busy || !ready || (!own && !setup.ready)} onClick={connect}>
              {busy ? <Spinner /> : <><ChannelLogo type="whatsapp" size={20} />{L(' Hubungkan nomor', ' Connect number')}</>}
            </button>
          </div>
          <p className="hint" style={{ margin: 0 }}>
            {L('Token dan App Secret disimpan di server Wanychat dan tidak pernah ditampilkan lagi di panel. Paket ', 'The token and App Secret are stored on Wanychat\'s server and never shown in the panel again. Plan ')}{planLabel(billing?.plan.name)}: {limit}{L(' nomor WhatsApp (', ' WhatsApp numbers (')}{numbers.length}{L(' terpakai).', ' used).')}
          </p>
        </section>
        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>{L('Langkah di Meta', 'Steps on Meta')}</h2>
          {own ? (
            <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              <li>{L('Di ', 'On ')}<b>developers.facebook.com</b>{L(', buat app tipe ', ', create an app of type ')}<b>Business</b>{L(' yang terhubung ke bisnis pemilik nomor, lalu tambahkan produk ', ' linked to the business that owns the number, then add the product ')}<b>WhatsApp</b>.</li>
              <li><b>WhatsApp → Configuration → Webhook → Edit</b>{L(': isi Callback URL dan Verify token di bawah, klik ', ': enter the Callback URL and Verify token below, click ')}<b>Verify and save</b>{L(', lalu di ', ', then under ')}<b>Webhook fields</b>{L(' aktifkan ', ' turn on ')}<code>messages</code>.
                <div className="stack" style={{ gap: 4, margin: '6px 0' }}>
                  <span className="small muted">Callback URL</span><Copy value={webhook} />
                  <span className="small muted">Verify token</span><Copy value={setup.verify_token || ''} />
                </div>
              </li>
              <li>{L('Di ', 'On ')}<b>{L('Meta Business Suite → Pengaturan bisnis → Pengguna sistem', 'Meta Business Suite → Business settings → System users')}</b>{L(', buat System User (Admin), tambahkan aset app ini dan akun WhatsApp (kontrol penuh), lalu ', ', create a System User (Admin), add this app and the WhatsApp account as assets (full control), then ')}<b>{L('Buat token', 'Generate token')}</b>{L(' untuk app ini dengan izin ', ' for this app with the permissions ')}<code>whatsapp_business_messaging</code> + <code>whatsapp_business_management</code>{L(', masa berlaku ', ', expiry ')}<b>{L('Tidak pernah', 'Never')}</b>.</li>
              <li>{L('Salin ', 'Copy ')}<b>App Secret</b>{L(' (App settings → Basic), Phone number ID, dan WABA ID ke formulir ini.', ' (App settings → Basic), Phone number ID, and WABA ID into this form.')}</li>
              <li>{L('Pastikan app dalam mode ', 'Make sure the app is in ')}<b>Live</b>{L(' (isi URL kebijakan privasi di App settings → Basic) supaya pesan dari pelanggan sungguhan ikut dikirim ke webhook.', ' mode (enter a privacy policy URL in App settings → Basic) so messages from real customers are sent to the webhook too.')}</li>
              <li>{L('Akun WhatsApp Business yang baru dibuat ditinjau Meta dulu (bisa beberapa hari). Sebelum disetujui, nomor bisa ditolak saat didaftarkan: cukup klik ', 'Meta reviews new WhatsApp Business accounts first (it can take a few days). Until it is approved, the number may be rejected at registration: just click ')}<b>{L('Daftarkan nomor', 'Register number')}</b>{L(' lagi di dasbor WhatsApp setelah disetujui.', ' again on the WhatsApp dashboard after approval.')}</li>
            </ol>
          ) : (
            <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              <li>{L('Buka ', 'Open ')}<b>{L('Meta Business Suite → Pengaturan bisnis → Akun WhatsApp', 'Meta Business Suite → Business settings → WhatsApp accounts')}</b>{L(', pastikan nomor terdaftar dan nama tampilan disetujui.', ', make sure the number is registered and its display name approved.')}</li>
              <li>{L('Di ', 'On ')}<b>{L('Pengguna sistem', 'System users')}</b>{L(', buat System User (Admin), tambahkan aset akun WhatsApp dan app Wanychat', ', create a System User (Admin), add the WhatsApp account and the Wanychat app as assets')}{setup.wanychat_app_id ? ` (${setup.wanychat_app_id})` : ''}{L(', lalu ', ', then ')}<b>{L('Buat token', 'Generate token')}</b>{L(' untuk app Wanychat dengan izin ', ' for the Wanychat app with the permissions ')}<code>whatsapp_business_messaging</code> + <code>whatsapp_business_management</code>{L(', masa berlaku ', ', expiry ')}<b>{L('Tidak pernah', 'Never')}</b>.</li>
              <li>{L('Salin Phone number ID dan WABA ID dari ', 'Copy the Phone number ID and WABA ID from ')}<b>WhatsApp → API Setup</b>{L(', lalu tempel di formulir ini. Webhook didaftarkan otomatis ke ', ', then paste them into this form. The webhook is registered automatically to ')}<code style={{ wordBreak: 'break-all' }}>{webhook}</code>.</li>
            </ol>
          )}
          {numbers.length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              <b className="small">{L('Nomor terhubung', 'Connected numbers')}</b>
              {numbers.map((a) => <span key={a.id} className="small row" style={{ gap: 6 }}><ChannelLogo type="whatsapp" size={14} /> {a.name || a.username}{a.token_refresh_error ? L(' · perlu token baru', ' · needs a new token') : ''}</span>)}
              <span className="hint">{L('Untuk memperbarui token, isi ulang formulir dengan Phone number ID yang sama.', 'To update a token, submit the form again with the same Phone number ID.')}</span>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
