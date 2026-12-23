// Hapus objek lampiran di bucket milik baris wany_messages yang masuk (pesan ditarik pengirim, lampiran lewat masa simpan,
// atau akun yang sudah dilepas), lalu teruskan barisnya. Objek yang gagal dihapus dicoba lagi pada jadwal berikutnya. Butuh "Baca Settings Chat"/"Baca Settings".
const helpers = this.helpers;
const settings = {};
let rows = [];
try { rows = $('Baca Settings Chat').all(); } catch (e) { rows = $('Baca Settings').all(); }
for (const it of rows) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
//#include lib_chat.js
const out = [];
for (const it of $input.all()) {
  const r = it.json;
  if (!r || !r.id) continue;
  let ok = true;
  for (const m of chatMediaList(r)) {
    if (!m.k || !String(m.k).startsWith('inbox/')) continue;
    if (!s3CanWrite()) { ok = false; continue; }
    const d = await s3Request('DELETE', m.k);
    if (!d.ok && d.status !== 404) ok = false;
  }
  if (ok) out.push({ json: { id: r.id, conv_id: r.conv_id, owner_id: r.owner_id, account_id: r.account_id, mid: r.mid } });
}
return out;
