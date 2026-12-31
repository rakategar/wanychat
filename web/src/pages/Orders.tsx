import { useCallback, useEffect, useState } from 'react'
import { api, type Order, type OrderAction, type OrderStatus } from '../api'
import { Confirm, Empty, Loader, Segmented, timeAgo, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { fmt } from '../plans'
import { byLang, L, locale } from '../i18n'

// Pesanan yang dicatat AI dari DM Instagram, Messenger, dan WhatsApp. Bot tidak pernah menyatakan lunas:
// penjual mengecek bukti transfer (nominal = total termasuk kode unik) lalu mengonfirmasi di sini. Stok katalog baru berkurang saat lunas.
const rp = (n: number) => 'Rp' + fmt(Math.round(n || 0))
type Filter = 'check' | 'unpaid' | 'paid' | 'all'
const STATUS: Record<OrderStatus, { label: string; color: string }> = byLang(() => ({
  menunggu_verifikasi: { label: L('Perlu dicek', 'To check'), color: 'blue' },
  menunggu_bayar: { label: L('Belum bayar', 'Unpaid'), color: 'yellow' },
  lunas: { label: L('Lunas', 'Paid'), color: 'green' },
  batal: { label: L('Dibatalkan', 'Cancelled'), color: '' },
  kedaluwarsa: { label: L('Kedaluwarsa', 'Expired'), color: '' },
}))
const CHANNEL: Record<Order['channel'], string> = { instagram: 'Instagram', facebook: 'Messenger', whatsapp: 'WhatsApp' }
const when = (iso: string) => (iso ? new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
type Act = { kind: 'confirm' | 'reject' | 'cancel'; order: Order }

export default function OrdersPage({ onChanged }: { onChanged?: () => void }) {
  const toast = useToast()
  const [list, setList] = useState<Order[] | null>(null)
  const [storage, setStorage] = useState(true)
  const [filter, setFilter] = useState<Filter>('check')
  const [act, setAct] = useState<Act | null>(null)
  const [note, setNote] = useState('')
  const [notify, setNotify] = useState(true)
  const [busy, setBusy] = useState('')
  const load = useCallback(() => api<{ orders: Order[]; storage: boolean }>('orders.list')
    .then((r) => { setList(r.orders); setStorage(r.storage) })
    .catch((e) => { setList([]); toast(e.message, 'error') }), [toast])
  useEffect(() => { load() }, [load])
  // Pertama kali dibuka tanpa bukti yang perlu dicek: tampilkan semua
  useEffect(() => { if (list && filter === 'check' && !list.some((o) => o.status === 'menunggu_verifikasi')) setFilter('all') }, [list]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (a: Act) => {
    setAct(null)
    setBusy(a.order.order_id)
    try {
      const r = await api<OrderAction>('orders.' + a.kind, { order_id: a.order.order_id, note: note.trim(), notify })
      toast(a.kind === 'confirm' ? L('Pesanan #', 'Order #') + a.order.order_id + L(' lunas. Stok katalog sudah dikurangi.', ' is paid. Catalog stock has been reduced.') : a.kind === 'reject' ? L('Bukti ditolak, pelanggan diminta kirim ulang.', 'Proof rejected, the customer was asked to send it again.') : L('Pesanan dibatalkan.', 'Order cancelled.'))
      if (r.warning) toast(r.warning, 'error')
      if (r.notify_error) toast(r.notify_error, 'error')
      await load()
      onChanged?.()
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
  }
  const open = (kind: Act['kind'], order: Order) => { setNote(''); setNotify(true); setAct({ kind, order }) }

  if (!list) return <Loader />
  const count = (s: OrderStatus) => list.filter((o) => o.status === s).length
  const shown = list.filter((o) => filter === 'all' ? true : filter === 'check' ? o.status === 'menunggu_verifikasi'
    : filter === 'unpaid' ? o.status === 'menunggu_bayar' : o.status === 'lunas')

  return (
    <>
      <div className="stack">
        {!storage && <div className="callout yellow small">{L('Penyimpanan bukti bayar belum disetel admin Wanychat, jadi foto bukti dari pelanggan belum bisa disimpan. Pesanan tetap tercatat.', 'The Wanychat admin has not set up payment proof storage yet, so customers\' proof photos cannot be saved. Orders are still recorded.')}</div>}
        <div className="row between order-filter">
        <Segmented<Filter> value={filter} onChange={setFilter} options={[
          { value: 'check', label: L('Perlu dicek', 'To check') + (count('menunggu_verifikasi') ? ' (' + count('menunggu_verifikasi') + ')' : '') },
          { value: 'unpaid', label: L('Belum bayar', 'Unpaid') + (count('menunggu_bayar') ? ' (' + count('menunggu_bayar') + ')' : '') },
          { value: 'paid', label: L('Lunas', 'Paid') },
          { value: 'all', label: L('Semua', 'All') },
        ]} />
          <button className="btn" onClick={() => { setList(null); load() }}><Icon name="refresh" size={16} />{L(' Muat ulang', ' Refresh')}</button>
        </div>
        {!list.length ? (
          <Empty icon={<Icon name="bag" size={44} />} title={L('Belum ada pesanan', 'No orders yet')}>
            <p style={{ marginTop: 0 }}>{L('Buka ', 'Open ')}<b>{L('Automasi', 'Automations')}</b>{L(' di Instagram, Facebook, atau WhatsApp, edit automasi ', ' on Instagram, Facebook, or WhatsApp, edit the ')}<b>{L('Balasan AI', 'AI replies')}</b>{L(' untuk DM, lalu nyalakan', ' automation for DMs, then turn on')}
              <b>{L(' AI boleh mencatat pesanan', ' AI may take orders')}</b>{L('. Saat pelanggan bilang "jadi", AI mencatat pesanan dan sistem mengirim total serta cara bayar dari tab Pembayaran.', '. When a customer agrees to buy, AI records the order and the system sends the total and the payment methods from the Payments tab.')}</p>
          </Empty>
        ) : !shown.length ? (
          <div className="card muted small">{L('Tidak ada pesanan di daftar ini.', 'No orders in this list.')}</div>
        ) : shown.map((o) => {
          const st = STATUS[o.status] || { label: o.status, color: '' }
          const openStatus = o.status === 'menunggu_bayar' || o.status === 'menunggu_verifikasi'
          return (
            <section key={o.order_id} className="card order-card">
              <div className="order-head">
                <div>
                  <div className="order-id">#{o.order_id}</div>
                  <div className="small muted">{o.contact_name || L('Pelanggan', 'Customer')} · {CHANNEL[o.channel]}{o.account_name ? ' ' + o.account_name : ''} · {timeAgo(o.created_at)}</div>
                </div>
                <span className={'badge ' + st.color}>{st.label}</span>
              </div>
              <div className="order-body">
                <div className="order-items">
                  {o.items.map((it) => (
                    <div key={it.product_id} className="row small" style={{ flexWrap: 'nowrap' }}>
                      <span className="wrap">{it.name} <span className="muted">× {it.qty}</span></span>
                      <span className="spacer" /><span>{rp(it.price * it.qty)}</span>
                    </div>
                  ))}
                  {o.unique_code > 0 && <div className="row small muted"><span>{L('Kode unik', 'Unique code')}</span><span className="spacer" /><span>{rp(o.unique_code)}</span></div>}
                  <div className="row order-total"><span>Total</span><span className="spacer" /><b>{rp(o.total)}</b></div>
                  <div className="small muted">
                    {o.status === 'lunas' ? L('Dikonfirmasi ', 'Confirmed ') + when(o.paid_at)
                      : o.status === 'menunggu_bayar' ? L('Batas bayar ', 'Pay by ') + when(o.expires_at)
                      : o.status === 'kedaluwarsa' ? L('Lewat batas bayar ', 'Payment was due ') + when(o.expires_at) + L('. Bukti telat masih diterima sampai 3 hari.', '. Late proof is accepted for 3 more days.')
                      : o.proof_at ? L('Bukti dikirim ', 'Proof sent ') + when(o.proof_at) : ''}
                  </div>
                  {o.note && <div className="small">{L('Catatan: ', 'Note: ')}{o.note}</div>}
                </div>
                {o.proof_url ? (
                  <a className="order-proof" href={o.proof_url} target="_blank" rel="noreferrer" title={L('Buka bukti transfer', 'Open the transfer proof')}>
                    <img src={o.proof_url} alt={L('Bukti bayar #', 'Payment proof #') + o.order_id} />
                    {o.proof_duplicate && <span className="badge red">{L('Gambar sama dengan pesanan lain', 'Same image as another order')}</span>}
                  </a>
                ) : o.status === 'menunggu_bayar' ? (
                  <div className="order-proof empty small muted">{L('Belum ada bukti', 'No proof yet')}</div>
                ) : null}
              </div>
              {(openStatus || o.status === 'kedaluwarsa') && (
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn green sm" disabled={!!busy} onClick={() => open('confirm', o)}><Icon name="check" size={15} />{L(' Konfirmasi lunas', ' Confirm payment')}</button>
                  {o.status === 'menunggu_verifikasi' && <button className="btn sm" disabled={!!busy} onClick={() => open('reject', o)}>{L('Tolak bukti', 'Reject proof')}</button>}
                  {openStatus && <button className="btn ghost sm" disabled={!!busy} onClick={() => open('cancel', o)}>{L('Batalkan', 'Cancel')}</button>}
                </div>
              )}
            </section>
          )
        })}
      </div>
      {act && (
        <Confirm
          title={act.kind === 'confirm' ? L('Konfirmasi lunas #', 'Confirm payment #') + act.order.order_id + '?' : act.kind === 'reject' ? L('Tolak bukti bayar?', 'Reject the payment proof?') : L('Batalkan pesanan?', 'Cancel this order?')}
          tone={act.kind === 'confirm' ? 'primary' : 'danger'}
          confirmLabel={act.kind === 'confirm' ? L('Ya, lunas', 'Yes, it is paid') : act.kind === 'reject' ? L('Tolak bukti', 'Reject proof') : L('Batalkan pesanan', 'Cancel order')}
          onCancel={() => setAct(null)} onConfirm={() => run(act)}
          body={(
            <div className="stack" style={{ gap: 10 }}>
              {act.kind === 'confirm'
                ? <span>{L('Pastikan dana ', 'Make sure the ')}<b>{rp(act.order.total)}</b>{L(' sudah masuk ke rekening / QRIS kamu. Stok katalog dikurangi sesuai pesanan.', ' has arrived in your bank account / QRIS. Catalog stock is reduced to match the order.')}</span>
                : act.kind === 'reject'
                  ? <span>{L('Pesanan kembali ke "Belum bayar" dengan batas waktu baru, dan pelanggan diminta mengirim bukti yang benar.', 'The order goes back to "Unpaid" with a new deadline, and the customer is asked to send the correct proof.')}</span>
                  : <span>{L('Stok yang ditahan pesanan ini kembali tersedia.', 'Stock reserved by this order becomes available again.')}</span>}
              {act.kind !== 'confirm' && (
                <textarea className="input" rows={2} maxLength={300} placeholder={act.kind === 'reject' ? L('Alasan (mis. nominal kurang Rp123)', 'Reason (e.g. amount is Rp123 short)') : L('Alasan (opsional)', 'Reason (optional)')}
                  value={note} onChange={(e) => setNote(e.target.value)} />
              )}
              <label className="row small" style={{ gap: 8 }}>
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />{L(' Kabari pelanggan lewat chat', ' Tell the customer in the chat')}
              </label>
            </div>
          )}
        />
      )}
    </>
  )
}
