import { useEffect } from 'react'
import { SiteFooter, SiteNav } from '../components/Site'
import { Icon } from '../components/Icon'
import './landing.css'

// Halaman 404 untuk hash route yang tidak dikenal (#/apa-saja). URL path yang tidak ada ditangani public/404.html.
export default function NotFound({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    window.scrollTo(0, 0)
    const prev = document.title
    document.title = 'Halaman tidak ditemukan · Wanychat'
    return () => { document.title = prev }
  }, [])

  return (
    <div className="landing">
      <SiteNav signedIn={signedIn} />
      <main className="nf lp-wrap" data-nav="cream">
        <div className="nf-404" aria-hidden><span>4</span><span className="logo-float"><img src="/brand/logo-float.webp" alt="" width={224} height={224} /></span><span>4</span></div>
        <div className="nf-copy">
          <div className="label">Error 404</div>
          <h1 className="display">Halaman ini nggak ketemu.</h1>
          <p>Kami sudah cari ke mana-mana, tapi alamat ini kosong. Mungkin tautannya salah ketik atau halamannya sudah dipindah.</p>
          <div className="nf-actions">
            <a className="pill ink" href="#/">Kembali ke beranda <Icon name="right" size={16} /></a>
            <a className="pill line" href="#/kontak">Hubungi kami</a>
          </div>
        </div>
      </main>
      <SiteFooter signedIn={signedIn} />
    </div>
  )
}
