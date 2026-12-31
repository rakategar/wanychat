// ---- lib_chat_view.js (disisipkan build.py lewat //#include) ----
// Bentuk percakapan & pesan yang dikirim ke browser. Butuh `settings`, lib_s3.js, lib_chat.js.
const viewIso = (v) => { const t = v ? new Date(v).getTime() : 0; return isFinite(t) && t > 0 ? new Date(t).toISOString() : ''; };
const viewMs = (v) => { const t = v ? new Date(v).getTime() : 0; return isFinite(t) ? t : 0; };
const chatDone = (c) => viewMs(c.done_at) > 0 && viewMs(c.done_at) >= viewMs(c.last_in_at);
const chatUnread = (c) => viewMs(c.last_in_at) > 0 && viewMs(c.last_in_at) > viewMs(c.read_at) && !chatDone(c);
const convView = (c, paused) => ({
  id: c.conv_id, channel: c.channel, account_id: String(c.account_id), contact_id: String(c.contact_id), username: c.username || '', name: c.name || '', avatar: c.avatar || '',
  last_text: c.last_text || '', last_type: c.last_type || 'text', last_dir: c.last_dir || '', last_source: c.last_source || '', last_at: viewIso(c.last_at), last_in_at: viewIso(c.last_in_at),
  unread: chatUnread(c), done: chatDone(c), paused_until: viewMs(paused) > Date.now() ? viewIso(paused) : '',
  labels: String(c.labels || '').split(',').filter(Boolean), starred: c.starred === true, remind_at: viewIso(c.remind_at),
});
// Pengingat yang sudah waktunya ikut dihitung di angka menu Inbox
const chatDue = (c) => viewMs(c.remind_at) > 0 && viewMs(c.remind_at) <= Date.now();
// Lampiran: objek privat dibuka lewat URL bertanda tangan 6 jam; selain itu URL asli Meta (bisa kedaluwarsa)
const msgView = (r) => ({
  id: Number(r.id), mid: r.mid || '', dir: r.dir, source: r.source || '', type: r.type || 'text', text: r.text || '', status: r.status || 'ok', error: r.error || '', ref: r.client_ref || '',
  rule: r.rule_name || '', at: viewIso(r.sent_at),
  media: chatMediaList(r).map(m => ({ t: m.t, url: m.k && s3CanWrite() ? s3PresignGet(m.k, 21600) : m.u || '', name: m.n || '', mime: m.m || '', key: /\/out-/.test(m.k || '') ? m.k : '' })).filter(m => m.url),
});
// Balasan terjadwal yang belum terkirim
const jobView = (r) => ({ ref: r.ref, text: r.text || '', at: viewIso(r.send_at), media: msgView(r).media });
// Hanya percakapan yang pernah menerima pesan pelanggan: DM otomatis ke orang yang belum membalas tidak memenuhi Inbox
const convShown = (c, accounts) => !!(c && c.id && viewMs(c.last_in_at) && accounts.some(a => a.channel === c.channel && a.id === String(c.account_id)));
// ---- akhir lib_chat_view.js ----
