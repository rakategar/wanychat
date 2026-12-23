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
//#include lib_chat.js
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
  case 'inbox.send': {
    if (!convOk) return needConv();
    const text = String(p.text || '').replace(/\r\n?/g, '\n').trim();
    const ref = String(p.ref || '');
    if (!/^[\w-]{8,64}$/.test(ref)) return direct('Permintaan tidak lengkap. Muat ulang halaman ini.');
    if (!text) return direct('Tulis balasannya dulu.');
    // Batas Meta dihitung per byte UTF-8, bukan per karakter (emoji = 4)
    if (Buffer.byteLength(text, 'utf8') > CHAT_TEXT_MAX) return direct('Balasan terlalu panjang. Pecah menjadi beberapa pesan.');
    const a = accounts.find(x => x.channel === m[1] && x.id === m[2]);
    if (!a.active) return direct('Akun ini tidak aktif di paket ' + plan.name + '. Naikkan paket atau lepas akun lain.', 409);
    return go('send', { text, ref });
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
