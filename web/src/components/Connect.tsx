import { useEffect, useState, type ReactNode } from 'react'
import { connectUrl, type SocialAccount } from '../api'
import { publishAuthUrl } from '../posting'
import { Empty, Spinner } from './ui'
import { L } from '../i18n'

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
        <FbConnect key={t} className={'btn ' + BTN[t]}><ChannelLogo type={t} size={20} />{L(' Hubungkan ', ' Connect ')}{CHANNEL[t].label}</FbConnect>
      ) : (
        <a key={t} className={'btn ' + BTN[t]} href={connectUrl(t)}>
          <ChannelLogo type={t} size={20} />{L(' Hubungkan ', ' Connect ')}{CHANNEL[t].label}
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
        <h3 className="card-title row" id="fb-guide-title" style={{ gap: 8 }}><ChannelLogo type="facebook" size={22} /> {publish ? L('Izinkan posting ke Page Facebook', 'Allow posting to your Facebook Page') : L('Hubungkan Page Facebook', 'Connect Facebook Page')}</h3>
        <ol className="fb-guide-steps">
          <li><b>{L('Masuk dengan akun Facebook pribadi yang menjadi admin Page.', 'Log in with the personal Facebook account that is an admin of the Page.')}</b>{L(' Page tidak bisa login sendiri, jadi kalau Facebook meminta beralih ke profil pemilik Page ("Switching accounts"), lanjutkan saja.', ' A Page cannot log in by itself, so if Facebook asks to switch to the Page owner\'s profile ("Switching accounts"), just continue.')}</li>
          {publish
            ? <li><b>{L('Centang semua Page yang sudah terhubung ke Wanychat', 'Tick every Page already connected to Wanychat')}</b>{L(', termasuk yang mau dipakai posting. Page yang tidak dicentang bisa terputus.', ', including the ones you want to post to. Pages left unticked may be disconnected.')}</li>
            : <li><b>{L('Centang Page yang mau diotomasi', 'Tick the Pages you want to automate')}</b>{L(', lalu izinkan semua akses sampai kembali ke Wanychat.', ', then allow all access until you are back in Wanychat.')}</li>}
          {publish
            ? <li><b>{L('Setujui semua izin', 'Approve all permissions')}</b>{L(', termasuk izin membuat post di Page. Cukup sekali, automasi yang sudah ada tetap jalan.', ', including permission to post to the Page. You only do this once, and existing automations keep running.')}</li>
            : <li>{L('Yang diotomasi adalah ', 'What gets automated is the ')}<b>Page</b>{L(': komentar di post Page dan Messenger. Profil pribadi tidak bisa diotomasi karena dibatasi Meta.', ': comments on Page posts and Messenger. Personal profiles cannot be automated because of Meta\'s limits.')}</li>}
        </ol>
        <p className="hint" style={{ margin: 0 }}>
          {L('Satu Page hanya bisa terhubung ke satu akun Wanychat. Kalau Facebook menampilkan "Feature unavailable", akun Facebook itu belum terdaftar di masa akses awal: kirim nama akunnya ke ', 'A Page can only be connected to one Wanychat account. If Facebook shows "Feature unavailable", that Facebook account is not registered for early access yet: send the account name to ')}<a href="mailto:contact@remot.in">contact@remot.in</a>.
        </p>
        <div className="row modal-actions">
          <button className="btn" onClick={onClose} disabled={busy}>{L('Batal', 'Cancel')}</button>
          <button className="btn fb-btn" onClick={go} disabled={busy} autoFocus>{busy ? <Spinner /> : <><ChannelLogo type="facebook" size={18} />{L(' Lanjut ke Facebook', ' Continue to Facebook')}</>}</button>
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
      <summary>{L('Cara mengubah ke akun Kreator Instagram', 'How to switch to an Instagram Creator account')}</summary>
      <ol>
        <li>{L('Di aplikasi Instagram, buka ', 'In the Instagram app, open ')}<b>{L('Profil', 'Profile')}</b>{L(', lalu ketuk ikon menu di kanan atas.', ', then tap the menu icon at the top right.')}</li>
        <li>{L('Pilih ', 'Choose ')}<b>{L('Jenis akun dan alat', 'Account type and tools')}</b>{L(', lalu ', ', then ')}<b>{L('Beralih ke akun profesional', 'Switch to professional account')}</b>.</li>
        <li>{L('Pilih kategori, lalu pilih ', 'Pick a category, then choose ')}<b>{L('Kreator', 'Creator')}</b>.</li>
      </ol>
      <p>{L('Gratis, dan akun tidak boleh privat. Akun Bisnis tetap bisa dihubungkan, tetapi pilihan lagu untuk postingannya lebih sedikit. Mau pindah dari Bisnis? Buka ', 'It is free, and the account must not be private. Business accounts can be connected too, but have fewer songs to choose from for posts. Switching from Business? Open ')}<b>{L('Alat dan kontrol bisnis', 'Business tools and controls')}</b>, <b>{L('Ganti jenis akun', 'Switch account type')}</b>{L(', lalu ', ', then ')}<b>{L('Beralih ke akun kreator', 'Switch to creator account')}</b>.</p>
    </details>
  )
}

// Halaman yang butuh akun Instagram tapi user belum menghubungkannya
export function NeedInstagram({ what }: { what: string }) {
  return (
    <section className="card">
      <Empty icon={<ChannelLogo type="instagram" size={44} />} title={L('Hubungkan Instagram dulu', 'Connect Instagram first')}>
        <p style={{ marginTop: 0 }}>{what}{L(' butuh akun Kreator Instagram yang terhubung.', ' needs a connected Instagram Creator account.')}</p>
        <div style={{ display: 'flex', justifyContent: 'center' }}><ConnectButtons only="instagram" /></div>
        <IgCreatorGuide />
      </Empty>
    </section>
  )
}
