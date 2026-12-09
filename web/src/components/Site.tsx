import { Brand } from './ui'

// Header & footer halaman publik (landing, kontak). Tanpa panggilan API.
export const COMPANY = 'PT Remotin Cloud Infrastructure'
export const CONTACT_EMAIL = 'contact@remot.in'
export const IG_URL = 'https://www.instagram.com/remot.in/'
export const WEB_URL = 'https://remot.in'

export function SiteNav({ signedIn, home }: { signedIn: boolean; home?: boolean }) {
  // Di halaman selain landing, tautan bagian (#fitur) harus kembali ke beranda dulu
  const sec = (id: string) => (home ? '#' + id : '/#' + id)
  return (
    <header className="lp-nav">
      <a href="/" className="brand-link" aria-label="Wanychat, beranda"><Brand /></a>
      <nav className="lp-links" aria-label="Navigasi halaman">
        <a href={sec('fitur')}>Fitur</a>
        <a href={sec('harga')}>Harga</a>
        <a href={sec('faq')}>FAQ</a>
        <a href="#/kontak">Kontak</a>
      </nav>
      {signedIn
        ? <a className="btn sm dark" href="#/dashboard">Buka dasbor</a>
        : <span className="row lp-auth"><a className="btn sm ghost" href="#/login">Masuk</a><a className="btn sm dark" href="#/register">Daftar</a></span>}
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="lp-foot">
      <div className="lp-foot-top">
        <Brand />
        <nav className="lp-foot-links" aria-label="Tautan bawah">
          <a href="#/kontak">Kontak</a>
          <a href="/privacy.html">Privasi</a>
          <a href="/terms.html">Syarat</a>
          <a href={IG_URL} target="_blank" rel="noopener noreferrer">Instagram</a>
          <a href={WEB_URL} target="_blank" rel="noopener">remot.in</a>
        </nav>
      </div>
      <p className="small muted lp-copy">
        © {new Date().getFullYear()} <b>{COMPANY}</b>. Wanychat adalah produk <a href={WEB_URL} target="_blank" rel="noopener">remot.in</a>.
        <br />Tidak berafiliasi dengan Instagram, Meta, TikTok, atau ManyChat.
      </p>
    </footer>
  )
}
