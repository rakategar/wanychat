// Hasil node "Unggah Lampiran" -> satu baris per pesan: kunci objek di bucket ditambahkan ke lampiran yang tersimpan
const settings = {};
//#include lib_s3.js
//#include lib_chat.js
const rows = {};
const results = $input.all();
for (let i = 0; i < results.length; i++) {
  const src = $('Cek Lampiran').itemMatching(i).json;
  if (s3PutError(results[i].json)) continue; // URL asli tetap dipakai
  const row = rows[src.owner_id + ':' + src.mid] = rows[src.owner_id + ':' + src.mid] || { mid: src.mid, owner_id: src.owner_id, media: chatMediaList(src) };
  Object.assign(row.media[src.i], { k: src.key, m: src.mime });
}
return Object.values(rows).map(r => ({ json: { mid: r.mid, owner_id: r.owner_id, media: JSON.stringify(r.media), has_media: true } }));
