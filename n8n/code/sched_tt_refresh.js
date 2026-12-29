// Perpanjang token TikTok semua akun terhubung (akses 24 jam, refresh token diperbarui sekalian),
// dan perbarui URL foto profil yang hampir kedaluwarsa (lihat lib_avatar.js)
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings TikTok Token').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_tiktok.js
//#include lib_avatar.js
if (!ttReady()) return [];
const out = [];
for (const it of $input.all()) {
  const a = it.json;
  if (!a.open_id || !a.refresh_token || !a.owner_id || a.owner_id === 'unlinked') continue;
  const r = await ttRefresh(a.refresh_token);
  // Jaringan / server TikTok terganggu sesaat: token lama dibiarkan, diperpanjang saat dipakai. Akun tidak ditandai rusak
  if (!r.ok && ttTransient(r)) continue;
  const row = r.ok && r.data.access_token ? ttRow(a, ttTokenFields(r.data)) : ttRow(a, { token_refresh_error: 'Refresh gagal: ' + r.error });
  if (r.ok && r.data.access_token && avatarStale(a.avatar, 48)) {
    const prof = await ttProfile(String(a.open_id), row.access_token);
    const pic = prof.ok && prof.data && prof.data.profile_image ? String(prof.data.profile_image).slice(0, 1000) : '';
    if (pic) row.avatar = pic;
  }
  out.push({ json: row });
}
return out;
