// Lampiran yang berhasil diunduh -> jenis file yang aman + URL unggah ke bucket. Isi file tetap di data biner n8n, tidak dibaca di sini.
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
const MAX = 25 * 1024 * 1024; // batas lampiran Instagram / Messenger
const MIME = /^(image\/(jpeg|png|webp|gif|heic)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf)$/;
const out = [];
const files = $input.all();
for (let i = 0; i < files.length; i++) {
  const src = $('Salin Lampiran').itemMatching(i).json;
  const res = files[i].json;
  const file = (files[i].binary || {}).file;
  const h = res.headers || {};
  const size = h['content-length'] === undefined ? null : Number(h['content-length']);
  if (!file || !(res.statusCode < 300) || size === 0 || size > MAX) continue;
  const type = String(h['content-type'] || '').split(';')[0].trim().toLowerCase();
  // Hanya jenis media yang dikenal yang disajikan apa adanya; selain itu jadi unduhan biasa (mis. HTML tidak pernah dirender)
  const mime = MIME.test(type) ? type : 'application/octet-stream';
  out.push({ json: { mid: src.mid, owner_id: src.owner_id, media: src.media, i: src.i, key: src.key, mime, put_url: s3PutUrl(src.key, mime, null) },
    binary: { file: Object.assign({}, file, { mimeType: mime }) }, pairedItem: i });
}
return out;
