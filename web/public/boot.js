// Dimuat sinkron di <head>: pengguna yang membuka panel tidak melihat landing prerender sekilas sebelum dasbor
if (/^#\/?(dashboard|automations|activity|analytics|billing|settings|admin|kontak|edukasi|posting|onboarding|tiktok|comments)\b/.test(location.hash)) document.documentElement.classList.add('app-route')
// Halaman ini bisa termuat lewat POST (mis. form tantangan keamanan Cloudflare). Entri riwayat POST tidak masuk
// back/forward cache, jadi kembali dari halaman luar (Midtrans, Meta, TikTok) memunculkan "Confirm Form Resubmission"
// (ERR_CACHE_MISS) atau HTTP 405. replaceState mengubah entri ini jadi GET biasa: Back/Reload memuat ulang dengan GET.
try { history.replaceState(history.state, '', location.href) } catch (e) { /* riwayat tidak bisa diubah: biarkan */ }
