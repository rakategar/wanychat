import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, type WhatsAppNumber } from '../api'
import { Confirm, Field, Loader, Spinner, useToast } from '../components/ui'
import { Icon } from '../components/Icon'

// Profil nomor WhatsApp Business yang dilihat pelanggan (WhatsApp Business Profile API). Selalu dibaca langsung dari Meta.
interface Profile { about: string; address: string; description: string; email: string; websites: string[]; vertical: string; photo_url: string }
interface Name { current: string; status: string; requested: string; requested_status: string; can_apply: boolean }
type Form = Omit<Profile, 'photo_url'>

// Sama dengan WA_VERTICALS di n8n/code/lib_wa.js
const VERTICALS: [string, string][] = [
  ['RETAIL', 'Belanja dan ritel'], ['APPAREL', 'Pakaian'], ['RESTAURANT', 'Restoran'], ['GROCERY', 'Makanan dan bahan makanan'], ['BEAUTY', 'Kecantikan, spa, dan salon'],
  ['PROF_SERVICES', 'Layanan profesional'], ['EDU', 'Pendidikan'], ['HEALTH', 'Medis dan kesehatan'], ['OTC_DRUGS', 'Obat bebas'], ['AUTO', 'Otomotif'], ['TRAVEL', 'Perjalanan dan transportasi'],
  ['HOTEL', 'Hotel dan penginapan'], ['EVENT_PLAN', 'Perencanaan acara'], ['ENTERTAIN', 'Hiburan'], ['FINANCE', 'Keuangan dan perbankan'], ['NONPROFIT', 'Nirlaba'], ['GOVT', 'Layanan publik'],
  ['ALCOHOL', 'Minuman beralkohol'], ['OTHER', 'Lainnya'],
]
const verticalLabel = (v: string) => VERTICALS.find(([k]) => k === v)?.[1] || ''

const NAME_STATUS: Record<string, [string, string]> = {
  APPROVED: ['green', 'Disetujui Meta'], AVAILABLE_WITHOUT_REVIEW: ['green', 'Disetujui Meta'], PENDING_REVIEW: ['yellow', 'Sedang ditinjau Meta'],
  DECLINED: ['orange', 'Ditolak Meta'], EXPIRED: ['orange', 'Persetujuan kedaluwarsa'],
}

const PHOTO = 640 // ukuran foto profil WhatsApp
const PHOTO_MIN = 192

// Foto apa pun yang bisa dibuka browser -> JPEG persegi 640 x 640 (dipotong tengah), dikirim sebagai data URL
async function squarePhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try { await img.decode() } catch { throw new Error('Foto tidak bisa dibuka. Pakai JPG atau PNG.') }
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    if (side < PHOTO_MIN) throw new Error(`Foto terlalu kecil. Sisi terpendek minimal ${PHOTO_MIN} piksel.`)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = PHOTO
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff' // PNG transparan -> latar putih
    ctx.fillRect(0, 0, PHOTO, PHOTO)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, PHOTO, PHOTO)
    return canvas.toDataURL('image/jpeg', 0.9)
  } finally {
    URL.revokeObjectURL(url)
  }
}

const toForm = (p: Profile): Form => ({ about: p.about, address: p.address, description: p.description, email: p.email, websites: [p.websites[0] || '', p.websites[1] || ''],
  vertical: ['UNDEFINED', 'NOT_A_BIZ'].includes(p.vertical) ? '' : p.vertical }) // dua nilai itu berarti kategori belum diatur
const sites = (f: Form) => f.websites.map((x) => x.trim()).filter(Boolean)
// Hanya field yang berubah yang dikirim, jadi isi lain di WhatsApp tidak tersentuh
function changes(form: Form, base: Form): Partial<Form> {
  const out: Partial<Form> = {}
  for (const k of ['about', 'address', 'description', 'email', 'vertical'] as const) if (form[k].trim() !== base[k].trim()) out[k] = form[k].trim()
  if (sites(form).join('\n') !== sites(base).join('\n')) out.websites = sites(form)
  return out
}

export default function WaProfile({ wa }: { wa: WhatsAppNumber }) {
  const toast = useToast()
  const [base, setBase] = useState<Form | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [photoUrl, setPhotoUrl] = useState('') // foto yang sekarang terpasang
  const [photo, setPhoto] = useState('') // foto baru, belum disimpan
  const [name, setName] = useState<Name | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  const id = wa.phone_number_id
  const load = useCallback(() => {
    setError('')
    api<{ profile: Profile; name: Name | null }>('wa.profile', { phone_number_id: id })
      .then((r) => { const f = toForm(r.profile); setBase(f); setForm(f); setPhotoUrl(r.profile.photo_url); setName(r.name) })
      .catch((e) => setError((e as Error).message))
  }, [id])
  useEffect(load, [load])

  const head = (
    <div className="page-head">
      <div>
        <h1>Profil WhatsApp</h1>
        <p>Yang dilihat pelanggan saat membuka info kontak {wa.display_phone || 'nomor ini'}.</p>
      </div>
    </div>
  )
  if (error) return <>{head}<div className="callout pink" role="alert">{error}</div><button className="btn" style={{ marginTop: 12 }} onClick={load}>Coba lagi</button></>
  if (!form || !base) return <>{head}<Loader /></>

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm({ ...form, [k]: v })
  const diff = changes(form, base)
  const dirty = !!photo || Object.keys(diff).length > 0
  const left = (k: 'about' | 'address' | 'description', max: number) => `${form[k].length}/${max}`

  const pick = async (f?: File) => {
    if (file.current) file.current.value = ''
    if (!f) return
    try { setPhoto(await squarePhoto(f)) } catch (e) { toast((e as Error).message, 'error') }
  }
  const save = async () => {
    if (diff.about === '') return toast('Bio tidak boleh kosong (aturan WhatsApp).', 'error')
    setBusy(true)
    try {
      const r = await api<{ profile: Profile | null; not_cleared?: string[] }>('wa.profile.save', { phone_number_id: id, ...diff, ...(photo ? { photo } : {}) })
      const kept = r.not_cleared || []
      setBase(form) // isian yang diketik selama menyimpan tetap ada dan dihitung sebagai perubahan baru
      // Field yang dikosongkan tapi ditahan Meta: tampilkan lagi isi sebenarnya
      if (kept.length && r.profile) { const real = toForm(r.profile); setBase(real); setForm(real) }
      if (photo) { setPhotoUrl(photo); setPhoto((x) => (x === photo ? '' : x)) }
      if (kept.length) toast(`Tersimpan, tapi WhatsApp tidak mengosongkan: ${kept.join(', ')}.`, 'error')
      else toast('Profil WhatsApp tersimpan')
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }

  return (
    <>
      {head}
      <div className="wap-layout">
        <div className="stack" style={{ gap: 20 }}>
          <form className="card stack" onSubmit={(e) => { e.preventDefault(); save() }}>
            <div className="row" style={{ gap: 16, flexWrap: 'nowrap' }}>
              <Photo src={photo || photoUrl} size={88} />
              <div className="stack" style={{ gap: 6, minWidth: 0 }}>
                <div className="row">
                  <button type="button" className="btn sm" disabled={busy} onClick={() => file.current?.click()}><Icon name="image" size={16} /> {photoUrl || photo ? 'Ganti foto' : 'Pilih foto'}</button>
                  {photo && <button type="button" className="btn sm" disabled={busy} onClick={() => setPhoto('')}>Batal</button>}
                </div>
                <span className="small muted">{photo ? 'Foto baru belum disimpan.' : `JPG atau PNG, minimal ${PHOTO_MIN} piksel. Dipotong persegi dari tengah.`}</span>
                <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Foto profil" onChange={(e) => pick(e.target.files?.[0])} />
              </div>
            </div>
            <Field label="Bio" hint={`Satu kalimat di bawah nama. ${left('about', 139)}`}>
              <input className="input" value={form.about} maxLength={139} onChange={(e) => set('about', e.target.value)} placeholder="Balas komentar dan DM otomatis" />
            </Field>
            <Field label="Deskripsi" hint={left('description', 512)}>
              <textarea className="input" rows={4} value={form.description} maxLength={512} onChange={(e) => set('description', e.target.value)} placeholder="Apa yang kamu jual dan untuk siapa" />
            </Field>
            <Field label="Kategori">
              <select className="input" value={form.vertical} onChange={(e) => set('vertical', e.target.value)}>
                <option value="">Pilih kategori</option>
                {base.vertical && !verticalLabel(base.vertical) && <option value={base.vertical}>{base.vertical}</option>}
                {VERTICALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Alamat" hint={left('address', 256)}>
              <input className="input" value={form.address} maxLength={256} onChange={(e) => set('address', e.target.value)} placeholder="Jl. Melati No. 8, Bandung" />
            </Field>
            <Field label="Email">
              <input className="input" type="email" value={form.email} maxLength={128} onChange={(e) => set('email', e.target.value)} placeholder="halo@tokokamu.com" />
            </Field>
            {[0, 1].map((i) => (
              <Field key={i} label={i ? 'Website kedua' : 'Website'}>
                <input className="input" inputMode="url" value={form.websites[i]} maxLength={256} onChange={(e) => set('websites', form.websites.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={i ? 'https://instagram.com/tokokamu' : 'https://tokokamu.com'} />
              </Field>
            ))}
            <div className="row">
              <button className="btn primary" disabled={busy || !dirty}>{busy ? <Spinner /> : 'Simpan profil'}</button>
              {dirty && !busy && <button type="button" className="btn" onClick={() => { setForm(base); setPhoto('') }}>Batalkan perubahan</button>}
            </div>
          </form>
          {name && <NameCard id={id} name={name} onChange={setName} />}
        </div>
        <Preview form={form} photo={photo || photoUrl} name={name?.current || wa.verified_name} phone={wa.display_phone} />
      </div>
    </>
  )
}

// URL foto dari Meta kedaluwarsa: bila gagal dimuat, tampilkan ikon
function Photo({ src, size }: { src: string; size: number }) {
  const [bad, setBad] = useState('')
  return src && bad !== src
    ? <img className="avatar" src={src} alt="Foto profil" style={{ width: size, height: size, flex: 'none' }} onError={() => setBad(src)} />
    : <span className="avatar wap-empty" style={{ width: size, height: size }}><Icon name="user" size={size * 0.45} /></span>
}

// Tiruan halaman info kontak di WhatsApp
function Preview({ form, photo, name, phone }: { form: Form; photo: string; name: string; phone: string }) {
  const rows: [Parameters<typeof Icon>[0]['name'], string][] = [['bag', verticalLabel(form.vertical)], ['target', form.address.trim()], ['mail', form.email.trim()], ...sites(form).map((x) => ['globe', x] as ['globe', string])]
  return (
    <aside className="wap-preview" aria-label="Pratinjau profil">
      <span className="small muted">Pratinjau di WhatsApp pelanggan</span>
      <div className="wap-phone">
        <div className="wap-block wap-top">
          <Photo src={photo} size={104} />
          <b>{name || phone}</b>
          {name && <span className="muted">{phone}</span>}
        </div>
        {(form.description.trim() || rows.some(([, v]) => v)) && (
          <div className="wap-block">
            {form.description.trim() && <p>{form.description.trim()}</p>}
            {rows.filter(([, v]) => v).map(([icon, v], i) => <div key={i} className="wap-row"><Icon name={icon} size={16} /><span>{v}</span></div>)}
          </div>
        )}
        {form.about.trim() && <div className="wap-block"><span>{form.about.trim()}</span></div>}
      </div>
    </aside>
  )
}

// Nama tampilan ditinjau Meta: ajukan -> tunggu disetujui -> pasang (nomor didaftarkan ulang)
function NameCard({ id, name, onChange }: { id: string; name: Name; onChange: (n: Name) => void }) {
  const toast = useToast()
  const [value, setValue] = useState('')
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pin, setPin] = useState<string | null>(null) // diisi hanya bila nomor sudah punya PIN dua langkah
  const next = value.replace(/\s+/g, ' ').trim()
  const status = NAME_STATUS[name.status] || ['yellow', 'Belum disetujui Meta']
  // Setelah disetujui, Meta bisa sudah mengganti nama yang berlaku sebelum nomornya didaftarkan ulang: pengajuannya tetap ditampilkan
  const requested = name.requested && (name.can_apply || name.requested !== name.current) ? name.requested : ''

  const submit = async () => {
    setAsk(false)
    setBusy(true)
    try {
      const r = await api<{ name: Name | null }>('wa.name.save', { phone_number_id: id, name: next })
      onChange(r.name || { ...name, requested: next, requested_status: 'PENDING_REVIEW', can_apply: false })
      setValue('')
      toast('Nama baru diajukan ke Meta')
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const apply = async () => {
    setBusy(true)
    try {
      await api('wa.register', { phone_number_id: id, ...(pin ? { pin } : {}) })
      setPin(null)
      toast('Nama baru dipasang')
      onChange({ current: name.requested, status: 'APPROVED', requested: '', requested_status: '', can_apply: false })
    } catch (e) {
      if (e instanceof ApiError && e.data?.need_pin) setPin((x) => x ?? '')
      toast((e as Error).message, 'error')
    } finally { setBusy(false) }
  }

  return (
    <section className="card stack">
      <div>
        <h2 className="card-title">Nama tampilan</h2>
        <p className="card-sub" style={{ margin: 0 }}>Muncul di daftar chat pelanggan setelah disetujui Meta. Harus sesuai nama usahamu.</p>
      </div>
      <div className="row" style={{ gap: 8 }}><b>{name.current || 'Belum ada nama'}</b><span className={'badge ' + status[0]}>{status[1]}</span></div>
      {requested && (
        <div className={'callout ' + (name.requested_status === 'DECLINED' ? 'pink' : name.requested_status === 'APPROVED' ? 'green' : 'yellow')} role="status" style={{ margin: 0 }}>
          {name.requested_status === 'APPROVED' ? <>Nama <b>{requested}</b> sudah disetujui. {name.can_apply ? 'Pasang dalam 14 hari sejak disetujui supaya tampil ke pelanggan. Kalau sudah pernah kamu pasang, abaikan pesan ini.' : 'Nama ini dipasang lewat aplikasi WhatsApp Business.'}</>
            : name.requested_status === 'DECLINED' ? <>Nama <b>{requested}</b> ditolak Meta. Ajukan nama lain yang sesuai dengan nama usahamu.</>
            : <>Nama <b>{requested}</b> sedang ditinjau Meta. Nama lama tetap dipakai.</>}
        </div>
      )}
      {name.can_apply && (
        <>
          {pin !== null && (
            <Field label="PIN verifikasi dua langkah nomor ini" hint="6 angka yang dulu dibuat untuk nomor ini.">
              <input className="input" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="6 angka" />
            </Field>
          )}
          <div className="row"><button className="btn primary" disabled={busy || (pin !== null && pin.length !== 6)} onClick={apply}>{busy ? <Spinner /> : 'Pasang nama baru'}</button></div>
        </>
      )}
      <form className="stack" onSubmit={(e) => { e.preventDefault(); setAsk(true) }}>
        <Field label="Ajukan nama baru">
          <input className="input" value={value} maxLength={100} onChange={(e) => setValue(e.target.value)} placeholder="Nama usahamu" />
        </Field>
        <div className="row"><button className="btn" disabled={busy || next.length < 3 || next === name.current}>{busy && !name.can_apply ? <Spinner /> : 'Ajukan ke Meta'}</button></div>
      </form>
      {ask && (
        <Confirm title="Ajukan nama baru?" tone="primary" confirmLabel="Ajukan" onConfirm={submit} onCancel={() => setAsk(false)}
          body={<>Meta akan meninjau <b>{next}</b>. Nama sekarang tetap dipakai sampai disetujui. Nama hanya bisa diganti 10 kali dalam 30 hari.</>} />
      )}
    </section>
  )
}
