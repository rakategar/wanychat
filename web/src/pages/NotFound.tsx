import { useEffect } from 'react'
import { SiteFooter, SiteNav } from '../components/Site'
import { Icon } from '../components/Icon'
import { L, useLang } from '../i18n'
import './landing.css'

// Halaman 404 untuk hash route yang tidak dikenal (#/apa-saja). URL path yang tidak ada ditangani public/404.html.
export default function NotFound({ signedIn }: { signedIn: boolean }) {
  const lang = useLang()
  useEffect(() => {
    window.scrollTo(0, 0)
    const prev = document.title
    document.title = L('Halaman tidak ditemukan · Wanychat', 'Page not found · Wanychat')
    return () => { document.title = prev }
  }, [lang])

  return (
    <div className="landing">
      <SiteNav signedIn={signedIn} />
      <main className="nf lp-wrap" data-nav="cream">
        <div className="nf-404" aria-hidden><span>4</span><span className="logo-float"><img src="/brand/maskot-bening.webp" alt="" width={320} height={320} /></span><span>4</span></div>
        <div className="nf-copy">
          <div className="label">Error 404</div>
          <h1 className="display">{L('Halaman ini nggak ketemu.', 'We can\'t find this page.')}</h1>
          <p>{L('Kami sudah cari ke mana-mana, tapi alamat ini kosong. Mungkin tautannya salah ketik atau halamannya sudah dipindah.', 'We looked everywhere, but there is nothing at this address. The link may have a typo, or the page has moved.')}</p>
          <div className="nf-actions">
            <a className="pill ink" href="#/">{L('Kembali ke beranda', 'Back to home')} <Icon name="right" size={16} /></a>
            <a className="pill line" href="#/kontak">{L('Hubungi kami', 'Contact us')}</a>
          </div>
        </div>
      </main>
      <SiteFooter signedIn={signedIn} />
    </div>
  )
}
