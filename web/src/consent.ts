// Persetujuan cookie (banner privasi). Disimpan di localStorage + cookie first-party "wany_consent" (1 tahun),
// jadi skrip lain (dan server bila perlu) bisa mengecek sebelum memasang cookie opsional.
//  - essential  : selalu aktif (sesi login, keamanan, keranjang pembayaran). Tidak bisa dimatikan.
//  - functional : preferensi seperti bahasa, menu samping, kanal terakhir yang dibuka.
//  - marketing  : pengukuran kampanye iklan (mis. Meta Pixel / TikTok Pixel). Saat ini belum ada skrip marketing;
//                 skrip semacam itu WAJIB dipasang lewat onConsent() dan hanya bila consent().marketing true.
export type ConsentChoice = { functional: boolean; marketing: boolean }
type Stored = ConsentChoice & { v: number; at: string }

const KEY = 'wany-consent'
const VERSION = 1 // naikkan bila kategori/isi berubah, banner akan muncul lagi
const EVENT = 'wany-consent'
const OPEN = 'wany-consent-open'

function read(): Stored | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const d = JSON.parse(localStorage.getItem(KEY) || 'null') as Stored | null
    return d && d.v === VERSION ? d : null
  } catch { return null }
}

// null = belum memilih (banner tampil)
export const consent = (): ConsentChoice | null => {
  const d = read()
  return d ? { functional: !!d.functional, marketing: !!d.marketing } : null
}
// Boleh menyimpan preferensi? Sebelum memilih: ya (preferensi dibuat atas permintaan pengguna sendiri), kecuali sudah ditolak.
export const functionalAllowed = () => consent()?.functional !== false

export function saveConsent(c: ConsentChoice) {
  const d: Stored = { v: VERSION, at: new Date().toISOString(), functional: !!c.functional, marketing: !!c.marketing }
  try { localStorage.setItem(KEY, JSON.stringify(d)) } catch { /* mode privat */ }
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `wany_consent=${d.functional ? 'f' : ''}${d.marketing ? 'm' : ''}e.${VERSION}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`
  } catch { /* tanpa cookie */ }
  // Preferensi fungsional yang ditolak dihapus dari perangkat
  if (!d.functional) {
    try { ['wany-lang', 'wany_rail', 'wany_channel'].forEach((k) => localStorage.removeItem(k)) } catch { /* mode privat */ }
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: c }))
}

export function onConsent(f: (c: ConsentChoice) => void) {
  const h = (e: Event) => f((e as CustomEvent<ConsentChoice>).detail)
  window.addEventListener(EVENT, h)
  return () => window.removeEventListener(EVENT, h)
}

// Buka lagi pengaturan cookie (tautan "Pengaturan cookie" di footer)
export const openConsent = () => window.dispatchEvent(new Event(OPEN))
export const onOpenConsent = (f: () => void) => { window.addEventListener(OPEN, f); return () => window.removeEventListener(OPEN, f) }
