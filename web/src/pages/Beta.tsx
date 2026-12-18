import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, ApiError, authApi, GOOGLE_URL, type BetaApp, type BetaInfo, type Me } from '../api'
import { Brand, Spinner, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { loadPublicCatalog } from '../plans'
import { GoogleIcon, rememberAuthEmail } from './Auth'

// Early access (mode beta).
// - BetaLanding (#/beta): link yang dikirim lewat DM. Benefit + kewajiban + form (akun + data bisnis) dalam satu halaman.
//   Data form disimpan sementara di browser; setelah email terverifikasi / login Google, BetaGate mengirimnya otomatis.
// - BetaGate: akun yang belum disetujui tim hanya melihat layar ini (isi form -> menunggu review -> email link grup WhatsApp).

export const BETA_PLATFORMS: [string, string][] = [
  ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['facebook', 'Facebook'], ['whatsapp', 'WhatsApp'], ['lainnya', 'Lainnya'],
]
const platformName = (id: string) => BETA_PLATFORMS.find((p) => p[0] === id)?.[1] || id

const BENEFITS: [string, string][] = [
  ['bolt', 'Akses lebih dulu ke Wanychat sebelum rilis umum'],
  ['spark', 'Gratis paket Pro / Bisnis selama 1 bulan'],
  ['users', 'Grup diskusi WhatsApp bersama tim internal Wanychat'],
  ['chat', 'Feedback kamu langsung membentuk fitur berikutnya'],
  ['shield', 'Atensi & bantuan prioritas dari tim'],
]
const DUTIES = [
  'Mengunggah konten di media sosial minimal 2 post per minggu, dengan fitur automasi Wanychat aktif.',
  'Memberikan feedback selama masa beta (lewat grup WhatsApp beta).',
]
const STEPS = ['Isi form early access di halaman ini', 'Tim Wanychat meninjau pendaftaranmu', 'Kamu dapat email berisi link grup WhatsApp beta', 'Dasbor Wanychat langsung aktif untukmu']

// ---------------------------------------------------------------- draf form (localStorage, maks 7 hari)
type Draft = { name: string; platform: string; social: string; business: string; agree: boolean; intent?: boolean; t?: number }
const DRAFT = 'wany_beta_draft'
const EMPTY: Draft = { name: '', platform: '', social: '', business: '', agree: false }
export const betaDraft = {
  get(): Draft | null {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) || 'null')
      if (!d || typeof d !== 'object' || Date.now() - Number(d.t || 0) > 7 * 86400000) return null
      return { ...EMPTY, ...d, agree: d.agree === true, intent: d.intent === true }
    } catch { return null }
  },
  set(d: Draft) { try { localStorage.setItem(DRAFT, JSON.stringify({ ...d, t: Date.now() })) } catch { /* mode privat */ } },
  clear() { try { localStorage.removeItem(DRAFT) } catch { /* mode privat */ } },
}

// Sama dengan validasi server (betaApplication di n8n/code/lib_beta.js)
function checkApp(d: Draft, needName: boolean): string {
  if (needName && d.name.trim().length < 2) return 'Nama wajib diisi'
  if (!BETA_PLATFORMS.some((p) => p[0] === d.platform)) return 'Pilih platform media sosial utamamu'
  if (d.social.trim().replace(/^@+/, '').length < 2) return 'Isi username / nama akun media sosialmu'
  if (d.business.trim().length < 10) return 'Ceritakan bisnismu minimal 10 karakter'
  if (!d.agree) return 'Centang persetujuan kewajiban peserta beta'
  return ''
}
const payload = (d: Draft, fallbackName: string) => ({ name: d.name.trim() || fallbackName, platform: d.platform, social: d.social.trim(), business: d.business.trim(), agree: d.agree })

// ---------------------------------------------------------------- bagian bersama
function Shell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="auth solo">
      <header className="auth-top">
        <a href="/" className="brand-link" aria-label="Wanychat, beranda"><Brand /></a>
        {right ?? <a href="/" className="auth-home">Beranda</a>}
      </header>
      <main className="auth-main">{children}</main>
      <footer className="auth-legal">
        <nav aria-label="Legal">
          <a href="/terms.html">Syarat Layanan</a><span aria-hidden>·</span><a href="/privacy.html">Kebijakan Privasi</a><span aria-hidden>·</span><a href="#/kontak">Kontak</a>
        </nav>
        <p className="co">© {new Date().getFullYear()} PT Remotin Cloud Infrastructure</p>
      </footer>
    </div>
  )
}

function Perks() {
  return (
    <>
      <h2 className="card-title">Yang kamu dapat</h2>
      <ul className="beta-list">
        {BENEFITS.map(([icon, text]) => <li key={text}><span className="beta-ico" aria-hidden><Icon name={icon} size={16} /></span><span>{text}</span></li>)}
      </ul>
      <h2 className="card-title" style={{ marginTop: 18 }}>Kewajiban peserta beta</h2>
      <ol className="beta-steps">{DUTIES.map((t) => <li key={t}>{t}</li>)}</ol>
    </>
  )
}

function BetaFields({ d, set, idp }: { d: Draft; set: (p: Partial<Draft>) => void; idp: string }) {
  return (
    <>
      <div className="grid beta-two">
        <div className="field">
          <label htmlFor={idp + '-pl'}>Platform utama</label>
          <select id={idp + '-pl'} className="input" value={d.platform} onChange={(e) => set({ platform: e.target.value })} required>
            <option value="">Pilih…</option>
            {BETA_PLATFORMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor={idp + '-so'}>Username media sosial</label>
          <input id={idp + '-so'} className="input" maxLength={100} placeholder="@tokokamu" autoComplete="off" value={d.social} onChange={(e) => set({ social: e.target.value })} required />
        </div>
      </div>
      <div className="field">
        <label htmlFor={idp + '-bi'}>Bisnis yang kamu punya / ingin dikembangkan dengan Wanychat</label>
        <textarea id={idp + '-bi'} className="input" maxLength={1000} rows={4} placeholder="Contoh: jualan kue kering online di Instagram, ingin balas komentar & DM pesanan otomatis."
          value={d.business} onChange={(e) => set({ business: e.target.value })} required />
      </div>
      <label className="check-line small">
        <input type="checkbox" checked={d.agree} onChange={(e) => set({ agree: e.target.checked })} />
        <span>Saya bersedia mengunggah minimal 2 post per minggu dengan automasi Wanychat aktif dan memberi feedback selama masa beta.</span>
      </label>
    </>
  )
}

// ---------------------------------------------------------------- #/beta (publik)
export function BetaLanding({ me }: { me?: Me | null }) {
  const [d, setD] = useState<Draft>(() => betaDraft.get() || EMPTY)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [promo, setPromo] = useState(true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  // undefined = belum tahu / server lama (form tetap tampil); false = early access sudah selesai, daftar biasa
  const [open, setOpen] = useState<boolean | undefined>(undefined)
  useEffect(() => { loadPublicCatalog().then((c) => setOpen(c.beta)) }, [])
  useEffect(() => { document.title = 'Early access · Wanychat'; return () => { document.title = 'Wanychat · Auto-DM Instagram' } }, [])
  // Sudah masuk & punya akses: draf tidak dibutuhkan lagi
  useEffect(() => { if (me && me.beta?.access !== false) betaDraft.clear() }, [me])

  const set = (p: Partial<Draft>) => { const n = { ...d, ...p, intent: false }; setD(n); betaDraft.set(n) }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const bad = checkApp(d, true) || (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim()) ? 'Format email tidak valid' : '')
      || (password.length < 8 || !/[a-z]/i.test(password) || !/\d/.test(password) ? 'Password minimal 8 karakter, berisi huruf dan angka' : '')
    if (bad) { setErr(bad); return }
    setErr('')
    setBusy(true)
    // Data bisnis dikirim otomatis setelah email terverifikasi (lihat BetaGate)
    betaDraft.set({ ...d, intent: true })
    try {
      const r = await authApi<{ email?: string }>('register', { name: d.name.trim(), email: email.trim(), password, marketing_opt_in: promo })
      rememberAuthEmail(r.email || email.trim())
      window.location.hash = '/verify'
    } catch (ex) {
      const data = ex instanceof ApiError ? ex.data : undefined
      if (data?.next === 'verify' && data.email) { rememberAuthEmail(String(data.email)); window.location.hash = '/verify'; return }
      setErr((ex as Error).message)
    } finally { setBusy(false) }
  }
  const viaGoogle = () => {
    const bad = checkApp(d, false)
    if (bad) { setErr(bad + ' (dibutuhkan sebelum lanjut dengan Google)'); return }
    betaDraft.set({ ...d, intent: true })
    window.location.href = GOOGLE_URL
  }
  // Masuk dengan akun yang sudah ada: kalau form lengkap, dikirim otomatis setelah login
  const toLogin = () => { if (!checkApp(d, false)) betaDraft.set({ ...d, intent: true }) }

  const active = !!me && me.beta?.access !== false
  return (
    <Shell>
      <div className="beta-main">
        <section className="beta-info">
          <span className="badge dark">Early access · Beta</span>
          <h1>Jadi pengguna pertama Wanychat</h1>
          <p className="lead">Automasi komentar & DM Instagram, TikTok, Facebook, dan WhatsApp untuk bisnismu. Kami buka akses terbatas untuk pengguna awal, gratis paket Pro / Bisnis selama 1 bulan.</p>
          <div className="card stack" style={{ gap: 10 }}>
            <Perks />
            <h2 className="card-title" style={{ marginTop: 8 }}>Alurnya</h2>
            <ol className="beta-steps">{STEPS.map((t) => <li key={t}>{t}</li>)}</ol>
          </div>
        </section>

        <div className="card auth-card stack">
          {active ? (
            <>
              <h2 className="auth-title">Akunmu sudah aktif</h2>
              <p className="muted" style={{ margin: 0 }}>Kamu sudah bisa memakai Wanychat dengan akun {me!.user.email}.</p>
              <a className="btn primary" href="#/dashboard">Buka dasbor</a>
            </>
          ) : open === false ? (
            <>
              <h2 className="auth-title">Wanychat sudah dibuka untuk umum</h2>
              <p className="muted" style={{ margin: 0 }}>Masa early access sudah selesai. Kamu bisa langsung daftar dan memakai Wanychat.</p>
              <a className="btn primary" href="#/register">Daftar gratis</a>
              <a className="small" href="#/login" style={{ textAlign: 'center' }}>Sudah punya akun? Masuk</a>
            </>
          ) : (
            <>
              <div>
                <h2 className="auth-title">Daftar early access</h2>
                <p className="muted" style={{ margin: '6px 0 0' }}>Isi sekali, kami kabari lewat email setelah pendaftaranmu ditinjau.</p>
              </div>
              {err && <div className="callout pink" role="alert">{err}</div>}
              <form className="stack" style={{ gap: 14 }} onSubmit={submit} noValidate>
                <div className="field">
                  <label htmlFor="beta-name">Nama</label>
                  <input id="beta-name" className="input" autoComplete="name" maxLength={80} required value={d.name} onChange={(e) => set({ name: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="beta-email">Email</label>
                  <input id="beta-email" className="input" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                  <p className="hint">Link grup WhatsApp beta dikirim ke email ini.</p>
                </div>
                <div className="field">
                  <label htmlFor="beta-pw">Buat password</label>
                  <div className="pw-wrap">
                    <input id="beta-pw" className="input" type={showPw ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} />
                    <button type="button" className="pw-toggle" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Sembunyikan password' : 'Tampilkan password'}>{showPw ? 'Sembunyikan' : 'Lihat'}</button>
                  </div>
                  <p className="hint">Minimal 8 karakter, berisi huruf dan angka. Dipakai untuk masuk ke dasbor nanti.</p>
                </div>
                <BetaFields d={d} set={set} idp="beta" />
                <label className="check-line small">
                  <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} />
                  Kirimi saya tips & kabar Wanychat lewat email (bisa berhenti kapan saja)
                </label>
                <button className="btn primary" type="submit" disabled={busy}>{busy ? <Spinner /> : 'Daftar early access'}</button>
              </form>
              <div className="or"><span>atau</span></div>
              <button type="button" className="btn google-btn" onClick={viaGoogle}><GoogleIcon /> Daftar dengan Google</button>
              <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>
                Sudah punya akun Wanychat? <a href="#/login" onClick={toLogin}>Masuk</a>, form ini terkirim setelah kamu masuk.
              </p>
              <p className="hint" style={{ textAlign: 'center' }}>Dengan mendaftar, kamu menyetujui <a href="/terms.html">Syarat Layanan</a> dan <a href="/privacy.html">Kebijakan Privasi</a> Wanychat.</p>
            </>
          )}
        </div>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------- layar akun yang ditahan mode beta
export function BetaGate({ me, onBeta, onReload, logout }: { me: Me; onBeta: (b: BetaInfo) => void; onReload: () => Promise<void>; logout: () => void }) {
  const toast = useToast()
  const beta = me.beta!
  const [editing, setEditing] = useState(beta.status === 'form')
  // Data yang sudah terkirim (server) menang atas draf; draf dipakai untuk form yang belum pernah dikirim
  const [d, setD] = useState<Draft>(() => {
    const a = beta.app
    if (a && beta.status === 'pending') return { name: a.name, platform: a.platform, social: a.social, business: a.business, agree: true }
    const dr = betaDraft.get()
    if (dr) return { ...dr, name: dr.name || me.user.name }
    return a ? { name: a.name, platform: a.platform, social: a.social, business: a.business, agree: true } : { ...EMPTY, name: me.user.name }
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const auto = useRef(false)
  useEffect(() => { setEditing(beta.status === 'form') }, [beta.status])

  const send = async (draft: Draft) => {
    const bad = checkApp({ ...draft, name: draft.name || me.user.name }, true)
    if (bad) { setErr(bad); setEditing(true); return }
    setErr('')
    setBusy('send')
    try {
      const r = await api<{ beta: BetaInfo }>('beta.apply', payload(draft, me.user.name))
      betaDraft.clear()
      setEditing(false)
      onBeta(r.beta)
    } catch (e) {
      setErr((e as Error).message)
      setEditing(true)
      // Sudah aktif / mode beta dimatikan di tengah jalan: muat ulang status
      if (e instanceof ApiError && e.status === 409) onReload().catch(() => {})
    } finally { setBusy('') }
  }
  // Form sudah diisi di #/beta sebelum daftar / login: kirim otomatis sekali
  useEffect(() => {
    if (auto.current || beta.status !== 'form') return
    const dr = betaDraft.get()
    if (dr?.intent && !checkApp({ ...dr, name: dr.name || me.user.name }, true)) { auto.current = true; send(dr) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beta.status])

  const set = (p: Partial<Draft>) => { const n = { ...d, ...p, intent: false }; setD(n); betaDraft.set(n) }
  const check = async () => {
    setBusy('check')
    try { await onReload() } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
  }
  const right = <button className="auth-home" onClick={logout}>Keluar</button>

  if (beta.status === 'rejected') {
    return (
      <Shell right={right}>
        <div className="card auth-card stack beta-gate">
          <span className="beta-hero" aria-hidden><Icon name="alert" size={26} /></span>
          <h1 className="auth-title">Pendaftaran early access belum bisa kami terima</h1>
          <p className="muted" style={{ margin: 0 }}>Terima kasih sudah tertarik dengan Wanychat. Saat ini kuota peserta beta terbatas, jadi akun {me.user.email} belum bisa kami aktifkan.
            Kami akan mengabari lewat email saat Wanychat dibuka untuk umum.</p>
          <p className="small" style={{ margin: 0 }}>Ada pertanyaan? <a href="#/kontak">Hubungi tim Wanychat</a> atau email <a href="mailto:contact@remot.in">contact@remot.in</a>.</p>
          <button className="btn" onClick={check} disabled={!!busy}>{busy === 'check' ? <Spinner /> : 'Cek status lagi'}</button>
        </div>
      </Shell>
    )
  }

  if (!editing && beta.status === 'pending') {
    const a: BetaApp | null = beta.app
    return (
      <Shell right={right}>
        <div className="card auth-card stack beta-gate">
          <span className="beta-hero" aria-hidden><Icon name="clock" size={26} /></span>
          <div>
            <h1 className="auth-title">Pendaftaranmu sedang ditinjau</h1>
            <p className="muted" style={{ margin: '6px 0 0' }}>Terima kasih, {me.user.name || 'kak'}! Tim Wanychat sedang meninjau pendaftaran early access-mu.
              Setelah disetujui, kami kirim email ke <b>{me.user.email}</b> berisi link grup WhatsApp beta, dan dasbor langsung bisa kamu buka dari akun ini.</p>
          </div>
          <ol className="beta-steps beta-progress">
            <li className="done">Form early access terkirim</li>
            <li className="now">Tim meninjau pendaftaranmu</li>
            <li>Email berisi link grup WhatsApp beta</li>
            <li>Dasbor Wanychat aktif</li>
          </ol>
          {a && (
            <dl className="beta-summary">
              <dt>Nama</dt><dd>{a.name}</dd>
              <dt>{platformName(a.platform)}</dt><dd>{a.social}</dd>
              <dt>Bisnis</dt><dd>{a.business}</dd>
            </dl>
          )}
          <div className="row">
            <button className="btn primary" onClick={check} disabled={!!busy}>{busy === 'check' ? <Spinner /> : 'Cek status'}</button>
            <button className="btn ghost" onClick={() => setEditing(true)} disabled={!!busy}><Icon name="edit" size={15} /> Ubah data</button>
          </div>
          <p className="hint">Belum dapat email setelah 2 hari? Cek folder spam/promosi, atau <a href="#/kontak">hubungi kami</a>. Sambil menunggu, ikuti <a href="https://www.instagram.com/wanychat.ofc" target="_blank" rel="noreferrer">@wanychat.ofc</a> di Instagram.</p>
        </div>
      </Shell>
    )
  }

  // Belum mengisi form (atau sedang mengubah data)
  return (
    <Shell right={right}>
      <div className="card auth-card stack beta-gate">
        <div>
          <span className="badge dark">Early access · Beta</span>
          <h1 className="auth-title" style={{ marginTop: 10 }}>{beta.status === 'pending' ? 'Ubah data pendaftaran' : 'Satu langkah lagi'}</h1>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {beta.status === 'pending'
              ? 'Perubahan langsung terlihat oleh tim yang meninjau.'
              : <>Wanychat sedang dalam masa early access. Akun <b>{me.user.email}</b> aktif setelah tim menyetujui form di bawah.</>}
          </p>
        </div>
        {busy === 'send' && auto.current && <div className="callout" role="status">Mengirim form early access kamu…</div>}
        {err && <div className="callout pink" role="alert">{err}</div>}
        <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); if (!busy) send(d) }} noValidate>
          <div className="field">
            <label htmlFor="gate-name">Nama</label>
            <input id="gate-name" className="input" autoComplete="name" maxLength={80} value={d.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <BetaFields d={d} set={set} idp="gate" />
          <div className="row">
            <button className="btn primary" type="submit" disabled={!!busy}>{busy === 'send' ? <Spinner /> : beta.status === 'pending' ? 'Simpan perubahan' : 'Kirim pendaftaran'}</button>
            {beta.status === 'pending' && <button type="button" className="btn ghost" onClick={() => { setErr(''); setEditing(false) }} disabled={!!busy}>Batal</button>}
          </div>
        </form>
        {beta.status !== 'pending' && (
          <details className="beta-more">
            <summary>Apa yang kamu dapat sebagai peserta beta?</summary>
            <div className="stack" style={{ gap: 10, marginTop: 10 }}><Perks /></div>
          </details>
        )}
      </div>
    </Shell>
  )
}

// Kartu kecil di Beranda untuk peserta beta yang sudah disetujui: link grup WhatsApp + pengingat kewajiban. Bisa ditutup.
export function BetaWelcome({ beta }: { beta?: BetaInfo }) {
  const KEY = 'wany_beta_welcome'
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })
  if (hidden || !beta || beta.status !== 'approved') return null
  const close = () => { setHidden(true); try { localStorage.setItem(KEY, '1') } catch { /* mode privat */ } }
  return (
    <div className="callout green announce beta-welcome" role="status">
      <span>
        <b>Selamat datang, peserta beta!</b> Selama beta, unggah minimal 2 post per minggu dengan automasi Wanychat aktif dan kirim feedback-mu.
        {beta.wa_link && <> <a href={beta.wa_link} target="_blank" rel="noreferrer">Gabung grup WhatsApp beta</a></>}
      </span>
      <button className="promo-x" onClick={close} aria-label="Tutup"><Icon name="x" size={16} /></button>
    </div>
  )
}
