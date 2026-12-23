// Lampiran pesan pelanggan (foto, suara, video, file) disalin dari CDN Meta ke bucket privat: URL CDN Meta kedaluwarsa.
// Satu item per lampiran -> "Unduh Lampiran" -> "Cek Lampiran" -> "Unggah Lampiran" -> "Catat Lampiran".
// Gagal menyalin tidak menghilangkan pesan: URL asli tetap dipakai selama masih berlaku. Butuh node "Baca Settings".
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
//#include lib_chat.js
if (!s3CanWrite()) return [];
return $input.all().flatMap(({ json: e }) => chatMediaList(e).map((m, i) => ({ m, i })).filter(({ m }) => CHAT_FILES.includes(m.t) && m.u)
  .map(({ m, i }) => ({ json: { mid: e.mid, owner_id: e.owner_id, media: e.media, i, url: m.u, key: chatMediaKey(e.owner_id, e.mid, i) } })));
