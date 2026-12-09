import { useEffect, useState, type FormEvent } from 'react'
import { authApi } from '../api'
import { Field, Spinner } from '../components/ui'
import { CONTACT_EMAIL, IG_URL, SiteFooter, SiteNav, WEB_URL } from '../components/Site'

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
      <main className="contact">
        <div className="contact-head">
          <h1>Hubungi kami</h1>
          <p className="lead">Tulis pesanmu di sini. Kami balas ke emailmu, biasanya di hari yang sama.</p>
        </div>

        <div className="contact-grid">
          <section className="card contact-form">
            {sent ? (
              <div className="contact-done" role="status">
                <div className="big" aria-hidden>📬</div>
                <h2>Pesan terkirim</h2>
                <p className="muted">Balasan akan masuk ke <b>{f.email}</b>.</p>
                <button className="btn" onClick={() => { setSent(false); setF((x) => ({ ...x, message: '' })) }}>Kirim pesan lain</button>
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
                <button className="btn primary" type="submit" disabled={busy}>{busy ? <Spinner /> : 'Kirim pesan'}</button>
              </form>
            )}
          </section>

          <aside className="contact-ways" aria-label="Kontak lain">
            <a className="card contact-way" href={'mailto:' + CONTACT_EMAIL}>
              <span className="lp-icon card tint-yellow" aria-hidden>✉️</span>
              <span><b>Email</b><span className="small muted">{CONTACT_EMAIL}</span></span>
            </a>
            <a className="card contact-way" href={IG_URL} target="_blank" rel="noopener noreferrer">
              <img className="lp-icon card" src="/brand/instagram.png" alt="" width={26} height={26} />
              <span><b>Instagram</b><span className="small muted">@remot.in</span></span>
            </a>
            <a className="card contact-way" href={WEB_URL} target="_blank" rel="noopener">
              <span className="lp-icon card tint-blue" aria-hidden>🌐</span>
              <span><b>Website</b><span className="small muted">remot.in</span></span>
            </a>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
