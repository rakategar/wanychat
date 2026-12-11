import { useCallback, useEffect, useState } from 'react'
import { api, type Order, type OrderAction, type OrderStatus } from '../api'
import { Confirm, Empty, Loader, Segmented, timeAgo, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { fmt } from '../plans'

// Pesanan yang dicatat AI dari DM Instagram, Messenger, dan WhatsApp. Bot tidak pernah menyatakan lunas:
// penjual mengecek bukti transfer (nominal = total termasuk kode unik) lalu mengonfirmasi di sini. Stok katalog baru berkurang saat lunas.
const rp = (n: number) => 'Rp' + fmt(Math.round(n || 0))
type Filter = 'check' | 'unpaid' | 'paid' | 'all'
const STATUS: Record<OrderStatus, { label: string; color: string }> = {
  menunggu_verifikasi: { label: 'Perlu dicek', color: 'blue' },
  menunggu_bayar: { label: 'Belum bayar', color: 'yellow' },
  lunas: { label: 'Lunas', color: 'green' },
  batal: { label: 'Dibatalkan', color: '' },
  kedaluwarsa: { label: 'Kedaluwarsa', color: '' },
}
const CHANNEL: Record<Order['channel'], string> = { instagram: 'Instagram', facebook: 'Messenger', whatsapp: 'WhatsApp' }
const when = (iso: string) => (iso ? new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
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
      toast(a.kind === 'confirm' ? 'Pesanan #' + a.order.order_id + ' lunas. Stok katalog sudah dikurangi.' : a.kind === 'reject' ? 'Bukti ditolak, pelanggan diminta kirim ulang.' : 'Pesanan dibatalkan.')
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
      <div className="page-head">
        <div>
          <h1>Pesanan</h1>
          <p>Dicatat AI dari DM Instagram, Messenger, dan WhatsApp. Cek bukti transfer (nominal harus sama dengan total, termasuk kode unik), lalu konfirmasi.</p>
        </div>
        <button className="btn" onClick={() => { setList(null); load() }}><Icon name="refresh" size={16} /> Muat ulang</button>
      </div>
      <div className="stack">
        {!storage && <div className="callout yellow small">Penyimpanan bukti bayar belum disetel admin Wanychat, jadi foto bukti dari pelanggan belum bisa disimpan. Pesanan tetap tercatat.</div>}
        <Segmented<Filter> value={filter} onChange={setFilter} options={[
          { value: 'check', label: 'Perlu dicek' + (count('menunggu_verifikasi') ? ' (' + count('menunggu_verifikasi') + ')' : '') },
          { value: 'unpaid', label: 'Belum bayar' + (count('menunggu_bayar') ? ' (' + count('menunggu_bayar') + ')' : '') },
          { value: 'paid', label: 'Lunas' },
          { value: 'all', label: 'Semua' },
        ]} />
        {!list.length ? (
          <Empty icon={<Icon name="bag" size={44} />} title="Belum ada pesanan">
            <p style={{ marginTop: 0 }}>Buka <b>Automasi</b> di Instagram, Facebook, atau WhatsApp, edit automasi <b>Balasan AI</b> untuk DM, lalu nyalakan
              <b> AI boleh mencatat pesanan</b>. Saat pelanggan bilang "jadi", AI mencatat pesanan dan sistem mengirim total serta cara bayar dari menu Pembayaran.</p>
          </Empty>
        ) : !shown.length ? (
          <div className="card muted small">Tidak ada pesanan di daftar ini.</div>
        ) : shown.map((o) => {
          const st = STATUS[o.status] || { label: o.status, color: '' }
          const openStatus = o.status === 'menunggu_bayar' || o.status === 'menunggu_verifikasi'
          return (
            <section key={o.order_id} className="card order-card">
              <div className="order-head">
                <div>
                  <div className="order-id">#{o.order_id}</div>
                  <div className="small muted">{o.contact_name || 'Pelanggan'} · {CHANNEL[o.channel]}{o.account_name ? ' ' + o.account_name : ''} · {timeAgo(o.created_at)}</div>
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
                  {o.unique_code > 0 && <div className="row small muted"><span>Kode unik</span><span className="spacer" /><span>{rp(o.unique_code)}</span></div>}
                  <div className="row order-total"><span>Total</span><span className="spacer" /><b>{rp(o.total)}</b></div>
                  <div className="small muted">
                    {o.status === 'lunas' ? 'Dikonfirmasi ' + when(o.paid_at)
                      : o.status === 'menunggu_bayar' ? 'Batas bayar ' + when(o.expires_at)
                      : o.status === 'kedaluwarsa' ? 'Lewat batas bayar ' + when(o.expires_at) + '. Bukti telat masih diterima sampai 3 hari.'
                      : o.proof_at ? 'Bukti dikirim ' + when(o.proof_at) : ''}
                  </div>
                  {o.note && <div className="small">Catatan: {o.note}</div>}
                </div>
                {o.proof_url ? (
                  <a className="order-proof" href={o.proof_url} target="_blank" rel="noreferrer" title="Buka bukti transfer">
                    <img src={o.proof_url} alt={'Bukti bayar #' + o.order_id} />
                    {o.proof_duplicate && <span className="badge red">Gambar sama dengan pesanan lain</span>}
                  </a>
                ) : o.status === 'menunggu_bayar' ? (
                  <div className="order-proof empty small muted">Belum ada bukti</div>
                ) : null}
              </div>
              {(openStatus || o.status === 'kedaluwarsa') && (
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn green sm" disabled={!!busy} onClick={() => open('confirm', o)}><Icon name="check" size={15} /> Konfirmasi lunas</button>
                  {o.status === 'menunggu_verifikasi' && <button className="btn sm" disabled={!!busy} onClick={() => open('reject', o)}>Tolak bukti</button>}
                  {openStatus && <button className="btn ghost sm" disabled={!!busy} onClick={() => open('cancel', o)}>Batalkan</button>}
                </div>
              )}
            </section>
          )
        })}
      </div>
      {act && (
        <Confirm
          title={act.kind === 'confirm' ? 'Konfirmasi lunas #' + act.order.order_id + '?' : act.kind === 'reject' ? 'Tolak bukti bayar?' : 'Batalkan pesanan?'}
          tone={act.kind === 'confirm' ? 'primary' : 'danger'}
          confirmLabel={act.kind === 'confirm' ? 'Ya, lunas' : act.kind === 'reject' ? 'Tolak bukti' : 'Batalkan pesanan'}
          onCancel={() => setAct(null)} onConfirm={() => run(act)}
          body={(
            <div className="stack" style={{ gap: 10 }}>
              {act.kind === 'confirm'
                ? <span>Pastikan dana <b>{rp(act.order.total)}</b> sudah masuk ke rekening / QRIS kamu. Stok katalog dikurangi sesuai pesanan.</span>
                : act.kind === 'reject'
                  ? <span>Pesanan kembali ke "Belum bayar" dengan batas waktu baru, dan pelanggan diminta mengirim bukti yang benar.</span>
                  : <span>Stok yang ditahan pesanan ini kembali tersedia.</span>}
              {act.kind !== 'confirm' && (
                <textarea className="input" rows={2} maxLength={300} placeholder={act.kind === 'reject' ? 'Alasan (mis. nominal kurang Rp123)' : 'Alasan (opsional)'}
                  value={note} onChange={(e) => setNote(e.target.value)} />
              )}
              <label className="row small" style={{ gap: 8 }}>
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Kabari pelanggan lewat chat
              </label>
            </div>
          )}
        />
      )}
    </>
  )
}
