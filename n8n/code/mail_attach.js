// Lampirkan file ke email yang punya `mail.attach` = [{ key, name, url }] (panduan PDF early access, lib_mail.js).
// Hasil: item { json: { ..., mail: { ..., attachments: 'key1,key2' } }, binary } untuk node "Kirim Email".
// Gagal mengunduh tidak menahan email: isi email tetap memuat link panduannya, dan attach_error dipakai untuk peringatan.
const helpers = this.helpers;
const inputs = $input.all().map(i => i.json);
// Jalur keputusan early access: item masuk ke sini berupa baris tabel, jadi emailnya diambil dari "Cek Admin"
const items = inputs.some(j => j && j.mail) ? inputs.filter(j => j && j.mail)
  : $('Cek Admin').all().map(i => i.json).filter(j => j.route === 'beta' && j.mail).slice(0, 1);

const cache = {};
async function load(url) {
  let err = '';
  for (let n = 0; n < 2; n++) {
    try {
      const res = await helpers.httpRequest({ method: 'GET', url, encoding: 'arraybuffer', returnFullResponse: true, ignoreHttpStatusErrors: true,
        timeout: 10000, headers: { Accept: 'application/pdf', 'User-Agent': 'Wanychat-Mailer/1.0' } });
      const buf = res.statusCode < 300 && res.body ? Buffer.from(res.body) : null;
      // Halaman verifikasi / error juga bisa berstatus 200: pastikan isinya memang PDF
      if (buf && buf.subarray(0, 5).toString('latin1') === '%PDF-') return { buf };
      err = 'HTTP ' + res.statusCode + (buf ? ' (bukan PDF)' : '');
    } catch (e) { err = e.message; }
  }
  return { err };
}

const out = [];
for (const j of items) {
  const files = Array.isArray(j.mail.attach) ? j.mail.attach : [];
  const got = await Promise.all(files.map(f => (cache[f.url] = cache[f.url] || load(f.url))));
  const binary = {};
  const failed = [];
  files.forEach((f, i) => {
    if (got[i].buf) binary[f.key] = { data: got[i].buf.toString('base64'), mimeType: 'application/pdf', fileName: f.name, fileExtension: 'pdf' };
    else failed.push(f.name + ': ' + got[i].err);
  });
  const item = { json: Object.assign({}, j, { mail: Object.assign({}, j.mail, { attachments: Object.keys(binary).join(',') }), attach_error: failed.join('; ') }) };
  if (Object.keys(binary).length) item.binary = binary;
  out.push(item);
}
return out;
