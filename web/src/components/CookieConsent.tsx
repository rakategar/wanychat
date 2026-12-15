import { useEffect, useState } from 'react'
import { consent, onOpenConsent, saveConsent, type ConsentChoice } from '../consent'
import { L, useLang } from '../i18n'
import './cookie.css'

// Banner informasi privasi + pengaturan cookie (Esensial / Fungsional / Marketing).
// Tampil di semua halaman sampai pengguna memilih; bisa dibuka lagi lewat openConsent() (tautan di footer).
// Dirender setelah mount saja, jadi tidak ikut HTML prerender landing.
export default function CookieConsent() {
  useLang()
  const [open, setOpen] = useState(false)
  const [details, setDetails] = useState(false)
  const [choice, setChoice] = useState<ConsentChoice>({ functional: true, marketing: false })

  useEffect(() => {
    const c = consent()
    if (!c) setOpen(true)
    else setChoice(c)
    return onOpenConsent(() => { setChoice(consent() || { functional: true, marketing: false }); setDetails(true); setOpen(true) })
  }, [])

  if (!open) return null
  const done = (c: ConsentChoice) => { saveConsent(c); setOpen(false); setDetails(false) }
  const all = () => done({ functional: true, marketing: true })
  const none = () => done({ functional: false, marketing: false })

  if (details) {
    const rows: { k: keyof ConsentChoice | 'essential'; t: string; d: string }[] = [
      { k: 'essential', t: L('Esensial', 'Essential'), d: L('Sesi login, keamanan, dan pembayaran. Wajib agar Wanychat berfungsi.', 'Login session, security, and payments. Required for Wanychat to work.') },
      { k: 'functional', t: L('Fungsional', 'Functional'), d: L('Mengingat pilihan bahasa, tampilan menu, dan akun terakhir yang kamu buka.', 'Remembers your language, menu layout, and the last account you opened.') },
      { k: 'marketing', t: 'Marketing', d: L('Mengukur hasil iklan Wanychat di media sosial. Tidak aktif tanpa izinmu.', 'Measures Wanychat ads on social media. Off unless you allow it.') },
    ]
    return (
      <div className="ck-card" role="dialog" aria-modal="false" aria-labelledby="ck-title">
        <h2 id="ck-title">{L('Situs ini memakai cookie', 'This website uses cookies')}</h2>
        <p>{L('Kami memakai cookie dan penyimpanan di browser agar kamu tetap masuk, mengingat preferensimu, dan (bila kamu izinkan) mengukur iklan kami. ',
          'We use cookies and browser storage to keep you signed in, remember your preferences, and (if you allow it) measure our ads. ')}
          <a href="/privacy.html#cookie">{L('Baca selengkapnya', 'Read more')}</a></p>
        <div className="ck-rows">
          {rows.map((r) => {
            const on = r.k === 'essential' ? true : choice[r.k]
            return (
              <label key={r.k} className="ck-row">
                <span><b>{r.t}</b><small>{r.d}</small></span>
                <input type="checkbox" role="switch" className="ck-sw" checked={on} disabled={r.k === 'essential'}
                  onChange={(e) => r.k !== 'essential' && setChoice({ ...choice, [r.k]: e.target.checked })} />
              </label>
            )
          })}
        </div>
        <div className="ck-btns col">
          <button className="ck-btn pri" onClick={all}>{L('Terima semua', 'Accept all')}</button>
          <button className="ck-btn pri" onClick={none}>{L('Tolak semua', 'Decline all')}</button>
          <button className="ck-btn sec" onClick={() => done(choice)}>{L('Simpan pilihan', 'Save my choices')}</button>
        </div>
      </div>
    )
  }

  return (
    <div className="ck-bar" role="region" aria-label={L('Informasi privasi', 'Privacy information')}>
      <div className="ck-txt">
        <b>{L('Informasi privasi', 'Privacy information')}</b>
        <p>{L('Kami memakai cookie dan memproses data pribadi untuk menjalankan layanan dan meningkatkan pengalamanmu. Cookie esensial selalu aktif; yang lain bisa kamu atur.',
          'We use cookies and process personal data to run our service and improve your experience. Essential cookies are always on; you can choose the rest.')}</p>
        <div className="ck-links">
          <a href="/privacy.html#cookie">{L('Kebijakan privasi', 'Privacy policy')}</a>
          <button className="ck-link" onClick={() => setDetails(true)}>{L('Atur cookie', 'Cookie settings')}</button>
        </div>
      </div>
      <div className="ck-btns">
        <button className="ck-btn sec" onClick={none}>{L('Hanya esensial', 'Essential only')}</button>
        <button className="ck-btn ink" onClick={all}>{L('OK, terima semua', 'OK, accept all')}</button>
      </div>
    </div>
  )
}
