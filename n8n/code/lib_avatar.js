// ---- lib_avatar.js (disisipkan build.py lewat //#include) ----
// URL foto profil dari CDN Meta (Instagram/Facebook, parameter oe=<detik hex>) dan TikTok (x-expires=<detik>)
// ditandatangani dan kedaluwarsa beberapa hari setelah diambil. Akun yang jarang dibuka dasbornya jadi
// tampil dengan foto rusak di pemilih akun. Scheduler harian memperbarui URL yang hampir kedaluwarsa.
function avatarExpiresAt(url) {
  const s = String(url || '');
  let m = s.match(/[?&]oe=([0-9a-fA-F]{6,10})(?:&|#|$)/);
  if (m) return parseInt(m[1], 16) * 1000;
  m = s.match(/[?&]x-expires=(\d{9,11})(?:&|#|$)/);
  if (m) return Number(m[1]) * 1000;
  return 0;
}
// Perlu diambil ulang: kosong, atau kedaluwarsa dalam `hours` jam (jadwal harian memakai 48 jam supaya tidak pernah telat)
const avatarStale = (url, hours) => {
  if (!url) return true;
  const e = avatarExpiresAt(url);
  return !!e && e - Date.now() < (hours || 48) * 3600000;
};
// ---- akhir lib_avatar.js ----
