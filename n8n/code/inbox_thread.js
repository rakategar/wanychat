// Jawaban inbox.thread: isi satu percakapan (40 pesan per halaman), status jeda bot, dan pesanan kontak ini
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_catalog.js
//#include lib_s3.js
//#include lib_orders.js
//#include lib_chat.js
//#include lib_chat_view.js
const q = $('Cek Permintaan').first().json;
const conv = $('Baca Percakapan Satu').all().map(i => i.json).find(c => convShown(c, q.accounts));
if (!conv) return [{ json: { mark: false, status: 404, response: { ok: false, error: 'Percakapan tidak ditemukan.' } } }];
const contact = $('Baca Kontak').all().map(i => i.json).find(c => c && c.ig_user_id) || {};
const rows = $('Baca Pesan').all().map(i => i.json).filter(r => r && r.id);
const orders = $('Baca Pesanan Kontak').all().map(i => i.json).filter(o => o && o.order_id && String(o.account_id) === q.account_id);
const jobs = $('Baca Terjadwal').all().map(i => i.json).filter(r => r && r.ref && r.status === 'pending');
const mark = !q.older && chatUnread(conv);
if (mark) conv.read_at = new Date().toISOString();
return [{ json: { mark, conv: q.conv, gid: q.gid, read_at: new Date().toISOString(), status: 200, response: {
  ok: true, conversation: convView(conv, contact.paused_until), more: rows.length >= 40,
  messages: rows.sort((a, b) => viewMs(a.sent_at) - viewMs(b.sent_at) || a.id - b.id).map(msgView),
  scheduled: jobs.sort((a, b) => viewMs(a.send_at) - viewMs(b.send_at) || a.id - b.id).map(jobView),
  orders: orders.map(o => ({ order_id: o.order_id, status: orderStatus(o), total: Number(o.total) || 0, items: orderItems(o).map(x => ({ name: x.name, qty: x.qty })), created_at: viewIso(o.created_at) })),
} } }];
