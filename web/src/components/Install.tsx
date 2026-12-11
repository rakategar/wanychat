import { useInstall } from '../pwa'
import { useToast } from './ui'

// Tombol "Pasang aplikasi" (PWA). Android/desktop: prompt bawaan browser. iPhone: petunjuk Safari.
// en: teks bahasa Inggris (dipakai landing saat toggle EN aktif; dasbor tetap Bahasa Indonesia)
export function InstallButton({ className = 'btn sm', en = false }: { className?: string; en?: boolean }) {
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
        <h2 className="card-title">Aplikasi Wanychat</h2>
        <p className="card-sub" style={{ margin: 0, color: 'inherit' }}>
          {app.installed
            ? 'Sudah terpasang di perangkat ini. Buka dari ikon Wanychat di layar utama.'
            : app.canInstall || app.ios
              ? 'Pasang di HP atau laptop supaya dasbor terbuka seperti aplikasi, tanpa mengetik alamat.'
              : 'Buka wanychat.remot.in di Chrome (Android/PC) atau Safari (iPhone) untuk memasang aplikasi.'}
        </p>
      </div>
      <InstallButton className="btn" />
    </section>
  )
}
