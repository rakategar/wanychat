import { useEffect, useState } from 'react'
import { Icon } from './Icon'

// Header & footer halaman publik (landing, kontak). Tanpa panggilan API.
export const COMPANY = 'PT Remotin Cloud Infrastructure'
export const CONTACT_EMAIL = 'contact@remot.in'
export const IG_URL = 'https://www.instagram.com/remot.in/'
export const WEB_URL = 'https://remot.in'

// Banner promo free trial 14 hari (dari aset Wanychat-Banner-Trial)
function Topbar() {
  const tile = (k: string) => (
    <span className="wct14__tile" key={k}>
      <span className="wct14__badge">Coba</span>
      <span className="wct14__text">FREE TRIAL <span className="wct14__days">14 HARI</span></span>
      <span className="wct14__spark">&#10022;</span>
    </span>
  )
  const group = (g: string) => <div className="wct14__group" key={g}>{['a', 'b', 'c'].map((k) => tile(g + k))}</div>
  return (
    <aside className="wct14" aria-label="Promo Wanychat">
      <span className="wct14__assist">Free trial 14 hari.</span>
      <input type="checkbox" className="wct14__toggle" id="wct14-jeda" aria-label="Jeda animasi banner" />
      <div className="wct14__viewport" aria-hidden="true">
        <div className="wct14__rail">{group('1')}{group('2')}</div>
        <span className="wct14__static">FREE TRIAL <span className="wct14__days">14 HARI</span></span>
      </div>
      <div className="wct14__controls">
        <label className="wct14__pause" htmlFor="wct14-jeda" title="Jeda atau lanjutkan animasi" aria-hidden="true">
          <span className="wct14__stop"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="4.5" height="16" rx="1" /><rect x="14.5" y="4" width="4.5" height="16" rx="1" /></svg></span><span className="wct14__play"><Icon name="play" size={14} /></span>
        </label>
        <a className="wct14__cta" href="#/register">Mulai trial <Icon name="arrow" size={14} /></a>
      </div>
    </aside>
  )
}

export function SiteNav({ signedIn, home }: { signedIn: boolean; home?: boolean }) {
  // Di halaman selain landing, tautan bagian (#fitur) harus kembali ke beranda dulu
  const sec = (id: string) => (home ? '#' + id : '/#' + id)
  const [theme, setTheme] = useState('cream')
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  // Warna nav mengikuti section yang sedang berada di bawahnya (atribut data-nav)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      raf = 0
      setScrolled(window.scrollY > 24)
      const y = 76
      let t = 'cream'
      document.querySelectorAll<HTMLElement>('[data-nav]').forEach((el) => {
        const r = el.getBoundingClientRect()
        if (r.top <= y && r.bottom > y) t = el.dataset.nav || t
      })
      setTheme(t)
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(tick) }
    tick()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf) }
  }, [])
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('hashchange', close)
    return () => window.removeEventListener('hashchange', close)
  }, [open])

  const links = [['Cara kerja', sec('cara-kerja')], ['Fitur', sec('fitur')], ['Harga', sec('harga')], ['FAQ', sec('faq')], ['Kontak', '#/kontak']]
  return (
    <>
      <Topbar />
      <header className={'lp-nav' + (scrolled ? ' scrolled' : ' top')} data-theme={theme}>
        <a href="/" className="lp-logo" aria-label="Wanychat, beranda"><img className="mk" src="/brand/wanychat.png" alt="" width="34" height="34" /><span className="wm">Wanychat</span></a>
        <nav className="lp-links" aria-label="Navigasi halaman">
          {links.map(([t, h]) => <a key={t} href={h}>{t}</a>)}
        </nav>
        <div className="lp-actions">
          {signedIn
            ? <a className="pill ink sm" href="#/dashboard">Buka dasbor</a>
            : <><a className="login" href="#/login">Masuk</a><a className="pill ink sm" href="#/register">Daftar gratis</a></>}
          <button className="lp-burger" aria-label={open ? 'Tutup menu' : 'Buka menu'} aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? 'x' : 'list'} size={20} />
          </button>
        </div>
      </header>
      {open && (
        <nav className="lp-sheet" aria-label="Menu">
          {links.map(([t, h]) => <a key={t} href={h} onClick={() => setOpen(false)}>{t}</a>)}
          {!signedIn && <a href="#/login">Masuk</a>}
        </nav>
      )}
    </>
  )
}

export function SiteFooter({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <footer className="lp-footer" data-nav="ink">
      <div className="lp-wrap">
        <a className="big-cta" href={signedIn ? '#/dashboard' : '#/register'}>
          {signedIn ? 'Buka dasbor' : 'Mulai gratis sekarang'} <Icon name="arrow" size={22} />
        </a>
        <div className="top" style={{ marginTop: 48 }}>
          <div>
            <div className="wm-lock"><img src="/brand/mascot-lime.png" alt="" width={64} height={64} /><span>Wanychat</span></div>
            <p className="copy">
              © {new Date().getFullYear()} {COMPANY}. Wanychat adalah produk <a href={WEB_URL} target="_blank" rel="noopener">remot.in</a>.
              <br />Tidak berafiliasi dengan Instagram, Meta, TikTok, atau ManyChat.
            </p>
          </div>
          <div className="fcols">
            <div>
              <h4>Produk</h4>
              <a href="/#cara-kerja">Cara kerja</a>
              <a href="/#fitur">Fitur</a>
              <a href="/#harga">Harga</a>
              <a href="/#faq">FAQ</a>
            </div>
            <div>
              <h4>Bantuan</h4>
              <a href="#/kontak">Kontak</a>
              <a href={'mailto:' + CONTACT_EMAIL}>Email</a>
              <a href={IG_URL} target="_blank" rel="noopener noreferrer">Instagram</a>
            </div>
            <div>
              <h4>Legal</h4>
              <a href="/privacy.html">Privasi</a>
              <a href="/terms.html">Syarat</a>
              <a href={WEB_URL} target="_blank" rel="noopener">remot.in</a>
            </div>
          </div>
        </div>
        <div className="legal"><span>Untuk penjual, kreator, dan UMKM Indonesia.</span><span>wanychat.remot.in</span></div>
      </div>
    </footer>
  )
}
