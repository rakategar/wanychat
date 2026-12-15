import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import Landing, { getFaq, getFeatures } from './pages/Landing'
import { ToastProvider } from './components/ui'
import { DEFAULT_PLANS, planFeatures } from './plans'
import { IG_URL, TT_URL } from './components/Site'

// Dipakai scripts/prerender.mjs saat build: HTML landing + data terstruktur (JSON-LD) untuk mesin pencari.
// Sumbernya sama dengan halaman (FAQ, fitur, paket), jadi isi Google tidak pernah beda dari yang tampil.
const SITE = 'https://wanychat.remot.in'
const text = (node: React.ReactNode) =>
  renderToStaticMarkup(<>{node}</>).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim()

export function render() {
  const html = renderToString(<ToastProvider><Landing signedIn={false} /></ToastProvider>)
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      '@id': SITE + '/#org',
      name: 'Wanychat',
      url: SITE + '/',
      logo: { '@type': 'ImageObject', url: SITE + '/icons/icon-512.png', width: 512, height: 512 },
      slogan: 'Dream away, we reply all day',
      brand: { '@type': 'Brand', name: 'Wanychat', logo: SITE + '/brand/icon-hijau.png', slogan: 'Dream away, we reply all day' },
      // Akun resmi Wanychat (Instagram @wanychat.ofc, TikTok @wanychat) + perusahaan induk
      sameAs: [IG_URL, TT_URL, 'https://www.instagram.com/remot.in/', 'https://www.remot.in/'],
      parentOrganization: { '@type': 'Organization', name: 'PT Remotin Cloud Infrastructure', url: 'https://www.remot.in/' },
      email: 'contact@remot.in',
      image: SITE + '/icons/icon-512.png',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': SITE + '/#website',
      // Nama situs di hasil Google (menggantikan label domain "remot.in")
      name: 'Wanychat',
      alternateName: ['Wanychat Indonesia', 'Wanychat Auto DM Instagram'],
      url: SITE + '/',
      inLanguage: 'id-ID',
      publisher: { '@id': SITE + '/#org' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Wanychat',
      url: SITE + '/',
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Instagram, Facebook Messenger, WhatsApp Business & TikTok chat and comment automation',
      operatingSystem: 'Web, Android, iOS',
      inLanguage: 'id-ID',
      description: 'Auto-DM Instagram, Facebook Messenger, WhatsApp Business & TikTok: balas komentar, DM, dan chat WhatsApp otomatis dengan keyword, tombol, AI, follow-up, dan pencatatan pesanan. Alternatif ManyChat dalam Rupiah, mulai gratis atau free trial paket Kreator atau Pro 14 hari.',
      image: SITE + '/og-image.png',
      featureList: getFeatures().map((f) => f.title + ': ' + f.desc),
      publisher: { '@id': SITE + '/#org' },
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'IDR',
        lowPrice: Math.min(...DEFAULT_PLANS.map((p) => p.price)),
        highPrice: Math.max(...DEFAULT_PLANS.map((p) => p.price)),
        offerCount: DEFAULT_PLANS.length + 1,
        offers: DEFAULT_PLANS.map((p) => ({
          '@type': 'Offer',
          name: 'Paket ' + p.name,
          price: p.price,
          priceCurrency: 'IDR',
          description: planFeatures(p).join(', '),
          url: SITE + '/#harga',
        })).concat([{
          '@type': 'Offer',
          name: 'Free trial Kreator atau Pro 14 hari',
          price: 0,
          priceCurrency: 'IDR',
          description: 'Coba paket Kreator atau Pro gratis 14 hari untuk akun baru, tanpa kartu dan tanpa tagihan otomatis. Satu kali per akun media sosial.',
          url: SITE + '/#/register',
        }]),
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: getFaq().map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: text(f.a) },
      })),
    },
  ]
  return { html, ld }
}
