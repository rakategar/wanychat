// Catat event ke antrean wany_inbox sebelum diproses. Jika n8n crash di tengah eksekusi (Meta sudah
// menerima 200 dan tidak mengirim ulang), Scheduler memutar ulang event yang statusnya masih `new`.
// Hanya event bertanda tangan Meta yang disimpan; sisanya menimpa satu baris `invalid` supaya tabel tidak bisa dibanjiri.
const crypto = require('crypto');
// Event Instagram ditandatangani Instagram App Secret, event Page Facebook dengan Meta App Secret (bisa berbeda)
const secrets = [];
for (const it of $('Baca Settings').all()) if ((it.json.key === 'app_secret' || it.json.key === 'fb_app_secret') && it.json.value) secrets.push(String(it.json.value));
const { raw, signature } = $('Ambil Body Mentah').first().json;
const valid = !!raw && secrets.some(secret => {
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(Buffer.from(raw, 'utf8')).digest('hex');
  return signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
});
return [{ json: valid
  ? { key: crypto.createHash('sha256').update(raw).digest('hex'), raw, signature, status: 'new' }
  : { key: 'invalid', raw: '', signature: '', status: 'rejected' } }];
