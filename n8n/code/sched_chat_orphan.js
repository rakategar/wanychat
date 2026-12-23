// Percakapan milik akun yang sudah dilepas atau berpindah pemilik: datanya dihapus permanen (sekali sehari).
const linked = new Set();
for (const it of $('Baca Akun Chat').all()) { const a = it.json || {}; if (a.ig_user_id && a.access_token) linked.add(String(a.owner_id || a.ig_user_id) + '|instagram|' + a.ig_user_id); }
for (const it of $('Baca Halaman Chat').all()) { const a = it.json || {}; if (a.page_id && a.access_token) linked.add(String(a.owner_id) + '|facebook|' + a.page_id); }
const seen = {};
for (const it of $('Baca Percakapan Chat').all()) {
  const c = it.json || {};
  const key = String(c.owner_id) + '|' + c.channel + '|' + c.account_id;
  if (c.id && !linked.has(key)) seen[key] = { owner_id: String(c.owner_id), account_id: String(c.account_id) };
}
return Object.values(seen).map(json => ({ json }));
