// API superadmin: login (scrypt + 2FA TOTP opsional + batas percobaan), sesi cookie HttpOnly, validasi semua perubahan.
//#include lib_plans.js
const crypto = require('crypto');
const helpers = this.helpers;
const req = $('Webhook SA').first().json;
const headers = req.headers || {};
const body = req.body && typeof req.body === 'object' ? req.body : {};
const action = String(body.action || '');
const p = body.payload && typeof body.payload === 'object' ? body.payload : {};
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_pay.js
//#include lib_doku.js
//#include lib_midtrans.js
//#include lib_mail.js
//#include lib_beta.js
const base = String(settings.public_url || '').replace(/\/$/, '');
const ip = String(headers['x-vercel-forwarded-for'] || headers['cf-connecting-ip'] || headers['x-real-ip'] || '').split(',')[0].trim();
const edgeIp = String(headers['cf-connecting-ip'] || '');
const ua = String(headers['user-agent'] || '').slice(0, 200);
const now = Date.now();
const out = [];
const COOKIE = 'wany_sa';

const send = (response, status) => out.push({ json: { route: 'direct', status: status || (response.ok ? 200 : 400), response } });
const audit = (act, target, detail) => out.push({ json: { route: 'audit', actor: 'superadmin', action: act, target: String(target || ''), detail: String(detail || '').slice(0, 1000), ip } });
const done = (status, response) => { send(response, status); return out; };

// --- primitif keamanan
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const safeEq = (a, b) => {
  const x = Buffer.from(sha256(a)), y = Buffer.from(sha256(b));
  return crypto.timingSafeEqual(x, y) && String(a) === String(b);
};
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function hashPw(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw), salt, 64, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), h.toString('base64')].join('$');
}
function verifyPw(pw, stored) {
  const parts = String(stored || '').split('$');
  const dummy = !parts[0] || parts[0] !== 'scrypt' || parts.length !== 6;
  const [, N, r, pp, salt, hash] = dummy ? ['scrypt', 16384, 8, 1, 'AAAAAAAAAAAAAAAAAAAAAA==', Buffer.alloc(64).toString('base64')] : parts;
  const want = Buffer.from(hash, 'base64');
  const got = crypto.scryptSync(String(pw), Buffer.from(salt, 'base64'), want.length, { N: Number(N), r: Number(r), p: Number(pp), maxmem: SCRYPT.maxmem });
  return crypto.timingSafeEqual(got, want) && !dummy;
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(buf) {
  let bits = 0, val = 0, s = '';
  for (const b of buf) {
    val = (val << 8) | b; bits += 8;
    while (bits >= 5) { s += B32[(val >>> (bits - 5)) & 31]; bits -= 5; val &= (1 << bits) - 1; }
  }
  if (bits > 0) s += B32[(val << (5 - bits)) & 31];
  return s;
}
function b32dec(s) {
  let bits = 0, val = 0;
  const o = [];
  for (const c of String(s).toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    val = (val << 5) | B32.indexOf(c); bits += 5;
    if (bits >= 8) { o.push((val >>> (bits - 8)) & 255); bits -= 8; val &= (1 << bits) - 1; }
  }
  return Buffer.from(o);
}
function totpAt(secret, step) {
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(step / 4294967296), 0);
  msg.writeUInt32BE(step >>> 0, 4);
  const h = crypto.createHmac('sha1', b32dec(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0');
}
const sd = $getWorkflowStaticData('global');
function checkTotp(secret, code) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  const step = Math.floor(now / 30000);
  for (const d of [0, -1, 1]) {
    if (safeEq(totpAt(secret, step + d), c)) {
      if (Number(sd.lastTotpStep || 0) >= step + d) return false; // kode yang sama tidak bisa dipakai dua kali
      sd.lastTotpStep = step + d;
      return true;
    }
  }
  return false;
}

// --- batas percobaan login: per IP klien, per IP edge, dan global (15 menit)
const WINDOW = 15 * 60 * 1000;
sd.fails = sd.fails && typeof sd.fails === 'object' ? sd.fails : {};
for (const k of Object.keys(sd.fails)) {
  sd.fails[k] = (sd.fails[k] || []).filter(t => now - t < WINDOW);
  if (!sd.fails[k].length) delete sd.fails[k];
}
const LIMITS = [['ip:' + ip, 5], ['edge:' + edgeIp, 20], ['global', 30]];
const lockedFor = () => {
  for (const [k, n] of LIMITS) {
    const list = sd.fails[k] || [];
    if (list.length >= n) return Math.ceil((WINDOW - (now - list[list.length - n])) / 60000);
  }
  return 0;
};
const recordFail = () => { for (const [k] of LIMITS) (sd.fails[k] = sd.fails[k] || []).push(now); };

// --- CSRF: header khusus + Origin harus sama dengan domain panel
const origin = String(headers.origin || '');
if (String(headers['x-wany-sa'] || '') !== '1' || (origin && origin !== base)) {
  return done(403, { ok: false, error: 'Permintaan ditolak' });
}

if (action === 'sa.login') {
  const wait = lockedFor();
  if (wait) {
    audit('login_locked', ip, 'masih terkunci ' + wait + ' menit');
    return done(429, { ok: false, error: 'Terlalu banyak percobaan gagal. Coba lagi dalam ' + wait + ' menit.' });
  }
  if (!settings.sa_password_hash || !settings.sa_username) return done(503, { ok: false, error: 'Superadmin belum disetel di server.' });
  const userOk = safeEq(String(p.username || '').trim().toLowerCase(), String(settings.sa_username).toLowerCase());
  const pwOk = verifyPw(String(p.password || '').slice(0, 256), settings.sa_password_hash);
  const needTotp = !!settings.sa_totp_secret;
  if (userOk && pwOk && needTotp && !p.code) return done(200, { ok: false, need_totp: true, error: 'Masukkan kode 2FA dari aplikasi authenticator.' });
  const totpOk = !needTotp || checkTotp(settings.sa_totp_secret, p.code);
  if (!(userOk && pwOk && totpOk)) {
    recordFail();
    audit('login_failed', String(p.username || '').slice(0, 60), ua);
    return done(401, { ok: false, error: needTotp && userOk && pwOk ? 'Kode 2FA salah atau sudah dipakai.' : 'Username atau password salah.' });
  }
  delete sd.fails['ip:' + ip];
  const token = crypto.randomBytes(32).toString('hex');
  out.push({ json: {
    route: 'login', token_hash: sha256(token), expires_at: new Date(now + 12 * 3600 * 1000).toISOString(), ip, ua,
    cookie: COOKIE + '=' + token + '; Path=/sa-api; HttpOnly; Secure; SameSite=Strict; Max-Age=43200',
    response: { ok: true, user: settings.sa_username, totp: needTotp },
  } });
  out.push({ json: { route: 'cleanup', before: new Date(now).toISOString() } });
  audit('login_ok', settings.sa_username, ua);
  return out;
}

// --- semua aksi lain butuh sesi superadmin yang sah
const s = $('Cari Sesi Admin').first().json || {};
const sessionOk = !!(s.token_hash && s.expires_at && new Date(s.expires_at).getTime() > now && (!s.ua || s.ua === ua));
if (!sessionOk) return [{ json: { route: 'deny', response: { ok: false, error: 'Sesi superadmin habis. Silakan masuk lagi.' } } }];

const plans = loadPlans(settings);
const billingBy = latestBy($('Baca Billing').all().map(i => i.json), 'account_id');
const saveSettings = (pairs, response, act, detail) => {
  for (const [key, value] of pairs) out.push({ json: { route: 'settings_save', key, value: String(value), response } });
  audit(act, pairs.map(x => x[0]).join(','), detail || '');
  return out;
};

// Setelan yang boleh diubah dari dasbor, beserta validasinya. secret = tidak pernah dikirim balik ke browser.
const BOOL = (v) => v === 'true' || v === 'false';
const NUM = (min, max) => (v) => v !== '' && isFinite(Number(v)) && Number(v) >= min && Number(v) <= max;
const validFees = (labels) => (v) => {
  if (v.trim() === '') return true;
  try {
    const o = JSON.parse(v);
    return o && typeof o === 'object' && !Array.isArray(o) && Object.entries(o).every(([k, x]) => labels[k] && Array.isArray(x) && x.length === 2
      && Number(x[0]) >= 0 && Number(x[0]) <= 20 && Number(x[1]) >= 0 && Number(x[1]) <= 100000);
  } catch (e) { return false; }
};
const validTopups = (v) => {
  if (v.trim() === '') return true;
  try {
    const t = JSON.parse(v);
    const ids = new Set();
    return Array.isArray(t) && t.length >= 1 && t.length <= 6 && t.every(x => x && /^ai\w{1,18}$/.test(x.id) && !ids.has(x.id) && ids.add(x.id)
      && Number.isInteger(Number(x.credits)) && Number(x.credits) >= 1 && Number(x.credits) <= 1000000
      && Number(x.price) >= 1000 && Number(x.price) <= 100000000);
  } catch (e) { return false; }
};
const EDITABLE = {
  public_url: { ok: (v) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(v) },
  graph_version: { ok: (v) => /^v\d{1,2}\.\d$/.test(v) },
  ig_app_id: { ok: (v) => /^\d{5,20}$/.test(v) },
  app_secret: { secret: true, ok: (v) => /^[a-f0-9]{32}$/i.test(v) },
  verify_token: { ok: (v) => /^[\w-]{16,128}$/.test(v) },
  engine_enabled: { ok: BOOL },
  signup_open: { ok: BOOL },
  gemini_enabled: { ok: BOOL },
  gemini_persona: { ok: (v) => v.length <= 2000 },
  announcement: { ok: (v) => v.length <= 300 },
  doku_env: { ok: (v) => v === 'sandbox' || v === 'production' },
  doku_client_id: { ok: (v) => /^[A-Z]{2,5}-[\w-]{6,60}$/.test(v) },
  doku_secret_key: { secret: true, ok: (v) => /^SK-[\w]{10,80}$/.test(v) },
  doku_methods: { ok: (v) => v.trim() !== '' && v.split(',').every(x => DOKU_LABELS[x.trim()]) },
  doku_fee_to_customer: { ok: BOOL },
  doku_ppn_pct: { ok: NUM(0, 20) },
  doku_round: { ok: NUM(1, 1000) },
  doku_fees: { ok: validFees(DOKU_LABELS) },
  payment_provider: { ok: (v) => v === 'doku' || v === 'midtrans' },
  midtrans_env: { ok: (v) => v === 'sandbox' || v === 'production' },
  midtrans_server_key: { secret: true, ok: (v) => /^Mid-server-[\w.-]{10,80}$/.test(v) },
  midtrans_sb_server_key: { secret: true, ok: (v) => /^SB-Mid-server-[\w.-]{10,80}$/.test(v) },
  midtrans_signature_key: { secret: true, ok: (v) => /^Mid-server-[\w.-]{10,80}$/.test(v) },
  midtrans_sb_signature_key: { secret: true, ok: (v) => /^SB-Mid-server-[\w.-]{10,80}$/.test(v) },
  midtrans_methods: { ok: (v) => v.trim() !== '' && v.split(',').every(x => MT_LABELS[x.trim()]) },
  midtrans_fee_to_customer: { ok: BOOL },
  midtrans_ppn_pct: { ok: NUM(0, 20) },
  midtrans_round: { ok: NUM(1, 1000) },
  midtrans_fees: { ok: validFees(MT_LABELS) },
  cost_server_idr: { ok: NUM(0, 100000000) },
  cost_other_idr: { ok: NUM(0, 100000000) },
  cost_ai_per_1m_idr: { ok: NUM(0, 10000000) },
  usd_idr: { ok: NUM(1000, 100000) },
  watermark_text: { ok: (v) => v.length <= 200 },
  ai_topups: { ok: validTopups },
  google_client_id: { ok: (v) => v === '' || /^[\w-]+\.apps\.googleusercontent\.com$/.test(v) },
  google_client_secret: { secret: true, ok: (v) => /^[\w-]{10,100}$/.test(v) },
  // Facebook Page (Messenger): Meta App ID + App Secret app yang sama (bisa beda dari Instagram App ID/Secret)
  fb_app_id: { ok: (v) => v === '' || /^\d{5,20}$/.test(v) },
  fb_app_secret: { secret: true, ok: (v) => /^[a-f0-9]{32}$/i.test(v) },
  fb_config_id: { ok: (v) => v === '' || /^\d{5,25}$/.test(v) },
  fb_graph_version: { ok: (v) => v === '' || /^v\d{1,2}\.\d$/.test(v) },
  // WhatsApp Embedded Signup: configuration ID Facebook Login for Business (varian WhatsApp Embedded Signup)
  wa_config_id: { ok: (v) => v === '' || /^\d{5,25}$/.test(v) },
  wa_graph_version: { ok: (v) => v === '' || /^v\d{1,2}\.\d$/.test(v) },
  // Popup Facebook WhatsApp: review (bawaan, menunggu verifikasi bisnis + App Review Meta) | open (untuk semua penjual)
  wa_signup_mode: { ok: (v) => ['', 'review', 'open'].includes(v) },
  order_expiry_hours: { ok: (v) => v === '' || NUM(1, 168)(v) },
  tiktok_app_id: { ok: (v) => v === '' || /^\d{6,25}$/.test(v) },
  tiktok_secret: { secret: true, ok: (v) => /^[a-f0-9]{20,80}$/i.test(v) },
  mail_from: { ok: (v) => /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(v) },
  mail_from_name: { ok: (v) => v.length >= 1 && v.length <= 60 && !/["<>]/.test(v) },
  // Penyimpanan media posting (Cloudflare R2 / S3-compatible)
  s3_endpoint: { ok: (v) => v === '' || /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(v) },
  s3_region: { ok: (v) => /^[a-z0-9-]{2,30}$/.test(v) },
  s3_bucket: { ok: (v) => v === '' || /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(v) },
  s3_access_key: { secret: true, ok: (v) => /^[\w]{16,128}$/.test(v) },
  s3_secret_key: { secret: true, ok: (v) => /^[\w\/+=]{16,128}$/.test(v) },
  media_public_base: { ok: (v) => v === '' || /^https:\/\/[a-z0-9.-]+(\/[\w.-]+)*\/?$/i.test(v) },
  post_max_video_mb: { ok: NUM(10, 300) },
  extra_origins: { ok: (v) => v === '' || v.split(',').every(x => /^https:\/\/[a-z0-9.-]+$/i.test(x.trim())) },
  // Mode beta (early access): akun yang dibuat setelah beta_since menunggu persetujuan di tab Beta
  beta_mode: { ok: BOOL },
  beta_since: { ok: (v) => v === '' || (/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(v) && isFinite(new Date(v).getTime())) },
  beta_wa_link: { ok: (v) => v === '' || /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{8,64}(\?[\w=&.-]*)?$/.test(v) },
  beta_plan: { ok: (v) => v === 'none' || loadPlans(settings).some(x => x.id === v && x.id !== 'free') },
  beta_days: { ok: NUM(1, 365) },
  beta_allow: { ok: (v) => v === '' || (v.length <= 2000 && v.split(/[\s,;]+/).filter(Boolean).every(x => /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(x))) },
  // Inbox: off | test (hanya akun di inbox_test) | on. inbox_groups dihitung dari inbox_test saat disimpan (dibaca Engine)
  inbox_mode: { ok: (v) => ['off', 'test', 'on'].includes(v) },
  inbox_test: { ok: (v) => v === '' || (v.length <= 2000 && v.split(/[\s,;]+/).filter(Boolean).every(x => /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(x))) },
};

// ID grup langganan: akun Wanychat baru (u_...) atau grup lama berbasis ID Instagram
const GROUP_ID = /^(\d{5,25}|u_[a-f0-9]{24})$/;
const wanyUsers = $('Baca Users SA').all().map(i => i.json).filter(u => u && u.uid);
const betaRows = $('Baca Beta SA').all().map(i => i.json).filter(r => r && r.id);
const userOfGroup = (gid) => wanyUsers.filter(u => String(u.group_id || u.uid) === gid).sort((a, b) => Number(b.id) - Number(a.id))[0];

function validPlans(list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 8) return 'Jumlah paket 1-8';
  const ids = new Set();
  const clean = [];
  for (const x of list) {
    const id = String(x.id || '').trim();
    if (!/^[a-z0-9_]{2,20}$/.test(id) || ids.has(id)) return 'ID paket tidak valid atau dobel: ' + id;
    ids.add(id);
    const n = (v, max) => Math.round(Number(v));
    const item = {
      id, name: String(x.name || '').trim().slice(0, 30), price: n(x.price), dm: n(x.dm), ai: n(x.ai), rules: n(x.rules),
      followup: !!x.followup, persona: !!x.persona, accounts: n(x.accounts ?? 1), analytics: !!x.analytics, watermark: !!x.watermark,
      ...(x.posts !== undefined && x.posts !== '' ? { posts: n(x.posts) } : {}),
      ...(x.products !== undefined && x.products !== '' ? { products: n(x.products) } : {}),
      // Nomor WhatsApp Business (0 = paket tanpa WhatsApp). Kosong = ikut bawaan paket dengan ID sama (Bisnis 5, lainnya 0)
      ...(x.wa !== undefined && x.wa !== '' ? { wa: n(x.wa) } : {}),
    };
    if (!item.name) return 'Nama paket ' + id + ' kosong';
    for (const [k, max] of [['price', 100000000], ['dm', 10000000], ['ai', 10000000], ['rules', 1000]].concat('posts' in item ? [['posts', 100000]] : [])) {
      if (!(item[k] >= 0 && item[k] <= max)) return k + ' paket ' + id + ' tidak valid';
    }
    if (!(item.accounts >= 1 && item.accounts <= 20)) return 'Jumlah akun paket ' + id + ' harus 1-20';
    if ('wa' in item && !(item.wa >= 0 && item.wa <= 20)) return 'Nomor WhatsApp paket ' + id + ' harus 0-20';
    if ('products' in item && !(item.products >= 0 && item.products <= 100000)) return 'Jumlah produk paket ' + id + ' tidak valid';
    if (id !== 'free' && item.price > 0 && item.price < 1000) return 'Harga minimal Rp 1.000';
    clean.push(item);
  }
  const free = clean.find(x => x.id === 'free');
  if (!free || free.price !== 0) return 'Paket "free" dengan harga 0 wajib ada';
  return clean;
}

switch (action) {
  case 'sa.me':
    return done(200, { ok: true, user: settings.sa_username, totp: !!settings.sa_totp_secret, expires_at: s.expires_at });

  case 'sa.logout':
    out.push({ json: { route: 'logout', token_hash: s.token_hash, response: { ok: true } } });
    audit('logout', settings.sa_username, '');
    return out;

  case 'sa.overview':
  case 'sa.beta':
  case 'sa.users':
  case 'sa.payments':
  case 'sa.audit':
  case 'sa.settings.get':
    return [{ json: { route: 'data', action, params: p } }];

  case 'sa.settings.save': {
    const values = p.values && typeof p.values === 'object' ? p.values : {};
    const pairs = [];
    for (const [k, raw] of Object.entries(values)) {
      const def = EDITABLE[k];
      if (!def) return done(400, { ok: false, error: 'Setelan tidak dikenal: ' + k });
      const v = String(raw ?? '').trim();
      if (def.secret && v === '') continue; // kosong = tidak diubah
      if (!def.ok(v)) return done(400, { ok: false, error: 'Nilai tidak valid untuk ' + k });
      if (!def.secret && v === String(settings[k] ?? '')) continue;
      pairs.push([k, v]);
    }
    // Mode beta menyala tanpa beta_since (pertama kali dinyalakan / dikosongkan): akun yang sudah ada sebelum saat ini
    // tetap bisa masuk (beta_since = sekarang). Untuk menahan akun lama juga, isi beta_since dengan tanggal lampau.
    const after = (k) => { const x = pairs.find(([kk]) => kk === k); return x ? x[1] : String(settings[k] ?? ''); };
    if (after('beta_mode') === 'true' && !after('beta_since')) {
      const i = pairs.findIndex(([k]) => k === 'beta_since');
      if (i >= 0) pairs.splice(i, 1);
      pairs.push(['beta_since', new Date(now).toISOString()]);
    }
    // Email penguji Inbox -> ID grup langganannya (Engine hanya mengenal grup). Dihitung ulang setiap kali salah satunya disimpan
    if (pairs.some(([k]) => k === 'inbox_test' || k === 'inbox_mode')) {
      const emails = after('inbox_test').toLowerCase().split(/[\s,;]+/).filter(Boolean);
      const found = emails.map(e => wanyUsers.filter(u => String(u.email || '').toLowerCase() === e).sort((a, b) => Number(b.id) - Number(a.id))[0]);
      const none = emails.filter((e, i) => !found[i]);
      if (none.length) return done(400, { ok: false, error: 'Belum ada akun Wanychat dengan email: ' + none.join(', ') });
      const groups = [...new Set(found.map(u => String(u.group_id || u.uid)))].join(',');
      if (groups !== String(settings.inbox_groups ?? '')) pairs.push(['inbox_groups', groups]);
    }
    if (!pairs.length) return done(200, { ok: true, changed: [] });
    return saveSettings(pairs, { ok: true, changed: pairs.map(x => x[0]) }, 'settings_save',
      pairs.map(([k, v]) => k + '=' + ((EDITABLE[k] || {}).secret ? '••••' + v.slice(-4) : v.slice(0, 80))).join('; '));
  }

  case 'sa.plans.save': {
    const r = validPlans(p.plans);
    if (typeof r === 'string') return done(400, { ok: false, error: r });
    return saveSettings([['plans', JSON.stringify(r)]], { ok: true, plans: r }, 'plans_save', r.map(x => x.id + ':' + x.price).join(' '));
  }

  case 'sa.user.update': {
    const id = String(p.account_id || '');
    if (!GROUP_ID.test(id)) return done(400, { ok: false, error: 'account_id tidak valid' });
    const cur = billingRow(billingBy[id], id);
    const next = Object.assign({}, cur);
    if (p.plan !== undefined) {
      const plan = plans.find(x => x.id === String(p.plan));
      if (!plan) return done(400, { ok: false, error: 'Paket tidak dikenal' });
      next.plan = plan.id;
      if (plan.id === 'free') Object.assign(next, { status: 'free', period_end: null });
      else {
        const end = new Date(String(p.period_end || '')).getTime();
        if (!(end > now)) return done(400, { ok: false, error: 'Isi tanggal berakhir paket (di masa depan)' });
        Object.assign(next, { status: 'active', period_end: new Date(end).toISOString(), source: 'manual' });
      }
    }
    if (typeof p.suspended === 'boolean') next.suspended = p.suspended;
    if (typeof p.note === 'string') next.note = p.note.trim().slice(0, 300);
    out.push({ json: { route: 'billing_save', billing: next, response: { ok: true, billing: next } } });
    if (next.suspended && !cur.suspended) out.push({ json: { route: 'revoke', account_id: id, user_id: (userOfGroup(id) || {}).uid || 'none' } });
    audit('user_update', id, ['plan=' + next.plan, 'end=' + (next.period_end || '-'), 'suspended=' + next.suspended, next.note ? 'note' : ''].join(' '));
    return out;
  }

  case 'sa.user.credits': {
    // Tambah/kurangi kredit AI grup (akun pemilik langganan). Hanya kolom granted yang ditulis.
    const id = String(p.account_id || '');
    const delta = Math.round(Number(p.delta));
    if (!GROUP_ID.test(id)) return done(400, { ok: false, error: 'account_id tidak valid' });
    if (!delta || Math.abs(delta) > 1000000) return done(400, { ok: false, error: 'Jumlah kredit tidak valid' });
    const row = latestBy($('Baca Kredit').all().map(i => i.json), 'account_id')[id] || {};
    const granted = Math.max(Number(row.used) || 0, (Number(row.granted) || 0) + delta);
    out.push({ json: { route: 'credits_save', credits: { account_id: id, granted }, response: { ok: true, granted, balance: creditBalance({ granted, used: row.used }) } } });
    audit('credits_adjust', id, (delta > 0 ? '+' : '') + delta + ' -> granted ' + granted);
    return out;
  }

  case 'sa.user.revoke': {
    const id = String(p.account_id || '');
    if (!GROUP_ID.test(id)) return done(400, { ok: false, error: 'account_id tidak valid' });
    out.push({ json: { route: 'revoke', account_id: id, user_id: (userOfGroup(id) || {}).uid || 'none', response: { ok: true } } });
    audit('sessions_revoke', id, '');
    return out;
  }

  case 'sa.password': {
    if (!verifyPw(String(p.current || ''), settings.sa_password_hash)) {
      recordFail();
      audit('password_change_failed', settings.sa_username, 'password lama salah');
      return done(400, { ok: false, error: 'Password lama salah' });
    }
    const next = String(p.next || '');
    if (next.length < 12 || next.length > 128 || !/[a-z]/i.test(next) || !/\d/.test(next)) {
      return done(400, { ok: false, error: 'Password baru minimal 12 karakter, berisi huruf dan angka' });
    }
    const pairs = [['sa_password_hash', hashPw(next)]];
    if (p.username !== undefined) {
      const u = String(p.username).trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,40}$/.test(u)) return done(400, { ok: false, error: 'Username 3-40 karakter: huruf, angka, titik, strip' });
      pairs.push(['sa_username', u]);
    }
    return saveSettings(pairs, { ok: true }, 'password_change', '');
  }

  case 'sa.totp.begin': {
    if (settings.sa_totp_secret) return done(400, { ok: false, error: '2FA sudah aktif' });
    const secret = b32enc(crypto.randomBytes(20));
    const uri = 'otpauth://totp/' + encodeURIComponent('Wanychat:' + settings.sa_username) + '?secret=' + secret + '&issuer=Wanychat&algorithm=SHA1&digits=6&period=30';
    return saveSettings([['sa_totp_pending', secret]], { ok: true, secret, uri }, 'totp_begin', '');
  }

  case 'sa.totp.confirm': {
    const pending = settings.sa_totp_pending;
    if (!pending) return done(400, { ok: false, error: 'Mulai ulang aktivasi 2FA' });
    if (!checkTotp(pending, p.code)) return done(400, { ok: false, error: 'Kode salah. Pastikan jam HP akurat.' });
    return saveSettings([['sa_totp_secret', pending], ['sa_totp_pending', '']], { ok: true }, 'totp_enabled', '');
  }

  case 'sa.totp.disable': {
    if (!settings.sa_totp_secret) return done(400, { ok: false, error: '2FA belum aktif' });
    if (!verifyPw(String(p.password || ''), settings.sa_password_hash) || !checkTotp(settings.sa_totp_secret, p.code)) {
      recordFail();
      return done(400, { ok: false, error: 'Password atau kode 2FA salah' });
    }
    return saveSettings([['sa_totp_secret', '']], { ok: true }, 'totp_disabled', '');
  }

  case 'sa.mail.test': {
    // Tes SMTP: kirim contoh email OTP ke alamat yang diketik admin
    const to = String(p.to || '').trim().toLowerCase();
    if (!/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(to)) return done(400, { ok: false, error: 'Email tujuan tidak valid' });
    out.push({ json: { route: 'mail', mail: mailOtp(to, '123456', 'verify', 'Admin'), response: { ok: true, sent: 1 } } });
    audit('mail_test', to, '');
    return out;
  }

  case 'sa.mail.broadcast': {
    // Email marketing ke user yang setuju menerima (marketing_opt_in) dan emailnya terverifikasi. test_to = kirim 1 contoh saja.
    const subject = String(p.subject || '').trim().slice(0, 150);
    const text = String(p.body || '').trim().slice(0, 20000);
    if (subject.length < 3 || text.length < 10) return done(400, { ok: false, error: 'Isi subjek dan isi email' });
    if (!settings.mail_secret) return done(400, { ok: false, error: 'mail_secret belum disetel (dibutuhkan untuk link berhenti berlangganan)' });
    const seen = new Set();
    let list = wanyUsers.filter(u => isTrue(u.email_verified) && isTrue(u.marketing_opt_in) && u.email)
      .sort((a, b) => Number(b.id) - Number(a.id)).filter(u => !seen.has(u.uid) && seen.add(u.uid));
    if (p.test_to) {
      const to = String(p.test_to).trim().toLowerCase();
      list = [{ uid: 'u_' + '0'.repeat(24), email: to, name: 'Admin' }];
    }
    if (!list.length) return done(400, { ok: false, error: 'Belum ada penerima yang setuju menerima email' });
    if (list.length > 500) return done(400, { ok: false, error: 'Maksimal 500 penerima per kirim (batas SMTP). Hubungi developer untuk kirim bertahap.' });
    for (const u of list) out.push({ json: { route: 'mail', mail: mailBroadcast(u.email, u.name, u.uid, subject, text), response: { ok: true, sent: list.length } } });
    audit(p.test_to ? 'mail_broadcast_test' : 'mail_broadcast', subject, list.length + ' penerima');
    return out;
  }

  // Early access: setujui (opsional beri paket gratis N hari + email link grup WhatsApp), tolak, atau tahan lagi (pending)
  case 'sa.beta.decide': {
    const uid = String(p.uid || '');
    const decision = String(p.decision || '');
    if (!/^u_[a-f0-9]{24}$/.test(uid)) return done(400, { ok: false, error: 'uid tidak valid' });
    if (!['approve', 'reject', 'pending'].includes(decision)) return done(400, { ok: false, error: 'Keputusan tidak dikenal' });
    const u = wanyUsers.filter(x => String(x.uid) === uid).sort((a, b) => Number(b.id) - Number(a.id))[0];
    if (!u) return done(404, { ok: false, error: 'Akun tidak ditemukan' });
    const gid = String(u.group_id || u.uid);
    const cur = betaRowOf(betaRows, uid);
    const nowIso = new Date(now).toISOString();
    const status = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'pending';
    const note = typeof p.note === 'string' ? p.note.replace(/[\r\n]+/g, ' ').trim().slice(0, 300) : (cur && cur.note) || '';
    const row = betaRecord(u, cur, { status, note, decided_at: nowIso });
    const b = billingRow(billingBy[gid], gid);
    const bEnd = b.period_end ? new Date(b.period_end).getTime() : 0;
    // Paket berbayar yang masih berjalan (bukan trial / hadiah beta) tidak pernah diubah dari sini
    const paidActive = b.plan !== 'free' && b.status !== 'trial' && b.source !== 'beta' && bEnd > now;
    // Catatan billing lama dari keputusan beta sebelumnya diganti, bukan ditumpuk
    const keepNote = /^(peserta beta|akses beta dicabut)/.test(String(b.note || '')) ? '' : String(b.note || '');
    let billing = null;
    let mail = null;
    let warning = '';
    if (decision === 'approve') {
      const planId = String(p.plan || settings.beta_plan || 'pro');
      const days = Math.round(Number(p.days || settings.beta_days || 30));
      if (planId !== 'none') {
        const plan = plans.find(x => x.id === planId && x.id !== 'free');
        if (!plan) return done(400, { ok: false, error: 'Paket tidak dikenal' });
        if (!(days >= 1 && days <= 365)) return done(400, { ok: false, error: 'Lama akses gratis 1-365 hari' });
        row.plan = plan.id;
        if (paidActive) warning = 'Paket berbayar ' + b.plan + ' yang masih aktif tidak diubah.';
        else {
          billing = Object.assign({}, b, { plan: plan.id, status: 'active', period_end: new Date(now + days * 86400000).toISOString(), subscription_id: '',
            cancel_at_period_end: false, source: 'beta', note: ('peserta beta ' + days + ' hari ' + (keepNote ? '· ' + keepNote : '')).trim().slice(0, 300) });
        }
      } else row.plan = '';
      if (p.send_mail !== false && u.email) {
        const pl = plans.find(x => x.id === row.plan);
        const end = billing ? billing.period_end : '';
        mail = mailBetaApproved(String(u.email), row.name || u.name, { wa_link: settings.beta_wa_link || '', plan_name: billing && pl ? pl.name : '', until: end,
          platform: row.platform, social: row.social });
      }
      if (!settings.beta_wa_link && mail) warning = (warning + ' Link grup WhatsApp belum diisi, jadi email tidak berisi link grup.').trim();
    } else if (b.source === 'beta' && b.plan !== 'free') {
      // Akses dicabut: paket hadiah beta ikut berhenti (paket berbayar tidak disentuh)
      billing = Object.assign({}, b, { plan: 'free', status: 'expired', period_end: nowIso, note: ('akses beta dicabut ' + (keepNote ? '· ' + keepNote : '')).trim().slice(0, 300) });
    }
    out.push({ json: { route: 'beta', beta: row, billing, mail,
      response: { ok: true, status, plan: row.plan, billing_changed: !!billing, mailed: !!mail, warning } } });
    audit('beta_' + decision, gid, [u.email, 'status=' + status, row.plan ? 'plan=' + row.plan : '', billing ? 'billing=' + billing.plan + '→' + (billing.period_end || '').slice(0, 10) : '', mail ? 'email' : '', note ? 'note' : ''].filter(Boolean).join(' '));
    return out;
  }

  case 'sa.beta.resend': {
    // Kirim ulang email "akses aktif" (mis. email pertama gagal / masuk spam)
    const uid = String(p.uid || '');
    if (!/^u_[a-f0-9]{24}$/.test(uid)) return done(400, { ok: false, error: 'uid tidak valid' });
    const u = wanyUsers.filter(x => String(x.uid) === uid).sort((a, b) => Number(b.id) - Number(a.id))[0];
    const cur = betaRowOf(betaRows, uid);
    if (!u || !u.email) return done(404, { ok: false, error: 'Akun tidak ditemukan' });
    if (!cur || cur.status !== 'approved') return done(400, { ok: false, error: 'Hanya untuk pendaftar yang sudah disetujui' });
    const b = billingBy[String(u.group_id || u.uid)];
    const beta = b && b.source === 'beta' && b.plan !== 'free' && b.period_end && new Date(b.period_end).getTime() > now ? b : null;
    const pl = beta ? plans.find(x => x.id === beta.plan) : null;
    out.push({ json: { route: 'mail', mail: mailBetaApproved(String(u.email), cur.name || u.name, { wa_link: settings.beta_wa_link || '', plan_name: pl ? pl.name : '', until: beta ? beta.period_end : '',
      platform: cur.platform, social: cur.social }),
      response: { ok: true, sent: 1 } } });
    audit('beta_resend', String(u.group_id || u.uid), u.email);
    return out;
  }

  default:
    return done(400, { ok: false, error: 'Aksi tidak dikenal' });
}
