// Lampiran pesan pelanggan (foto, suara, video, file) disalin dari CDN Meta ke bucket privat: URL CDN Meta kedaluwarsa.
// Gagal menyalin tidak menghilangkan pesan: URL asli tetap dipakai selama masih berlaku. Butuh node "Baca Settings".
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
//#include lib_chat.js
const MAX = 25 * 1024 * 1024; // batas lampiran Instagram / Messenger
const MIME = /^(image\/(jpeg|png|webp|gif|heic)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf)$/;
const out = [];
for (const it of $input.all()) {
  const e = it.json;
  const media = chatMediaList(e);
  let saved = false;
  if (s3CanWrite()) {
    await Promise.all(media.map(async (m, i) => {
      if (!CHAT_FILES.includes(m.t) || !m.u) return;
      try {
        const res = await helpers.httpRequest({ method: 'GET', url: m.u, encoding: 'arraybuffer', returnFullResponse: true, ignoreHttpStatusErrors: true, timeout: 30000 });
        const buf = res.statusCode < 300 && res.body ? Buffer.from(res.body) : null;
        if (!buf || !buf.length || buf.length > MAX) return;
        const type = String((res.headers || {})['content-type'] || '').split(';')[0].trim().toLowerCase();
        // Hanya jenis media yang dikenal yang disajikan apa adanya; selain itu jadi unduhan biasa (mis. HTML tidak pernah dirender)
        const mime = MIME.test(type) ? type : 'application/octet-stream';
        const key = chatMediaKey(e.owner_id, e.mid, i);
        const r = await s3PutObject(key, buf, mime);
        if (r.ok) { m.k = key; m.m = mime; saved = true; }
      } catch (err) { /* URL asli tetap dipakai */ }
    }));
  }
  if (saved) out.push({ json: { mid: e.mid, owner_id: e.owner_id, media: JSON.stringify(media), has_media: true } });
}
return out;
