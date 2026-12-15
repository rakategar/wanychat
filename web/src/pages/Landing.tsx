import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { SiteFooter, SiteNav } from '../components/Site'
import { InstallButton } from '../components/Install'
import { Icon } from '../components/Icon'
import { DEFAULT_PLANS, DEFAULT_TOPUPS, fmt, fmtEn, loadPublicCatalog, planFeatures, planName, rupiahShort, type Plan, type PublicTrial } from '../plans'
import { L, useLang } from '../i18n'
import './landing.css'

// Halaman publik: tidak memanggil API sama sekali (setiap panggilan = 1 eksekusi n8n).
// Semua efek scroll dihitung di useEffect, jadi aman untuk prerender (renderToString).

const getLook = (): Record<string, { pitch: string; tag?: string }> => ({
  free: { pitch: L('Coba dulu, tanpa kartu kredit.', 'Try it first, no credit card.') },
  kreator: { pitch: L('Untuk kreator dan toko yang baru jalan.', 'For creators and new shops.') },
  pro: { pitch: L('Untuk jualan harian dan launching.', 'For daily selling and launches.'), tag: L('Paling laris', 'Most popular') },
  bisnis: { pitch: L('Untuk brand dengan volume DM tinggi.', 'For brands with high DM volume.') },
})

export const getFeatures = () => [
  { icon: '/lp/ic/komentar.svg', title: L('Komentar jadi DM', 'Comments to DMs'), desc: L('Komen "info" atau "harga", langsung dapat DM.', 'Comment "info" or "price", get a DM right away.') },
  { icon: '/lp/ic/tombol-dm.svg', title: L('Tombol di DM', 'Buttons in DMs'), desc: L('Sekali tekan, link dan katalog terkirim.', 'One tap sends the link or catalog.') },
  { icon: '/lp/ic/balasan-ai.svg', title: L('Balasan AI', 'AI replies'), desc: L('Menjawab sesuai info produkmu.', 'Answers from your product info.') },
  { icon: '/lp/ic/follow-up.svg', title: L('Follow-up otomatis', 'Automatic follow-ups'), desc: L('Pengingat terkirim beberapa jam kemudian.', 'Reminders go out hours later.') },
  { icon: '/lp/ic/postingan.svg', title: L('Pilih postingan', 'Choose posts'), desc: L('Semua post, reels, atau post Page tertentu.', 'All posts, or specific reels and Page posts.') },
  { icon: '/lp/ic/izin.svg', title: L('Izin resmi', 'Official access'), desc: L('Tanpa password Instagram, Facebook, TikTok, atau WhatsApp.', 'No Instagram, Facebook, TikTok, or WhatsApp password.') },
  { icon: '/lp/ic/analitik.svg', title: L('Analitik lead', 'Lead analytics'), desc: L('Post terlaris, jam ramai, lead terpanas.', 'Top posts, busy hours, hottest leads.') },
  { icon: '/lp/ic/banyak-akun.svg', title: L('Banyak akun', 'Multiple accounts'), desc: L('Pro 2 akun, Bisnis 5 akun per platform + WhatsApp.', 'Pro 2, Business 5 accounts per platform + WhatsApp.') },
]

const compare = (pro: Plan): [string, string, string][] => [
  [L('Harga paket menengah', 'Mid-tier price'), L(`${rupiahShort(pro.price)} / bulan`, `${rupiahShort(pro.price, true)} / month`), L('± Rp 520rb / bulan (Pro, $29)', '± Rp 520k / month (Pro, $29)')],
  [L('Balasan AI', 'AI replies'), L(`Termasuk (${fmt(pro.ai)} / bulan) + top-up`, `Included (${fmtEn(pro.ai)} / month) + top-ups`), L('Add-on berbayar terpisah', 'Separate paid add-on')],
  ['Instagram, Facebook & TikTok', L(`${pro.accounts || 1} IG + ${pro.accounts || 1} Page FB + ${pro.accounts || 1} TikTok (paket ${pro.name})`, `${pro.accounts || 1} IG + ${pro.accounts || 1} FB Page${(pro.accounts || 1) > 1 ? 's' : ''} + ${pro.accounts || 1} TikTok (${planName(pro, true)} plan)`), L('Bayar per akun', 'Pay per account')],
  ['WhatsApp Business', L('Termasuk di paket Bisnis (API resmi Meta)', 'Included in the Business plan (official Meta API)'), L('Biaya kontak tambahan', 'Extra per-contact pricing')],
  [L('Bahasa & bantuan', 'Language & support'), L('Bahasa Indonesia', 'Indonesian'), L('Bahasa Inggris', 'English')],
  [L('Mata uang', 'Currency'), 'Rupiah', L('Dolar AS (USD)', 'US dollars (USD)')],
]

export const getFaq = () => [
  {
    q: L('Bisa untuk Page Facebook dan Messenger?', 'Does it work with Facebook Pages and Messenger?'),
    a: L(<>Bisa. Hubungkan Page yang kamu kelola (kamu harus admin Page-nya). Komentar di post Page bisa dibalas publik lalu dikirimi DM Messenger berisi tombol,
      DM dengan keyword dijawab otomatis, dan link <b>m.me</b> (lengkap dengan QR code) bisa memicu pesan tertentu. Kamu juga bisa mengatur pesan selamat datang,
      pertanyaan cepat (ice breaker), dan menu Messenger. Saat admin membalas manual, automasi untuk orang itu dijeda sementara.</>,
    <>Yes. Connect a Page you manage (you must be a Page admin). Comments on Page posts can get a public reply and a Messenger DM with buttons,
      keyword DMs are answered automatically, and <b>m.me</b> links (with a QR code) can trigger a specific message. You can also set a welcome message,
      ice breakers, and the Messenger menu. When an admin replies by hand, automation for that person pauses for a while.</>),
  },
  {
    q: L('Akun Instagram pribadi bisa?', 'Can I use a personal Instagram account?'),
    a: L(<>Instagram hanya mengizinkan balas otomatis untuk akun <b>Profesional</b> (Kreator atau Bisnis). Mengubahnya gratis dan cuma 1 menit:
      buka Profil, ketuk menu, pilih <b>Pengaturan dan privasi</b>, lalu <b>Jenis akun dan alat</b>, lalu <b>Beralih ke akun profesional</b> dan pilih <b>Kreator</b>.
      Pengikut, postingan, dan DM tetap sama. Akun tidak boleh privat.</>,
    <>Instagram only allows automated replies for <b>Professional</b> accounts (Creator or Business). Switching is free and takes a minute:
      open your Profile, tap the menu, choose <b>Settings and privacy</b>, then <b>Account type and tools</b>, then <b>Switch to professional account</b> and pick <b>Creator</b>.
      Your followers, posts, and DMs stay the same. The account can't be private.</>),
  },
  {
    q: L('Ada free trial?', 'Is there a free trial?'),
    a: L(<>Ada. Akun baru bisa mencoba paket <b>Kreator</b> gratis 14 hari: automasi tanpa batas, follow-up DM, balasan AI, dan DM tanpa tanda Wanychat, dengan kuota 1.000 DM dan 50 balasan AI selama trial.
      Daftar, hubungkan akun Instagram, Page Facebook, atau TikTok, lalu tekan <b>Mulai free trial</b> di Beranda. Tanpa kartu dan tidak ditagih otomatis.
      Trial berlaku sekali untuk setiap akun media sosial, jadi akun yang sudah pernah trial tidak bisa trial lagi walaupun daftar dengan email atau akun Google lain.</>,
    <>Yes. New accounts can try the <b>Creator</b> plan free for 14 days: unlimited automations, DM follow-ups, AI replies, and DMs without the Wanychat tag, with 1,000 DMs and 50 AI replies during the trial.
      Sign up, connect an Instagram account, Facebook Page, or TikTok account, then tap <b>Start free trial</b> on Home. No card, no automatic charges.
      Each social media account gets one trial, so an account that already had one can't start another, even with a different email or Google account.</>),
  },
  {
    q: L('Bisa untuk WhatsApp?', 'Does it work with WhatsApp?'),
    a: L(<>Bisa, di paket <b>Bisnis</b>. Hubungkan nomor WhatsApp Business lewat WhatsApp Business Platform resmi dari Meta (tanpa aplikasi pihak ketiga dan tanpa scan QR).
      Chat pelanggan dibalas otomatis dengan keyword, tombol, dan AI yang membaca katalog serta stokmu. AI juga bisa mencatat pesanan, mengirim QRIS, dan menerima bukti transfer untuk kamu cek.
      Paket Bisnis bisa menghubungkan hingga 5 nomor.</>,
    <>Yes, on the <b>Business</b> plan. Connect a WhatsApp Business number through Meta's official WhatsApp Business Platform (no third-party app, no QR scanning).
      Customer chats are answered automatically with keywords, buttons, and AI that reads your catalog and stock. The AI can also take orders, send QRIS codes, and collect payment proofs for you to check.
      The Business plan connects up to 5 numbers.</>),
  },
  {
    q: L('Daftarnya pakai apa?', 'How do I sign up?'),
    a: L(<>Cukup email atau akun Google. Setelah masuk, hubungkan akun Instagram, Page Facebook, TikTok, dan/atau nomor WhatsApp Business (paket Bisnis) dari dasbor.</>,
    <>Just an email or a Google account. After you log in, connect Instagram, a Facebook Page, TikTok, and/or a WhatsApp Business number (Business plan) from the dashboard.</>),
  },
  {
    q: L('Apakah aman? Password Instagram/Facebook/TikTok saya disimpan?', 'Is it safe? Do you store my Instagram/Facebook/TikTok password?'),
    a: L(<>Tidak. Akun dihubungkan lewat halaman izin resmi Meta (Instagram, Facebook, dan WhatsApp Business) dan TikTok, yang hanya memberi izin terbatas. Izin bisa dicabut kapan saja.</>,
    <>No. Accounts are connected through the official permission pages of Meta (Instagram, Facebook, and WhatsApp Business) and TikTok, which only grant limited access. You can revoke it any time.</>),
  },
  {
    q: L('Kenapa harus pakai tombol di DM?', 'Why use buttons in DMs?'),
    a: L(<>Aturan Instagram dan Messenger: ke orang yang belum pernah chat, kamu hanya boleh kirim 1 DM per komentar. Saat dia menekan tombol, terbuka jendela chat 24 jam, jadi link dan follow-up bisa terkirim.</>,
    <>Instagram and Messenger rules: to someone who hasn't chatted with you, you may send only 1 DM per comment. When they tap a button, a 24-hour chat window opens, so links and follow-ups can be sent.</>),
  },
  {
    q: L('Yang dihitung "DM otomatis" apa saja?', 'What counts as an "automated DM"?'),
    a: L(<>Setiap pesan yang dikirim sistem: DM pertama dari komentar, isi setelah tombol ditekan, follow-up, dan balasan DM otomatis. Balasan komentar publik tidak dihitung.</>,
    <>Every message the system sends: the first DM from a comment, the content after a button tap, follow-ups, and automatic DM replies. Public comment replies don't count.</>),
  },
  {
    q: L('Bisa berhenti kapan saja?', 'Can I stop any time?'),
    a: L(<>Bisa. Tidak ada tagihan otomatis: tiap pembayaran (Virtual Account, minimarket, atau e-wallet lewat payment gateway resmi) berlaku 1 bulan. Kalau tidak diperpanjang, paket kembali ke Gratis setelah masa aktif habis.</>,
    <>Yes. There are no automatic charges: each payment (Virtual Account, convenience store, or e-wallet through an official payment gateway) lasts 1 month. If you don't renew, you go back to the Free plan when it ends.</>),
  },
  {
    q: L('Bisa pakai beberapa akun?', 'Can I use several accounts?'),
    a: L(<>Bisa. Paket <b>Pro</b> untuk 2 akun dan <b>Bisnis</b> untuk 5 akun per platform (plus 5 nomor WhatsApp), jadi Pro bisa 2 Instagram + 2 Page Facebook + 2 TikTok. Paket Gratis pun bisa 1 Instagram + 1 Page Facebook + 1 TikTok. Tambahkan dari menu akun di dasbor.
      Tiap akun punya automasi dan dasbor sendiri, kuota paket dipakai bersama.</>,
    <>Yes. <b>Pro</b> covers 2 accounts and <b>Business</b> 5 accounts per platform (plus 5 WhatsApp numbers), so Pro can run 2 Instagram + 2 Facebook Pages + 2 TikTok. Even the Free plan covers 1 Instagram + 1 Facebook Page + 1 TikTok. Add them from the account menu in the dashboard.
      Each account has its own automations and dashboard; the plan quota is shared.</>),
  },
  {
    q: L('Kalau balasan AI habis?', 'What if I run out of AI replies?'),
    a: L(<>Beli <b>top-up kredit AI</b> di menu Langganan, mulai Rp 10rb untuk 100 balasan. Kredit tidak hangus dan dipakai setelah kuota bulanan habis.
      Pengguna paket Gratis juga bisa memakai Balasan AI dengan kredit ini.</>,
    <>Buy an <b>AI credit top-up</b> in the Subscription menu, from IDR 10k for 100 replies. Credits never expire and are used after the monthly quota runs out.
      Free plan users can use AI replies with these credits too.</>),
  },
  {
    q: L('Ada tulisan "via Wanychat" di DM?', 'Do DMs say "via Wanychat"?'),
    a: L(<>Hanya di paket Gratis: DM otomatis diakhiri tanda kecil "Dikirim otomatis via Wanychat". Semua paket berbayar tanpa tanda.</>,
    <>Only on the Free plan: automated DMs end with a small "Sent automatically via Wanychat" tag. All paid plans have no tag.</>),
  },
  {
    q: L('Bisa dipasang di HP seperti aplikasi?', 'Can I install it on my phone like an app?'),
    a: L(<>Bisa. Buka Wanychat di Chrome (Android) lalu pilih <b>Pasang aplikasi</b>, atau di Safari (iPhone) tekan <b>Bagikan</b> lalu <b>Tambah ke Layar Utama</b>.</>,
    <>Yes. Open Wanychat in Chrome (Android) and choose <b>Install app</b>, or in Safari (iPhone) tap <b>Share</b> then <b>Add to Home Screen</b>.</>),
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

type Scene = 'comment' | 'reply' | 'dm' | 'link' | 'ai' | 'tt' | 'hide' | 'ms' | 'wa'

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
        <div className="ig-cm-u">{c.who}{c.own && <span className="own">{L('Kreator', 'Creator')}</span>}<span className="tm">{c.time}</span></div>
        <div className="ig-cm-t">{c.t}</div>
        {c.hidden ? <div className="ig-cm-a hidtag">{L('Disembunyikan otomatis', 'Hidden automatically')}</div> : <div className="ig-cm-a">{c.likes ? c.likes + L(' suka', ' likes') : ''}<span>{L('Balas', 'Reply')}</span></div>}
      </div>
      <span className="ig-cm-h"><G n="heart" s={12} /></span>
    </div>
  )
}

const STORIES = [['/lp/av/5.webp', 'You'], ['/lp/av/2.webp', 'nadia.r'], ['/lp/av/4.webp', 'dimas.k'], ['/lp/av/3.webp', 'tika.w'], ['/lp/av/1.webp', 'salsa.mp']]

function PhoneScreen({ scene }: { scene: Scene }) {
  const tt = scene === 'tt' || scene === 'hide'
  const feed = scene === 'comment' || scene === 'reply'
  const ms = scene === 'ms'
  const wa = scene === 'wa'
  return (
    <div className={'phone-m' + (tt ? ' dark' : '')} aria-hidden>
      <div className="phone-scr">
        <div className="ph-status"><span>9:41</span><span className="sig"><i /><i /><i /></span></div>

        {feed && <div className="ig-app" key={scene}>
          <div className="ig-top"><span className="ig-wm">Instagram</span><span className="ig-ic"><G n="heart" /><G n="send" /></span></div>
          <div className="ig-stories">{STORIES.map(([src, n], i) => <span key={n} className={'st' + (i ? ' ig-ring' : '')}><img src={src} alt="" /><small>{i ? n : L('Kamu', 'You')}</small></span>)}</div>
          <div className="ig-post">
            <div className="ig-ph"><img src="/lp/av/5.webp" alt="" /><b>warungsenja</b><span className="dots">&middot;&middot;&middot;</span></div>
            <img className="ig-img" src="/lp/kuliner.webp" alt="" loading="lazy" />
            <div className="ig-act"><G n="heart" /><G n="bubble" /><G n="send" /><span className="sp" /><G n="save" /></div>
            <div className="ig-cap"><b>warungsenja</b> {L('Menu baru minggu ini. Komen "harga" buat daftar lengkapnya.', 'New menu this week. Comment "price" for the full list.')}</div>
          </div>
          <div className="ig-dim" />
          <div className="ig-sheet">
            <i className="grab" />
            <div className="ig-sh-h">{L('Komentar', 'Comments')}<G n="send" s={16} /></div>
            <div className="ig-sh-b">
              <Comment c={{ av: '/lp/av/1.webp', who: 'salsa.mp', t: L('wah kelihatan enak banget', 'wow this looks so good'), time: L('2j', '2h'), likes: 12 }} />
              <Comment c={{ av: '/lp/av/2.webp', who: 'nadia.r', t: L('harga kak?', 'price?'), time: '1m', d: .35 }} />
              {scene === 'reply' && <Comment c={{ av: '/lp/av/5.webp', who: 'warungsenja', own: true, reply: true, t: L('@nadia.r Cek DM ya kak, sudah dikirim', '@nadia.r Check your DMs, just sent it'), time: L('baru', 'now'), d: .8 }} />}
              {scene === 'comment' && <Comment c={{ av: '/lp/av/4.webp', who: 'dimas.k', t: L('harga dong', 'how much?'), time: L('baru', 'now'), d: .8 }} />}
            </div>
            <div className="ig-input"><img src="/lp/av/5.webp" alt="" /><span>{L('Tambahkan komentar untuk warungsenja...', 'Add a comment for warungsenja...')}</span></div>
          </div>
        </div>}

        {wa && <div className="ig-app dm wa" key={scene}>
          <div className="ig-dmh"><G n="back" s={20} /><img src="/lp/av/1.webp" alt="" /><div><b>Salsa Putri</b><small>{L('online', 'online')}</small></div><span className="ig-ic"><G n="cam" /><G n="phone" /></span></div>
          <div className="ph-body">
            <div className="m in">{L('kak kaos hitam size L masih ada? mau 2', 'is the black tee in L still available? I want 2')}</div>
            <div className="m typing" style={{ animationDelay: '.3s' }}><i /><i /><i /></div>
            <div className="m out" style={{ animationDelay: '1s' }}>{L('Masih ada kak, stok 7. Pesanan dicatat ya:', 'Still in stock (7 left). Order noted:')}<br /><b>{L('2x Kaos Hitam L = Rp 178.123', '2x Black Tee L = IDR 178,123')}</b><br />{L('Bayar via QRIS di bawah sebelum besok 12.00.', 'Pay via the QRIS below before noon tomorrow.')}</div>
            <div className="m out qris" style={{ animationDelay: '1.4s' }}><span className="qr" aria-hidden /><small>QRIS</small></div>
            <div className="m sys" style={{ animationDelay: '1.8s' }}><Icon name="spark" size={12} /> {L('dijawab AI dari katalog & stokmu', 'answered by AI from your catalog & stock')}</div>
          </div>
          <div className="ig-dmin"><span className="ph">{L('Ketik pesan', 'Message')}</span><G n="cam" s={18} /><G n="mic" s={18} /></div>
        </div>}

        {!feed && !tt && !wa && <div className={'ig-app dm' + (ms ? ' ms' : '')} key={scene}>
          {ms
            ? <div className="ig-dmh"><G n="back" s={20} /><img src="/lp/av/1.webp" alt="" /><div><b>Salsa Putri</b><small>Messenger</small></div><span className="ig-ic"><G n="phone" /><G n="cam" /></span></div>
            : <div className="ig-dmh"><G n="back" s={20} /><img src="/lp/av/2.webp" alt="" /><div><b>nadia.r</b><small>{L('Aktif sekarang', 'Active now')}</small></div><span className="ig-ic"><G n="phone" /><G n="cam" /></span></div>}
          <div className="ph-body">
            {(scene === 'dm' || scene === 'link') && <>
              <div className="m sys"><G n="bubble" s={12} /> {L('membalas komentarmu "harga kak?"', 'replied to your comment "price?"')}</div>
              <div className="m out">{L('Halo Nadia! Makasih udah komen. Tekan tombol di bawah ya, daftar harganya aku kirim.', 'Hi Nadia! Thanks for commenting. Tap the button below and I\'ll send the price list.')}</div>
              <div className="m btn" style={{ animationDelay: '.3s' }}>{L('Kirim daftar harga', 'Send price list')}</div>
              {scene === 'link' && <>
                <div className="m in" style={{ animationDelay: '.6s' }}>{L('Kirim daftar harga', 'Send price list')}</div>
                <div className="m out" style={{ animationDelay: '1s' }}>{L('Ini menu + harganya kak: warungsenja.id/menu', 'Here\'s the menu with prices: warungsenja.id/menu')}</div>
                <div className="m sys" style={{ animationDelay: '1.4s' }}><Icon name="clock" size={12} /> {L('follow-up terjadwal 2 jam lagi', 'follow-up scheduled in 2 hours')}</div>
              </>}
            </>}
            {ms && <>
              <div className="m sys"><Icon name="link" size={12} /> {L('membuka link m.me dari QR di meja', 'opened the m.me link from a table QR')}</div>
              <div className="m out">{L('Halo Salsa! Selamat datang di Warung Senja. Mau lihat apa dulu?', 'Hi Salsa! Welcome to Warung Senja. What would you like to see?')}</div>
              <div className="m btn" style={{ animationDelay: '.3s' }}>{L('Lihat menu', 'See menu')}</div>
              <div className="m in" style={{ animationDelay: '.7s' }}>{L('jadwal buka?', 'opening hours?')}</div>
              <div className="m out" style={{ animationDelay: '1.1s' }}>{L('Buka tiap hari 10.00 sampai 22.00 kak. Mau reservasi meja?', 'Open daily 10am to 10pm. Want to book a table?')}</div>
              <div className="m btn" style={{ animationDelay: '1.4s' }}>{L('Reservasi meja', 'Book a table')}</div>
            </>}
            {scene === 'ai' && <>
              <div className="m in">{L('kak yang pedas level 3 masih ada? bisa antar ke Ketintang?', 'is the level 3 spicy one still available? can you deliver to Ketintang?')}</div>
              <div className="m typing" style={{ animationDelay: '.3s' }}><i /><i /><i /></div>
              <div className="m out" style={{ animationDelay: '1.2s' }}>{L('Masih ada kak. Antar ke Ketintang bisa, ongkir Rp 8rb. Mau pesan berapa porsi?', 'Still available. Delivery to Ketintang is IDR 8k. How many portions would you like?')}</div>
              <div className="m sys" style={{ animationDelay: '1.5s' }}><Icon name="spark" size={12} /> {L('dijawab AI dari info produkmu', 'answered by AI from your product info')}</div>
            </>}
          </div>
          <div className="ig-dmin"><span className="cam"><G n="cam" s={15} /></span><span className="ph">{L('Kirim pesan...', 'Message...')}</span><G n="mic" s={18} /><G n="img" s={18} /></div>
        </div>}

        {tt && <div className="ig-app tt" key={scene}>
          <img className="tt-vid" src="/lp/kuliner.webp" alt="" loading="lazy" />
          <div className="tt-side"><span><G n="heart" s={22} fill="currentColor" /><small>8,4K</small></span><span><G n="bubble" s={22} fill="currentColor" /><small>312</small></span><span><G n="send" s={22} /><small>{L('Bagikan', 'Share')}</small></span></div>
          <div className="ig-sheet tt-sheet">
            <div className="ig-sh-h tt-h"><span />312 {L('komentar', 'comments')}<G n="x" s={16} /></div>
            <div className="ig-sh-b">
              <Comment c={{ av: '/lp/av/1.webp', who: 'salsa.mp', t: L('ini buka sampai jam berapa kak?', 'what time do you close?'), time: '5m', likes: 24 }} />
              <Comment c={{ av: '/lp/av/5.webp', who: 'warungsenja', own: true, reply: true, t: L('Sampai jam 10 malam kak, info lengkap di bio', 'Until 10pm, full info in our bio'), time: L('baru', 'now'), d: .4 }} />
              <Comment c={{ av: '/lp/av/3.webp', who: 'tika.w', t: L('bisa reservasi buat 10 orang?', 'can I book for 10 people?'), time: '1m', d: .7 }} />
              {scene === 'tt' && <Comment c={{ av: '/lp/av/5.webp', who: 'warungsenja', own: true, reply: true, t: L('Bisa kak, cek link reservasi di bio ya', 'Sure, the booking link is in our bio'), time: L('baru', 'now'), d: 1.1 }} />}
              {scene === 'hide' && <Comment c={{ av: '/lp/av/4.webp', who: 'akun.promo99', t: L('promo slot gacor klik link', 'hot slot promo click the link'), time: L('baru', 'now'), d: 1.1, hidden: true }} />}
            </div>
            <div className="ig-input"><img src="/lp/av/5.webp" alt="" /><span>{L('Tambah komentar...', 'Add comment...')}</span></div>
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
const getHeroFeed = (): Ev[] => [
  { k: 'cm', app: 'Instagram', av: '/lp/av/2.webp', t: L('nadia.r berkomentar', 'nadia.r commented'), s: L('harga kak?', 'price?') },
  { k: 'bot', app: 'Wanychat', t: L('Dibalas otomatis · 3 detik', 'Auto-replied · 3 sec'), s: L('Katalog + daftar harga terkirim ke DM', 'Catalog + price list sent to DM') },
  { k: 'pay', app: 'm-Banking', t: L('Uang masuk Rp 149.000', 'Received IDR 149,000'), s: L('Transfer dari NADIA R', 'Transfer from NADIA R') },
  { k: 'cm', app: 'Messenger', av: '/lp/av/4.webp', t: L('Dimas Kurnia mengirim pesan', 'Dimas Kurnia sent a message'), s: L('size L masih ada?', 'is size L still available?') },
  { k: 'bot', app: 'Wanychat', t: L('Dijawab AI · 2 detik', 'Answered by AI · 2 sec'), s: L('Masih ada, kak. Ini link checkout-nya', 'Yes, still available. Here\'s the checkout link') },
  { k: 'pay', app: 'm-Banking', t: L('Uang masuk Rp 89.000', 'Received IDR 89,000'), s: L('Transfer dari DIMAS K', 'Transfer from DIMAS K') },
  { k: 'cm', app: 'Instagram', av: '/lp/av/3.webp', t: L('tika.w berkomentar di reels', 'tika.w commented on a reel'), s: L('mau 2 ya kak', 'I want 2 please') },
  { k: 'bot', app: 'Wanychat', t: L('Dibalas otomatis · 4 detik', 'Auto-replied · 4 sec'), s: L('Link pesanan 2 pcs terkirim', 'Order link for 2 pcs sent') },
  { k: 'pay', app: 'm-Banking', t: L('Uang masuk Rp 238.000', 'Received IDR 238,000'), s: L('Transfer dari TIKA W', 'Transfer from TIKA W') },
  { k: 'cm', app: 'WhatsApp', av: '/lp/av/1.webp', t: L('Salsa Putri mengirim pesan', 'Salsa Putri sent a message'), s: L('kaos hitam L masih ada? mau 2', 'black tee in L still there? I want 2') },
  { k: 'bot', app: 'Wanychat', t: L('Pesanan dicatat AI · 3 detik', 'Order noted by AI · 3 sec'), s: L('Ringkasan pesanan + QRIS terkirim', 'Order summary + QRIS sent') },
  { k: 'pay', app: 'm-Banking', t: L('Uang masuk Rp 178.123', 'Received IDR 178,123'), s: L('QRIS dari SALSA P', 'QRIS from SALSA P') },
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
  const HERO_FEED = getHeroFeed()
  return (
    <section className="hero" data-nav="photo">
      <div className="hero-stage">
        <picture className="hero-photo">
          <source media="(max-width: 860px)" srcSet="/lp/hero-tidur-m.webp" />
          <img src="/lp/hero-tidur.webp" alt={L('Pemilik toko tidur nyenyak, HP di meja samping tetap menerima pesanan', 'A shop owner sleeps soundly while the phone on the nightstand keeps taking orders')} {...{ fetchpriority: 'high' }} />
        </picture>
        <div className="notifs" aria-hidden>
          {shown.map((idx) => {
            const e = HERO_FEED[idx % HERO_FEED.length]
            const sl = SLOT[n - idx]
            return (
              <div key={idx} className={'nt ' + e.k + ' s' + (n - idx)} style={{ '--y': sl.y + 'px', '--s': sl.s, '--o': sl.o } as CSSProperties}>
                <span className="ic">{e.k === 'pay' ? 'Rp' : <img src={e.k === 'cm' ? e.av : '/brand/logo-icon.png'} alt="" />}</span>
                <span className="bd"><span className="hd"><span>{e.app}</span><span>{L('sekarang', 'now')}</span></span><b>{e.t}</b><span className="tx">{e.s}</span></span>
              </div>
            )
          })}
        </div>
        <span className="hero-sim label">{L('Simulasi · nama dan nominal contoh', 'Simulation · sample names and amounts')}</span>
      </div>
      <div className="hero-copy">
        <h1 className="display">
          <span className="ln"><span>{L('Kamu tidur pulas,', 'Dream away,')}</span></span>
          <span className="ln"><span>{L('komen tetap terbalas.', 'we reply all day.')}</span></span>
        </h1>
        <p className="lp-sub">{L('Balas komentar dan DM Instagram, Facebook & Messenger, chat WhatsApp, serta komentar TikTok otomatis, 24 jam. Mulai Rp 0, bayar dalam Rupiah.', 'Auto-reply to Instagram, Facebook & Messenger comments and DMs, WhatsApp chats, and TikTok comments, 24/7. Start at IDR 0, pay in Rupiah.')}</p>
        <div className="hero-cta">
          <a className="pill pink" href={signedIn ? '#/dashboard' : '#/register'}>{signedIn ? L('Buka dasbor', 'Open dashboard') : L('Coba gratis 14 hari', 'Try free for 14 days')} <Icon name="arrow" size={16} /></a>
          <a className="pill white" href="#cara-kerja">{L('Lihat cara kerja', 'See how it works')}</a>
        </div>
      </div>
      <div className="hero-trust label">
        <span><img src="/brand/instagram.png" alt="Instagram" /><img src="/brand/facebook.png" alt="Facebook" /><img src="/brand/whatsapp.png" alt="WhatsApp" />{L('API resmi Meta', 'Official Meta API')}</span>
        <span><img src="/brand/tiktok.png" alt="TikTok" />{L('API resmi TikTok', 'Official TikTok API')}</span>
        <span><Icon name="shield" size={16} />{L('Tanpa password akunmu', 'No account passwords')}</span>
      </div>
      <a className="hero-arrow" href="#contoh" aria-label={L('Gulir ke bawah', 'Scroll down')}><Icon name="down" size={18} /></a>
    </section>
  )
}

const getStrip = () => [
  { img: '/lp/toko.webp', who: L('Toko fashion', 'Fashion store'), c: L('Komentar "size" dijawab tabel ukuran', 'Comment "size" gets the size chart') },
  { img: '/lp/kuliner.webp', who: L('Kuliner', 'Food & drink'), c: L('Komentar "menu" dapat link pesan antar', 'Comment "menu" gets the delivery link') },
  { img: '/lp/kreator.webp', who: L('Kreator', 'Creator'), c: L('Komentar "mau" dapat link e-book', 'Comment "want" gets the e-book link') },
  { img: '/lp/live.webp', who: 'Live shopping', c: L('Komentar "keranjang" dapat link checkout', 'Comment "cart" gets the checkout link') },
  { img: '/lp/cs.webp', who: L('Layanan jasa', 'Services'), c: L('Komentar "jadwal" dapat form booking', 'Comment "schedule" gets the booking form') },
  { img: '/lp/pemilik.webp', who: L('Toko offline', 'Offline store'), c: L('Komentar "lokasi" dapat titik Maps', 'Comment "location" gets the Maps pin') },
]

function ExampleStrip() {
  const row = getStrip().map((s) => (
    <div className="strip-item" key={s.c}>
      <img src={s.img} alt="" loading="lazy" />
      <div><span className="who label">{s.who}</span><div style={{ marginTop: 6, fontWeight: 500 }}>{s.c}</div></div>
    </div>
  ))
  return (
    <section className="strip" id="contoh" data-nav="white">
      <div className="strip-head"><span className="live" aria-hidden />{L('Contoh automasi yang bisa kamu pasang hari ini', 'Automations you can set up today')}</div>
      <div className="strip-track"><div className="marquee slow">{row}{row}</div></div>
    </section>
  )
}

const getSteps = () => [
  { scene: 'comment' as Scene, cap: L('Komentar masuk', 'Comment arrives'), h: L('Seseorang komentar "harga"', 'Someone comments "price"'), p: L('Di post, reels, post Page Facebook, atau video TikTok mana pun yang kamu pilih. Wanychat mengenali keyword-nya dalam hitungan detik.', 'On any post, reel, Facebook Page post, or TikTok video you choose. Wanychat spots the keyword within seconds.') },
  { scene: 'reply' as Scene, cap: L('Balasan publik', 'Public reply'), h: L('Komentarnya dibalas', 'The comment gets a reply'), p: L('Balasan publik dipilih acak dari beberapa variasi, jadi kolom komentar tetap terlihat natural dan ramai.', 'Public replies are picked at random from several variations, so the comments look natural and lively.') },
  { scene: 'dm' as Scene, cap: L('DM dengan tombol', 'DM with a button'), h: L('DM berisi tombol terkirim', 'A DM with a button is sent'), p: L('Pesan pertama sesuai aturan Instagram dan Messenger: satu DM per komentar, lengkap dengan tombol yang membuka percakapan.', 'The first message follows Instagram and Messenger rules: one DM per comment, with a button that opens the conversation.') },
  { scene: 'link' as Scene, cap: L('Link + follow-up', 'Link + follow-up'), h: L('Link terkirim, follow-up dijadwalkan', 'Link sent, follow-up scheduled'), p: L('Begitu tombol ditekan, katalog atau link checkout langsung masuk. Pengingat menyusul beberapa jam kemudian.', 'As soon as the button is tapped, the catalog or checkout link arrives. A reminder follows a few hours later.') },
]

function Story({ signedIn, desktop }: { signedIn: boolean; desktop: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const p = useScrollProgress(ref, desktop)
  const STEPS = getSteps()
  const raw = p * STEPS.length
  const i = Math.min(STEPS.length - 1, Math.floor(raw))
  const s = STEPS[i]
  const cta = <a className="pill ink block" href={signedIn ? '#/dashboard' : '#/register'}>{L('Coba alur ini gratis', 'Try this flow free')} <Icon name="arrow" size={16} /></a>
  return (
    <section className="story" id="cara-kerja" data-nav="sun">
      <div className="story-track only-d" ref={ref}>
        <div className="story-pin">
          <div className="story-left">
            <div className="pager" aria-hidden>{STEPS.map((_, j) => <i key={j} className={j === i ? 'on' : ''} />)}</div>
            <div className="story-text" key={i}>
              <div className="label" style={{ marginBottom: 18 }}>{L(`Langkah ${i + 1} dari ${STEPS.length}`, `Step ${i + 1} of ${STEPS.length}`)}</div>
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
        <h2 className="display lp-h2 center" style={{ marginBottom: 12 }}>{L('Dari komentar ke closing, otomatis', 'From comment to sale, automatically')}</h2>
        {STEPS.map((st, j) => (
          <Reveal as="article" key={st.h} className="story-card">
            <div className="label">{L('Langkah', 'Step')} {j + 1}</div>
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

const getPlatforms = () => [
  { nm: 'Instagram', img: '/brand/instagram.png', p: L('Komentar jadi DM, tombol, balasan AI, follow-up, dan balas DM masuk.', 'Comments to DMs, buttons, AI replies, follow-ups, and replies to incoming DMs.'), k: L('Komentar · DM · AI', 'Comments · DM · AI') },
  { nm: 'Facebook', img: '/brand/facebook.png', p: L('Komentar di post Page jadi DM Messenger, balas DM ber-keyword, link m.me + QR, dan sembunyikan spam.', 'Page post comments to Messenger DMs, keyword DM replies, m.me links + QR, and spam hiding.'), k: L('Komentar · Messenger', 'Comments · Messenger') },
  { nm: 'TikTok', img: '/brand/tiktok.png', p: L('Balas komentar video otomatis dan sembunyikan komentar spam dari satu tempat.', 'Auto-reply to video comments and hide spam comments from one place.'), k: L('Komentar · Moderasi', 'Comments · Moderation') },
  { nm: 'WhatsApp', img: '/brand/whatsapp.png', p: L('Chat pelanggan dibalas otomatis, AI mencatat pesanan dan mengirim QRIS.', 'Customer chats answered automatically; AI takes orders and sends QRIS.'), k: L('Chat · Pesanan · Bisnis', 'Chat · Orders · Business') },
  { nm: 'Posting', icon: true, p: L('Unggah satu konten ke banyak akun Instagram dan TikTok, langsung atau terjadwal.', 'Publish one piece of content to many Instagram and TikTok accounts, now or scheduled.'), k: L('Multi-akun · Jadwal', 'Multi-account · Schedule') },
]

const PlatformCards = memo(function PlatformCards() {
  useLang()
  return (
    <div className="plat">
      {getPlatforms().map((x) => (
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
// Kata per bahasa + indeks huruf O yang lubangnya dimasuki zoom
const ZWORD = { id: { w: 'OTOMATIS', k: 2, f: 0.15 }, en: { w: 'AUTOMATE', k: 3, f: 0.15 } }
const ZF = 0.5, ZY = 0.35, ZS = 16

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
  const zw = ZWORD[useLang()]
  const ZK = zw.k
  const fs = Math.min(box.w * zw.f, box.h * 0.4)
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
  }, [on, box, fs, base, ZK, zw.w])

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
            <h2 className="display" style={{ transform: `translateY(${(1 - cards) * 40}px)` }}>{L('Satu dasbor untuk Instagram, Facebook, TikTok, dan WhatsApp', 'One dashboard for Instagram, Facebook, TikTok, and WhatsApp')}</h2>
            <div style={{ transform: `translateY(${(1 - cards) * 70}px)` }}><PlatformCards /></div>
          </div>
          <svg className="zoom-svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
            <defs>
              <mask id="zm" maskUnits="userSpaceOnUse" x="0" y="0" width={w} height={h}>
                <rect width={w} height={h} fill="#000" />
                <g transform={`translate(${(slide - 1) * w} 0)`}>
                  <g transform={`translate(${cx + (w / 2 - cx) * z1} ${cy + (h / 2 - cy) * z1}) scale(${s}) translate(${-cx} ${-cy})`}>
                    <text x={w / 2} y={base} textAnchor="middle" fontSize={fs} fill="#fff">{zw.w}</text>
                  </g>
                </g>
              </mask>
            </defs>
            <image href="/lp/hero.webp" x="0" y="0" width={w} height={h} preserveAspectRatio="xMidYMid slice" mask="url(#zm)" opacity={fadeIn * (1 - z2)} />
            {/* Salinan tak terlihat untuk mengukur posisi huruf (teks di dalam <mask> tidak diukur dengan font yang benar) */}
            <text ref={textRef} x={w / 2} y={base} textAnchor="middle" fontSize={fs} visibility="hidden">{zw.w}</text>
          </svg>
          <div className="label" style={{ position: 'absolute', left: 0, right: 0, bottom: 40, textAlign: 'center', opacity: slide * (1 - range(p, 0.26, 0.34)) }}>
            {L('Tim kecil, balasan tetap secepat tim besar', 'Small team, replies as fast as a big one')}
          </div>
        </div>
      </section>
      <section className="zoom-static only-m" data-nav="lilac">
        <picture>
          <source media="(max-width: 700px)" srcSet="/lp/hero-m.webp" />
          <img src="/lp/hero.webp" alt="" loading="lazy" />
        </picture>
        <div className="lp-wrap">
          <h2 className="display">{L('Satu dasbor untuk Instagram, Facebook, TikTok, dan WhatsApp', 'One dashboard for Instagram, Facebook, TikTok, and WhatsApp')}</h2>
          <PlatformCards />
        </div>
      </section>
    </>
  )
}

const getBefore = () => [L('Komentar tenggelam di notifikasi', 'Comments get buried in notifications'), L('DM baru dibalas besok pagi', 'DMs answered the next morning'), L('Link dikirim ulang satu per satu', 'Links re-sent one by one'), L('Calon pembeli pindah ke toko lain', 'Buyers move on to another shop')]
const getAfter = () => [L('Balasan dalam hitungan detik', 'Replies within seconds'), L('Tombol katalog langsung di DM', 'Catalog button right in the DM'), L('Follow-up terjadwal sendiri', 'Follow-ups schedule themselves'), L('Jalan 24 jam, juga hari libur', 'Runs 24/7, holidays too')]

function BaCard({ after, signedIn }: { after?: boolean; signedIn: boolean }) {
  const items = after ? getAfter() : getBefore()
  return (
    <Reveal as="article" className={'ba-card ' + (after ? 'after' : 'before')}>
      <div className="k label">{after ? L('Sesudah', 'After') : L('Sebelum', 'Before')}</div>
      <h3 className="display">
        {after ? <>{L('Pakai Wanychat', 'With Wanychat')}
          <svg className="scribble" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden><path d="M30 64C40 22 170 8 280 18c92 8 118 40 92 66-34 32-196 34-286 14C30 86 18 58 60 40" /></svg>
        </> : L('Balas manual', 'Replying by hand')}
      </h3>
      <ul className="ba-list">
        {items.map((t) => <li key={t}>{t}<span className="tick"><Icon name={after ? 'check' : 'x'} size={13} stroke={2.5} /></span></li>)}
      </ul>
      {after
        ? <a className="pill sun block" href={signedIn ? '#/dashboard' : '#/register'}>{L('Mulai gratis', 'Start free')} <Icon name="arrow" size={16} /></a>
        : <span className="pill line block" aria-hidden style={{ opacity: 0.45, pointerEvents: 'none' }}>{L('Capek, kan?', 'Exhausting, right?')}</span>}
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
        <h2 className="display lp-h2 rv">{L('Balas manual itu melelahkan', 'Replying by hand is exhausting')}</h2>
        <p className="lp-sub rv">{L('Setiap komentar yang terlambat dibalas adalah pembeli yang bertanya ke toko sebelah.', 'Every late reply is a buyer asking the shop next door.')}</p>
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

const getTabs = (): { id: Scene; t: string; k: string; cap: string }[] => [
  { id: 'dm', t: L('Komentar jadi DM', 'Comments to DMs'), k: 'Instagram', cap: L('Pilih keyword dan postingan. Setiap komentar yang cocok dibalas publik lalu dikirimi DM berisi tombol.', 'Pick keywords and posts. Every matching comment gets a public reply, then a DM with a button.') },
  { id: 'link', t: L('Tombol dan follow-up', 'Buttons and follow-ups'), k: 'Instagram', cap: L('Tombol membuka percakapan 24 jam, jadi link, katalog, dan pengingat bisa terkirim tanpa melanggar aturan Instagram.', 'Buttons open a 24-hour conversation, so links, catalogs, and reminders can be sent without breaking Instagram rules.') },
  { id: 'ai', t: L('Balasan AI', 'AI replies'), k: 'Instagram', cap: L('Tulis info produkmu sekali. Pertanyaan di luar keyword dijawab AI dengan bahasa santai, sesuai data yang kamu isi.', 'Write your product info once. Questions outside your keywords are answered by AI in a casual tone, based on what you wrote.') },
  { id: 'ms', t: L('Messenger & link m.me', 'Messenger & m.me links'), k: 'Messenger', cap: L('Pasang link m.me atau QR code-nya di meja, struk, atau bio. Yang membukanya langsung disambut pesan dan tombol, dan DM ber-keyword di Messenger dijawab otomatis.', 'Put the m.me link or its QR code on tables, receipts, or your bio. Whoever opens it is greeted with a message and buttons, and keyword DMs in Messenger are answered automatically.') },
  { id: 'tt', t: L('Balas komentar TikTok', 'Reply to TikTok comments'), k: 'TikTok', cap: L('Komentar video TikTok dibalas otomatis berdasarkan keyword, dengan beberapa variasi balasan.', 'TikTok video comments are answered automatically by keyword, with several reply variations.') },
  { id: 'wa', t: L('Chat & pesanan WhatsApp', 'WhatsApp chats & orders'), k: 'WhatsApp', cap: L('Paket Bisnis: chat WhatsApp dijawab AI dari katalog dan stokmu. Saat pelanggan setuju beli, AI mencatat pesanan dan mengirim QRIS, kamu tinggal cek bukti bayarnya.', 'Business plan: WhatsApp chats are answered by AI from your catalog and stock. When a customer agrees to buy, the AI records the order and sends a QRIS code; you just check the payment proof.') },
  { id: 'hide', t: L('Sembunyikan spam', 'Hide spam'), k: 'TikTok · Facebook', cap: L('Komentar di TikTok dan Page Facebook berisi kata yang kamu tandai, seperti promo judi atau link aneh, langsung disembunyikan.', 'Comments on TikTok and Facebook Pages with words you flag, like gambling promos or shady links, are hidden right away.') },
]

function FeatureTabs({ signedIn }: { signedIn: boolean }) {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const TABS = getTabs()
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
        <h2 className="display lp-h2 rv">{L('Pilih automasinya, lihat hasilnya', 'Pick an automation, see the result')}</h2>
        <p className="lp-sub rv" style={{ marginBottom: 48 }}>{L('Semua bisa diatur dari HP, tanpa coding, tanpa template bahasa Inggris.', 'Set it all up from your phone, no coding needed.')}</p>
      </Reveal>
      <div className="lp-wrap">
        <div className={'tabs-panel grid-bg' + (paused ? ' paused' : '')} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          <div className="ftabs" role="tablist" aria-label={L('Contoh automasi', 'Example automations')}>
            <h3>{L('Automasi', 'Automations')}</h3>
            {TABS.map((t, j) => (
              <button key={t.id} role="tab" aria-selected={j === i} className={'ftab' + (j === i ? ' on' : '')} onClick={() => setI(j)}>
                <b>{t.t}</b>
                <span className="label"><img src={t.k.startsWith('TikTok') ? '/brand/tiktok.png' : t.k === 'Messenger' ? '/brand/facebook.png' : t.k === 'WhatsApp' ? '/brand/whatsapp.png' : '/brand/instagram.png'} alt="" width={12} height={12} />{t.k}</span>
                <span className="tbar" />
              </button>
            ))}
            <a className="pill ink block" style={{ marginTop: 16 }} href={signedIn ? '#/dashboard' : '#/register'}>{L('Buat automasi', 'Create automation')} <Icon name="arrow" size={16} /></a>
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
          {getFeatures().map((f) => (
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

const getWho = () => [
  { img: '/lp/toko.webp', k: L('Toko online', 'Online shops'), bg: 'var(--sun)', t: L('Jualan dari komentar', 'Sell from comments'), p: L('Katalog, ukuran, dan link checkout terkirim tanpa admin begadang.', 'Catalogs, sizes, and checkout links go out without admins staying up late.') },
  { img: '/lp/kreator.webp', k: L('Kreator', 'Creators'), bg: 'var(--pink)', t: L('Bagikan link ke ribuan fans', 'Share links with thousands of fans'), p: L('Komentar "mau" langsung dapat e-book, preset, atau link affiliate.', 'A "want" comment instantly gets the e-book, preset, or affiliate link.') },
  { img: '/lp/kuliner.webp', k: L('Kuliner & jasa', 'Food & services'), bg: 'var(--mint)', t: L('Pesanan tanpa antre chat', 'Orders without a chat queue'), p: L('Menu, jam buka, dan form booking dikirim saat ada yang bertanya.', 'Menus, opening hours, and booking forms are sent whenever someone asks.') },
]

function Who() {
  return (
    <section className="sec" data-nav="white" style={{ background: '#fff' }}>
      <Reveal className="lp-wrap center">
        <h2 className="display lp-h2 rv">{L('Dipakai untuk apa saja?', 'What is it used for?')}</h2>
        <p className="lp-sub rv">{L('Selama pembelimu bertanya lewat komentar, Wanychat bisa membalasnya.', 'As long as your buyers ask in the comments, Wanychat can answer.')}</p>
        <div className="who-grid">
          {getWho().map((w) => (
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
        <h2 className="display lp-h2 rv">{L('Jalan dalam 3 langkah', 'Up and running in 3 steps')}</h2>
        <p className="lp-sub rv">{L('Kebanyakan pengguna selesai menyiapkan automasi pertama dalam 5 menit.', 'Most users set up their first automation in 5 minutes.')}</p>
        <div className="steps3" style={{ textAlign: 'left' }}>
          <article className="step3 rv">
            <div className="vis v2" style={{ borderRadius: 20 }}>
              <div className="chain">
                <span className="c"><img src="/brand/instagram.png" alt="" /></span>
                <span className="lnk"><Icon name="link" size={16} /></span>
                <span className="c wany"><img src="/brand/logo-icon.png" alt="" /></span>
                <span className="lnk"><Icon name="link" size={16} /></span>
                <span className="c"><img src="/brand/facebook.png" alt="" /></span>
                <span className="lnk"><Icon name="link" size={16} /></span>
                <span className="c"><img src="/brand/tiktok.png" alt="" /></span>
                <span className="lnk"><Icon name="link" size={16} /></span>
                <span className="c"><img src="/brand/whatsapp.png" alt="" /></span>
              </div>
            </div>
            <h3>{L('1. Hubungkan akun', '1. Connect your accounts')}</h3>
            <p>{L('Lewat halaman izin resmi Instagram, Facebook, TikTok, dan WhatsApp Business. Password tidak pernah kami lihat.', 'Through the official Instagram, Facebook, TikTok, and WhatsApp Business permission pages. We never see your password.')}</p>
          </article>
          <article className="step3 rv">
            <div className="vis v3" style={{ borderRadius: 20 }}>
              <div className="rule-row"><span>{L('harga, pricelist', 'price, pricelist')}</span><span className="t">{L('DM KATALOG', 'DM CATALOG')}</span></div>
              <div className="rule-row"><span>{L('size, ukuran', 'size, sizing')}</span><span className="t">{L('DM TABEL', 'DM CHART')}</span></div>
              <div className="rule-row"><span>{L('lokasi, alamat', 'location, address')}</span><span className="t">DM MAPS</span></div>
            </div>
            <h3>{L('2. Tulis keyword dan pesan', '2. Write keywords and messages')}</h3>
            <p>{L('Atau pakai template siap jalan, lalu ubah kalimatnya sesuai gaya tokomu.', 'Or use a ready-made template and tweak the wording to fit your shop.')}</p>
          </article>
          <article className="step3 rv">
            <div className="vis v1 grid-bg" style={{ borderRadius: 20 }}>
              <span className="pill ink">{L('Aktifkan automasi', 'Turn on automation')}</span>
              <svg className="cursor" viewBox="0 0 24 24" aria-hidden><path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#171615" strokeWidth="1.6" strokeLinejoin="round" /></svg>
            </div>
            <h3>{L('3. Aktifkan', '3. Turn it on')}</h3>
            <p>{L('Wanychat langsung bekerja 24 jam. Pantau semua balasan dari menu Aktivitas.', 'Wanychat starts working 24/7. Track every reply from the Activity menu.')}</p>
          </article>
        </div>
        <div className="cta-pair">
          <a className="pill ink" href={signedIn ? '#/dashboard' : '#/register'}>{L('Mulai gratis', 'Start free')} <Icon name="arrow" size={16} /></a>
          <a className="pill line" href="#harga">{L('Lihat harga', 'See pricing')}</a>
        </div>
      </Reveal>
    </section>
  )
}

// Kanal per paket: Instagram, Facebook, TikTok di semua paket; WhatsApp hanya paket dengan plan.wa > 0 (bawaan Bisnis)
const CHANNELS: [string, string][] = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['whatsapp', 'WhatsApp']]
function PlanChannels({ p }: { p: Plan }) {
  const wa = (p.wa || 0) > 0
  return (
    <div className="plan-ch">
      {CHANNELS.map(([k, n]) => {
        const off = k === 'whatsapp' && !wa
        return (
          <span key={k} className={'ch' + (off ? ' off' : '')} title={off ? L('WhatsApp khusus paket Bisnis', 'WhatsApp is on the Business plan only') : n}>
            <img src={`/brand/${k}.png`} alt={off ? '' : n} width={20} height={20} loading="lazy" />
          </span>
        )
      })}
      <span className="ch-note">{wa ? L('+ WhatsApp', '+ WhatsApp') : L('WhatsApp di Bisnis', 'WhatsApp on Business')}</span>
    </div>
  )
}

function Pricing({ signedIn }: { signedIn: boolean }) {
  const [plans, setPlans] = useState<Plan[]>(DEFAULT_PLANS)
  const [topups, setTopups] = useState(DEFAULT_TOPUPS)
  const [trial, setTrial] = useState<PublicTrial | null>({ days: 14, plan: 'kreator', plan_name: 'Kreator', dm: 1000, ai: 50 })
  useEffect(() => { loadPublicCatalog().then((c) => { setPlans(c.plans); setTopups(c.topups); setTrial(c.trial) }) }, [])
  const cheapest = topups.reduce((a, b) => (b.price < a.price ? b : a), topups[0])
  const pro = plans.find((p) => p.id === 'pro') || plans[plans.length - 1]
  const waPlan = plans.find((p) => (p.wa || 0) > 0)
  const en = useLang() === 'en'
  const cta = (p: Plan) => (signedIn ? (p.price ? '#/billing?plan=' + p.id : '#/dashboard') : '#/register')
  const trialPlan = trial ? plans.find((p) => p.id === trial.plan && p.price > 0) : undefined
  return (
    <section className="sec" id="harga" data-nav="cream" style={{ background: 'var(--stone)' }}>
      <Reveal className="lp-wrap">
        <div className="center">
          <h2 className="display lp-h2 rv">{L('Harga jujur, dalam Rupiah', 'Honest pricing, in Rupiah')}</h2>
          <p className="lp-sub rv">{trialPlan && trial
            ? L(`Mulai gratis, atau coba ${trialPlan.name} ${trial.days} hari tanpa kartu. Naik paket kalau DM-nya sudah ramai. Tanpa tagihan otomatis.`, `Start free, or try ${planName(trialPlan, true)} for ${trial.days} days with no card. Upgrade when your DMs get busy. No automatic charges.`)
            : L('Mulai gratis, naik paket kalau DM-nya sudah ramai. Tanpa tagihan otomatis.', 'Start free and upgrade when your DMs get busy. No automatic charges.')}</p>
        </div>
        <div className="plans">
          {plans.map((p) => {
            const look = getLook()[p.id] || { pitch: '' }
            const isTrial = !!trialPlan && trialPlan.id === p.id && !!trial
            return (
              <article key={p.id} className={'plan-c rv' + (look.tag ? ' hot' : '') + (isTrial ? ' trial' : '')}>
                {look.tag && <span className="tag label">{look.tag}</span>}
                {isTrial && !look.tag && <span className="tag label">{L(`Gratis ${trial!.days} hari`, `${trial!.days} days free`)}</span>}
                <h3>{planName(p, en)}</h3>
                <div className="price">{rupiahShort(p.price, en)}<span>{p.price ? L('/bulan', '/month') : ''}</span></div>
                {look.pitch && <p className="pitch">{look.pitch}</p>}
                <PlanChannels p={p} />
                <ul>{planFeatures(p, en).map((f) => <li key={f}><Icon name="check" size={15} stroke={2.4} />{f}</li>)}</ul>
                {isTrial
                  ? <div className="plan-cta">
                      <a className="pill block ink" href={signedIn ? '#/dashboard' : '#/register'}>{L(`Coba gratis ${trial!.days} hari`, `Try free for ${trial!.days} days`)}</a>
                      <a className="plan-sub" href={signedIn ? cta(p) : '#/register'}>{L('Tanpa kartu. Atau langsung berlangganan', 'No card needed. Or subscribe now')}</a>
                    </div>
                  : <a className={'pill block ' + (look.tag ? 'ink' : 'line')} href={cta(p)}>{p.price ? L('Pilih ', 'Choose ') + planName(p, en) : L('Mulai gratis', 'Start free')}</a>}
              </article>
            )
          })}
        </div>
        {waPlan && <p className="plans-note wa-note"><img src="/brand/whatsapp.png" alt="" width={16} height={16} />{L(`WhatsApp Business (API resmi Meta) tersedia di paket ${waPlan.name}, hingga ${waPlan.wa} nomor.`, `WhatsApp Business (official Meta API) is included in the ${planName(waPlan, true)} plan, up to ${waPlan.wa} numbers.`)}</p>}
        <p className="swipe-hint label" aria-hidden>{L('Geser untuk paket lain', 'Swipe for other plans')}</p>
        {cheapest && <p className="plans-note">{L(`Top-up AI mulai ${rupiahShort(cheapest.price)} untuk ${fmt(cheapest.credits)} balasan, tidak hangus.`, `AI top-ups from ${rupiahShort(cheapest.price, true)} for ${fmtEn(cheapest.credits)} replies, never expire.`)}</p>}
        <div className="vs">
          <h3>Wanychat vs ManyChat</h3>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead><tr><th></th><th>Wanychat</th><th>ManyChat</th></tr></thead>
              <tbody>{compare(pro).map(([k, a, b]) => <tr key={k}><td>{k}</td><td>{a}</td><td>{b}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="hint">{L('Harga ManyChat dari halaman harga publik mereka (Oktober 2026), kurs ± Rp 18.000/USD.', 'ManyChat prices from their public pricing page (October 2026), at ± IDR 18,000/USD.')}</p>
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
        <h2 className="display lp-h2 center">{L('Pertanyaan yang sering muncul', 'Frequently asked questions')}</h2>
        <div className="faq-list">
          {getFaq().map((f, i) => (
            <div key={f.q} className={'faq-item' + (open === i ? ' open' : '')}>
              <button className="faq-q" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                {f.q}<Icon name="down" size={20} />
              </button>
              <div className="faq-a"><div><p>{f.a}</p></div></div>
            </div>
          ))}
        </div>
        <p className="center" style={{ marginTop: 40, color: 'rgba(250,244,232,.7)' }}>
          {L('Masih ada pertanyaan?', 'Still have questions?')} <a href="#/kontak" style={{ color: 'var(--sun)' }}>{L('Hubungi kami', 'Contact us')}</a>. <InstallButton className="linklike" en={L(false, true)} />
        </p>
      </div>
    </section>
  )
}

export default function Landing({ signedIn }: { signedIn: boolean }) {
  useLang() // render ulang seluruh landing saat bahasa diganti (teks memakai L())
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
            <h2 className="display lp-h2 rv" style={{ maxWidth: '13em', margin: '0 auto' }}>{L('Setiap komentar adalah calon pembeli', 'Every comment is a potential buyer')}</h2>
            <p className="lp-sub rv">{L('Wanychat membalas komentar dan DM Instagram, Facebook & Messenger, chat WhatsApp, serta komentar TikTok saat kamu sibuk, tidur, atau sedang live. Kamu cukup fokus closing.', 'Wanychat answers Instagram, Facebook & Messenger comments and DMs, WhatsApp chats, and TikTok comments while you are busy, asleep, or live. You just focus on closing.')}</p>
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
