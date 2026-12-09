import { useEffect, useState } from 'react'
import { SiteFooter, SiteNav } from '../components/Site'
import { InstallButton } from '../components/Install'
import { DEFAULT_PLANS, DEFAULT_TOPUPS, fmt, loadPublicCatalog, planFeatures, rupiahShort, type Plan } from '../plans'

// Halaman publik: tidak memanggil API sama sekali (setiap panggilan = 1 eksekusi n8n)

// Tampilan per paket; harga & kuota dari /plans.json (diatur superadmin), cadangan DEFAULT_PLANS
const LOOK: Record<string, { tint: string; pitch: string; tag?: string }> = {
  free: { tint: '', pitch: 'Coba dulu, tanpa kartu kredit.' },
  kreator: { tint: 'tint-blue', pitch: 'Untuk kreator & toko yang baru jalan.' },
  pro: { tint: 'tint-yellow', pitch: 'Untuk jualan harian & launching.', tag: 'Paling laris' },
  bisnis: { tint: 'tint-pink', pitch: 'Untuk brand dengan volume DM tinggi.' },
}

export const FEATURES = [
  { icon: '💬', tint: 'tint-blue', title: 'Komentar jadi DM', desc: 'Komen "info" atau "harga", langsung dapat DM.' },
  { icon: '👆', tint: 'tint-yellow', title: 'Tombol di DM', desc: 'Sekali tekan, link & katalog terkirim.' },
  { icon: '✨', tint: 'tint-green', title: 'Balasan AI', desc: 'Menjawab sesuai info produkmu.' },
  { icon: '⏰', tint: 'tint-pink', title: 'Follow-up otomatis', desc: 'Pengingat terkirim beberapa jam kemudian.' },
  { icon: '🎯', tint: 'tint-purple', title: 'Pilih postingan', desc: 'Semua post atau reels tertentu saja.' },
  { icon: '🔒', tint: 'tint-blue', title: 'Izin resmi', desc: 'Tanpa password Instagram/TikTok.' },
  { icon: '📊', tint: 'tint-yellow', title: 'Analitik lead', desc: 'Post terlaris, jam ramai, lead terpanas.' },
  { icon: '👥', tint: 'tint-green', title: 'Banyak akun', desc: 'Pro 2 akun, Bisnis 5 akun per platform.' },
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
    a: <>Instagram hanya mengizinkan balas otomatis untuk akun <b>Profesional</b> (Kreator atau Bisnis). Mengubahnya gratis dan 1 menit:
      Profil → ☰ → <b>Pengaturan dan privasi</b> → <b>Jenis akun dan alat</b> → <b>Beralih ke akun profesional</b> → pilih <b>Kreator</b>.
      Pengikut, postingan, dan DM tetap sama. Akun tidak boleh privat.</>,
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
    a: <>Bisa. Paket <b>Pro</b> untuk 2 akun dan <b>Bisnis</b> untuk 5 akun per platform, jadi Pro bisa 2 Instagram + 2 TikTok. Paket Gratis pun bisa 1 Instagram + 1 TikTok. Tambahkan dari menu <b>Akun → Tambah Instagram / Tambah TikTok</b>.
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
    a: <>Bisa. Buka Wanychat di Chrome (Android) lalu pilih <b>Pasang aplikasi</b>, atau di Safari (iPhone) tekan <b>Bagikan → Tambah ke Layar Utama</b>.</>,
  },
]

// CTA daftar: akun Wanychat dibuat dengan email atau Google, Instagram/TikTok dihubungkan setelahnya
function StartButton({ label, signedIn }: { label: string; signedIn: boolean }) {
  return <a className="btn dark lp-start" href={signedIn ? '#/dashboard' : '#/register'}>{signedIn ? 'Buka dasbor' : label} →</a>
}

export default function Landing({ signedIn }: { signedIn: boolean }) {
  const [plans, setPlans] = useState<Plan[]>(DEFAULT_PLANS)
  const [topups, setTopups] = useState(DEFAULT_TOPUPS)
  useEffect(() => { loadPublicCatalog().then((c) => { setPlans(c.plans); setTopups(c.topups) }) }, [])
  const cheapest = topups.reduce((a, b) => (b.price < a.price ? b : a), topups[0])
  const pro = plans.find((p) => p.id === 'pro') || plans[plans.length - 1]
  const cta = (p: Plan) => (signedIn ? (p.price ? '#/billing?plan=' + p.id : '#/dashboard') : '#/register')
  // Datang dari halaman lain lewat /#harga dst: gulir ke bagian itu setelah landing dirender
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (/^(fitur|harga|faq)$/.test(id)) document.getElementById(id)?.scrollIntoView()
  }, [])
  return (
    <div className="landing">
      <SiteNav signedIn={signedIn} home />

      <main>
        <section className="lp-hero">
          <div className="stack" style={{ gap: 20 }}>
            <span className="badge yellow" style={{ alignSelf: 'flex-start' }}>Instagram & TikTok · buatan Indonesia</span>
            <h1>Komentar masuk, <mark>DM terkirim</mark>, kamu tinggal closing.</h1>
            <p className="lead">Balas komentar & DM Instagram dan TikTok otomatis, 24 jam. Mulai Rp 0.</p>
            <div className="row hero-cta">
              <StartButton label="Mulai gratis" signedIn={signedIn} />
              <a className="btn" href="#harga">Lihat harga</a>
            </div>
            <p className="hint">Daftar pakai email atau Google. Tanpa kartu kredit. <InstallButton className="linklike" /></p>
          </div>

          <div className="phone lp-phone" aria-label="Contoh percakapan otomatis">
            <div className="phone-top">
              <span className="avatar" style={{ background: 'var(--yellow)' }} />
              <div><b>tokokamu</b><div className="small muted">Instagram</div></div>
            </div>
            <div className="phone-body">
              <div className="bubble comment"><b>@rina.belanja</b> mau kak, harganya berapa?</div>
              <div className="sys">↳ dibalas: "Udah aku kirim ke DM kak! ✨"</div>
              <div className="bubble me">Halo Rina! Makasih udah komen 😊 Tekan tombol di bawah ya, nanti aku kirim katalognya.</div>
              <div className="quick">Kirim katalognya 👉</div>
              <div className="bubble them">Kirim katalognya 👉</div>
              <div className="bubble me">Ini katalog + harga lengkapnya kak: tokokamu.id/katalog 🛍️</div>
              <div className="sys">⏰ follow-up terjadwal 2 jam lagi</div>
            </div>
          </div>
        </section>

        <section className="lp-strip">
          {[['1', 'Hubungkan akun'], ['2', 'Tulis keyword & pesan'], ['3', 'Wanychat bekerja 24 jam']].map(([n, t]) => (
            <div key={n} className="lp-step">
              <span className="step-num">{n}</span><b>{t}</b>
            </div>
          ))}
        </section>

        <div className="lp-official">
          <img src="/brand/instagram.png" alt="Instagram" width={26} height={26} />
          <img src="/brand/tiktok.png" alt="TikTok" width={26} height={26} />
          <span>Lewat <b>API resmi Meta</b> & <b>TikTok</b>. Tanpa password akunmu.</span>
        </div>

        <section id="fitur" className="lp-section">
          <h2>Jualan lewat komentar, otomatis</h2>
          <div className="grid lp-features">
            {FEATURES.map((f) => (
              <article key={f.title} className="card">
                <div className={'lp-icon card ' + f.tint} aria-hidden>{f.icon}</div>
                <h3>{f.title}</h3>
                <p className="muted">{f.desc}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="harga" className="lp-section">
          <h2>Harga jujur, dalam Rupiah</h2>
          <p className="lead" style={{ marginTop: -8 }}>Mulai gratis. Naik paket kalau DM-nya sudah ramai.</p>
          <p className="hint lp-swipe" aria-hidden>Geser untuk lihat paket lain →</p>
          <div className="grid lp-plans">
            {plans.map((p) => {
              const look = LOOK[p.id] || { tint: '', pitch: '' }
              return (
                <article key={p.id} className={'card plan ' + look.tint + (look.tag ? ' featured' : '')}>
                  {look.tag && <span className="badge dark plan-tag">{look.tag}</span>}
                  <h3>{p.name}</h3>
                  <div className="plan-price">{rupiahShort(p.price)}<span>{p.price ? '/bulan' : ''}</span></div>
                  {look.pitch && <p className="small">{look.pitch}</p>}
                  <ul className="plan-list">
                    {planFeatures(p).map((f) => <li key={f}>{f}</li>)}
                  </ul>
                  <a className={'btn ' + (look.tag ? 'dark' : '')} href={cta(p)} style={{ marginTop: 'auto' }}>
                    {p.price ? 'Pilih ' + p.name : 'Mulai gratis'}
                  </a>
                </article>
              )
            })}
          </div>
          <p className="hint" style={{ marginTop: 16 }}>
            Tanpa tagihan otomatis.{cheapest && <> Top-up AI mulai {rupiahShort(cheapest.price)} / {fmt(cheapest.credits)} balasan, tidak hangus.</>}
          </p>

          <div className="card lp-compare">
            <h3 style={{ marginTop: 0 }}>Wanychat vs ManyChat</h3>
            <div className="table-wrap">
              <table>
                <thead><tr><th></th><th>Wanychat</th><th>ManyChat</th></tr></thead>
                <tbody>
                  {compare(pro).map(([k, a, b]) => (
                    <tr key={k}><td>{k}</td><td><b>{a}</b></td><td className="muted">{b}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hint" style={{ marginBottom: 0 }}>Harga ManyChat dari halaman harga publik mereka (Oktober 2026), kurs ± Rp 18.000/USD.</p>
          </div>
        </section>

        <section id="faq" className="lp-section">
          <h2>Pertanyaan yang sering muncul</h2>
          <div className="stack">
            {FAQ.map((f) => (
              <details key={f.q} className="card faq">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="lp-section">
          <div className="card tint-yellow lp-cta">
            <h2 style={{ margin: 0 }}>Komentar berikutnya bisa jadi pembeli.</h2>
            <StartButton label="Mulai gratis sekarang" signedIn={signedIn} />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
