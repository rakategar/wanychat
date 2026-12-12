import { useCallback, useEffect, useRef, useState } from 'react'
import { api, emptyPay, emptyProduct, type PayKind, type PayMethod, type Product } from '../api'
import { Confirm, Empty, Field, Loader, Segmented, Spinner, Switch, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { postApi, toJpeg, uploadPut } from '../posting'
import { fmt } from '../plans'

// Katalog produk + metode pembayaran penjual. Satu katalog per akun Wanychat, dipakai AI di semua kanal
// (komentar & DM Instagram, Facebook, TikTok) untuk menjawab "stok ada?", "harganya?", "transfer ke mana?".
const rp = (n: number) => 'Rp' + fmt(Math.round(n || 0))
const MAX_IMG = 2 * 1024 * 1024

// Foto -> JPEG -> URL unggah bertanda tangan (/post-api media.start) -> bucket -> media.finish (server memeriksa isinya)
async function uploadImage(file: File): Promise<{ media_id: string; preview: string }> {
  const j = await toJpeg(file, { fitInstagram: false, maxBytes: MAX_IMG })
  if (j.blob.size > MAX_IMG) throw new Error('Foto terlalu besar setelah dikompres (maks 2 MB).')
  const start = await postApi<{ media_id: string; upload_url: string }>('media.start', { mime: 'image/jpeg', size: j.blob.size, width: j.width, height: j.height, name: file.name })
  await uploadPut(start.upload_url, j.blob, 'image/jpeg', () => {})
  await postApi('media.finish', { media_id: start.media_id })
  return { media_id: start.media_id, preview: URL.createObjectURL(j.blob) }
}

function ImagePick({ url, onPick, busy, label }: { url: string; onPick: (f: File) => void; busy: boolean; label: string }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="row" style={{ gap: 12, flexWrap: 'nowrap' }}>
      <button type="button" className="cat-img" onClick={() => ref.current?.click()} aria-label={label} disabled={busy}>
        {busy ? <Spinner /> : url ? <img src={url} alt="" /> : <Icon name="image" size={22} />}
      </button>
      <div className="small muted">
        <button type="button" className="btn sm" onClick={() => ref.current?.click()} disabled={busy}>{url ? 'Ganti foto' : label}</button>
        <div style={{ marginTop: 4 }}>JPEG/PNG, otomatis dikompres.</div>
      </div>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f) }} />
    </div>
  )
}

export default function CatalogPage({ tab, go }: { tab: 'catalog' | 'payments'; go: (p: 'catalog' | 'payments') => void }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{tab === 'catalog' ? 'Katalog' : 'Pembayaran'}</h1>
          <p>{tab === 'catalog'
            ? 'Produk dan stok yang dipakai AI untuk menjawab pertanyaan pelanggan di Instagram, Facebook, TikTok, dan WhatsApp.'
            : 'Rekening bank, e-wallet, dan QRIS yang dibagikan AI saat pelanggan bertanya cara bayar.'}</p>
        </div>
        <Segmented<'catalog' | 'payments'> value={tab} onChange={go} options={[{ value: 'catalog', label: 'Produk' }, { value: 'payments', label: 'Pembayaran' }]} />
      </div>
      {tab === 'catalog' ? <Products /> : <Payments />}
    </>
  )
}

// ---------------------------------------------------------------- Produk
function Products() {
  const toast = useToast()
  const [list, setList] = useState<Product[] | null>(null)
  const [limit, setLimit] = useState(0)
  const [planName, setPlanName] = useState('')
  const [edit, setEdit] = useState<Product | null>(null)
  const [del, setDel] = useState<Product | null>(null)
  const [q, setQ] = useState('')
  const [busyId, setBusyId] = useState(0)
  const load = useCallback(() => api<{ products: Product[]; limit: number; plan: string }>('products.list')
    .then((r) => { setList(r.products); setLimit(r.limit); setPlanName(r.plan) })
    .catch((e) => { setList([]); toast(e.message, 'error') }), [toast])
  useEffect(() => { load() }, [load])

  const stock = async (p: Product, body: { delta?: number; set?: number }) => {
    setBusyId(p.id)
    try {
      await api('products.stock', { id: p.id, ...body })
      const next = body.set !== undefined ? body.set : p.stock + (body.delta || 0)
      setList((l) => l && l.map((x) => (x.id === p.id ? { ...x, stock: next } : x)))
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusyId(0) }
  }
  const remove = async (p: Product) => {
    setDel(null)
    try { await api('products.delete', { id: p.id }); toast(`"${p.name}" dihapus`); load() } catch (e) { toast((e as Error).message, 'error') }
  }

  if (!list) return <Loader />
  if (edit) return <ProductForm initial={edit} onCancel={() => setEdit(null)} onSaved={() => { setEdit(null); load() }} />
  const full = limit > 0 && list.length >= limit
  const shown = q.trim() ? list.filter((p) => (p.name + ' ' + p.sku + ' ' + p.aliases).toLowerCase().includes(q.trim().toLowerCase())) : list
  const out = list.filter((p) => p.active && p.stock <= 0).length
  const low = list.filter((p) => p.active && p.stock > 0 && p.low_stock > 0 && p.stock <= p.low_stock).length

  return (
    <div className="stack">
      <div className="row" style={{ gap: 10 }}>
        <button className="btn primary" disabled={full} onClick={() => setEdit(emptyProduct())}><Icon name="plus" size={16} /> Tambah produk</button>
        {list.length > 5 && <input className="input" style={{ maxWidth: 260 }} placeholder="Cari produk / SKU…" value={q} onChange={(e) => setQ(e.target.value)} />}
        <span className="spacer" />
        <span className="small muted">{list.length}{limit > 0 ? ' / ' + limit : ''} produk{planName ? ' · paket ' + planName : ''}</span>
      </div>
      {full && <div className="callout yellow small">Batas produk paket {planName} sudah tercapai. <a href="#/billing">Upgrade paket</a> untuk menambah produk.</div>}
      {(out > 0 || low > 0) && (
        <div className="row small" style={{ gap: 8 }}>
          {out > 0 && <span className="badge red">{out} produk habis</span>}
          {low > 0 && <span className="badge orange">{low} stok menipis</span>}
        </div>
      )}
      {!list.length ? (
        <Empty icon={<Icon name="box" size={44} />} title="Katalog masih kosong"
          action={<button className="btn primary" onClick={() => setEdit(emptyProduct())}><Icon name="plus" size={16} /> Tambah produk pertama</button>}>
          <p style={{ marginTop: 0 }}>Isi produk, harga, dan stok. Saat pelanggan bertanya "ready kak?", AI menjawab dari data ini, bukan menebak.
            Nyalakan <b>Balasan AI</b> di automasi komentar atau DM supaya AI ikut menjawab.</p>
        </Empty>
      ) : (
        <section className="card" style={{ padding: 0 }}>
          <div className="table-wrap">
            <table className="table cat-table">
              <thead><tr><th>Produk</th><th>Harga</th><th>Stok</th><th aria-label="Aksi" /></tr></thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} className={p.active ? '' : 'muted'}>
                    <td className="wrap">
                      <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                        <span className="cat-thumb">{p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <Icon name="box" size={18} />}</span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{p.name}</div>
                          <div className="small muted">{[p.code || p.sku, p.active ? '' : 'nonaktif'].filter(Boolean).join(' · ') || ' '}</div>
                        </div>
                      </div>
                    </td>
                    <td>{rp(p.price)}{p.unit ? <span className="small muted">/{p.unit}</span> : null}</td>
                    <td>
                      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <button className="btn sm ghost" aria-label={'Kurangi stok ' + p.name} disabled={busyId === p.id || p.stock <= 0} onClick={() => stock(p, { delta: -1 })}>−</button>
                        <StockInput value={p.stock} busy={busyId === p.id} onSet={(n) => stock(p, { set: n })} />
                        <button className="btn sm ghost" aria-label={'Tambah stok ' + p.name} disabled={busyId === p.id} onClick={() => stock(p, { delta: 1 })}>+</button>
                        {p.stock <= 0 ? <span className="badge red">Habis</span> : p.low_stock > 0 && p.stock <= p.low_stock ? <span className="badge orange">Menipis</span> : null}
                      </div>
                      {!!p.reserved && <a className="small muted" href="#/orders" title="Stok ditahan pesanan yang belum lunas; berkurang saat kamu konfirmasi lunas">{p.reserved} dipesan, belum lunas</a>}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="btn sm ghost" onClick={() => setEdit(p)} aria-label={'Ubah ' + p.name}><Icon name="edit" size={15} /></button>
                      <button className="btn sm ghost" onClick={() => setDel(p)} aria-label={'Hapus ' + p.name}><Icon name="trash" size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {del && <Confirm title="Hapus produk?" body={<>"{del.name}" dihapus dari katalog dan tidak lagi dipakai AI.</>} confirmLabel="Hapus" tone="danger"
        onConfirm={() => remove(del)} onCancel={() => setDel(null)} />}
    </div>
  )
}

// Stok bisa diketik langsung; disimpan saat Enter / keluar dari kolom
function StockInput({ value, busy, onSet }: { value: number; busy: boolean; onSet: (n: number) => void }) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  const commit = () => {
    const n = Number(v)
    if (v.trim() === '' || !Number.isInteger(n) || n < 0) { setV(String(value)); return }
    if (n !== value) onSet(n)
  }
  return <input className="input cat-stock" inputMode="numeric" value={v} disabled={busy} aria-label="Stok"
    onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ''))} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
}

function ProductForm({ initial, onCancel, onSaved }: { initial: Product; onCancel: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [p, setP] = useState<Product>(initial)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const set = <K extends keyof Product>(k: K, v: Product[K]) => setP((x) => ({ ...x, [k]: v }))
  const pick = async (f: File) => {
    setBusy('img'); setError('')
    try { const r = await uploadImage(f); setP((x) => ({ ...x, image: r.media_id, image_url: r.preview })) } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const save = async () => {
    setError('')
    if (!p.name.trim()) return setError('Nama produk wajib diisi.')
    if (!(p.price >= 0)) return setError('Harga tidak valid.')
    if (!Number.isInteger(p.stock) || p.stock < 0) return setError('Stok harus bilangan bulat 0 atau lebih.')
    setBusy('save')
    try { await api('products.save', { product: p }); toast(`"${p.name}" tersimpan`); onSaved() } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  return (
    <section className="card stack" style={{ maxWidth: 720 }}>
      <div className="row">
        <button className="btn sm ghost" onClick={onCancel} style={{ marginLeft: -10 }}><Icon name="back" size={15} /> Kembali</button>
        <span className="spacer" />
        <Switch checked={p.active} onChange={(v) => set('active', v)} label={p.active ? 'Dijual' : 'Disembunyikan dari AI'} />
      </div>
      <h2 style={{ margin: 0 }}>{initial.id ? 'Ubah produk' : 'Produk baru'}</h2>
      {error && <div className="callout pink" role="alert">{error}</div>}
      <ImagePick url={p.image_url} onPick={pick} busy={busy === 'img'} label="Unggah foto" />
      <div className="grid two" style={{ gap: 14 }}>
        <Field label="Nama produk" htmlFor="pn"><input id="pn" className="input" maxLength={120} value={p.name} onChange={(e) => set('name', e.target.value)} placeholder="Kaos Polos Hitam" /></Field>
        <Field label="SKU / kode (opsional)" htmlFor="ps"><input id="ps" className="input" maxLength={40} value={p.sku} onChange={(e) => set('sku', e.target.value)} placeholder="KP-HTM" /></Field>
        <Field label="Harga (Rp)" htmlFor="pp"><input id="pp" className="input" inputMode="numeric" value={p.price ? String(p.price) : ''} onChange={(e) => set('price', Number(e.target.value.replace(/[^\d]/g, '')) || 0)} placeholder="65000" /></Field>
        <Field label="Satuan" htmlFor="pu"><input id="pu" className="input" maxLength={20} value={p.unit} onChange={(e) => set('unit', e.target.value)} placeholder="pcs, kg, porsi…" /></Field>
        <Field label="Stok" htmlFor="pst"><input id="pst" className="input" inputMode="numeric" value={String(p.stock)} onChange={(e) => set('stock', Number(e.target.value.replace(/[^\d]/g, '')) || 0)} /></Field>
        <Field label="Tandai menipis jika stok ≤" hint="0 = tidak ditandai." htmlFor="pl"><input id="pl" className="input" inputMode="numeric" value={String(p.low_stock)} onChange={(e) => set('low_stock', Number(e.target.value.replace(/[^\d]/g, '')) || 0)} /></Field>
      </div>
      <Field label="Nama lain / kata kunci" hint="Dipisah koma. Membantu AI mengenali produk, mis. kaos hitam, tshirt hitam, baju hitam.">
        <input className="input" maxLength={300} value={p.aliases} onChange={(e) => set('aliases', e.target.value)} />
      </Field>
      <Field label="Deskripsi singkat" hint="Ukuran, varian, bahan, garansi. Maks 600 karakter.">
        <textarea className="input" rows={3} maxLength={600} value={p.description} onChange={(e) => set('description', e.target.value)} />
      </Field>
      <div className="row">
        <span className="spacer" />
        <button className="btn" onClick={onCancel}>Batal</button>
        <button className="btn primary" onClick={save} disabled={!!busy}>{busy === 'save' ? <Spinner /> : 'Simpan'}</button>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- Metode pembayaran
const KIND_LABEL: Record<PayKind, string> = { bank: 'Transfer bank', ewallet: 'E-wallet', qris: 'QRIS' }

function Payments() {
  const toast = useToast()
  const [list, setList] = useState<PayMethod[] | null>(null)
  const [edit, setEdit] = useState<PayMethod | null>(null)
  const [del, setDel] = useState<PayMethod | null>(null)
  const load = useCallback(() => api<{ methods: PayMethod[] }>('pay.list').then((r) => setList(r.methods))
    .catch((e) => { setList([]); toast(e.message, 'error') }), [toast])
  useEffect(() => { load() }, [load])
  const remove = async (m: PayMethod) => {
    setDel(null)
    try { await api('pay.delete', { id: m.id }); toast('Metode pembayaran dihapus'); load() } catch (e) { toast((e as Error).message, 'error') }
  }
  if (!list) return <Loader />
  if (edit) return <PayForm initial={edit} onCancel={() => setEdit(null)} onSaved={() => { setEdit(null); load() }} />
  return (
    <div className="stack">
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" onClick={() => setEdit(emptyPay('bank'))}><Icon name="plus" size={16} /> Rekening bank</button>
        <button className="btn" onClick={() => setEdit(emptyPay('ewallet'))}><Icon name="plus" size={16} /> E-wallet</button>
        <button className="btn" onClick={() => setEdit(emptyPay('qris'))}><Icon name="plus" size={16} /> QRIS</button>
      </div>
      <div className="callout yellow small">
        AI hanya menyebut metode di bawah saat pelanggan bertanya cara bayar, dan <b>tidak pernah menyatakan pembayaran sudah diterima</b>.
        Selalu cek mutasi rekening / aplikasi e-wallet sebelum mengirim barang.
      </div>
      {!list.length ? (
        <Empty icon={<Icon name="wallet" size={44} />} title="Belum ada metode pembayaran">
          <p style={{ marginTop: 0 }}>Tambahkan rekening bank, nomor e-wallet, atau gambar QRIS toko.</p>
        </Empty>
      ) : (
        <div className="grid two">
          {list.map((m) => (
            <section key={m.id} className="card stack" style={{ gap: 8, opacity: m.active ? 1 : 0.6 }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="badge">{KIND_LABEL[m.kind]}</span>
                {!m.active && <span className="badge orange">Nonaktif</span>}
                <span className="spacer" />
                <button className="btn sm ghost" onClick={() => setEdit(m)} aria-label={'Ubah ' + m.label}><Icon name="edit" size={15} /></button>
                <button className="btn sm ghost" onClick={() => setDel(m)} aria-label={'Hapus ' + m.label}><Icon name="trash" size={15} /></button>
              </div>
              <div style={{ fontWeight: 600, fontSize: 17 }}>{m.label}</div>
              {m.kind === 'qris'
                ? (m.image_url ? <img className="cat-qris" src={m.image_url} alt={'QRIS ' + m.label} /> : <span className="small muted">Gambar QRIS</span>)
                : <div><div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 16 }}>{m.account_no}</div><div className="small muted">a.n. {m.account_name}</div></div>}
              {m.note && <div className="small muted">{m.note}</div>}
            </section>
          ))}
        </div>
      )}
      {del && <Confirm title="Hapus metode pembayaran?" body={<>"{del.label}" tidak lagi dibagikan AI ke pelanggan.</>} confirmLabel="Hapus" tone="danger"
        onConfirm={() => remove(del)} onCancel={() => setDel(null)} />}
    </div>
  )
}

const BANKS = ['BCA', 'BRI', 'BNI', 'Mandiri', 'BSI', 'CIMB Niaga', 'Permata', 'Danamon', 'BTN', 'Jago', 'SeaBank', 'blu by BCA']
const WALLETS = ['DANA', 'OVO', 'GoPay', 'ShopeePay', 'LinkAja']

function PayForm({ initial, onCancel, onSaved }: { initial: PayMethod; onCancel: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [m, setM] = useState<PayMethod>(initial)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const set = <K extends keyof PayMethod>(k: K, v: PayMethod[K]) => setM((x) => ({ ...x, [k]: v }))
  const pick = async (f: File) => {
    setBusy('img'); setError('')
    try { const r = await uploadImage(f); setM((x) => ({ ...x, image: r.media_id, image_url: r.preview })) } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  // Pemeriksaan ringan di browser; server memeriksa ulang (format rekening, nomor HP, gambar milik akun)
  const save = async () => {
    setError('')
    if (!m.label.trim()) return setError('Nama ' + (m.kind === 'bank' ? 'bank' : m.kind === 'ewallet' ? 'e-wallet' : 'QRIS') + ' wajib diisi.')
    const no = m.account_no.replace(/[\s.-]/g, '')
    if (m.kind === 'bank' && !/^\d{6,20}$/.test(no)) return setError('Nomor rekening harus 6–20 digit angka.')
    if (m.kind === 'ewallet' && !/^(\+?62|0)8\d{7,12}$/.test(no)) return setError('Nomor e-wallet harus nomor HP Indonesia (08… atau 628…).')
    if (m.kind !== 'qris' && !m.account_name.trim()) return setError('Nama pemilik wajib diisi.')
    if (m.kind === 'qris' && !m.image) return setError('Unggah gambar QRIS.')
    setBusy('save')
    try { await api('pay.save', { method: m }); toast('Metode pembayaran tersimpan'); onSaved() } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const suggestions = m.kind === 'bank' ? BANKS : m.kind === 'ewallet' ? WALLETS : []
  return (
    <section className="card stack" style={{ maxWidth: 560 }}>
      <div className="row">
        <button className="btn sm ghost" onClick={onCancel} style={{ marginLeft: -10 }}><Icon name="back" size={15} /> Kembali</button>
        <span className="spacer" />
        <Switch checked={m.active} onChange={(v) => set('active', v)} label={m.active ? 'Aktif' : 'Nonaktif'} />
      </div>
      <h2 style={{ margin: 0 }}>{initial.id ? 'Ubah' : 'Tambah'} {KIND_LABEL[m.kind].toLowerCase()}</h2>
      {!initial.id && (
        <Segmented<PayKind> value={m.kind} onChange={(k) => setM((x) => ({ ...emptyPay(k), active: x.active }))}
          options={[{ value: 'bank', label: 'Bank' }, { value: 'ewallet', label: 'E-wallet' }, { value: 'qris', label: 'QRIS' }]} />
      )}
      {error && <div className="callout pink" role="alert">{error}</div>}
      <Field label={m.kind === 'bank' ? 'Nama bank' : m.kind === 'ewallet' ? 'Nama e-wallet' : 'Nama QRIS'} htmlFor="pl">
        <input id="pl" className="input" maxLength={40} list="pay-labels" value={m.label} onChange={(e) => set('label', e.target.value)}
          placeholder={m.kind === 'bank' ? 'BCA' : m.kind === 'ewallet' ? 'DANA' : 'QRIS Toko Maju'} />
        {suggestions.length > 0 && <datalist id="pay-labels">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
      </Field>
      {m.kind === 'qris' ? (
        <Field label="Gambar QRIS" hint="Unggah QRIS statis dari aplikasi bank / penyedia QRIS. Pastikan kode terbaca jelas.">
          <ImagePick url={m.image_url} onPick={pick} busy={busy === 'img'} label="Unggah QRIS" />
        </Field>
      ) : (
        <>
          <Field label={m.kind === 'bank' ? 'Nomor rekening' : 'Nomor HP e-wallet'} htmlFor="pa">
            <input id="pa" className="input" inputMode="numeric" maxLength={30} value={m.account_no} onChange={(e) => set('account_no', e.target.value)}
              placeholder={m.kind === 'bank' ? '1234567890' : '081234567890'} />
          </Field>
          <Field label="Atas nama" htmlFor="ph"><input id="ph" className="input" maxLength={80} value={m.account_name} onChange={(e) => set('account_name', e.target.value)} /></Field>
        </>
      )}
      <Field label="Catatan (opsional)" hint="mis. Kirim bukti transfer ke chat ini ya." htmlFor="pnote">
        <input id="pnote" className="input" maxLength={160} value={m.note} onChange={(e) => set('note', e.target.value)} />
      </Field>
      <div className="row">
        <span className="spacer" />
        <button className="btn" onClick={onCancel}>Batal</button>
        <button className="btn primary" onClick={save} disabled={!!busy}>{busy === 'save' ? <Spinner /> : 'Simpan'}</button>
      </div>
    </section>
  )
}
