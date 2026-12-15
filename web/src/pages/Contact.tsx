import { useEffect, useState, type FormEvent } from 'react'
import { authApi } from '../api'
import { Field, Spinner } from '../components/ui'
import { ADDRESS_LINES, COMPANY, CONTACT_EMAIL, IG_HANDLE, IG_URL, MAPS_QUERY, MAPS_URL, SiteFooter, SiteNav, TT_HANDLE, TT_URL, WEB_URL } from '../components/Site'
import { Icon } from '../components/Icon'
import './landing.css'

// Halaman kontak publik (#/kontak): pesan langsung terkirim ke contact@remot.in lewat n8n (SMTP), tanpa buka aplikasi email
const TOPICS = ['Pertanyaan umum', 'Bantuan teknis', 'Langganan & pembayaran', 'Kerja sama', 'Lainnya']

export default function Contact({ signedIn }: { signedIn: boolean }) {
  const [f, setF] = useState({ name: '', email: '', topic: TOPICS[0], message: '', website: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  useEffect(() => { window.scrollTo(0, 0) }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (f.message.trim().length < 10) return setError('Pesan minimal 10 karakter.')
    setBusy(true)
    try {
      await authApi('contact', f)
      setSent(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="landing">
      <SiteNav signedIn={signedIn} />
      <main className="contact lp-wrap" data-nav="cream">
        <div className="contact-head">
          <img className="contact-mascot" src="/brand/logo-icon.png" alt="" width={150} height={150} />
          <div className="label" style={{ marginBottom: 16 }}>Kontak</div>
          <h1 className="display">Hubungi kami</h1>
          <p className="lp-sub" style={{ marginLeft: 0 }}>Tulis pesanmu di sini. Kami balas ke emailmu, biasanya di hari yang sama.</p>
        </div>

        <div className="contact-grid">
          <section className="contact-form">
            {sent ? (
              <div className="contact-done" role="status">
                <span className="done-art logo-float" aria-hidden><img src="/brand/logo-float.webp" alt="" width={120} height={120} /></span>
                <h2>Pesan terkirim</h2>
                <p className="muted">Balasan akan masuk ke <b>{f.email}</b>.</p>
                <button className="pill line" onClick={() => { setSent(false); setF((x) => ({ ...x, message: '' })) }}>Kirim pesan lain</button>
              </div>
            ) : (
              <form onSubmit={submit} className="stack">
                <div className="contact-row">
                  <Field label="Nama"><input className="input" required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={set('name')} /></Field>
                  <Field label="Email"><input className="input" type="email" required maxLength={254} autoComplete="email" inputMode="email" value={f.email} onChange={set('email')} /></Field>
                </div>
                <Field label="Topik">
                  <select className="input" value={f.topic} onChange={set('topic')}>
                    {TOPICS.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </Field>
                <Field label="Pesan"><textarea className="input" required minLength={10} maxLength={4000} rows={5} value={f.message} onChange={set('message')} placeholder="Ceritakan yang kamu butuhkan…" /></Field>
                {/* Honeypot: disembunyikan dari manusia, sering diisi bot */}
                <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden value={f.website} onChange={set('website')} name="website" />
                {error && <div className="callout pink" role="alert">{error}</div>}
                <button className="pill ink" type="submit" disabled={busy} style={{ alignSelf: 'flex-start' }}>{busy ? <Spinner /> : 'Kirim pesan'}</button>
              </form>
            )}
          </section>

          <aside className="contact-ways" aria-label="Kontak lain">
            <a className="contact-way" href={'mailto:' + CONTACT_EMAIL}>
              <span className="ic" style={{ background: 'var(--sun)' }} aria-hidden><Icon name="mail" size={20} /></span>
              <span><b>Email</b><small>{CONTACT_EMAIL}</small></span>
            </a>
            <a className="contact-way" href={IG_URL} target="_blank" rel="noopener noreferrer">
              <span className="ic" style={{ background: 'var(--pink)' }} aria-hidden><img src="/brand/instagram.png" alt="" width={22} height={22} /></span>
              <span><b>Instagram</b><small>{IG_HANDLE}</small></span>
            </a>
            <a className="contact-way" href={TT_URL} target="_blank" rel="noopener noreferrer">
              <span className="ic" style={{ background: 'var(--mint)' }} aria-hidden><img src="/brand/tiktok.png" alt="" width={22} height={22} /></span>
              <span><b>TikTok</b><small>{TT_HANDLE}</small></span>
            </a>
            <a className="contact-way" href={WEB_URL} target="_blank" rel="noopener">
              <span className="ic" style={{ background: 'var(--lilac)' }} aria-hidden><Icon name="globe" size={20} /></span>
              <span><b>Website</b><small>remot.in</small></span>
            </a>
            <section className="contact-office" aria-label="Alamat kantor">
              <b>{COMPANY}</b>
              <address>{ADDRESS_LINES.map((l) => <span key={l}>{l}</span>)}</address>
              <iframe title="Peta lokasi kantor" loading="lazy" referrerPolicy="no-referrer-when-downgrade"
                src={'https://www.google.com/maps?output=embed&z=15&q=' + encodeURIComponent(MAPS_QUERY)} />
              <a className="pill line" href={MAPS_URL} target="_blank" rel="noopener noreferrer">Buka di Google Maps</a>
            </section>
          </aside>
        </div>
      </main>
      <SiteFooter signedIn={signedIn} />
    </div>
  )
}
