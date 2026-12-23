// Kirim balasan admin lewat API resmi Instagram / Messenger, lalu jeda bot untuk kontak ini. Tidak memakai kuota DM dan tanpa watermark.
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
//#include lib_chat.js
//#include lib_chat_view.js
const q = $('Cek Permintaan').first().json;
const saved = $('Catat Kiriman').first().json;
const conv = $('Baca Percakapan Kirim').first().json;
const contact = $('Baca Kontak Kirim').all().map(i => i.json).find(c => c && c.ig_user_id) || {};
const fb = q.channel === 'facebook';
const acc = (fb ? $('Baca Halaman FB Grup') : $('Baca Akun Grup')).all().map(i => i.json).find(a => a && a.access_token && String(fb ? a.page_id : a.ig_user_id) === q.account_id) || {};
const url = (fb ? 'https://graph.facebook.com/' + (settings.fb_graph_version || settings.graph_version || 'v23.0') : 'https://graph.instagram.com/' + (settings.graph_version || 'v23.0'))
  + '/' + q.account_id + '/messages';
let r;
try {
  const res = await helpers.httpRequest({ method: 'POST', url, qs: { access_token: acc.access_token || '' },
    body: Object.assign({ recipient: { id: q.contact_id }, message: { text: q.text } }, fb ? { messaging_type: 'RESPONSE' } : {}),
    json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 20000 });
  const b = res.body || {};
  const e = b.error || {};
  r = res.statusCode < 400 && !b.error ? { ok: true, mid: b.message_id || '' } : { ok: false, code: Number(e.code) || 0, sub: Number(e.error_subcode) || 0, error: e.message || 'HTTP ' + res.statusCode };
} catch (err) {
  // Koneksi putus / timeout: Meta mungkin sudah menerima pesannya, jadi jangan disarankan kirim ulang begitu saja
  r = { ok: false, unsure: true, error: err.message };
}
const why = r.ok ? '' : r.unsure ? 'Tidak ada jawaban dari Meta. Cek dulu di aplikasi apakah pesan ini sudah terkirim sebelum mengirim ulang.'
  : r.sub === 2534022 || /outside (of )?(the )?allowed window/i.test(r.error) ? 'Ditolak Meta: jendela balas 24 jam sudah lewat.'
  : r.code === 190 ? 'Izin akun tidak berlaku lagi. Hubungkan ulang akun di Pengaturan.'
  : 'Ditolak Meta: ' + r.error;
const at = new Date().toISOString();
const pausedMs = Math.max(viewMs(contact.paused_until), Date.now() + CHAT_PAUSE_MIN * 60000);
const row = Object.assign({}, saved, { mid: r.mid || saved.mid, status: r.ok ? 'ok' : 'error', error: why, sent_at: at });
const out = [{ json: { kind: 'msg', owner_id: q.gid, client_ref: q.ref, mid: row.mid, status: row.status, error: row.error, sent_at: at } },
  { json: { kind: 'resp', status: 200, response: { ok: true, message: msgView(row), paused_until: r.ok ? chatIso(pausedMs) : '' } } }];
if (r.ok) {
  out.push({ json: { kind: 'conv', conv_id: q.conv, owner_id: q.gid, last_text: q.text.slice(0, 300), last_type: 'text', last_dir: 'out', last_source: 'admin', last_mid: row.mid, last_at: at, read_at: at } });
  out.push({ json: { kind: 'pause', account_id: q.account_id, ig_user_id: q.contact_id, paused_until: chatIso(pausedMs) } });
}
// Log Aktivitas: ikut jadi riwayat chat yang dibaca AI ("Admin: ...")
out.push({ json: { kind: 'log', account_id: q.account_id, type: 'admin_reply', status: r.ok ? 'ok' : 'error', rule_id: '', rule_name: 'Inbox Wanychat', ig_user_id: q.contact_id,
  username: conv.username || '', ref_id: row.mid, media_id: '', text: q.text, error: r.ok ? '' : r.error.slice(0, 500) } });
return out;
