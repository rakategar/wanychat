// Kirim balasan admin lewat API resmi Instagram / Messenger, lalu jeda bot untuk kontak ini. Tidak memakai kuota DM dan tanpa watermark.
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
//#include lib_chat.js
//#include lib_chat_view.js
//#include lib_chat_send.js
const q = $('Cek Permintaan').first().json;
const saved = $('Catat Kiriman').first().json;
const conv = $('Baca Percakapan Kirim').first().json;
const contact = $('Baca Kontak Kirim').all().map(i => i.json).find(c => c && c.ig_user_id) || {};
const fb = q.channel === 'facebook';
const acc = (fb ? $('Baca Halaman FB Grup') : $('Baca Akun Grup')).all().map(i => i.json).find(a => a && a.access_token && String(fb ? a.page_id : a.ig_user_id) === q.account_id) || {};
const media = chatMediaList(saved);
const type = media.length ? media[0].t : 'text';
const r = await chatDeliver({ channel: q.channel, account_id: q.account_id, token: acc.access_token, contact: q.contact_id, text: q.text, media });
const at = new Date().toISOString();
const pausedMs = Math.max(viewMs(contact.paused_until), Date.now() + CHAT_PAUSE_MIN * 60000);
const row = Object.assign({}, saved, { mid: r.mid || saved.mid, status: r.ok ? 'ok' : 'error', error: r.why, sent_at: at });
const out = [{ json: { kind: 'msg', owner_id: q.gid, client_ref: q.ref, mid: row.mid, status: row.status, error: row.error, sent_at: at } },
  { json: { kind: 'resp', status: 200, response: { ok: true, message: msgView(row), paused_until: r.ok ? chatIso(pausedMs) : '' } } }];
if (r.ok) {
  out.push({ json: { kind: 'conv', conv_id: q.conv, owner_id: q.gid, last_text: q.text.slice(0, 300), last_type: type, last_dir: 'out', last_source: 'admin', last_mid: row.mid, last_at: at, read_at: at } });
  out.push({ json: { kind: 'pause', account_id: q.account_id, ig_user_id: q.contact_id, paused_until: chatIso(pausedMs) } });
}
// Log Aktivitas: ikut jadi riwayat chat yang dibaca AI ("Admin: ...")
out.push({ json: { kind: 'log', account_id: q.account_id, type: 'admin_reply', status: r.ok ? 'ok' : 'error', rule_id: '', rule_name: 'Inbox Wanychat', ig_user_id: q.contact_id,
  username: conv.username || '', ref_id: row.mid, media_id: '', text: chatLabel({ text: q.text, type }), error: r.ok ? '' : r.error.slice(0, 500) } });
return out;
