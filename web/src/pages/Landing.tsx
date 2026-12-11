import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { SiteFooter, SiteNav } from '../components/Site'
import { InstallButton } from '../components/Install'
import { Icon } from '../components/Icon'
import { MascotPeek } from '../components/ui'
import { DEFAULT_PLANS, DEFAULT_TOPUPS, fmt, loadPublicCatalog, planFeatures, rupiahShort, type Plan } from '../plans'
import './landing.css'

// Halaman publik: tidak memanggil API sama sekali (setiap panggilan = 1 eksekusi n8n).
// Semua efek scroll dihitung di useEffect, jadi aman untuk prerender (renderToString).

const LOOK: Record<string, { pitch: string; tag?: string }> = {
  free: { pitch: 'Coba dulu, tanpa kartu kredit.' },
  kreator: { pitch: 'Untuk kreator dan toko yang baru jalan.' },
  pro: { pitch: 'Untuk jualan harian dan launching.', tag: 'Paling laris' },
  bisnis: { pitch: 'Untuk brand dengan volume DM tinggi.' },
}

export const FEATURES = [
  { icon: '/lp/ic/komentar.svg', title: 'Komentar jadi DM', desc: 'Komen "info" atau "harga", langsung dapat DM.' },
  { icon: '/lp/ic/tombol-dm.svg', title: 'Tombol di DM', desc: 'Sekali tekan, link dan katalog terkirim.' },
  { icon: '/lp/ic/balasan-ai.svg', title: 'Balasan AI', desc: 'Menjawab sesuai info produkmu.' },
  { icon: '/lp/ic/follow-up.svg', title: 'Follow-up otomatis', desc: 'Pengingat terkirim beberapa jam kemudian.' },
  { icon: '/lp/ic/postingan.svg', title: 'Pilih postingan', desc: 'Semua post, reels, atau post Page tertentu.' },
  { icon: '/lp/ic/izin.svg', title: 'Izin resmi', desc: 'Tanpa password Instagram, Facebook, atau TikTok.' },
  { icon: '/lp/ic/analitik.svg', title: 'Analitik lead', desc: 'Post terlaris, jam ramai, lead terpanas.' },
  { icon: '/lp/ic/banyak-akun.svg', title: 'Banyak akun', desc: 'Pro 2 akun, Bisnis 5 akun per platform.' },
]

const compare = (pro: Plan): [string, string, string][] => [
  ['Harga paket menengah', `${rupiahShort(pro.price)} / bulan`, '± Rp 520rb / bulan (Pro, $29)'],
  ['Balasan AI', `Termasuk (${fmt(pro.ai)} / bulan) + top-up`, 'Add-on berbayar terpisah'],
  ['Instagram, Facebook & TikTok', `${pro.accounts || 1} IG + ${pro.accounts || 1} Page FB + ${pro.accounts || 1} TikTok (paket ${pro.name})`, 'Bayar per akun'],
  ['Bahasa & bantuan', 'Bahasa Indonesia', 'Bahasa Inggris'],
  ['Mata uang', 'Rupiah', 'Dolar AS (USD)'],
]

export const FAQ = [
  {
    q: 'Bisa untuk Page Facebook dan Messenger?',
    a: <>Bisa. Hubungkan Page yang kamu kelola (kamu harus admin Page-nya). Komentar di post Page bisa dibalas publik lalu dikirimi DM Messenger berisi tombol,
      DM dengan keyword dijawab otomatis, dan link <b>m.me</b> (lengkap dengan QR code) bisa memicu pesan tertentu. Kamu juga bisa mengatur pesan selamat datang,
      pertanyaan cepat (ice breaker), dan menu Messenger. Saat admin membalas manual, automasi untuk orang itu dijeda sementara.</>,
  },
  {
    q: 'Akun Instagram pribadi bisa?',
    a: <>Instagram hanya mengizinkan balas otomatis untuk akun <b>Profesional</b> (Kreator atau Bisnis). Mengubahnya gratis dan cuma 1 menit:
      buka Profil, ketuk menu, pilih <b>Pengaturan dan privasi</b>, lalu <b>Jenis akun dan alat</b>, lalu <b>Beralih ke akun profesional</b> dan pilih <b>Kreator</b>.
      Pengikut, postingan, dan DM tetap sama. Akun tidak boleh privat.</>,
  },
  {
    q: 'Ada free trial?',
    a: <>Ada. Akun baru bisa mencoba paket <b>Pro</b> gratis 14 hari: follow-up, balasan AI, dan persona AI, dengan kuota 1.000 DM dan 100 balasan AI selama trial.
      Daftar, hubungkan akun Instagram, Page Facebook, atau TikTok, lalu tekan <b>Mulai free trial</b> di Beranda. Tanpa kartu dan tidak ditagih otomatis.
      Trial berlaku sekali untuk setiap akun Instagram, Page Facebook, atau TikTok, jadi akun yang sudah pernah trial tidak bisa trial lagi lewat email lain.</>,
  },
  {
    q: 'Daftarnya pakai apa?',
    a: <>Cukup email atau akun Google. Setelah masuk, hubungkan akun Instagram, Page Facebook, dan/atau TikTok dari dasbor.</>,
  },
  {
    q: 'Apakah aman? Password Instagram/Facebook/TikTok saya disimpan?',
    a: <>Tidak. Akun dihubungkan lewat halaman izin resmi Meta (Instagram dan Facebook) dan TikTok, yang hanya memberi izin terbatas. Izin bisa dicabut kapan saja.</>,
  },
  {
    q: 'Kenapa harus pakai tombol di DM?',
    a: <>Aturan Instagram dan Messenger: ke orang yang belum pernah chat, kamu hanya boleh kirim 1 DM per komentar. Saat dia menekan tombol, terbuka jendela chat 24 jam, jadi link dan follow-up bisa terkirim.</>,
  },
  {
    q: 'Yang dihitung "DM otomatis" apa saja?',
    a: <>Setiap pesan yang dikirim sistem: DM pertama dari komentar, isi setelah tombol ditekan, follow-up, dan balasan DM otomatis. Balasan komentar publik tidak dihitung.</>,
  },
  {
    q: 'Bisa berhenti kapan saja?',
    a: <>Bisa. Tidak ada tagihan otomatis: tiap pembayaran (Virtual Account, minimarket, atau e-wallet lewat payment gateway resmi) berlaku 1 bulan. Kalau tidak diperpanjang, paket kembali ke Gratis setelah masa aktif habis.</>,
  },
  {
    q: 'Bisa pakai beberapa akun?',
    a: <>Bisa. Paket <b>Pro</b> untuk 2 akun dan <b>Bisnis</b> untuk 5 akun per platform, jadi Pro bisa 2 Instagram + 2 Page Facebook + 2 TikTok. Paket Gratis pun bisa 1 Instagram + 1 Page Facebook + 1 TikTok. Tambahkan dari menu akun di dasbor.
      Tiap akun punya automasi dan dasbor sendiri, kuota paket dipakai bersama.</>,
  },
  {
    q: 'Kalau balasan AI habis?',
    a: <>Beli <b>top-up kredit AI</b> di menu Langganan, mulai Rp 10rb untuk 100 balasan. Kredit tidak hangus dan dipakai setelah kuota bulanan habis.
      Pengguna paket Gratis juga bisa memakai Balasan AI dengan kredit ini.</>,
  },
  {
    q: 'Ada tulisan "via Wanychat" di DM?',
    a: <>Hanya di paket Gratis: DM otomatis diakhiri tanda kecil "Dikirim otomatis via Wanychat". Semua paket berbayar tanpa tanda.</>,
  },
  {
    q: 'Bisa dipasang di HP seperti aplikasi?',
    a: <>Bisa. Buka Wanychat di Chrome (Android) lalu pilih <b>Pasang aplikasi</b>, atau di Safari (iPhone) tekan <b>Bagikan</b> lalu <b>Tambah ke Layar Utama</b>.</>,
  },
]

/* ------------------------------------------------------------------ hooks */

// Progres scroll sebuah section tinggi (0 saat atasnya menyentuh atas layar, 1 saat bawahnya menyentuh bawah layar)
function useScrollProgress(ref: RefObject<HTMLElement>, enabled = true) {
  const [p, setP] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let raf = 0
    const tick = () => {
      raf = 0
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const total = r.height - window.innerHeight
      setP(total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0)
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(tick) }
    tick()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf) }
  }, [enabled, ref])
  return p
}

// Sama seperti useScrollProgress, tetapi nilainya "mengejar" posisi scroll secara halus
// (lerp per frame), jadi lompatan roda mouse tidak membuat animasi tersentak.
function useSmoothProgress(ref: RefObject<HTMLElement>, enabled = true) {
  const [p, setP] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let raf = 0
    let cur = -1
    const target = () => {
      const el = ref.current
      if (!el) return 0
      const r = el.getBoundingClientRect()
      const total = r.height - window.innerHeight
      return total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0
    }
    const tick = () => {
      const t = target()
      cur = cur < 0 ? t : cur + (t - cur) * 0.14
      if (Math.abs(t - cur) < 0.0004) cur = t
      setP(cur)
      raf = cur === t ? 0 : requestAnimationFrame(tick)
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(tick) }
    tick()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf) }
  }, [enabled, ref])
  return p
}

function useMedia(q: string) {
  const [m, setM] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const f = () => setM(mq.matches)
    f()
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [q])
  return m
}

// Tambah kelas "reveal" sekali saat elemen masuk layar (animasi masuk via CSS)
function useSeen<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) { setSeen(true); return }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold: 0.18 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return [ref, seen] as const
}

function Reveal({ as: Tag = 'div', className = '', children, ...rest }: { as?: 'div' | 'section' | 'article'; className?: string; children: ReactNode; id?: string; 'data-nav'?: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  return <Tag ref={ref} className={className + (seen ? ' reveal' : '')} {...rest}>{children}</Tag>
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const range = (p: number, a: number, b: number) => clamp01((p - a) / (b - a))
const ease = (t: number) => 1 - Math.pow(1 - t, 3)
const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/* ------------------------------------------------------------- mockup HP */

type Scene = 'comment' | 'reply' | 'dm' | 'link' | 'ai' | 'tt' | 'hide' | 'ms'

// Ikon kecil khas aplikasi (garis tipis seperti UI Instagram/TikTok)
const IG: Record<string, string> = {
  heart: 'M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z',
  bubble: 'M20.5 11.6a8.4 8.4 0 0 1-12.4 7.4L3.5 20.5l1.5-4.4a8.4 8.4 0 1 1 15.5-4.5z',
  send: 'M21.5 3 3 10.2l7.2 3 3 7.3zM10.2 13.2 21.5 3',
  save: 'M18.5 21 12 15.6 5.5 21V3.5h13z',
  back: 'M15 5l-7 7 7 7',
  phone: 'M6.6 3.5h3l1.5 4-2 1.3a11 11 0 0 0 6.1 6.1l1.3-2 4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z',
  cam: 'M3.5 7h12v10h-12zM15.5 10.5 20.5 7.5v9l-5-3',
  plus: 'M12 4v16M4 12h16',
  x: 'M6 6l12 12M18 6 6 18',
  img: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
  mic: 'M12 3.5a2.8 2.8 0 0 1 2.8 2.8v5.4a2.8 2.8 0 0 1-5.6 0V6.3A2.8 2.8 0 0 1 12 3.5zM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5',
}
function G({ n, s = 18, fill }: { n: keyof typeof IG; s?: number; fill?: string }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill={fill || 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={IG[n]} /></svg>
}

type Cm = { av: string; who: string; t: string; time: string; likes?: number; own?: boolean; reply?: boolean; d?: number; hidden?: boolean }
function Comment({ c }: { c: Cm }) {
  return (
    <div className={'ig-cm' + (c.reply ? ' rep' : '') + (c.hidden ? ' hid' : '')} style={{ animationDelay: (c.d || 0) + 's' }}>
      <img src={c.av} alt="" />
      <div className="ig-cm-b">
        <div className="ig-cm-u">{c.who}{c.own && <span className="own">Kreator</span>}<span className="tm">{c.time}</span></div>
        <div className="ig-cm-t">{c.t}</div>
        {c.hidden ? <div className="ig-cm-a hidtag">Disembunyikan otomatis</div> : <div className="ig-cm-a">{c.likes ? c.likes + ' suka' : ''}<span>Balas</span></div>}
      </div>
      <span className="ig-cm-h"><G n="heart" s={12} /></span>
    </div>
  )
}

const STORIES = [['/lp/av/5.webp', 'Kamu'], ['/lp/av/2.webp', 'nadia.r'], ['/lp/av/4.webp', 'dimas.k'], ['/lp/av/3.webp', 'tika.w'], ['/lp/av/1.webp', 'salsa.mp']]

function PhoneScreen({ scene }: { scene: Scene }) {
  const tt = scene === 'tt' || scene === 'hide'
  const feed = scene === 'comment' || scene === 'reply'
  const ms = scene === 'ms'
  return (
    <div className={'phone-m' + (tt ? ' dark' : '')} aria-hidden>
      <div className="phone-scr">
        <div className="ph-status"><span>9:41</span><span className="sig"><i /><i /><i /></span></div>

        {feed && <div className="ig-app" key={scene}>
          <div className="ig-top"><span className="ig-wm">Instagram</span><span className="ig-ic"><G n="heart" /><G n="send" /></span></div>
          <div className="ig-stories">{STORIES.map(([src, n], i) => <span key={n} className={'st' + (i ? ' ig-ring' : '')}><img src={src} alt="" /><small>{n}</small></span>)}</div>
          <div className="ig-post">
            <div className="ig-ph"><img src="/lp/av/5.webp" alt="" /><b>warungsenja</b><span className="dots">&middot;&middot;&middot;</span></div>
            <img className="ig-img" src="/lp/kuliner.webp" alt="" loading="lazy" />
            <div className="ig-act"><G n="heart" /><G n="bubble" /><G n="send" /><span className="sp" /><G n="save" /></div>
            <div className="ig-cap"><b>warungsenja</b> Menu baru minggu ini. Komen "harga" buat daftar lengkapnya.</div>
          </div>
          <div className="ig-dim" />
          <div className="ig-sheet">
            <i className="grab" />
            <div className="ig-sh-h">Komentar<G n="send" s={16} /></div>
            <div className="ig-sh-b">
              <Comment c={{ av: '/lp/av/1.webp', who: 'salsa.mp', t: 'wah kelihatan enak banget', time: '2j', likes: 12 }} />
              <Comment c={{ av: '/lp/av/2.webp', who: 'nadia.r', t: 'harga kak?', time: '1m', d: .35 }} />
              {scene === 'reply' && <Comment c={{ av: '/lp/av/5.webp', who: 'warungsenja', own: true, reply: true, t: '@nadia.r Cek DM ya kak, sudah dikirim', time: 'baru', d: .8 }} />}
              {scene === 'comment' && <Comment c={{ av: '/lp/av/4.webp', who: 'dimas.k', t: 'harga dong', time: 'baru', d: .8 }} />}
            </div>
            <div className="ig-input"><img src="/lp/av/5.webp" alt="" /><span>Tambahkan komentar untuk warungsenja...</span></div>
          </div>
        </div>}

        {!feed && !tt && <div className={'ig-app dm' + (ms ? ' ms' : '')} key={scene}>
          {ms
            ? <div className="ig-dmh"><G n="back" s={20} /><img src="/lp/av/1.webp" alt="" /><div><b>Salsa Putri</b><small>Messenger</small></div><span className="ig-ic"><G n="phone" /><G n="cam" /></span></div>
            : <div className="ig-dmh"><G n="back" s={20} /><img src="/lp/av/2.webp" alt="" /><div><b>nadia.r</b><small>Aktif sekarang</small></div><span className="ig-ic"><G n="phone" /><G n="cam" /></span></div>}
          <div className="ph-body">
            {(scene === 'dm' || scene === 'link') && <>
              <div className="m sys"><G n="bubble" s={12} /> membalas komentarmu "harga kak?"</div>
              <div className="m out">Halo Nadia! Makasih udah komen. Tekan tombol di bawah ya, daftar harganya aku kirim.</div>
              <div className="m btn" style={{ animationDelay: '.3s' }}>Kirim daftar harga</div>
              {scene === 'link' && <>
                <div className="m in" style={{ animationDelay: '.6s' }}>Kirim daftar harga</div>
                <div className="m out" style={{ animationDelay: '1s' }}>Ini menu + harganya kak: warungsenja.id/menu</div>
                <div className="m sys" style={{ animationDelay: '1.4s' }}><Icon name="clock" size={12} /> follow-up terjadwal 2 jam lagi</div>
              </>}
            </>}
            {ms && <>
              <div className="m sys"><Icon name="link" size={12} /> membuka link m.me dari QR di meja</div>
              <div className="m out">Halo Salsa! Selamat datang di Warung Senja. Mau lihat apa dulu?</div>
              <div className="m btn" style={{ animationDelay: '.3s' }}>Lihat menu</div>
              <div className="m in" style={{ animationDelay: '.7s' }}>jadwal buka?</div>
              <div className="m out" style={{ animationDelay: '1.1s' }}>Buka tiap hari 10.00 sampai 22.00 kak. Mau reservasi meja?</div>
              <div className="m btn" style={{ animationDelay: '1.4s' }}>Reservasi meja</div>
            </>}
            {scene === 'ai' && <>
              <div className="m in">kak yang pedas level 3 masih ada? bisa antar ke Ketintang?</div>
              <div className="m typing" style={{ animationDelay: '.3s' }}><i /><i /><i /></div>
              <div className="m out" style={{ animationDelay: '1.2s' }}>Masih ada kak. Antar ke Ketintang bisa, ongkir Rp 8rb. Mau pesan berapa porsi?</div>
              <div className="m sys" style={{ animationDelay: '1.5s' }}><Icon name="spark" size={12} /> dijawab AI dari info produkmu</div>
            </>}
          </div>
          <div className="ig-dmin"><span className="cam"><G n="cam" s={15} /></span><span className="ph">Kirim pesan...</span><G n="mic" s={18} /><G n="img" s={18} /></div>
        </div>}

        {tt && <div className="ig-app tt" key={scene}>
          <img className="tt-vid" src="/lp/kuliner.webp" alt="" loading="lazy" />
          <div className="tt-side"><span><G n="heart" s={22} fill="currentColor" /><small>8,4K</small></span><span><G n="bubble" s={22} fill="currentColor" /><small>312</small></span><span><G n="send" s={22} /><small>Bagikan</small></span></div>
          <div className="ig-sheet tt-sheet">
            <div className="ig-sh-h tt-h"><span />312 komentar<G n="x" s={16} /></div>
            <div className="ig-sh-b">
              <Comment c={{ av: '/lp/av/1.webp', who: 'salsa.mp', t: 'ini buka sampai jam berapa kak?', time: '5m', likes: 24 }} />
              <Comment c={{ av: '/lp/av/5.webp', who: 'warungsenja', own: true, reply: true, t: 'Sampai jam 10 malam kak, info lengkap di bio', time: 'baru', d: .4 }} />
              <Comment c={{ av: '/lp/av/3.webp', who: 'tika.w', t: 'bisa reservasi buat 10 orang?', time: '1m', d: .7 }} />
              {scene === 'tt' && <Comment c={{ av: '/lp/av/5.webp', who: 'warungsenja', own: true, reply: true, t: 'Bisa kak, cek link reservasi di bio ya', time: 'baru', d: 1.1 }} />}
              {scene === 'hide' && <Comment c={{ av: '/lp/av/4.webp', who: 'akun.promo99', t: 'promo slot gacor klik link', time: 'baru', d: 1.1, hidden: true }} />}
            </div>
            <div className="ig-input"><img src="/lp/av/5.webp" alt="" /><span>Tambah komentar...</span></div>
          </div>
        </div>}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- sections */

// Simulasi yang melayang di atas HP pria tidur: komentar masuk, dibalas otomatis, lalu uang masuk.
// Nama dan nominal hanya contoh (ditandai di hero).
type Ev = { k: 'cm' | 'bot' | 'pay'; app: string; t: string; s: string; av?: string }
const HERO_FEED: Ev[] = [
  { k: 'cm', app: 'Instagram', av: '/lp/av/2.webp', t: 'nadia.r berkomentar', s: 'harga kak?' },
  { k: 'bot', app: 'Wanychat', t: 'Dibalas otomatis · 3 detik', s: 'Katalog + daftar harga terkirim ke DM' },
  { k: 'pay', app: 'm-Banking', t: 'Uang masuk Rp 149.000', s: 'Transfer dari NADIA R' },
  { k: 'cm', app: 'Messenger', av: '/lp/av/4.webp', t: 'Dimas Kurnia mengirim pesan', s: 'size L masih ada?' },
  { k: 'bot', app: 'Wanychat', t: 'Dijawab AI · 2 detik', s: 'Masih ada, kak. Ini link checkout-nya' },
  { k: 'pay', app: 'm-Banking', t: 'Uang masuk Rp 89.000', s: 'Transfer dari DIMAS K' },
  { k: 'cm', app: 'Instagram', av: '/lp/av/3.webp', t: 'tika.w berkomentar di reels', s: 'mau 2 ya kak' },
  { k: 'bot', app: 'Wanychat', t: 'Dibalas otomatis · 4 detik', s: 'Link pesanan 2 pcs terkirim' },
  { k: 'pay', app: 'm-Banking', t: 'Uang masuk Rp 238.000', s: 'Transfer dari TIKA W' },
]
// Posisi kartu: 0 = terbaru (paling bawah, dekat HP), lalu naik dan memudar
const SLOT = [{ y: 0, s: 1, o: 1 }, { y: -76, s: 0.97, o: 1 }, { y: -96, s: 0.9, o: 0.4 }, { y: -108, s: 0.84, o: 0 }]

function Hero({ signedIn }: { signedIn: boolean }) {
  const [n, setN] = useState(2)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setN((x) => x + 1), 2600)
    return () => clearInterval(t)
  }, [])
  const shown = [n - 3, n - 2, n - 1, n].filter((x) => x >= 0)
  return (
    <section className="hero" data-nav="photo">
      <div className="hero-stage">
        <picture className="hero-photo">
          <source media="(max-width: 860px)" srcSet="/lp/hero-tidur-m.webp" />
          <img src="/lp/hero-tidur.webp" alt="Pemilik toko tidur nyenyak, HP di meja samping tetap menerima pesanan" {...{ fetchpriority: 'high' }} />
        </picture>
        <div className="notifs" aria-hidden>
          {shown.map((idx) => {
            const e = HERO_FEED[idx % HERO_FEED.length]
            const sl = SLOT[n - idx]
            return (
              <div key={idx} className={'nt ' + e.k + ' s' + (n - idx)} style={{ '--y': sl.y + 'px', '--s': sl.s, '--o': sl.o } as CSSProperties}>
                <span className="ic">{e.k === 'pay' ? 'Rp' : <img src={e.k === 'cm' ? e.av : '/brand/wanychat.png'} alt="" />}</span>
                <span className="bd"><span className="hd"><span>{e.app}</span><span>sekarang</span></span><b>{e.t}</b><span className="tx">{e.s}</span></span>
              </div>
            )
          })}
        </div>
        <span className="hero-sim label">Simulasi · nama dan nominal contoh</span>
      </div>
      <div className="hero-copy">
        <h1 className="display">
          <span className="ln"><span>Kamu tidur pulas,</span></span>
          <span className="ln"><span>komen tetap terbalas.</span></span>
        </h1>
        <p className="lp-sub">Balas komentar dan DM Instagram, Facebook & Messenger, serta komentar TikTok otomatis, 24 jam. Mulai Rp 0, bayar dalam Rupiah.</p>
        <div className="hero-cta">
          <a className="pill pink" href={signedIn ? '#/dashboard' : '#/register'}>{signedIn ? 'Buka dasbor' : 'Coba gratis 14 hari'} <Icon name="arrow" size={16} /></a>
          <a className="pill white" href="#cara-kerja">Lihat cara kerja</a>
        </div>
      </div>
      <div className="hero-trust label">
        <span><img src="/brand/instagram.png" alt="" /><img src="/brand/facebook.png" alt="" />API resmi Meta</span>
        <span><img src="/brand/tiktok.png" alt="" />API resmi TikTok</span>
        <span><Icon name="shield" size={16} />Tanpa password akunmu</span>
      </div>
      <a className="hero-arrow" href="#contoh" aria-label="Gulir ke bawah"><Icon name="down" size={18} /></a>
    </section>
  )
}

const STRIP = [
  { img: '/lp/toko.webp', who: 'Toko fashion', c: 'Komentar "size" dijawab tabel ukuran' },
  { img: '/lp/kuliner.webp', who: 'Kuliner', c: 'Komentar "menu" dapat link pesan antar' },
  { img: '/lp/kreator.webp', who: 'Kreator', c: 'Komentar "mau" dapat link e-book' },
  { img: '/lp/live.webp', who: 'Live shopping', c: 'Komentar "keranjang" dapat link checkout' },
  { img: '/lp/cs.webp', who: 'Layanan jasa', c: 'Komentar "jadwal" dapat form booking' },
  { img: '/lp/pemilik.webp', who: 'Toko offline', c: 'Komentar "lokasi" dapat titik Maps' },
]

function ExampleStrip() {
  const row = STRIP.map((s) => (
    <div className="strip-item" key={s.c}>
      <img src={s.img} alt="" loading="lazy" />
      <div><span className="who label">{s.who}</span><div style={{ marginTop: 6, fontWeight: 500 }}>{s.c}</div></div>
    </div>
  ))
  return (
    <section className="strip" id="contoh" data-nav="white">
      <div className="strip-head"><span className="live" aria-hidden />Contoh automasi yang bisa kamu pasang hari ini</div>
      <div className="strip-track"><div className="marquee slow">{row}{row}</div></div>
    </section>
  )
}

const STEPS = [
  { scene: 'comment' as Scene, cap: 'Komentar masuk', h: 'Seseorang komentar "harga"', p: 'Di post, reels, post Page Facebook, atau video TikTok mana pun yang kamu pilih. Wanychat mengenali keyword-nya dalam hitungan detik.' },
  { scene: 'reply' as Scene, cap: 'Balasan publik', h: 'Komentarnya dibalas', p: 'Balasan publik dipilih acak dari beberapa variasi, jadi kolom komentar tetap terlihat natural dan ramai.' },
  { scene: 'dm' as Scene, cap: 'DM dengan tombol', h: 'DM berisi tombol terkirim', p: 'Pesan pertama sesuai aturan Instagram dan Messenger: satu DM per komentar, lengkap dengan tombol yang membuka percakapan.' },
  { scene: 'link' as Scene, cap: 'Link + follow-up', h: 'Link terkirim, follow-up dijadwalkan', p: 'Begitu tombol ditekan, katalog atau link checkout langsung masuk. Pengingat menyusul beberapa jam kemudian.' },
]

function Story({ signedIn, desktop }: { signedIn: boolean; desktop: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const p = useScrollProgress(ref, desktop)
  const raw = p * STEPS.length
  const i = Math.min(STEPS.length - 1, Math.floor(raw))
  const s = STEPS[i]
  const cta = <a className="pill ink block" href={signedIn ? '#/dashboard' : '#/register'}>Coba alur ini gratis <Icon name="arrow" size={16} /></a>
  return (
    <section className="story" id="cara-kerja" data-nav="sun">
      <div className="story-track only-d" ref={ref}>
        <div className="story-pin">
          <div className="story-left">
            <div className="pager" aria-hidden>{STEPS.map((_, j) => <i key={j} className={j === i ? 'on' : ''} />)}</div>
            <div className="story-text" key={i}>
              <div className="label" style={{ marginBottom: 18 }}>Langkah {i + 1} dari {STEPS.length}</div>
              <h2 className="display">{s.h}</h2>
              <p>{s.p}</p>
            </div>
            <div className="story-cta">{cta}</div>
          </div>
          <div className="story-right grid-bg">
            <PhoneScreen scene={s.scene} />
            <div className="caption-bar"><span>{s.cap}</span><span className="n">{i + 1}/{STEPS.length}</span><span className="prog" style={{ width: (raw >= STEPS.length ? 100 : (raw % 1) * 100) + '%' }} /></div>
          </div>
        </div>
      </div>
      <div className="lp-wrap story-mobile">
        <h2 className="display lp-h2 center" style={{ marginBottom: 12 }}>Dari komentar ke closing, otomatis</h2>
        {STEPS.map((st, j) => (
          <Reveal as="article" key={st.h} className="story-card">
            <div className="label">Langkah {j + 1}</div>
            <h3 className="display">{st.h}</h3>
            <p>{st.p}</p>
            <PhoneScreen scene={st.scene} />
          </Reveal>
        ))}
        {cta}
      </div>
    </section>
  )
}

const PLATFORMS = [
  { nm: 'Instagram', img: '/brand/instagram.png', p: 'Komentar jadi DM, tombol, balasan AI, follow-up, dan balas DM masuk.', k: 'Komentar · DM · AI' },
  { nm: 'Facebook', img: '/brand/facebook.png', p: 'Komentar di post Page jadi DM Messenger, balas DM ber-keyword, link m.me + QR, dan sembunyikan spam.', k: 'Komentar · Messenger' },
  { nm: 'TikTok', img: '/brand/tiktok.png', p: 'Balas komentar video otomatis dan sembunyikan komentar spam dari satu tempat.', k: 'Komentar · Moderasi' },
  { nm: 'Posting', icon: true, p: 'Unggah satu konten ke banyak akun Instagram dan TikTok, langsung atau terjadwal.', k: 'Multi-akun · Jadwal' },
]

const PlatformCards = memo(function PlatformCards() {
  return (
    <div className="plat">
      {PLATFORMS.map((x) => (
        <article key={x.nm} className="plat-card">
          <div className="nm">{x.img ? <img src={x.img} alt="" /> : <Icon name="send" size={28} />}{x.nm}</div>
          <p>{x.p}</p>
          <div className="label">{x.k}</div>
        </article>
      ))}
    </div>
  )
})

// Teks raksasa di atas foto; scroll memperbesar huruf "O" sampai lubangnya memenuhi layar, lalu kartu platform muncul
// Zoom masuk ke lubang huruf O kedua (indeks 2): pada skala ZS lubangnya menjadi jendela lilac
// tempat kartu muncul, dan badan huruf O tetap terlihat sebagai bingkai foto di kiri-kanan.
const ZK = 2, ZF = 0.5, ZY = 0.35, ZS = 16

function Zoom({ desktop, still }: { desktop: boolean; still: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const textRef = useRef<SVGTextElement>(null)
  const on = desktop && !still
  const p = useSmoothProgress(ref, on)
  const [box, setBox] = useState({ w: 1440, h: 900 })
  const [o, setO] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!on) return
    const f = () => setBox({ w: window.innerWidth, h: window.innerHeight })
    f()
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [on])
  const fs = Math.min(box.w * 0.15, box.h * 0.4)
  const base = box.h / 2 + fs * 0.34
  useEffect(() => {
    if (!on) return
    const measure = () => {
      const t = textRef.current
      if (!t || t.getNumberOfChars() < ZK + 2) return
      const a = t.getStartPositionOfChar(ZK).x
      const b = t.getEndPositionOfChar(ZK).x
      setO({ x: a + (b - a) * ZF, y: base - fs * ZY })
    }
    measure()
    document.fonts?.ready.then(measure)
  }, [on, box, fs, base])

  // Urutan: lapisan lilac muncul -> OTOMATIS masuk dari kiri -> zoom ke celah antar huruf;
  // huruf-hurufnya sendiri tertahan sebagai topeng foto di tepi layar sementara kartu muncul,
  // lalu zoom berlanjut sampai huruf keluar layar.
  const fadeIn = range(p, 0.02, 0.08)
  const slide = easeIO(range(p, 0.05, 0.22))
  const z1 = easeIO(range(p, 0.24, 0.6))
  const z2 = easeIO(range(p, 0.8, 0.98))
  // Fase keluar hanya membesar sedikit + memudar: di atas skala ~25 Chrome salah merender teks
  // di dalam <mask> (layar mendadak penuh foto).
  const s = Math.pow(ZS, z1) * Math.pow(1.25, z2)
  const cx = o?.x ?? box.w / 2
  const cy = o?.y ?? box.h / 2
  const cards = range(p, 0.5, 0.68)
  const { w, h } = box
  return (
    <>
      <section className="zoom only-d" data-nav={cards > 0.3 ? 'lilac' : 'photo'} ref={ref}>
        <div className="zoom-pin">
          <img className="zoom-photo" src="/lp/hero.webp" alt="" loading="lazy" style={{ opacity: 1 - fadeIn }} />
          <div className={'zoom-reveal grid-bg' + (cards > 0.6 ? ' on' : '')} style={{ opacity: cards }}>
            <h2 className="display" style={{ transform: `translateY(${(1 - cards) * 40}px)` }}>Satu dasbor untuk Instagram, Facebook, dan TikTok</h2>
            <div style={{ transform: `translateY(${(1 - cards) * 70}px)` }}><PlatformCards /></div>
          </div>
          <svg className="zoom-svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
            <defs>
              <mask id="zm" maskUnits="userSpaceOnUse" x="0" y="0" width={w} height={h}>
                <rect width={w} height={h} fill="#000" />
                <g transform={`translate(${(slide - 1) * w} 0)`}>
                  <g transform={`translate(${cx + (w / 2 - cx) * z1} ${cy + (h / 2 - cy) * z1}) scale(${s}) translate(${-cx} ${-cy})`}>
                    <text x={w / 2} y={base} textAnchor="middle" fontSize={fs} fill="#fff">OTOMATIS</text>
                  </g>
                </g>
              </mask>
            </defs>
            <image href="/lp/hero.webp" x="0" y="0" width={w} height={h} preserveAspectRatio="xMidYMid slice" mask="url(#zm)" opacity={fadeIn * (1 - z2)} />
            {/* Salinan tak terlihat untuk mengukur posisi huruf (teks di dalam <mask> tidak diukur dengan font yang benar) */}
            <text ref={textRef} x={w / 2} y={base} textAnchor="middle" fontSize={fs} visibility="hidden">OTOMATIS</text>
          </svg>
          <div className="label" style={{ position: 'absolute', left: 0, right: 0, bottom: 40, textAlign: 'center', opacity: slide * (1 - range(p, 0.26, 0.34)) }}>
            Tim kecil, balasan tetap secepat tim besar
          </div>
        </div>
      </section>
      <section className="zoom-static only-m" data-nav="lilac">
        <picture>
          <source media="(max-width: 700px)" srcSet="/lp/hero-m.webp" />
          <img src="/lp/hero.webp" alt="" loading="lazy" />
        </picture>
        <div className="lp-wrap">
          <h2 className="display">Satu dasbor untuk Instagram, Facebook, dan TikTok</h2>
          <PlatformCards />
        </div>
      </section>
    </>
  )
}

const BEFORE = ['Komentar tenggelam di notifikasi', 'DM baru dibalas besok pagi', 'Link dikirim ulang satu per satu', 'Calon pembeli pindah ke toko lain']
const AFTER = ['Balasan dalam hitungan detik', 'Tombol katalog langsung di DM', 'Follow-up terjadwal sendiri', 'Jalan 24 jam, juga hari libur']

function BaCard({ after, signedIn }: { after?: boolean; signedIn: boolean }) {
  const items = after ? AFTER : BEFORE
  return (
    <Reveal as="article" className={'ba-card ' + (after ? 'after' : 'before')}>
      <div className="k label">{after ? 'Sesudah' : 'Sebelum'}</div>
      <h3 className="display">
        {after ? <>Pakai Wanychat
          <svg className="scribble" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden><path d="M30 64C40 22 170 8 280 18c92 8 118 40 92 66-34 32-196 34-286 14C30 86 18 58 60 40" /></svg>
        </> : 'Balas manual'}
      </h3>
      <ul className="ba-list">
        {items.map((t) => <li key={t}>{t}<span className="tick"><Icon name={after ? 'check' : 'x'} size={13} stroke={2.5} /></span></li>)}
      </ul>
      {after
        ? <a className="pill sun block" href={signedIn ? '#/dashboard' : '#/register'}>Mulai gratis <Icon name="arrow" size={16} /></a>
        : <span className="pill line block" aria-hidden style={{ opacity: 0.45, pointerEvents: 'none' }}>Capek, kan?</span>}
    </Reveal>
  )
}

function BeforeAfter({ signedIn, desktop, still }: { signedIn: boolean; desktop: boolean; still: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const p = useScrollProgress(ref, desktop && !still)
  const m = ease(range(p, 0.25, 0.75))
  const shift = `calc(${m} * (min(560px, 46vw) + 20px) / 2)`
  return (
    <section className="sec" data-nav="cream" style={{ paddingBottom: desktop ? 40 : undefined }}>
      <Reveal className="lp-wrap center">
        <img className="sticker" src="/lp/ic/follow-up.svg" alt="" />
        <h2 className="display lp-h2 rv">Balas manual itu melelahkan</h2>
        <p className="lp-sub rv">Setiap komentar yang terlambat dibalas adalah pembeli yang bertanya ke toko sebelah.</p>
      </Reveal>
      <div className="ba-cards only-d" ref={ref}>
        <div className="ba-pin">
          <div style={{ transform: `translateX(${shift}) scale(${1 - m * 0.08})`, opacity: 1 - m * 0.6, display: 'flex' }}><BaCard signedIn={signedIn} /></div>
          <div style={{ transform: `translateX(calc(-1 * ${shift}))`, display: 'flex', position: 'relative', zIndex: 2 }}><BaCard after signedIn={signedIn} /></div>
        </div>
      </div>
      <div className="lp-wrap ba-stack only-m" style={{ marginTop: 40 }}>
        <BaCard signedIn={signedIn} />
        <BaCard after signedIn={signedIn} />
      </div>
    </section>
  )
}

const TABS: { id: Scene; t: string; k: string; cap: string }[] = [
  { id: 'dm', t: 'Komentar jadi DM', k: 'Instagram', cap: 'Pilih keyword dan postingan. Setiap komentar yang cocok dibalas publik lalu dikirimi DM berisi tombol.' },
  { id: 'link', t: 'Tombol dan follow-up', k: 'Instagram', cap: 'Tombol membuka percakapan 24 jam, jadi link, katalog, dan pengingat bisa terkirim tanpa melanggar aturan Instagram.' },
  { id: 'ai', t: 'Balasan AI', k: 'Instagram', cap: 'Tulis info produkmu sekali. Pertanyaan di luar keyword dijawab AI dengan bahasa santai, sesuai data yang kamu isi.' },
  { id: 'ms', t: 'Messenger & link m.me', k: 'Messenger', cap: 'Pasang link m.me atau QR code-nya di meja, struk, atau bio. Yang membukanya langsung disambut pesan dan tombol, dan DM ber-keyword di Messenger dijawab otomatis.' },
  { id: 'tt', t: 'Balas komentar TikTok', k: 'TikTok', cap: 'Komentar video TikTok dibalas otomatis berdasarkan keyword, dengan beberapa variasi balasan.' },
  { id: 'hide', t: 'Sembunyikan spam', k: 'TikTok · Facebook', cap: 'Komentar di TikTok dan Page Facebook berisi kata yang kamu tandai, seperti promo judi atau link aneh, langsung disembunyikan.' },
]

function FeatureTabs({ signedIn }: { signedIn: boolean }) {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setTimeout(() => setI((x) => (x + 1) % TABS.length), 7000)
    return () => clearTimeout(t)
  }, [i, paused])
  const tab = TABS[i]
  return (
    <section className="sec tight" id="fitur" data-nav="cream">
      <Reveal className="lp-wrap center" >
        <img className="sticker" src="/lp/ic/tombol-dm.svg" alt="" />
        <h2 className="display lp-h2 rv">Pilih automasinya, lihat hasilnya</h2>
        <p className="lp-sub rv" style={{ marginBottom: 48 }}>Semua bisa diatur dari HP, tanpa coding, tanpa template bahasa Inggris.</p>
      </Reveal>
      <div className="lp-wrap">
        <div className={'tabs-panel grid-bg' + (paused ? ' paused' : '')} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          <div className="ftabs" role="tablist" aria-label="Contoh automasi">
            <h3>Automasi</h3>
            {TABS.map((t, j) => (
              <button key={t.id} role="tab" aria-selected={j === i} className={'ftab' + (j === i ? ' on' : '')} onClick={() => setI(j)}>
                <b>{t.t}</b>
                <span className="label"><img src={t.k.startsWith('TikTok') ? '/brand/tiktok.png' : t.k === 'Messenger' ? '/brand/facebook.png' : '/brand/instagram.png'} alt="" width={12} height={12} />{t.k}</span>
                <span className="tbar" />
              </button>
            ))}
            <a className="pill ink block" style={{ marginTop: 16 }} href={signedIn ? '#/dashboard' : '#/register'}>Buat automasi <Icon name="arrow" size={16} /></a>
          </div>
          <div className="tabs-phone"><PhoneScreen scene={tab.id} /></div>
          <div className="tabs-cap" key={i}><div className="label">{tab.k}</div>{tab.cap}</div>
        </div>
      </div>
    </section>
  )
}

function Features() {
  return (
    <section className="sec tight" data-nav="cream" style={{ paddingTop: 40 }}>
      <div className="lp-wrap">
        <Reveal className="feat">
          {FEATURES.map((f) => (
            <article key={f.title} className="rv">
              <img src={f.icon} alt="" loading="lazy" width={52} height={52} />
              <h3>{f.title}</h3>
              <p>{f.desc}</p>
            </article>
          ))}
        </Reveal>
      </div>
    </section>
  )
}

const WHO = [
  { img: '/lp/toko.webp', k: 'Toko online', bg: 'var(--sun)', t: 'Jualan dari komentar', p: 'Katalog, ukuran, dan link checkout terkirim tanpa admin begadang.' },
  { img: '/lp/kreator.webp', k: 'Kreator', bg: 'var(--pink)', t: 'Bagikan link ke ribuan fans', p: 'Komentar "mau" langsung dapat e-book, preset, atau link affiliate.' },
  { img: '/lp/kuliner.webp', k: 'Kuliner & jasa', bg: 'var(--mint)', t: 'Pesanan tanpa antre chat', p: 'Menu, jam buka, dan form booking dikirim saat ada yang bertanya.' },
]

function Who() {
  return (
    <section className="sec" data-nav="white" style={{ background: '#fff' }}>
      <Reveal className="lp-wrap center">
        <h2 className="display lp-h2 rv">Dipakai untuk apa saja?</h2>
        <p className="lp-sub rv">Selama pembelimu bertanya lewat komentar, Wanychat bisa membalasnya.</p>
        <div className="who-grid">
          {WHO.map((w) => (
            <article key={w.k} className="who-card rv" style={{ background: 'var(--cream)', textAlign: 'left' }}>
              <div className="ph"><img src={w.img} alt="" loading="lazy" /></div>
              <div className="tx">
                <span className="label" style={{ background: w.bg }}>{w.k}</span>
                <h3>{w.t}</h3>
                <p>{w.p}</p>
              </div>
            </article>
          ))}
        </div>
      </Reveal>
    </section>
  )
}

function ThreeSteps({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="sec" data-nav="cream">
      <Reveal className="lp-wrap center">
        <img className="sticker" src="/lp/ic/izin.svg" alt="" />
        <h2 className="display lp-h2 rv">Jalan dalam 3 langkah</h2>
        <p className="lp-sub rv">Kebanyakan pengguna selesai menyiapkan automasi pertama dalam 5 menit.</p>
        <div className="steps3" style={{ textAlign: 'left' }}>
          <article className="step3 rv">
            <div className="vis v2" style={{ borderRadius: 20 }}>
              <div className="chain">
                <span className="c"><img src="/brand/instagram.png" alt="" /></span>
                <span className="lnk"><Icon name="link" size={16} /></span>
                <span className="c" style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: 22 }}>W</span>
                <span className="lnk"><Icon name="link" size={16} /></span>
                <span className="c"><img src="/brand/facebook.png" alt="" /></span>
                <span className="lnk"><Icon name="link" size={16} /></span>
                <span className="c"><img src="/brand/tiktok.png" alt="" /></span>
              </div>
            </div>
            <h3>1. Hubungkan akun</h3>
            <p>Lewat halaman izin resmi Instagram, Facebook, dan TikTok. Password tidak pernah kami lihat.</p>
          </article>
          <article className="step3 rv">
            <div className="vis v3" style={{ borderRadius: 20 }}>
              <div className="rule-row"><span>harga, pricelist</span><span className="t">DM KATALOG</span></div>
              <div className="rule-row"><span>size, ukuran</span><span className="t">DM TABEL</span></div>
              <div className="rule-row"><span>lokasi, alamat</span><span className="t">DM MAPS</span></div>
            </div>
            <h3>2. Tulis keyword dan pesan</h3>
            <p>Atau pakai template siap jalan, lalu ubah kalimatnya sesuai gaya tokomu.</p>
          </article>
          <article className="step3 rv">
            <div className="vis v1 grid-bg" style={{ borderRadius: 20 }}>
              <span className="pill ink">Aktifkan automasi</span>
              <svg className="cursor" viewBox="0 0 24 24" aria-hidden><path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#161514" strokeWidth="1.6" strokeLinejoin="round" /></svg>
            </div>
            <h3>3. Aktifkan</h3>
            <p>Wanychat langsung bekerja 24 jam. Pantau semua balasan dari menu Aktivitas.</p>
          </article>
        </div>
        <div className="cta-pair">
          <a className="pill ink" href={signedIn ? '#/dashboard' : '#/register'}>Mulai gratis <Icon name="arrow" size={16} /></a>
          <a className="pill line" href="#harga">Lihat harga</a>
        </div>
      </Reveal>
    </section>
  )
}

function Pricing({ signedIn }: { signedIn: boolean }) {
  const [plans, setPlans] = useState<Plan[]>(DEFAULT_PLANS)
  const [topups, setTopups] = useState(DEFAULT_TOPUPS)
  useEffect(() => { loadPublicCatalog().then((c) => { setPlans(c.plans); setTopups(c.topups) }) }, [])
  const cheapest = topups.reduce((a, b) => (b.price < a.price ? b : a), topups[0])
  const pro = plans.find((p) => p.id === 'pro') || plans[plans.length - 1]
  const cta = (p: Plan) => (signedIn ? (p.price ? '#/billing?plan=' + p.id : '#/dashboard') : '#/register')
  return (
    <section className="sec" id="harga" data-nav="cream" style={{ background: 'var(--stone)' }}>
      <Reveal className="lp-wrap">
        <div className="center">
          <h2 className="display lp-h2 rv">Harga jujur, dalam Rupiah</h2>
          <p className="lp-sub rv">Mulai gratis, atau coba Pro 14 hari tanpa kartu. Naik paket kalau DM-nya sudah ramai. Tanpa tagihan otomatis.</p>
        </div>
        <div className="plans">
          {plans.map((p) => {
            const look = LOOK[p.id] || { pitch: '' }
            return (
              <article key={p.id} className={'plan-c rv' + (look.tag ? ' hot' : '')}>
                {look.tag && <span className="tag label">{look.tag}</span>}
                {look.tag && <MascotPeek />}
                <h3>{p.name}</h3>
                <div className="price">{rupiahShort(p.price)}<span>{p.price ? '/bulan' : ''}</span></div>
                {look.pitch && <p className="pitch">{look.pitch}</p>}
                <ul>{planFeatures(p).map((f) => <li key={f}><Icon name="check" size={15} stroke={2.4} />{f}</li>)}</ul>
                <a className={'pill block ' + (look.tag ? 'ink' : 'line')} href={cta(p)}>{p.price ? 'Pilih ' + p.name : 'Mulai gratis'}</a>
              </article>
            )
          })}
        </div>
        <p className="swipe-hint label" aria-hidden>Geser untuk paket lain</p>
        {cheapest && <p className="plans-note">Top-up AI mulai {rupiahShort(cheapest.price)} untuk {fmt(cheapest.credits)} balasan, tidak hangus.</p>}
        <div className="vs">
          <h3>Wanychat vs ManyChat</h3>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead><tr><th></th><th>Wanychat</th><th>ManyChat</th></tr></thead>
              <tbody>{compare(pro).map(([k, a, b]) => <tr key={k}><td>{k}</td><td>{a}</td><td>{b}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="hint">Harga ManyChat dari halaman harga publik mereka (Oktober 2026), kurs ± Rp 18.000/USD.</p>
        </div>
      </Reveal>
    </section>
  )
}

function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section className="sec faq-sec" id="faq" data-nav="ink">
      <div className="lp-wrap">
        <h2 className="display lp-h2 center">Pertanyaan yang sering muncul</h2>
        <div className="faq-list">
          {FAQ.map((f, i) => (
            <div key={f.q} className={'faq-item' + (open === i ? ' open' : '')}>
              <button className="faq-q" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                {f.q}<Icon name="down" size={20} />
              </button>
              <div className="faq-a"><div><p>{f.a}</p></div></div>
            </div>
          ))}
        </div>
        <p className="center" style={{ marginTop: 40, color: 'rgba(253,248,236,.7)' }}>
          Masih ada pertanyaan? <a href="#/kontak" style={{ color: 'var(--sun)' }}>Hubungi kami</a>. <InstallButton className="linklike" />
        </p>
      </div>
    </section>
  )
}

export default function Landing({ signedIn }: { signedIn: boolean }) {
  const desktop = useMedia('(min-width: 1024px)')
  const still = useMedia('(prefers-reduced-motion: reduce)')
  // Datang dari halaman lain lewat /#harga dst: gulir ke bagian itu setelah landing dirender
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (/^(fitur|harga|faq|cara-kerja)$/.test(id)) document.getElementById(id)?.scrollIntoView()
  }, [])
  return (
    <div className="landing">
      <SiteNav signedIn={signedIn} home />
      <main>
        <Hero signedIn={signedIn} />
        <ExampleStrip />
        <section className="sec" data-nav="cream">
          <Reveal className="lp-wrap center">
            <img className="sticker" src="/lp/ic/komentar.svg" alt="" />
            <h2 className="display lp-h2 rv" style={{ maxWidth: '13em', margin: '0 auto' }}>Setiap komentar adalah calon pembeli</h2>
            <p className="lp-sub rv">Wanychat membalas komentar dan DM Instagram, Facebook & Messenger, serta komentar TikTok saat kamu sibuk, tidur, atau sedang live. Kamu cukup fokus closing.</p>
          </Reveal>
        </section>
        <Story signedIn={signedIn} desktop={desktop} />
        <Zoom desktop={desktop} still={still} />
        <BeforeAfter signedIn={signedIn} desktop={desktop} still={still} />
        <FeatureTabs signedIn={signedIn} />
        <Features />
        <Who />
        <ThreeSteps signedIn={signedIn} />
        <Pricing signedIn={signedIn} />
        <Faq />
      </main>
      <SiteFooter signedIn={signedIn} />
    </div>
  )
}
