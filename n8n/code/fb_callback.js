// Callback Facebook: tukar code -> user token jangka panjang -> daftar Page yang diizinkan (page token tidak kedaluwarsa),
// langganan webhook tiap Page, lalu tautkan ke akun Wanychat yang sedang login (grup langganan = users.group_id).
// Page milik akun Wanychat lain dilewati, kecuali koneksi di akun itu sudah mati (akun dihapus, Page dilepas, atau token
// tidak berlaku lagi): admin Page yang baru saja memberi izin boleh mengambil alih, dan rule/log/follow-up pemilik lama
// dihapus di workflow (daftar `takeover`). Batas paket per platform (seperti TikTok): Page sendiri yang dihubungkan ulang
// selalu boleh, Page baru hanya selama slot paket masih ada.
//#include lib_plans.js
//#include lib_user.js
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings FB').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_fb.js
const req = $('Webhook FB Callback').first().json;
const q = req.query || {};
const cookies = parseCookies((req.headers || {}).cookie);
const base = String(settings.public_url || '').replace(/\/$/, '');
const st = String(cookies.wany_fstate || '');
const onboarding = st.endsWith('-ob');
const publish = st.endsWith('-pub');
const back = base + '/#/' + (onboarding ? 'onboarding' : publish ? 'posting' : 'facebook');
const fail = (msg) => [{ json: { ok: false, location: back + '?error=' + encodeURIComponent(String(msg).slice(0, 400)) } }];

if (q.error) return fail(q.error_description || q.error_reason || 'Izin Facebook dibatalkan');
if (!q.code) return fail('Kode izin Facebook tidak ditemukan, coba lagi.');
if (!q.state || !st || !safeEqual(q.state, st)) return fail('Sesi menghubungkan Facebook kedaluwarsa, silakan coba lagi.');
if (!fbReady()) return fail('Koneksi Facebook belum diaktifkan admin.');

const sess = $('Cari Sesi FB').first().json;
const sessOk = !!(sess && sess.token && sess.user_id && (!sess.expires_at || new Date(sess.expires_at) > new Date()));
const user = sessOk ? latestRow($('Baca User FB').all().map(i => i.json), 'uid', sess.user_id) : null;
if (!user) return fail('Masuk dulu ke akun Wanychat, lalu hubungkan Facebook.');
const gid = String(user.group_id || user.uid);

const billing = latestBy($('Baca Billing FB').all().map(i => i.json), 'account_id')[gid];
if (billing && isTrue(billing.suspended)) return fail('Akun ini dinonaktifkan. Hubungi admin Wanychat.');
const plan = effectivePlan(billing, loadPlans(settings), loadTrial(settings));
const max = Math.max(1, Number(plan.accounts) || 1);

// 1. code -> user token jangka pendek -> jangka panjang (page token turunannya tidak kedaluwarsa)
const short = await fbCall(helpers, 'GET', '/oauth/access_token', '', { qs: {
  client_id: settings.fb_app_id, client_secret: fbSecret(), redirect_uri: fbRedirect(), code: String(q.code) } });
if (!short.ok) return fail('Gagal menukar kode Facebook: ' + short.error);
const long = await fbCall(helpers, 'GET', '/oauth/access_token', '', { qs: {
  grant_type: 'fb_exchange_token', client_id: settings.fb_app_id, client_secret: fbSecret(), fb_exchange_token: short.body.access_token } });
if (!long.ok) return fail('Gagal membuat token jangka panjang: ' + long.error);
const userToken = long.body.access_token;

// 2. Page yang diizinkan user + izin yang benar-benar diberikan
const list = await fbCall(helpers, 'GET', '/me/accounts', userToken, { qs: { fields: 'id,name,access_token,category,tasks,picture{url}', limit: 100 } });
if (!list.ok) return fail('Gagal membaca daftar Page: ' + list.error);
const perms = await fbCall(helpers, 'GET', '/me/permissions', userToken);
const granted = perms.ok ? (perms.body.data || []).filter(x => x.status === 'granted').map(x => x.permission) : [];
const scope = granted.join(',');
const missing = perms.ok ? ['pages_messaging', 'pages_manage_metadata', 'pages_read_engagement'].filter(x => !granted.includes(x)) : [];
if (missing.length) return fail('Izin Facebook belum lengkap (' + missing.join(', ') + '). Hubungkan ulang dan setujui semua izin.');
if (publish && perms.ok && !granted.includes(FB_PUBLISH_SCOPE)) return fail('Izin posting Facebook (' + FB_PUBLISH_SCOPE + ') belum diberikan. Ulangi "Izinkan posting" dan setujui semua izin.');
// Page tanpa hak moderasi/pesan tidak bisa membalas komentar atau mengirim DM (tasks kosong = API lama, anggap boleh)
const usable = (pg) => pg && pg.id && pg.access_token && (!Array.isArray(pg.tasks) || pg.tasks.includes('MODERATE') || pg.tasks.includes('MANAGE'));
const pages = (list.body.data || []).filter(usable);
if (!pages.length) return fail('Tidak ada Page Facebook yang bisa dihubungkan. Pilih minimal satu Page yang Anda kelola (akses penuh / moderasi).');

// 3. kepemilikan & batas paket
const all = $('Baca Semua Halaman FB').all().map(i => i.json).filter(a => a && a.page_id);
const users = $('Baca Semua User FB').all().map(i => i.json).filter(u => u && u.uid);
const existingOf = (id) => latestRow(all, 'page_id', id);
const userGroup = (u) => String(u.group_id || u.uid);
// Daftar user dipakai hanya bila lengkap (memuat user yang sedang login); kalau tidak, anggap semua pemilik masih ada
const usersOk = users.some(u => String(u.uid) === String(user.uid));
const ownerEmail = (g) => { const u = users.find(x => userGroup(x) === g && String(x.uid) === g) || users.find(x => userGroup(x) === g); return u ? String(u.email || '') : ''; };
// a***@domain.com: cukup untuk mengenali akun sendiri tanpa membuka email orang lain
const maskEmail = (e) => { const m = /^([^@]+)@(.+)$/.exec(e); return m ? m[1].slice(0, Math.min(2, Math.max(1, m[1].length - 1))) + '***@' + m[2] : ''; };
// Koneksi Page di akun Wanychat lain sudah mati? Akun pemilik dihapus, token kosong, atau token tidak berlaku lagi
// (dicek langsung ke Graph API: cek harian sched_fb_check bisa belum berjalan). Galat jaringan = dianggap masih hidup.
async function staleOwner(ex, owner) {
  if (usersOk && !users.some(u => userGroup(u) === owner)) return true;
  if (!ex.access_token || ex.token_error) return true;
  return fbTokenDead(await fbCall(helpers, 'GET', '/me', String(ex.access_token), { qs: { fields: 'id' }, timeout: 10000 }));
}
let used = all.filter(a => String(a.owner_id) === gid && a.access_token && !pages.some(p => String(p.id) === String(a.page_id))).length;
const linked = [];
const skipped = [];
// Page yang sudah milik grup ini didahulukan supaya hubungkan ulang tidak memakan slot Page baru
const ordered = pages.slice().sort((a, b) => Number(String((existingOf(b.id) || {}).owner_id) === gid) - Number(String((existingOf(a.id) || {}).owner_id) === gid));
for (const pg of ordered) {
  const ex = existingOf(pg.id);
  const owner = ex ? String(ex.owner_id || '') : '';
  const mine = owner === gid;
  const other = !!(ex && owner && owner !== 'unlinked' && !mine);
  if (other && !(await staleOwner(ex, owner))) {
    const hint = maskEmail(ownerEmail(owner));
    skipped.push(pg.name + ' (sudah terhubung ke akun Wanychat lain' + (hint ? ': ' + hint : '') + '. Lepas dulu Page ini dari akun itu di menu Pengaturan)');
    continue;
  }
  if (!mine && used >= max) { skipped.push(pg.name + ' (melebihi batas ' + max + ' Page paket ' + plan.name + ')'); continue; }
  used++; // Page sendiri selalu boleh dihubungkan ulang, tapi tetap memakai slot
  linked.push({ pg, ex, mine, takeover: other });
}
if (!linked.length) return fail('Page tidak dihubungkan: ' + skipped.join('; '));

// 4. langganan webhook komentar & pesan per Page
const warns = [];
const rows = [];
// Membuat post butuh tugas CREATE_CONTENT di Page (tasks kosong = API lama, anggap boleh)
const canPost = (pg) => !Array.isArray(pg.tasks) || pg.tasks.includes('CREATE_CONTENT') || pg.tasks.includes('MANAGE');
for (const { pg, ex, mine } of linked) {
  if (publish && !canPost(pg)) warns.push(pg.name + ': akun Facebook kamu tidak punya akses membuat konten di Page ini');
  const sub = await fbCall(helpers, 'POST', '/' + pg.id + '/subscribed_apps', pg.access_token, { qs: { subscribed_fields: FB_SUB_FIELDS } });
  if (!sub.ok) warns.push(pg.name + ': webhook belum berlangganan (' + sub.error + ')');
  rows.push(fbRow(mine ? ex : null, {
    page_id: String(pg.id), name: pg.name || '', category: pg.category || '',
    avatar: (pg.picture && pg.picture.data && pg.picture.data.url) || (ex && ex.avatar) || '',
    access_token: pg.access_token, token_error: '', owner_id: gid, scope: canPost(pg) ? scope : granted.filter(x => x !== FB_PUBLISH_SCOPE).join(','),
    connected_at: mine && ex.connected_at ? ex.connected_at : new Date().toISOString(),
    ai_enabled: mine ? ex.ai_enabled !== false && ex.ai_enabled !== 'false' : true,
    ai_persona: mine ? ex.ai_persona || '' : '',
  }));
}
const warn = warns.concat(skipped.map(x => 'Dilewati: ' + x)).join(' · ');
return [{ json: {
  ok: true, pages: rows, current: rows[0].page_id,
  // Page yang diambil alih dari akun Wanychat lain (koneksi lamanya mati): rule, log & follow-up lama dihapus di workflow
  takeover: linked.filter(x => x.takeover).map(x => String(x.pg.id)),
  location: back + (onboarding ? '?step=about&connected=facebook' : '?linked=facebook&pages=' + rows.length) + (warn ? '&warn=' + encodeURIComponent(warn.slice(0, 400)) : ''),
} }];
