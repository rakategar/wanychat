import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { SiteFooter, SiteNav } from '../components/Site'
import { InstallButton } from '../components/Install'
import { Icon } from '../components/Icon'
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
  { icon: '/lp/ic/postingan.svg', title: 'Pilih postingan', desc: 'Semua post atau reels tertentu saja.' },
  { icon: '/lp/ic/izin.svg', title: 'Izin resmi', desc: 'Tanpa password Instagram atau TikTok.' },
  { icon: '/lp/ic/analitik.svg', title: 'Analitik lead', desc: 'Post terlaris, jam ramai, lead terpanas.' },
  { icon: '/lp/ic/banyak-akun.svg', title: 'Banyak akun', desc: 'Pro 2 akun, Bisnis 5 akun per platform.' },
]

const compare = (pro: Plan): [string, string, string][] => [
  ['Harga paket menengah', `${rupiahShort(pro.price)} / bulan`, '± Rp 520rb / bulan (Pro, $29)'],
  ['Balasan AI', `Termasuk (${fmt(pro.ai)} / bulan) + top-up`, 'Add-on berbayar terpisah'],
  ['Instagram & TikTok', `${pro.accounts || 1} IG + ${pro.accounts || 1} TikTok (paket ${pro.name})`, 'Bayar per akun'],
  ['Bahasa & bantuan', 'Bahasa Indonesia', 'Bahasa Inggris'],
  ['Mata uang', 'Rupiah', 'Dolar AS (USD)'],
]

export const FAQ = [
  {
    q: 'Akun Instagram pribadi bisa?',
    a: <>Instagram hanya mengizinkan balas otomatis untuk akun <b>Profesional</b> (Kreator atau Bisnis). Mengubahnya gratis dan cuma 1 menit:
      buka Profil, ketuk menu, pilih <b>Pengaturan dan privasi</b>, lalu <b>Jenis akun dan alat</b>, lalu <b>Beralih ke akun profesional</b> dan pilih <b>Kreator</b>.
      Pengikut, postingan, dan DM tetap sama. Akun tidak boleh privat.</>,
  },
  {
    q: 'Ada free trial?',
    a: <>Ada. Akun baru bisa mencoba paket <b>Pro</b> gratis 14 hari: follow-up, balasan AI, dan persona AI, dengan kuota 1.000 DM dan 100 balasan AI selama trial.
      Daftar, hubungkan akun Instagram atau TikTok, lalu tekan <b>Mulai free trial</b> di Beranda. Tanpa kartu dan tidak ditagih otomatis.
      Trial berlaku sekali untuk setiap akun Instagram/TikTok, jadi akun yang sudah pernah trial tidak bisa trial lagi lewat email lain.</>,
  },
  {
    q: 'Daftarnya pakai apa?',
    a: <>Cukup email atau akun Google. Setelah masuk, hubungkan akun Instagram dan/atau TikTok dari dasbor.</>,
  },
  {
    q: 'Apakah aman? Password Instagram/TikTok saya disimpan?',
    a: <>Tidak. Akun dihubungkan lewat halaman izin resmi Instagram (Meta) dan TikTok, yang hanya memberi izin terbatas. Izin bisa dicabut kapan saja.</>,
  },
  {
    q: 'Kenapa harus pakai tombol di DM?',
    a: <>Aturan Instagram: ke orang yang belum pernah chat, kamu hanya boleh kirim 1 DM per komentar. Saat dia menekan tombol, terbuka jendela chat 24 jam, jadi link dan follow-up bisa terkirim.</>,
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
    a: <>Bisa. Paket <b>Pro</b> untuk 2 akun dan <b>Bisnis</b> untuk 5 akun per platform, jadi Pro bisa 2 Instagram + 2 TikTok. Paket Gratis pun bisa 1 Instagram + 1 TikTok. Tambahkan dari menu akun di dasbor.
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

/* ------------------------------------------------------------- mockup HP */

type Scene = 'comment' | 'reply' | 'dm' | 'link' | 'ai' | 'tt' | 'hide'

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

        {!feed && !tt && <div className="ig-app dm" key={scene}>
          <div className="ig-dmh"><G n="back" s={20} /><img src="/lp/av/2.webp" alt="" /><div><b>nadia.r</b><small>Aktif sekarang</small></div><span className="ig-ic"><G n="phone" /><G n="cam" /></span></div>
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

/* ------------------------------------------------------------------ hero */

// Simulasi yang melayang di atas HP: komentar masuk, dibalas otomatis, lalu uang masuk.
// Nama dan nominal hanya contoh (ditandai di bawah foto).
type Ev = { k: 'cm' | 'bot' | 'pay'; app: string; t: string; s: string; av?: string }
const NIGHT_FEED: Ev[] = [
  { k: 'cm', app: 'Instagram', av: '/lp/av/2.webp', t: 'nadia.r berkomentar', s: '"harga kak?"' },
  { k: 'bot', app: 'Wanychat', t: 'Dibalas otomatis, 3 detik', s: 'DM katalog + harga terkirim ke nadia.r' },
  { k: 'pay', app: 'm-Banking', t: 'Uang masuk Rp 149.000', s: 'Transfer dari NADIA R' },
  { k: 'cm', app: 'Instagram', av: '/lp/av/4.webp', t: 'dimas.k mengirim DM', s: '"size L masih ada?"' },
  { k: 'bot', app: 'Wanychat', t: 'Dijawab AI, 2 detik', s: '"Masih ada, kak. Ini link checkout-nya"' },
  { k: 'pay', app: 'm-Banking', t: 'Uang masuk Rp 89.000', s: 'Transfer dari DIMAS K' },
  { k: 'cm', app: 'Instagram', av: '/lp/av/3.webp', t: 'tika.w berkomentar di reels', s: '"mau 2 ya kak"' },
  { k: 'bot', app: 'Wanychat', t: 'Dibalas otomatis, 4 detik', s: 'Link pesanan 2 pcs terkirim ke tika.w' },
  { k: 'pay', app: 'm-Banking', t: 'Uang masuk Rp 238.000', s: 'Transfer dari TIKA W' },
]
const SLOT = [{ y: 0, s: 1, o: 1 }, { y: -82, s: 0.97, o: 1 }, { y: -104, s: 0.9, o: 0.42 }, { y: -116, s: 0.84, o: 0 }]

function NotifIcon({ e }: { e: Ev }) {
  if (e.k === 'cm') return <span className="ic"><img src={e.av} alt="" /></span>
  if (e.k === 'bot') return <span className="ic"><img src="/brand/wanychat.png" alt="" /></span>
  return <span className="ic rp">Rp</span>
}

function Hero({ signedIn }: { signedIn: boolean }) {
  const [n, setN] = useState(2)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setN((x) => x + 1), 2600)
    return () => clearInterval(t)
  }, [])
  const shown = [n - 3, n - 2, n - 1, n].filter((x) => x >= 0)
  const min = 14 + (n - 2) * 3
  const clock = `0${2 + Math.floor(min / 60) % 4}.${String(min % 60).padStart(2, '0')}`
  return (
    <section className="hero" data-nav="ink">
      <div className="stars" aria-hidden />
      <div className="lp-wrap hero-in">
        <div className="hero-copy">
          <span className="eyebrow"><i />Instagram &amp; TikTok, 24 jam</span>
          <h1 className="display">
            <span className="ln"><span>Kamu tidur,</span></span>
            <span className="ln"><span>Wanychat tetap</span></span>
            <span className="ln"><span><mark>jualan.</mark></span></span>
          </h1>
          <p className="lp-sub">Komentar dan DM Instagram serta komentar TikTok dibalas otomatis, lengkap dengan link katalog dan checkout. Mulai Rp 0, bayar dalam Rupiah.</p>
          <div className="hero-cta">
            <a className="pill pink" href={signedIn ? '#/dashboard' : '#/register'}>{signedIn ? 'Buka dasbor' : 'Coba gratis 14 hari'} <Icon name="arrow" size={16} /></a>
            <a className="pill ghost" href="#cara-kerja">Lihat cara kerja</a>
          </div>
          <div className="hero-trust">
            <span><img src="/brand/instagram.png" alt="" />API resmi Meta</span>
            <span><img src="/brand/tiktok.png" alt="" />API resmi TikTok</span>
            <span><Icon name="shield" size={15} />Tanpa password akunmu</span>
          </div>
        </div>
        <div className="hero-win">
          <div className="hero-frame">
            <picture>
              <source media="(max-width: 700px)" srcSet="/lp/malam-m.webp" />
              <img src="/lp/malam.webp" width={1116} height={866} alt="Pemilik toko tidur nyenyak, HP di meja samping tetap menerima pesanan" {...{ fetchpriority: 'high' }} />
            </picture>
            <span className="zz" aria-hidden><i>z</i><i>z</i><i>z</i></span>
            <span className="hero-clock" aria-hidden><Icon name="clock" size={13} />{clock}<b>Mode tidur</b></span>
            <span className="ph-glow" key={'g' + n} aria-hidden />
          </div>
          <div className="notifs" aria-hidden>
            {shown.map((idx) => {
              const e = NIGHT_FEED[idx % NIGHT_FEED.length]
              const sl = SLOT[n - idx]
              return (
                <div key={idx} className={'nt ' + e.k} style={{ '--y': sl.y + 'px', '--s': sl.s, '--o': sl.o } as CSSProperties}>
                  <NotifIcon e={e} />
                  <span className="bd"><span className="hd"><span>{e.app}</span><span>sekarang</span></span><b>{e.t}</b><span className="tx">{e.s}</span></span>
                </div>
              )
            })}
          </div>
          <p className="hero-note label">Simulasi tampilan. Nama dan nominal hanya contoh.</p>
        </div>
      </div>
    </section>
  )
}

/* -------------------------------------------------- pita keyword (marquee) */

const TAPE_A = [['harga', 'DM katalog'], ['size', 'tabel ukuran'], ['menu', 'link pesan antar'], ['mau', 'link e-book'], ['lokasi', 'titik Maps']]
const TAPE_B = [['keranjang', 'link checkout'], ['jadwal', 'form booking'], ['promo', 'kode diskon'], ['ongkir', 'cek ongkir'], ['ready?', 'stok terbaru']]

function Tapes() {
  const row = (xs: string[][]) => xs.map(([k, v]) => (
    <span className="tp" key={k}><span className="kw">{k}</span><Icon name="arrow" size={18} stroke={2.4} />{v}<span className="sp">&#10022;</span></span>
  ))
  return (
    <section className="tapes" id="contoh" data-nav="cream" aria-label="Contoh keyword dan balasan">
      <div className="tape a"><div className="marquee">{row(TAPE_A)}{row(TAPE_A)}{row(TAPE_A)}{row(TAPE_A)}</div></div>
      <div className="tape b"><div className="marquee rev">{row(TAPE_B)}{row(TAPE_B)}{row(TAPE_B)}{row(TAPE_B)}</div></div>
    </section>
  )
}

/* ------------------------------------- kalimat yang menyala saat di-scroll */

const INTRO = 'Setiap komentar adalah *calon pembeli.* Wanychat membalasnya saat kamu sibuk, tidur, atau sedang live, jadi *tidak ada* yang menunggu sampai besok.'

function ScrollWords() {
  const ref = useRef<HTMLParagraphElement>(null)
  const [p, setP] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setP(1); return }
    let raf = 0
    const tick = () => {
      raf = 0
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const vh = window.innerHeight
      setP(range((vh - r.top) / (vh * 0.55 + r.height), 0.12, 0.95))
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(tick) }
    tick()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf) }
  }, [])
  let hl = false
  const words = INTRO.split(' ').map((w) => {
    const start = w.startsWith('*')
    if (start) hl = true
    const item = { w: w.replace(/\*/g, ''), hl }
    if (w.endsWith('*')) hl = false
    return item
  })
  return (
    <section className="sec intro" data-nav="cream">
      <div className="lp-wrap center">
        <span className="kicker">Kenapa otomatis</span>
        <p className="words" ref={ref}>
          {words.map((x, i) => <span key={i} className={'w' + (x.hl ? ' hl' : '') + (i / words.length < p ? ' on' : '')}>{x.w} </span>)}
        </p>
      </div>
    </section>
  )
}

/* ---------------------------------------------------- cara kerja (sticky) */

const STEPS = [
  { scene: 'comment' as Scene, c: 'var(--pink)', cap: 'Komentar masuk', h: 'Seseorang komentar "harga"', p: 'Di post, reels, atau video TikTok mana pun yang kamu pilih. Wanychat mengenali keyword-nya dalam hitungan detik.' },
  { scene: 'reply' as Scene, c: 'var(--sun)', cap: 'Balasan publik', h: 'Komentarnya dibalas', p: 'Balasan publik dipilih acak dari beberapa variasi, jadi kolom komentar tetap terlihat natural dan ramai.' },
  { scene: 'dm' as Scene, c: 'var(--lilac)', cap: 'DM dengan tombol', h: 'DM berisi tombol terkirim', p: 'Pesan pertama sesuai aturan Instagram: satu DM per komentar, lengkap dengan tombol yang membuka percakapan.' },
  { scene: 'link' as Scene, c: 'var(--mint)', cap: 'Link + follow-up', h: 'Link terkirim, follow-up dijadwalkan', p: 'Begitu tombol ditekan, katalog atau link checkout langsung masuk. Pengingat menyusul beberapa jam kemudian.' },
]

function Story({ signedIn, desktop }: { signedIn: boolean; desktop: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const p = useScrollProgress(ref, desktop)
  const raw = p * STEPS.length
  const i = Math.min(STEPS.length - 1, Math.floor(raw))
  const s = STEPS[i]
  const cta = <a className="pill ink" href={signedIn ? '#/dashboard' : '#/register'}>Coba alur ini gratis <Icon name="arrow" size={16} /></a>
  return (
    <section className="story" id="cara-kerja" data-nav="cream">
      <div className="story-track only-d" ref={ref}>
        <div className="story-pin">
          <div className="story-left">
            <span className="kicker">Cara kerja</span>
            <h2 className="display">Dari komentar ke closing, tanpa kamu buka HP</h2>
            <div className="rail" style={{ '--fill': Math.min(1, raw / (STEPS.length - 0.5)) } as CSSProperties}>
              <span className="rail-fill" aria-hidden />
              <ol>
              {STEPS.map((st, j) => (
                <li key={st.h} className={j === i ? 'on' : j < i ? 'done' : ''} style={{ '--c': st.c } as CSSProperties}>
                  <span className="no">{j < i ? <Icon name="check" size={16} stroke={2.6} /> : j + 1}</span>
                  <div><b>{st.h}</b><div className="ex"><div><p>{st.p}</p></div></div></div>
                </li>
              ))}
              </ol>
            </div>
            <div>{cta}</div>
          </div>
          <div className="story-right dots" style={{ '--c': s.c } as CSSProperties}>
            <span className="big-no" key={i} aria-hidden>0{i + 1}</span>
            <PhoneScreen scene={s.scene} />
            <div className="caption-bar"><span>{s.cap}</span><span className="n">{i + 1}/{STEPS.length}</span><span className="prog" style={{ width: (raw >= STEPS.length ? 100 : (raw % 1) * 100) + '%' }} /></div>
          </div>
        </div>
      </div>
      <div className="lp-wrap story-mobile">
        <div className="center"><span className="kicker">Cara kerja</span></div>
        <h2 className="display lp-h2 center" style={{ marginBottom: 12 }}>Dari komentar ke closing, otomatis</h2>
        {STEPS.map((st, j) => (
          <Reveal as="article" key={st.h} className="story-card">
            <span className="no" style={{ background: st.c }}>{j + 1}</span>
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

/* ------------------------------------------ semalam: malam berganti pagi */

const LOG = [
  { h: 22.5, t: '22.30', q: '"harga kak?" di reels terbaru', r: 'DM katalog terkirim' },
  { h: 23.2, t: '23.12', q: '"ukuran L ready?"', r: 'Link checkout terkirim' },
  { h: 24.75, t: '00.45', q: '"tokonya di mana?"', r: 'Titik Maps terkirim' },
  { h: 26.1, t: '02.06', q: '"bisa COD?" lewat DM', r: 'Dijawab AI dari info tokomu' },
  { h: 27.5, t: '03.30', q: 'Komentar promo judi di TikTok', r: 'Disembunyikan otomatis' },
  { h: 29.2, t: '05.12', q: 'Belum buka link kemarin', r: 'Follow-up terkirim' },
  { h: 30.8, t: '06.48', q: '"mau 2 kak"', r: 'Link pesanan terkirim' },
]
const NIGHT_RGB = [36, 26, 54]
const DAWN_RGB = [255, 136, 173]
const DAY_RGB = [253, 248, 236]
const mix = (a: number[], b: number[], t: number) => a.map((v, k) => Math.round(v + (b[k] - v) * t))

function LogRow({ e }: { e: typeof LOG[number] }) {
  return (
    <div className="log-row">
      <time className="label">{e.t}</time>
      <div><div className="q">{e.q}</div><div className="r"><Icon name="check" size={13} stroke={2.6} />{e.r}</div></div>
    </div>
  )
}

function Overnight({ desktop, still }: { desktop: boolean; still: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const on = desktop && !still
  const p = useScrollProgress(ref, on)
  const hp = range(p, 0.04, 0.82)
  const hour = 22 + hp * 9
  const hh = Math.floor(hour) % 24
  const mm = Math.floor((hour % 1) * 60)
  const t = range(p, 0.38, 0.86)
  const bg = t < 0.5 ? mix(NIGHT_RGB, DAWN_RGB, t * 2) : mix(DAWN_RGB, DAY_RGB, (t - 0.5) * 2)
  const light = t > 0.55
  const seen = LOG.filter((e) => e.h <= hour)
  const morning = p > 0.84
  return (
    <>
      <section className="night only-d" data-nav={light ? 'cream' : 'ink'} ref={ref}>
        <div className={'night-pin' + (light ? ' light' : '')} style={{ background: `rgb(${bg.join(',')})` }}>
          <div className="stars" style={{ opacity: 1 - t * 1.6 }} aria-hidden />
          <span className="sunball" style={{ transform: `translateY(${(1 - ease(t)) * 70}vh)` }} aria-hidden />
          <div className="night-left">
            <span className="kicker">{morning ? 'Pagi ini' : 'Semalam di akunmu'}</span>
            <div className="clock">{String(hh).padStart(2, '0')}.{String(mm).padStart(2, '0')}</div>
            <h2 className="display">{morning ? <>Bangun pagi, semua sudah <mark>dibalas.</mark></> : 'Kamu sudah tidur. Pembeli belum.'}</h2>
            <p className="night-count"><b>{seen.length}</b> percakapan diurus otomatis selama kamu tidur</p>
          </div>
          <div className="log">
            <div className="log-h"><img src="/brand/wanychat.png" alt="" width={22} height={22} />Aktivitas semalam<span className="label">contoh</span></div>
            {seen.length === 0 && <div className="log-empty label">Menunggu komentar pertama...</div>}
            {seen.map((e) => <LogRow key={e.t} e={e} />)}
          </div>
        </div>
      </section>
      <section className="night-static only-m" data-nav="ink">
        <div className="lp-wrap">
          <span className="kicker">Semalam di akunmu</span>
          <h2 className="display">Bangun pagi, semua sudah <mark>dibalas.</mark></h2>
          <div className="log">
            <div className="log-h"><img src="/brand/wanychat.png" alt="" width={22} height={22} />Aktivitas semalam<span className="label">contoh</span></div>
            {LOG.map((e) => <LogRow key={e.t} e={e} />)}
          </div>
        </div>
      </section>
    </>
  )
}

const PLATFORMS = [
  { nm: 'Instagram', img: '/brand/instagram.png', p: 'Komentar jadi DM, tombol, balasan AI, follow-up, dan balas DM masuk.', k: 'Komentar · DM · AI', c: 'var(--pink)' },
  { nm: 'TikTok', img: '/brand/tiktok.png', p: 'Balas komentar video otomatis dan sembunyikan komentar spam dari satu tempat.', k: 'Komentar · Moderasi', c: 'var(--mint)' },
  { nm: 'Posting', icon: true, p: 'Unggah satu konten ke banyak akun Instagram dan TikTok, langsung atau terjadwal.', k: 'Multi-akun · Jadwal', c: 'var(--sun)' },
]

function Platforms() {
  return (
    <section className="sec tight" data-nav="cream">
      <Reveal className="lp-wrap center">
        <span className="kicker">Satu dasbor</span>
        <h2 className="display lp-h2 rv">Instagram dan TikTok, satu tempat</h2>
        <div className="plat">
          {PLATFORMS.map((x) => (
            <article key={x.nm} className="plat-card rv" style={{ '--c': x.c } as CSSProperties}>
              <div className="nm">{x.img ? <img src={x.img} alt="" /> : <Icon name="send" size={28} />}{x.nm}</div>
              <p>{x.p}</p>
              <div className="label">{x.k}</div>
            </article>
          ))}
        </div>
      </Reveal>
    </section>
  )
}

/* -------------------------------------------------------- sebelum/sesudah */

const BEFORE = ['Komentar tenggelam di notifikasi', 'DM baru dibalas besok pagi', 'Link dikirim ulang satu per satu', 'Calon pembeli pindah ke toko lain']
const AFTER = ['Balasan dalam hitungan detik', 'Tombol katalog langsung di DM', 'Follow-up terjadwal sendiri', 'Jalan 24 jam, juga hari libur']

function BaCard({ after, signedIn }: { after?: boolean; signedIn: boolean }) {
  const items = after ? AFTER : BEFORE
  return (
    <Reveal as="article" className={'ba-card ' + (after ? 'after' : 'before')}>
      {after && <span className="stamp" aria-hidden>Beres</span>}
      <div className="k label">{after ? 'Sesudah' : 'Sebelum'}</div>
      <h3 className="display">{after ? 'Pakai Wanychat' : 'Balas manual'}</h3>
      <ul className="ba-list">
        {items.map((t) => <li key={t}><span className="txt">{t}</span><span className="tick"><Icon name={after ? 'check' : 'x'} size={13} stroke={2.5} /></span></li>)}
      </ul>
      {after
        ? <a className="pill sun block" href={signedIn ? '#/dashboard' : '#/register'}>Mulai gratis <Icon name="arrow" size={16} /></a>
        : <span className="pill line block muted" aria-hidden>Capek, kan?</span>}
    </Reveal>
  )
}

function BeforeAfter({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="sec" data-nav="cream">
      <Reveal className="lp-wrap center">
        <span className="kicker">Sebelum / sesudah</span>
        <h2 className="display lp-h2 rv">Balas manual itu melelahkan</h2>
        <p className="lp-sub rv">Setiap komentar yang terlambat dibalas adalah pembeli yang bertanya ke toko sebelah.</p>
      </Reveal>
      <div className="lp-wrap ba-grid">
        <BaCard signedIn={signedIn} />
        <span className="ba-arrow" aria-hidden><Icon name="arrow" size={26} stroke={2.4} /></span>
        <BaCard after signedIn={signedIn} />
      </div>
    </section>
  )
}

const TABS: { id: Scene; t: string; k: string; cap: string }[] = [
  { id: 'dm', t: 'Komentar jadi DM', k: 'Instagram', cap: 'Pilih keyword dan postingan. Setiap komentar yang cocok dibalas publik lalu dikirimi DM berisi tombol.' },
  { id: 'link', t: 'Tombol dan follow-up', k: 'Instagram', cap: 'Tombol membuka percakapan 24 jam, jadi link, katalog, dan pengingat bisa terkirim tanpa melanggar aturan Instagram.' },
  { id: 'ai', t: 'Balasan AI', k: 'Instagram', cap: 'Tulis info produkmu sekali. Pertanyaan di luar keyword dijawab AI dengan bahasa santai, sesuai data yang kamu isi.' },
  { id: 'tt', t: 'Balas komentar TikTok', k: 'TikTok', cap: 'Komentar video TikTok dibalas otomatis berdasarkan keyword, dengan beberapa variasi balasan.' },
  { id: 'hide', t: 'Sembunyikan spam', k: 'TikTok', cap: 'Komentar berisi kata yang kamu tandai, seperti promo judi atau link aneh, langsung disembunyikan.' },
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
        <span className="kicker">Automasi</span>
        <h2 className="display lp-h2 rv">Pilih automasinya, lihat hasilnya</h2>
        <p className="lp-sub rv" style={{ marginBottom: 48 }}>Semua bisa diatur dari HP, tanpa coding, tanpa template bahasa Inggris.</p>
      </Reveal>
      <div className="lp-wrap">
        <div className={'tabs-panel dots' + (paused ? ' paused' : '')} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          <div className="ftabs" role="tablist" aria-label="Contoh automasi">
            <h3>Automasi</h3>
            {TABS.map((t, j) => (
              <button key={t.id} role="tab" aria-selected={j === i} className={'ftab' + (j === i ? ' on' : '')} onClick={() => setI(j)}>
                <b>{t.t}</b>
                <span className="label"><img src={t.k === 'TikTok' ? '/brand/tiktok.png' : '/brand/instagram.png'} alt="" width={12} height={12} />{t.k}</span>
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
    <section className="sec who-sec" data-nav="cream">
      <Reveal className="lp-wrap center">
        <span className="kicker">Untuk siapa</span>
        <h2 className="display lp-h2 rv">Dipakai untuk apa saja?</h2>
        <p className="lp-sub rv">Selama pembelimu bertanya lewat komentar, Wanychat bisa membalasnya.</p>
        <div className="who-grid">
          {WHO.map((w) => (
            <article key={w.k} className="who-card rv" style={{ textAlign: 'left' }}>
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
        <span className="kicker">Mulai</span>
        <h2 className="display lp-h2 rv">Jalan dalam 3 langkah</h2>
        <p className="lp-sub rv">Kebanyakan pengguna selesai menyiapkan automasi pertama dalam 5 menit.</p>
        <div className="steps3" style={{ textAlign: 'left' }}>
          <article className="step3 rv">
            <div className="vis v2">
              <div className="chain">
                <span className="c"><img src="/brand/instagram.png" alt="" /></span>
                <span className="lnk"><Icon name="link" size={16} /></span>
                <span className="c" style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: 26 }}>W</span>
                <span className="lnk"><Icon name="link" size={16} /></span>
                <span className="c"><img src="/brand/tiktok.png" alt="" /></span>
              </div>
            </div>
            <h3>1. Hubungkan akun</h3>
            <p>Lewat halaman izin resmi Instagram dan TikTok. Password tidak pernah kami lihat.</p>
          </article>
          <article className="step3 rv">
            <div className="vis v3">
              <div className="rule-row"><span>harga, pricelist</span><span className="t">DM KATALOG</span></div>
              <div className="rule-row"><span>size, ukuran</span><span className="t">DM TABEL</span></div>
              <div className="rule-row"><span>lokasi, alamat</span><span className="t">DM MAPS</span></div>
            </div>
            <h3>2. Tulis keyword dan pesan</h3>
            <p>Atau pakai template siap jalan, lalu ubah kalimatnya sesuai gaya tokomu.</p>
          </article>
          <article className="step3 rv">
            <div className="vis v1 dots">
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
    <section className="sec price-sec" id="harga" data-nav="cream">
      <Reveal className="lp-wrap">
        <div className="center">
          <span className="kicker">Harga</span>
          <h2 className="display lp-h2 rv">Harga jujur, dalam Rupiah</h2>
          <p className="lp-sub rv">Mulai gratis, atau coba Pro 14 hari tanpa kartu. Naik paket kalau DM-nya sudah ramai. Tanpa tagihan otomatis.</p>
        </div>
        <div className="plans">
          {plans.map((p) => {
            const look = LOOK[p.id] || { pitch: '' }
            return (
              <article key={p.id} className={'plan-c rv' + (look.tag ? ' hot' : '')}>
                {look.tag && <span className="tag label">{look.tag}</span>}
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
    <section className="sec faq-sec" id="faq" data-nav="lilac">
      <div className="lp-wrap">
        <div className="center"><span className="kicker">FAQ</span></div>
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
        <p className="center faq-more">
          Masih ada pertanyaan? <a href="#/kontak">Hubungi kami</a>. <InstallButton className="linklike" />
        </p>
      </div>
    </section>
  )
}

// Garis progres baca di paling atas layar (diubah langsung lewat style, tanpa re-render)
function ScrollBar() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      raf = 0
      const h = document.documentElement.scrollHeight - window.innerHeight
      if (ref.current) ref.current.style.transform = `scaleX(${h > 0 ? window.scrollY / h : 0})`
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(tick) }
    tick()
    window.addEventListener('scroll', on, { passive: true })
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf) }
  }, [])
  return <div className="readbar" ref={ref} aria-hidden />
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
      <ScrollBar />
      <main>
        <Hero signedIn={signedIn} />
        <Tapes />
        <ScrollWords />
        <Story signedIn={signedIn} desktop={desktop} />
        <Overnight desktop={desktop} still={still} />
        <Platforms />
        <BeforeAfter signedIn={signedIn} />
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
