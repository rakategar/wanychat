import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type WhatsAppNumber } from '../api'
import { Field, Loader, Spinner, useToast } from '../components/ui'
import { ChannelLogo } from '../components/Connect'

// Profil bisnis WhatsApp: yang dilihat pelanggan saat membuka info nomor. Dibaca & disimpan langsung di WhatsApp (Meta).
interface Profile { about: string; address: string; description: string; email: string; websites: string[]; vertical: string; photo_url: string }

const VERTICALS: [string, string][] = [
  ['APPAREL', 'Pakaian & aksesori'], ['BEAUTY', 'Kecantikan, spa & salon'], ['RETAIL', 'Belanja & ritel'], ['GROCERY', 'Bahan makanan & sembako'],
  ['RESTAURANT', 'Restoran & makanan'], ['PROF_SERVICES', 'Jasa profesional'], ['EDU', 'Pendidikan'], ['HEALTH', 'Kesehatan & medis'],
  ['OTC_DRUGS', 'Obat bebas'], ['FINANCE', 'Keuangan & bank'], ['AUTO', 'Otomotif'], ['HOTEL', 'Hotel & penginapan'], ['TRAVEL', 'Perjalanan & transportasi'],
  ['EVENT_PLAN', 'Acara & event organizer'], ['ENTERTAIN', 'Hiburan'], ['NONPROFIT', 'Organisasi nirlaba'], ['GOVT', 'Layanan pemerintah'],
  ['ALCOHOL', 'Minuman beralkohol'], ['ONLINE_GAMBLING', 'Judi online'], ['PHYSICAL_GAMBLING', 'Judi fisik'], ['OTHER', 'Lainnya'],
]
const PHOTO_PX = 640
const count = (s: string) => [...s].length

// Foto dipotong persegi di tengah (WhatsApp menampilkannya bulat) dan dijadikan JPEG
async function squareJpeg(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try { await img.decode() } catch { throw new Error('Foto tidak bisa dibuka browser ini (mis. HEIC). Ubah ke JPEG atau PNG dulu.') }
    const s = Math.min(img.naturalWidth, img.naturalHeight)
    if (s < 192) throw new Error('Foto terlalu kecil. Pakai foto minimal 192 x 192 piksel.')
    const c = document.createElement('canvas')
    c.width = c.height = PHOTO_PX
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, PHOTO_PX, PHOTO_PX)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, PHOTO_PX, PHOTO_PX)
    return c.toDataURL('image/jpeg', 0.9)
  } finally { URL.revokeObjectURL(url) }
}

export default function WhatsAppProfilePage({ wa }: { wa: WhatsAppNumber }) {
  const toast = useToast()
  const [saved, setSaved] = useState<Profile | null>(null) // yang tersimpan di WhatsApp
  const [f, setF] = useState<Profile | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'save' | 'photo'>('')
  const file = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    setError('')
    api<{ profile: Profile }>('wa.profile').then((r) => { setSaved(r.profile); setF(r.profile) }).catch((e) => setError(e.message))
  }, [])
  useEffect(load, [load])

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setF((x) => x && { ...x, [k]: v })
  const site = (i: number, v: string) => set('websites', [0, 1].map((n) => (n === i ? v : f?.websites[n] || '')))

  // Hanya field yang berubah yang dikirim
  const changes: Partial<Profile> = {}
  if (f && saved) {
    for (const k of ['about', 'description', 'address', 'email', 'vertical'] as const) if (f[k].trim() !== saved[k]) changes[k] = f[k].trim()
    const sites = f.websites.map((x) => x.trim()).filter(Boolean)
    if (sites.join('\n') !== saved.websites.join('\n')) changes.websites = sites
  }
  const dirty = Object.keys(changes).length > 0

  const save = async () => {
    setBusy('save'); setError('')
    try {
      const r = await api<{ profile: Profile | null }>('wa.profile.save', { profile: changes })
      const next = r.profile || (f && saved ? { ...saved, ...changes } : null)
      setSaved(next); setF(next)
      toast('Profil WhatsApp tersimpan')
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const pick = async (x: File) => {
    setBusy('photo'); setError('')
    try {
      const photo = await squareJpeg(x)
      const r = await api<{ profile: Profile | null }>('wa.profile.photo', { photo })
      // Isian yang belum disimpan tidak ikut tertimpa
      const photo_url = r.profile?.photo_url || photo
      setSaved((s) => s && { ...s, photo_url }); set('photo_url', photo_url)
      toast('Foto profil WhatsApp diganti')
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }

  const name = wa.verified_name || wa.display_phone
  const photo = (size: number) => (
    <span className="avatar wa-avatar" style={{ width: size, height: size }}>
      {f?.photo_url ? <img src={f.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} /> : <ChannelLogo type="whatsapp" size={size / 2} />}
    </span>
  )
  const category = VERTICALS.find(([v]) => v === f?.vertical)?.[1]

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Profil WhatsApp</h1>
          <p>Yang dilihat pelanggan saat membuka info nomor {wa.display_phone || 'tokomu'} di WhatsApp.</p>
        </div>
      </div>
      {error && <div className="callout pink" role="alert">{error}{!f && <> <button className="btn sm" onClick={load}>Coba lagi</button></>}</div>}
      {!f ? !error && <Loader /> : (
        <div className="grid two" style={{ alignItems: 'start' }}>
          <section className="card stack">
            <div className="row" style={{ gap: 14, flexWrap: 'nowrap' }}>
              {photo(72)}
              <div>
                <button type="button" className="btn sm" disabled={!!busy} onClick={() => file.current?.click()}>{busy === 'photo' ? <Spinner /> : f.photo_url ? 'Ganti foto' : 'Unggah foto'}</button>
                <p className="hint" style={{ margin: '6px 0 0' }}>Dipotong persegi di tengah. Foto langsung diganti di WhatsApp.</p>
              </div>
              <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) pick(x) }} />
            </div>
            <Field label="Tentang" hint={`Teks singkat di bawah nama. ${count(f.about)}/139 karakter.`}>
              <input className="input" maxLength={139} value={f.about} onChange={(e) => set('about', e.target.value)} placeholder="Buka setiap hari 09.00-21.00" />
            </Field>
            <Field label="Kategori bisnis">
              <select className="input" value={f.vertical} onChange={(e) => set('vertical', e.target.value)}>
                {!category && <option value={f.vertical}>Belum dipilih</option>}
                {VERTICALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Deskripsi" hint={`${count(f.description)}/512 karakter.`}>
              <textarea className="input" rows={4} maxLength={512} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="Apa yang kamu jual dan kenapa pelanggan memilihmu." />
            </Field>
            <Field label="Alamat" hint={`${count(f.address)}/256 karakter.`}>
              <textarea className="input" rows={2} maxLength={256} value={f.address} onChange={(e) => set('address', e.target.value)} />
            </Field>
            <Field label="Email">
              <input className="input" type="email" maxLength={128} value={f.email} onChange={(e) => set('email', e.target.value)} placeholder="halo@tokokamu.com" />
            </Field>
            {[0, 1].map((i) => (
              <Field key={i} label={i ? 'Situs web kedua (opsional)' : 'Situs web'}>
                <input className="input" type="url" maxLength={256} value={f.websites[i] || ''} onChange={(e) => site(i, e.target.value)} placeholder="https://tokokamu.com" />
              </Field>
            ))}
            <div className="row">
              <button className="btn primary" disabled={!dirty || !!busy} onClick={save}>{busy === 'save' ? <Spinner /> : 'Simpan'}</button>
              {dirty && <button className="btn" disabled={!!busy} onClick={() => { setF(saved); setError('') }}>Batalkan</button>}
            </div>
          </section>
          <section className="card stack">
            <h2 className="card-title" style={{ margin: 0 }}>Pratinjau</h2>
            <div className="stack" style={{ alignItems: 'center', textAlign: 'center', gap: 6 }}>
              {photo(112)}
              <b style={{ fontSize: 20 }}>{name}</b>
              <span className="small muted">{wa.display_phone}</span>
              {category && <span className="badge green">{category}</span>}
            </div>
            <div className="stack small" style={{ gap: 12, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>
              {([['Deskripsi', f.description], ['Alamat', f.address], ['Email', f.email], ['Situs web', f.websites.filter(Boolean).join('\n')], ['Tentang', f.about]] as const)
                .filter(([, v]) => v.trim()).map(([k, v]) => <div key={k}><div className="muted">{k}</div>{v}</div>)}
            </div>
            <p className="hint" style={{ margin: 0 }}>Nama tampilan "{name}" hanya bisa diubah di WhatsApp Manager dan ditinjau Meta dulu. Tampilan di HP pelanggan bisa sedikit berbeda.</p>
          </section>
        </div>
      )}
    </>
  )
}
