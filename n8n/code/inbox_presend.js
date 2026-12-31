// Sebelum mengirim balasan admin: cek percakapan, jendela 24 jam, dan kiriman dobel (client_ref sama = jawaban yang sama, tidak dikirim ulang)
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
const helpers = this.helpers;
//#include lib_s3.js
//#include lib_chat.js
//#include lib_chat_view.js
//#include lib_chat_send.js
const q = $('Cek Permintaan').first().json;
const direct = (status, response) => [{ json: { route: 'direct', status, response } }];
const conv = $('Baca Percakapan Kirim').all().map(i => i.json).find(c => convShown(c, q.accounts));
if (!conv) return direct(404, { ok: false, error: 'Percakapan tidak ditemukan.' });
const dup = $('Cari Kiriman').all().map(i => i.json).find(r => r && r.id);
if (dup) return direct(200, { ok: true, message: msgView(dup), paused_until: '' });
if (Date.now() - viewMs(conv.last_in_at) >= CHAT_WINDOW_MS) {
  return direct(409, { ok: false, closed: true, error: 'Jendela balas 24 jam sudah lewat. Balasan bisa dikirim lagi setelah pelanggan mengirim pesan baru.' });
}
const bad = await chatOutBad(q);
if (bad) return direct(400, { ok: false, error: bad });
const row = chatMsg({ gid: q.gid, channel: q.channel, acc: q.account_id, contact: q.contact_id, dir: 'out', source: 'admin', mid: 'send:' + q.ref, text: q.text, ref: q.ref,
  media: q.media, type: q.media.length ? q.media[0].t : 'text' });
return [{ json: Object.assign({ route: 'send' }, row, { status: 'sending', has_media: q.media.length > 0 }) }];
