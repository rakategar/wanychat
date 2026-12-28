import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { L, setLang, useLang } from '../i18n'
import { openConsent } from '../consent'

// Header & footer halaman publik (landing, kontak). Tanpa panggilan API.
export const COMPANY = 'PT Remotin Cloud Infrastructure'
export const CONTACT_EMAIL = 'contact@remot.in'
// Alamat kantor sesuai NIB 0411260092248 (dipakai juga untuk verifikasi bisnis Meta, harus identik)
export const ADDRESS_LINES = ['Perumahan Griya Lestari Indah 3 No.19', 'Desa/Kelurahan Sumurgung, Kec. Palang', 'Kab. Tuban, Provinsi Jawa Timur 62319']
export const ADDRESS = ADDRESS_LINES.join(', ')
export const MAPS_QUERY = 'Perumahan Griya Lestari Indah 3, Sumurgung, Palang, Tuban, Jawa Timur 62319'
export const MAPS_URL = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(MAPS_QUERY)
// Akun media sosial resmi Wanychat (Instagram @wanychat.ofc, TikTok @wanychat); @remot.in = akun perusahaan induk
export const IG_URL = 'https://www.instagram.com/wanychat.ofc/'
export const IG_HANDLE = '@wanychat.ofc'
export const TT_URL = 'https://www.tiktok.com/@wanychat'
export const TT_HANDLE = '@wanychat'
export const REMOTIN_IG_URL = 'https://www.instagram.com/remot.in/'
export const WEB_URL = 'https://remot.in'

// Banner promo free trial 14 hari (dari aset Wanychat-Banner-Trial)
function Topbar() {
  const tile = (k: string) => (
    <span className="wct14__tile" key={k}>
      <span className="wct14__badge">{L('Coba', 'Try')}</span>
      <span className="wct14__text">FREE TRIAL <span className="wct14__days">{L('14 HARI', '14 DAYS')}</span></span>
      <span className="wct14__spark">&#10022;</span>
    </span>
  )
  const group = (g: string) => <div className="wct14__group" key={g}>{['a', 'b', 'c'].map((k) => tile(g + k))}</div>
  return (
    <aside className="wct14" aria-label={L('Promo Wanychat', 'Wanychat promo')}>
      <span className="wct14__assist">{L('Free trial 14 hari.', '14-day free trial.')}</span>
      <input type="checkbox" className="wct14__toggle" id="wct14-jeda" aria-label={L('Jeda animasi banner', 'Pause banner animation')} />
      <div className="wct14__viewport" aria-hidden="true">
        <div className="wct14__rail">{group('1')}{group('2')}</div>
        <span className="wct14__static">FREE TRIAL <span className="wct14__days">{L('14 HARI', '14 DAYS')}</span></span>
      </div>
      <div className="wct14__controls">
        <label className="wct14__pause" htmlFor="wct14-jeda" title={L('Jeda atau lanjutkan animasi', 'Pause or resume animation')} aria-hidden="true">
          <span className="wct14__stop"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="4.5" height="16" rx="1" /><rect x="14.5" y="4" width="4.5" height="16" rx="1" /></svg></span><span className="wct14__play"><Icon name="play" size={14} /></span>
        </label>
        <a className="wct14__cta" href="#/register">{L('Mulai trial', 'Start trial')} <Icon name="arrow" size={14} /></a>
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

  const lang = useLang()
  const links = [[L('Cara kerja', 'How it works'), sec('cara-kerja')], [L('Fitur', 'Features'), sec('fitur')], [L('Harga', 'Pricing'), sec('harga')], [L('Edukasi', 'Learn'), '#/edukasi'], ['FAQ', sec('faq')], [L('Kontak', 'Contact'), '#/kontak']]
  const langBtn = (
    <button className="lp-lang" onClick={() => setLang(lang === 'id' ? 'en' : 'id')} aria-label={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'} title={lang === 'id' ? 'English' : 'Bahasa Indonesia'}>
      <span className={lang === 'id' ? 'on' : ''}>ID</span><span className={lang === 'en' ? 'on' : ''}>EN</span>
    </button>
  )
  return (
    <>
      <Topbar />
      <header className={'lp-nav' + (scrolled ? ' scrolled' : ' top')} data-theme={theme}>
        <div className="lp-left"><a href="/" className="lp-logo" aria-label={L('Wanychat, beranda', 'Wanychat, home')}><img className="mk" src="/brand/logo-icon.png" alt="" width="34" height="34" /><span className="wm">Wanychat</span></a></div>
        <nav className="lp-links" aria-label={L('Navigasi halaman', 'Page navigation')}>
          {links.map(([t, h]) => <a key={t} href={h}>{t}</a>)}
        </nav>
        <div className="lp-actions">
          {langBtn}
          {signedIn
            ? <a className="pill ink sm" href="#/dashboard">{L('Buka dasbor', 'Open dashboard')}</a>
            : <><a className="login" href="#/login">{L('Masuk', 'Log in')}</a><a className="pill ink sm" href="#/register">{L('Daftar gratis', 'Sign up free')}</a></>}
          <button className="lp-burger" aria-label={open ? L('Tutup menu', 'Close menu') : L('Buka menu', 'Open menu')} aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? 'x' : 'list'} size={20} />
          </button>
        </div>
      </header>
      {open && (
        <nav className={'lp-sheet' + (scrolled ? ' scrolled' : '')} aria-label="Menu">
          {links.map(([t, h]) => <a key={t} href={h} onClick={() => setOpen(false)}>{t}</a>)}
          <div className="lp-sheet-foot">
            {langBtn}
            {signedIn
              ? <a className="pill ink sm" href="#/dashboard">{L('Buka dasbor', 'Open dashboard')}</a>
              : <><a className="pill line sm" href="#/login">{L('Masuk', 'Log in')}</a><a className="pill ink sm" href="#/register">{L('Daftar gratis', 'Sign up free')}</a></>}
          </div>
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
          {signedIn ? L('Buka dasbor', 'Open dashboard') : L('Mulai gratis sekarang', 'Start free now')} <Icon name="arrow" size={22} />
        </a>
        <div className="top" style={{ marginTop: 48 }}>
          <div>
            <div className="wm-lock"><img src="/brand/logo-icon.png" alt="" width={64} height={64} /><span>Wanychat</span></div>
            <p className="copy">
              © {new Date().getFullYear()} {COMPANY}. {L('Wanychat adalah produk', 'Wanychat is a product of')} <a href={WEB_URL} target="_blank" rel="noopener">remot.in</a>.
              <br /><a href={MAPS_URL} target="_blank" rel="noopener noreferrer">{ADDRESS}</a>
              <br />{L('Tidak berafiliasi dengan Instagram, Facebook, WhatsApp, Meta, TikTok, atau ManyChat.', 'Not affiliated with Instagram, Facebook, WhatsApp, Meta, TikTok, or ManyChat.')}
            </p>
            <div className="f-social" aria-label={L('Media sosial Wanychat', 'Wanychat on social media')}>
              <a href={IG_URL} target="_blank" rel="noopener noreferrer me" aria-label={'Instagram ' + IG_HANDLE}><img src="/brand/instagram.png" alt="" width={20} height={20} />{IG_HANDLE}</a>
              <a href={TT_URL} target="_blank" rel="noopener noreferrer me" aria-label={'TikTok ' + TT_HANDLE}><img src="/brand/tiktok.png" alt="" width={20} height={20} />{TT_HANDLE}</a>
            </div>
          </div>
          <div className="fcols">
            <div>
              <h4>{L('Produk', 'Product')}</h4>
              <a href="/#cara-kerja">{L('Cara kerja', 'How it works')}</a>
              <a href="/#fitur">{L('Fitur', 'Features')}</a>
              <a href="/#harga">{L('Harga', 'Pricing')}</a>
              <a href="/#faq">FAQ</a>
            </div>
            <div>
              <h4>{L('Bantuan', 'Support')}</h4>
              <a href="#/edukasi">{L('Edukasi', 'Learn')}</a>
              <a href="#/kontak">{L('Kontak', 'Contact')}</a>
              <a href={'mailto:' + CONTACT_EMAIL}>Email</a>
              <a href={IG_URL} target="_blank" rel="noopener noreferrer">Instagram</a>
              <a href={TT_URL} target="_blank" rel="noopener noreferrer">TikTok</a>
            </div>
            <div>
              <h4>Legal</h4>
              <a href="/privacy.html">{L('Privasi', 'Privacy')}</a>
              <a href="/terms.html">{L('Syarat', 'Terms')}</a>
              <button type="button" className="f-linkbtn" onClick={openConsent}>{L('Pengaturan cookie', 'Cookie settings')}</button>
              <a href={WEB_URL} target="_blank" rel="noopener">remot.in</a>
            </div>
          </div>
        </div>
        <div className="legal"><span>{L('Untuk penjual, kreator, dan UMKM Indonesia.', 'For Indonesian sellers, creators, and small businesses.')}</span><span>wanychat.remot.in</span></div>
      </div>
    </footer>
  )
}
