// Browser bawaan aplikasi (Instagram, TikTok, Facebook, LINE, WebView Android lain).
// Google menolak login OAuth di WebView ("403 disallowed_useragent"), jadi tombol Google diganti ajakan buka di browser.
// Daftar UA sama dengan n8n/code/google_start.js.
export function inAppBrowser(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): string {
  if (/Instagram/i.test(ua)) return 'Instagram'
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'TikTok'
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'Facebook'
  if (/\bLine\//.test(ua)) return 'LINE'
  if (/Android.*; wv\)/.test(ua)) return 'aplikasi ini'
  return ''
}

// Android: intent:// membuka halaman yang sama di Chrome. iOS tidak punya cara setara (pakai salin link).
export function chromeIntentUrl(): string {
  if (!/Android/i.test(navigator.userAgent)) return ''
  const { host, pathname, search, hash } = window.location
  return `intent://${host}${pathname}${search}${hash}#Intent;scheme=https;package=com.android.chrome;end`
}
