// Jawaban inbox.sync: daftar percakapan (penuh / yang berubah saja) + pesan baru percakapan yang sedang dibuka
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
//#include lib_chat.js
//#include lib_chat_view.js
const q = $('Cek Permintaan').first().json;
const paused = {};
for (const it of $('Baca Jeda').all()) if (it.json && it.json.ig_user_id) paused[it.json.account_id + ':' + it.json.ig_user_id] = it.json.paused_until;
const all = $('Baca Percakapan').all().map(i => i.json).filter(c => convShown(c, q.accounts));
const open = all.find(c => c.conv_id === q.conv);
// Percakapan yang sedang dilihat ditandai dibaca (node "Tandai Dilihat"), jadi tidak ikut dihitung
const mark = !!(q.seen && open && chatUnread(open));
if (mark) open.read_at = new Date().toISOString();
const after = q.after ? new Date(q.after).getTime() : 0;
const changed = all.filter(c => !after || viewMs(c.updatedAt) >= after || c.conv_id === q.conv);
const messages = after ? $('Baca Pesan Baru').all().map(i => i.json).filter(r => r && r.id).sort((a, b) => viewMs(a.sent_at) - viewMs(b.sent_at) || a.id - b.id).map(msgView) : [];
return [{ json: { mark, conv: q.conv, gid: q.gid, read_at: new Date().toISOString(), response: Object.assign({
  ok: true, cursor: q.cursor, full: !after, unread: all.filter(c => chatUnread(c) || chatDue(c)).length, conversations: changed.map(c => convView(c, paused[c.account_id + ':' + c.contact_id])), messages,
}, after ? {} : { accounts: q.accounts }) } }];
