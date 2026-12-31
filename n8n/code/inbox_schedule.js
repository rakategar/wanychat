// Simpan balasan terjadwal: percakapan ada, jendela 24 jam Meta belum lewat pada jam kirim, tidak dobel, dan antrean tidak berlebihan
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
const helpers = this.helpers;
//#include lib_s3.js
//#include lib_chat.js
//#include lib_chat_view.js
//#include lib_chat_send.js
const q = $('Cek Permintaan').first().json;
const direct = (status, response) => [{ json: { route: 'direct', status, response } }];
const conv = $('Baca Percakapan Jadwalkan').all().map(i => i.json).find(c => convShown(c, q.accounts));
if (!conv) return direct(404, { ok: false, error: 'Percakapan tidak ditemukan.' });
const rows = $('Baca Antrean').all().map(i => i.json).filter(r => r && r.id);
const dup = rows.find(r => r.ref === q.ref);
if (dup) return direct(200, { ok: true, scheduled: jobView(dup) });
if (rows.filter(r => r.status === 'pending').length >= 200) return direct(429, { ok: false, error: 'Sudah ada 200 pesan terjadwal. Tunggu sebagian terkirim dulu.' });
// Sisakan 2 menit: jadwal diperiksa tiap menit
if (new Date(q.at).getTime() > viewMs(conv.last_in_at) + CHAT_WINDOW_MS - 120000) {
  return direct(409, { ok: false, error: 'Jam kirim melewati batas balas 24 jam dari Meta. Pilih waktu yang lebih awal.' });
}
const bad = await chatOutBad(q);
if (bad) return direct(400, { ok: false, error: bad });
const row = { ref: q.ref, owner_id: q.gid, conv_id: q.conv, channel: q.channel, account_id: q.account_id, contact_id: q.contact_id, text: q.text,
  media: q.media.length ? JSON.stringify(q.media) : '', send_at: q.at, status: 'pending', error: '' };
return [{ json: Object.assign({ route: 'save' }, row, { response: { ok: true, scheduled: jobView(row) } }) }];
