import { useInstall } from '../pwa'
import { useToast } from './ui'
import { getLang, L } from '../i18n'

// Tombol "Pasang aplikasi" (PWA). Android/desktop: prompt bawaan browser. iPhone: petunjuk Safari.
// en: teks bahasa Inggris (dipakai landing saat toggle EN aktif; dasbor tetap Bahasa Indonesia)
export function InstallButton({ className = 'btn sm', en = getLang() === 'en' }: { className?: string; en?: boolean }) {
  const toast = useToast()
  const app = useInstall()
  if (app.installed || (!app.canInstall && !app.ios)) return null
  const onClick = async () => {
    if (app.canInstall) {
      if (await app.install()) toast(en ? 'Wanychat is installed on your home screen' : 'Wanychat terpasang di layar utama')
    } else {
      toast(en ? 'In Safari: tap Share (the box with an arrow), then “Add to Home Screen”.' : 'Di Safari: tekan tombol Bagikan (kotak dengan panah), lalu “Tambah ke Layar Utama”.')
    }
  }
  return <button className={className} onClick={onClick}>{en ? 'Install app' : 'Pasang aplikasi'}</button>
}

export function InstallCard() {
  const app = useInstall()
  return (
    <section className="card stack tint-blue">
      <div>
        <h2 className="card-title">{L('Aplikasi Wanychat', 'Wanychat app')}</h2>
        <p className="card-sub" style={{ margin: 0, color: 'inherit' }}>
          {app.installed
            ? L('Sudah terpasang di perangkat ini. Buka dari ikon Wanychat di layar utama.', 'Already installed on this device. Open it from the Wanychat icon on your home screen.')
            : app.canInstall || app.ios
              ? L('Pasang di HP atau laptop supaya dasbor terbuka seperti aplikasi, tanpa mengetik alamat.', 'Install it on your phone or laptop so the dashboard opens like an app, without typing the address.')
              : L('Buka wanychat.remot.in di Chrome (Android/PC) atau Safari (iPhone) untuk memasang aplikasi.', 'Open wanychat.remot.in in Chrome (Android/PC) or Safari (iPhone) to install the app.')}
        </p>
      </div>
      <InstallButton className="btn" />
    </section>
  )
}
