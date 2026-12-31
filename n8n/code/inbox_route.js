// Inbox API (webhook wany-inbox-api): terpisah dari Admin API supaya polling percakapan ringan.
// Sesi, CSRF, mode beta, dan status langganan dicek di sini; semua bacaan berikutnya dibatasi owner_id = grup pemilik sesi.
//#include lib_plans.js
//#include lib_user.js
//#include lib_beta.js
const req = $('Webhook Inbox').first().json;
const body = req.body || {};
const action = String(body.action || '');
const p = body.payload && typeof body.payload === 'object' ? body.payload : {};
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
//#include lib_chat.js
//#include lib_chat_send.js
const helpers = this.helpers;
const direct = (error, status, extra) => [{ json: { route: 'direct', status: status || 400, response: Object.assign({ ok: false, error }, extra || {}) } }];

const base = String(settings.public_url || '').replace(/\/$/, '');
const origin = String((req.headers || {}).origin || '');
const extraOrigins = String(settings.extra_origins || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
if (origin && !(base && origin === base) && !extraOrigins.includes(origin)) return direct('Permintaan ditolak (origin tidak dikenal)', 403);

const session = $('Cari Sesi').first().json;
const sessionValid = !!(session && session.token && session.user_id && (!session.expires_at || new Date(session.expires_at) > new Date()));
const userRows = $('Baca User').all().map(i => i.json);
const user = sessionValid ? latestRow(userRows, 'uid', session.user_id) : null;
if (!user) return direct('Sesi habis. Silakan masuk lagi.', 401);
const beta = betaState(settings, user, betaRowOf($('Baca Beta').all().map(i => i.json), user.uid), userCreatedMs(userRows, user.uid));
if (!beta.access) return direct('Akun kamu sedang menunggu aktivasi early access dari tim Wanychat.', 403, { beta_hold: true });
const gid = String(user.group_id || user.uid);
if (!chatOn(gid)) return direct('Fitur Inbox belum dibuka untuk akun ini.', 403);
const billing = latestBy($('Baca Billing Akun').all().map(i => i.json), 'account_id')[gid] || null;
if (billing && isTrue(billing.suspended)) return direct('Akun ini dinonaktifkan. Hubungi admin Wanychat.', 403);

// Akun yang percakapannya boleh dibuka: masih tertaut ke grup ini. Akun yang sudah dilepas otomatis hilang dari Inbox
const plan = effectivePlan(billing, loadPlans(settings), loadTrial(settings));
const igRows = $('Baca Akun Grup').all().map(i => i.json).filter(a => a && a.ig_user_id && a.access_token && groupOf(a) === gid);
const fbRows = $('Baca Halaman FB Grup').all().map(i => i.json).filter(a => a && a.page_id && a.access_token && String(a.owner_id) === gid);
const accounts = igRows.map(a => ({ channel: 'instagram', id: String(a.ig_user_id), name: '@' + (a.username || a.ig_user_id), avatar: a.avatar || '',
  active: activeInGroup(a, igRows, plan), error: a.token_refresh_error || '' }))
  .concat(fbRows.map(a => ({ channel: 'facebook', id: String(a.page_id), name: a.name || '', avatar: a.avatar || '', active: fbActiveInGroup(a, fbRows, plan), error: a.token_error || '' })));

const iso = (v) => { const t = v ? new Date(v).getTime() : 0; return isFinite(t) && t > 0 ? new Date(t).toISOString() : ''; };
const conv = String(p.conv || '').slice(0, 200);
const m = /^(instagram|facebook):(\w+):(\w+)$/.exec(conv);
const convOk = !!m && accounts.some(a => a.channel === m[1] && a.id === m[2]);
const go = (route, extra) => [{ json: Object.assign({ route, gid, accounts, conv: convOk ? conv : 'none', account_id: convOk ? m[2] : 'none', contact_id: convOk ? m[3] : 'none', channel: convOk ? m[1] : '' }, extra || {}) }];
const needConv = () => direct('Percakapan tidak ditemukan.', 404);

switch (action) {
  // Daftar percakapan. after kosong = semua (300 terbaru), after terisi = hanya yang berubah + pesan baru percakapan yang sedang dibuka
  case 'inbox.sync': {
    if (conv && !convOk) return needConv();
    const now = new Date();
    // Kursor dimundurkan sedikit supaya baris yang ditulis bersamaan tidak terlewat; duplikat dibuang di browser
    return go('sync', { after: iso(p.after), after_q: iso(p.after) || now.toISOString(), cursor: new Date(now.getTime() - 3000).toISOString(), seen: !!p.seen && convOk });
  }
  case 'inbox.count':
    return go('count');
  case 'inbox.thread':
    if (!convOk) return needConv();
    return go('thread', { before: iso(p.before) || new Date(Date.now() + 86400000).toISOString(), older: !!iso(p.before) });
  // Unggah lampiran: browser mengirim file langsung ke bucket privat lewat URL bertanda tangan (jenis & ukuran terkunci)
  case 'inbox.upload': {
    if (!convOk) return needConv();
    if (!s3CanWrite()) return direct('Penyimpanan lampiran belum disiapkan admin Wanychat.', 503);
    const mime = String(p.mime || '');
    const spec = Object.prototype.hasOwnProperty.call(CHAT_UP, mime) ? CHAT_UP[mime] : null;
    const size = Math.round(Number(p.size));
    if (!spec) return direct('Jenis file ini tidak didukung. Pakai foto, video MP4/MOV/WebM, pesan suara, atau PDF.');
    if (!(size > 0)) return direct('File kosong.');
    if (size > spec.max) return direct('File terlalu besar. Batas Meta: foto 8 MB, video, suara, dan PDF 25 MB.');
    const key = chatOutKey(gid, spec.ext);
    return [{ json: { route: 'direct', status: 200, response: { ok: true, key, url: s3PresignPut(key, mime, size, 900), headers: { 'content-type': mime } } } }];
  }
  // Kirim sekarang (inbox.send) atau nanti (inbox.schedule, p.at): satu teks atau satu lampiran
  case 'inbox.send':
  case 'inbox.schedule': {
    if (!convOk) return needConv();
    const ref = String(p.ref || '');
    if (!/^[\w-]{8,64}$/.test(ref)) return direct('Permintaan tidak lengkap. Muat ulang halaman ini.');
    const key = p.media && typeof p.media === 'object' ? String(p.media.key || '') : '';
    if (key && !chatOutKeyOk(gid, key)) return direct('Lampiran tidak valid. Pilih filenya lagi.');
    const mime = key ? chatOutMime(key) : '';
    const media = key ? [{ t: CHAT_UP[mime].t, k: key, m: mime, n: String(p.media.name || '').replace(/[\r\n]+/g, ' ').slice(0, 120) }] : [];
    const text = key ? '' : String(p.text || '').replace(/\r\n?/g, '\n').trim();
    if (!key && !text) return direct('Tulis balasannya dulu.');
    // Batas Meta dihitung per byte UTF-8, bukan per karakter (emoji = 4)
    if (Buffer.byteLength(text, 'utf8') > CHAT_TEXT_MAX) return direct('Balasan terlalu panjang. Pecah menjadi beberapa pesan.');
    const a = accounts.find(x => x.channel === m[1] && x.id === m[2]);
    if (!a.active) return direct('Akun ini tidak aktif di paket ' + plan.name + '. Naikkan paket atau lepas akun lain.', 409);
    if (action === 'inbox.send') return go('send', { text, ref, media });
    const at = iso(p.at);
    if (!at || new Date(at).getTime() < Date.now() + 30000) return direct('Pilih waktu kirim yang akan datang.');
    return go('schedule', { text, ref, media, at });
  }
  case 'inbox.unschedule': {
    if (!convOk) return needConv();
    const ref = String(p.ref || '');
    if (!/^[\w-]{8,64}$/.test(ref)) return direct('Permintaan tidak lengkap. Muat ulang halaman ini.');
    return go('unschedule', { ref });
  }
  // Catatan internal: tampil di percakapan untuk admin, tidak pernah dikirim ke pelanggan
  case 'inbox.note': {
    if (!convOk) return needConv();
    const text = String(p.text || '').replace(/\r\n?/g, '\n').trim();
    const ref = String(p.ref || '');
    if (!/^[\w-]{8,64}$/.test(ref)) return direct('Permintaan tidak lengkap. Muat ulang halaman ini.');
    if (!text) return direct('Tulis catatannya dulu.');
    if (text.length > 2000) return direct('Catatan maksimal 2.000 karakter.');
    const row = chatMsg({ gid, channel: m[1], acc: m[2], contact: m[3], dir: 'out', source: 'note', type: 'note', mid: 'note:' + ref, text, ref });
    return go('note', { row });
  }
  case 'inbox.note_del': {
    if (!convOk) return needConv();
    const ref = String(p.ref || '');
    if (!/^[\w-]{8,64}$/.test(ref)) return direct('Permintaan tidak lengkap. Muat ulang halaman ini.');
    return go('note_del', { ref });
  }
  case 'inbox.label': {
    if (!convOk) return needConv();
    const ids = [...new Set((Array.isArray(p.labels) ? p.labels : []).map(String))];
    if (ids.length > 30 || ids.some(x => !/^[a-f0-9]{12}$/.test(x))) return direct('Label tidak valid.');
    return go('set_label', { labels: ids.join(',') });
  }
  case 'inbox.star':
    if (!convOk) return needConv();
    return go('set_star', { starred: p.on === true });
  // Pengingat: at kosong = hapus
  case 'inbox.remind': {
    if (!convOk) return needConv();
    const at = iso(p.at);
    const t = at ? new Date(at).getTime() : 0;
    if (p.at && (!t || t < Date.now() - 60000 || t > Date.now() + 366 * 86400000)) return direct('Pilih waktu pengingat yang akan datang.');
    return go('set_remind', { remind_at: at || null });
  }
  // Label & balasan cepat (bukan per percakapan)
  case 'inbox.kit':
    return go('kit', { op: 'list' });
  case 'inbox.kit_save':
  case 'inbox.kit_del': {
    const kind = String(p.kind || '');
    const uid = String(p.id || '');
    const del = action === 'inbox.kit_del';
    if (!['label', 'reply'].includes(kind) || (uid && !/^[a-f0-9]{12}$/.test(uid)) || (del && !uid)) return direct('Permintaan tidak lengkap. Muat ulang halaman ini.');
    const name = String(p.name || '').replace(/\s+/g, ' ').trim().slice(0, kind === 'label' ? 30 : 60);
    const text = String(p.body || '').replace(/\r\n?/g, '\n').trim();
    if (!del && !name) return direct(kind === 'label' ? 'Isi nama labelnya dulu.' : 'Isi judul balasan cepatnya dulu.');
    if (!del && kind === 'reply' && !text) return direct('Isi pesan balasan cepatnya dulu.');
    if (Buffer.byteLength(text, 'utf8') > CHAT_TEXT_MAX) return direct('Balasan terlalu panjang. Pecah menjadi beberapa pesan.');
    return go('kit', { op: del ? 'del' : 'save', item: { kind, uid, name, body: kind === 'reply' ? text : '', color: kind === 'label' && /^[a-z]{3,10}$/.test(String(p.color || '')) ? p.color : '' } });
  }
  case 'inbox.mark': {
    if (!convOk) return needConv();
    const now = new Date().toISOString();
    // unread: read_at dikosongkan. done: true = selesai, false = buka lagi
    if (p.unread === true) return go('mark_read', { read_at: null });
    if (p.done === undefined) return go('mark_read', { read_at: now });
    return go('mark_done', { done_at: p.done ? now : null });
  }
  case 'inbox.pause': {
    if (!convOk) return needConv();
    const min = Math.round(Number(p.minutes));
    if (!(min >= 0 && min <= 7 * 1440)) return direct('Lama jeda tidak valid.');
    const until = new Date(Date.now() + min * 60000).toISOString();
    return go('pause', { paused_until: until, response: { ok: true, paused_until: min ? until : '' } });
  }
  default:
    return direct('Aksi tidak dikenal: ' + action.slice(0, 40));
}
