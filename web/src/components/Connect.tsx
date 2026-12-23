import { useEffect, useState, type ReactNode } from 'react'
import { connectUrl, type SocialAccount } from '../api'
import { publishAuthUrl } from '../posting'
import { Empty, Spinner } from './ui'

export const CHANNEL: Record<SocialAccount['type'], { label: string }> = {
  instagram: { label: 'Instagram' },
  tiktok: { label: 'TikTok' },
  facebook: { label: 'Facebook' },
  whatsapp: { label: 'WhatsApp' },
}

// Logo resmi kanal (public/brand/*.png)
export function ChannelLogo({ type, size = 18 }: { type: SocialAccount['type']; size?: number }) {
  return <img className="ch-logo" src={`/brand/${type}.png`} width={size} height={size} alt={CHANNEL[type].label} />
}

const BTN: Record<SocialAccount['type'], string> = { instagram: 'ig-btn', tiktok: 'tt-btn', facebook: 'fb-btn', whatsapp: 'wa-btn' }

// Tombol hubungkan akun sosial (halaman izin resmi Instagram / TikTok / Facebook; WhatsApp lewat formulir token Meta)
export function ConnectButtons({ only }: { only?: SocialAccount['type'] }) {
  return (
    <div className="row">
      {(only ? [only] : (['instagram', 'tiktok', 'facebook', 'whatsapp'] as const)).map((t) => t === 'facebook' ? (
        <FbConnect key={t} className={'btn ' + BTN[t]}><ChannelLogo type={t} size={20} /> Hubungkan {CHANNEL[t].label}</FbConnect>
      ) : (
        <a key={t} className={'btn ' + BTN[t]} href={connectUrl(t)}>
          <ChannelLogo type={t} size={20} /> Hubungkan {CHANNEL[t].label}
        </a>
      ))}
    </div>
  )
}

// Tombol hubungkan / hubungkan ulang Page Facebook: tampilkan panduan dulu, baru ke dialog izin Facebook.
// publish: minta izin posting, lalu kembali ke halaman Posting.
export function FbConnect({ className, children, publish }: { className: string; children: ReactNode; publish?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <a className={className} href={publish ? publishAuthUrl('facebook') : connectUrl('facebook')} onClick={(e) => { e.preventDefault(); setOpen(true) }}>{children}</a>
      {open && <FbGuide publish={publish} onClose={() => setOpen(false)} />}
    </>
  )
}

// Panduan sebelum dialog Facebook. Facebook Login selalu masuk sebagai orang (profil pribadi admin Page), bukan sebagai Page,
// lalu Page dipilih di dialog. Tanpa penjelasan ini user mengira Wanychat menghubungkan profil pribadinya.
// onContinue (onboarding): simpan langkah dulu; kalau gagal, tetap di halaman ini.
export function FbGuide({ from, publish, onClose, onContinue }: { from?: 'onboarding'; publish?: boolean; onClose: () => void; onContinue?: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  // Kembali dari Facebook lewat tombol Back: halaman dipulihkan dari bfcache, jadi tombol jangan tertahan memuat
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false) }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])
  const go = async () => {
    setBusy(true)
    try {
      if (onContinue) await onContinue()
      window.location.href = publish ? publishAuthUrl('facebook') : connectUrl('facebook', from)
    } catch { setBusy(false) }
  }
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="fb-guide-title" onClick={busy ? undefined : onClose}>
      <div className="card modal stack fb-guide" onClick={(e) => e.stopPropagation()}>
        <h3 className="card-title row" id="fb-guide-title" style={{ gap: 8 }}><ChannelLogo type="facebook" size={22} /> {publish ? 'Izinkan posting ke Page Facebook' : 'Hubungkan Page Facebook'}</h3>
        <ol className="fb-guide-steps">
          <li><b>Masuk dengan akun Facebook pribadi yang menjadi admin Page.</b> Page tidak bisa login sendiri, jadi kalau Facebook meminta
            beralih ke profil pemilik Page (&quot;Switching accounts&quot;), lanjutkan saja.</li>
          {publish
            ? <li><b>Centang semua Page yang sudah terhubung ke Wanychat</b>, termasuk yang mau dipakai posting. Page yang tidak dicentang bisa terputus.</li>
            : <li><b>Centang Page yang mau diotomasi</b>, lalu izinkan semua akses sampai kembali ke Wanychat.</li>}
          {publish
            ? <li><b>Setujui semua izin</b>, termasuk izin membuat post di Page. Cukup sekali, automasi yang sudah ada tetap jalan.</li>
            : <li>Yang diotomasi adalah <b>Page</b>: komentar di post Page dan Messenger. Profil pribadi tidak bisa diotomasi karena dibatasi Meta.</li>}
        </ol>
        <p className="hint" style={{ margin: 0 }}>
          Satu Page hanya bisa terhubung ke satu akun Wanychat. Kalau Facebook menampilkan &quot;Feature unavailable&quot;, akun Facebook itu
          belum terdaftar di masa akses awal: kirim nama akunnya ke <a href="mailto:contact@remot.in">contact@remot.in</a>.
        </p>
        <div className="row modal-actions">
          <button className="btn" onClick={onClose} disabled={busy}>Batal</button>
          <button className="btn fb-btn" onClick={go} disabled={busy} autoFocus>{busy ? <Spinner /> : <><ChannelLogo type="facebook" size={18} /> Lanjut ke Facebook</>}</button>
        </div>
      </div>
    </div>
  )
}

// Cara mengubah akun Instagram ke Kreator (menu menurut Pusat Bantuan Instagram). Kami arahkan ke Kreator, bukan Bisnis:
// API Instagram sama untuk keduanya, tetapi pilihan lagu untuk postingan akun Bisnis lebih sedikit. Akun Bisnis tetap bisa dihubungkan.
export function IgCreatorGuide({ open }: { open?: boolean }) {
  return (
    <details className="ig-guide" open={open}>
      <summary>Cara mengubah ke akun Kreator Instagram</summary>
      <ol>
        <li>Di aplikasi Instagram, buka <b>Profil</b>, lalu ketuk ikon menu di kanan atas.</li>
        <li>Pilih <b>Jenis akun dan alat</b>, lalu <b>Beralih ke akun profesional</b>.</li>
        <li>Pilih kategori, lalu pilih <b>Kreator</b>.</li>
      </ol>
      <p>Gratis, dan akun tidak boleh privat. Akun Bisnis tetap bisa dihubungkan, tetapi pilihan lagu untuk postingannya lebih sedikit.
        Mau pindah dari Bisnis? Buka <b>Alat dan kontrol bisnis</b>, <b>Ganti jenis akun</b>, lalu <b>Beralih ke akun kreator</b>.</p>
    </details>
  )
}

// Halaman yang butuh akun Instagram tapi user belum menghubungkannya
export function NeedInstagram({ what }: { what: string }) {
  return (
    <section className="card">
      <Empty icon={<ChannelLogo type="instagram" size={44} />} title="Hubungkan Instagram dulu">
        <p style={{ marginTop: 0 }}>{what} butuh akun Kreator Instagram yang terhubung.</p>
        <div style={{ display: 'flex', justifyContent: 'center' }}><ConnectButtons only="instagram" /></div>
        <IgCreatorGuide />
      </Empty>
    </section>
  )
}
