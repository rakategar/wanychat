// Cek harian token Page Facebook. Page token tidak kedaluwarsa, tapi menjadi tidak valid bila izin dicabut,
// password admin Page diganti, atau admin dikeluarkan dari Page. token_error ditampilkan di panel (hubungkan ulang).
// Hanya baris yang statusnya berubah yang ditulis.
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings FB Cek').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_fb.js
const out = [];
const done = new Set();
for (const it of $input.all()) {
  const a = it.json;
  if (!a || !a.page_id || !a.access_token || done.has(String(a.page_id))) continue;
  done.add(String(a.page_id));
  const r = await fbCall(helpers, 'GET', '/me', a.access_token, { qs: { fields: 'id,name' } });
  // Galat jaringan / Meta sedang bermasalah tidak dianggap token rusak
  const error = r.ok ? '' : fbTokenDead(r) ? 'Izin Facebook tidak berlaku lagi: ' + String(r.error).slice(0, 200) : String(a.token_error || '');
  const name = r.ok && r.body.name ? r.body.name : a.name || '';
  if (error !== String(a.token_error || '') || name !== String(a.name || '')) out.push({ json: { page_id: String(a.page_id), token_error: error, name } });
}
return out;
