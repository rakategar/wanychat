// Cek harian token Page Facebook. Page token tidak kedaluwarsa, tapi menjadi tidak valid bila izin dicabut,
// password admin Page diganti, atau admin dikeluarkan dari Page. token_error ditampilkan di panel (hubungkan ulang).
// Foto Page yang URL-nya hampir kedaluwarsa ikut diperbarui (lihat lib_avatar.js). Hanya baris yang statusnya berubah yang ditulis.
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings FB Cek').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_fb.js
//#include lib_avatar.js
const out = [];
const done = new Set();
for (const it of $input.all()) {
  const a = it.json;
  if (!a || !a.page_id || !a.access_token || done.has(String(a.page_id))) continue;
  done.add(String(a.page_id));
  const r = await fbCall(helpers, 'GET', '/me', a.access_token, { qs: { fields: 'id,name,picture{url}' } });
  // Galat jaringan / Meta sedang bermasalah tidak dianggap token rusak
  const error = r.ok ? '' : fbTokenDead(r) ? 'Izin Facebook tidak berlaku lagi: ' + String(r.error).slice(0, 200) : String(a.token_error || '');
  const name = r.ok && r.body.name ? r.body.name : a.name || '';
  const pic = r.ok && r.body.picture && r.body.picture.data && r.body.picture.data.url ? String(r.body.picture.data.url).slice(0, 1000) : '';
  const avatar = pic && avatarStale(a.avatar, 48) ? pic : String(a.avatar || '');
  if (error !== String(a.token_error || '') || name !== String(a.name || '') || avatar !== String(a.avatar || '')) {
    out.push({ json: { page_id: String(a.page_id), token_error: error, name, avatar } });
  }
}
return out;
