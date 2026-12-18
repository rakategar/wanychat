// Perpanjang long-lived token (berlaku 60 hari) semua akun yang login, sebelum kedaluwarsa,
// dan perbarui URL foto profil yang hampir kedaluwarsa (lihat lib_avatar.js). Hanya baris yang berubah yang ditulis.
const helpers = this.helpers;
//#include lib_avatar.js
const out = [];
for (const it of $('Baca Akun Token').all()) {
  const a = it.json;
  if (!a.ig_user_id || !a.access_token) continue;
  const row = { ig_user_id: a.ig_user_id, access_token: a.access_token, token_expires_at: a.token_expires_at || null,
    token_refresh_error: a.token_refresh_error || '', avatar: a.avatar || '' };
  let changed = false;
  const exp = a.token_expires_at ? new Date(a.token_expires_at).getTime() : 0;
  if (!exp || exp - Date.now() <= 10 * 24 * 3600 * 1000) {
    const res = await helpers.httpRequest({
      method: 'GET', url: 'https://graph.instagram.com/refresh_access_token',
      qs: { grant_type: 'ig_refresh_token', access_token: a.access_token },
      json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 20000,
    });
    const b = res.body || {};
    if (res.statusCode >= 400 || !b.access_token) {
      row.token_refresh_error = (b.error && b.error.message) || ('HTTP ' + res.statusCode);
    } else {
      row.access_token = b.access_token;
      row.token_expires_at = new Date(Date.now() + Number(b.expires_in || 0) * 1000).toISOString();
      row.token_refresh_error = '';
    }
    changed = true;
  }
  if (avatarStale(a.avatar, 48)) {
    try {
      const res = await helpers.httpRequest({
        method: 'GET', url: 'https://graph.instagram.com/me', qs: { fields: 'profile_picture_url', access_token: row.access_token },
        json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 15000,
      });
      const pic = res.statusCode < 400 && res.body && res.body.profile_picture_url ? String(res.body.profile_picture_url).slice(0, 1000) : '';
      if (pic && pic !== row.avatar) { row.avatar = pic; changed = true; }
    } catch (e) { /* gangguan jaringan: coba lagi besok */ }
  }
  if (changed) out.push({ json: row });
}
return out;
