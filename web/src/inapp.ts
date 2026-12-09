// Browser bawaan aplikasi (Instagram, TikTok, Facebook, LINE, WebView Android lain).
// Dipakai onboarding untuk saran buka di Chrome/Safari kalau halaman izin gagal di browser bawaan.
export function inAppBrowser(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): string {
  if (/Instagram/i.test(ua)) return 'Instagram'
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'TikTok'
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'Facebook'
  if (/\bLine\//.test(ua)) return 'LINE'
  if (/Android.*; wv\)/.test(ua)) return 'aplikasi ini'
  return ''
}
