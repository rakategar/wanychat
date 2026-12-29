// Proses event webhook Meta: Instagram (object "instagram") dan Facebook Page (object "page").
// Cocokkan rule, balas / sembunyikan / sukai komentar, kirim private reply / DM. Logika rule sama untuk kedua platform;
// perbedaan endpoint Graph API ada di adapter `api` per entry. Panggilan dilakukan di sini (this.helpers.httpRequest)
// supaya urutan & fallback mudah diatur.
//#include lib_plans.js
//#include lib_catalog.js
//#include lib_priority.js
//#include lib_loop.js
const crypto = require('crypto');
const helpers = this.helpers;
const body = $('Webhook IG Event').first().json.body || {};

const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
//#include lib_orders.js
//#include lib_chat.js
// Penanda antrean wany_inbox: ditulis paling akhir (node "Tandai Inbox" ada di posisi paling bawah)
const inboxKey = $('Cek Tanda Tangan').first().json.key;
const inboxDone = (status) => ({ json: { kind: 'inbox', key: inboxKey, status } });

// Hanya terima event yang ditandatangani Meta (HMAC-SHA256 body mentah). Instagram memakai Instagram App Secret,
// Page Facebook memakai Meta App Secret (fb_app_secret); keduanya diterima.
const rawIn = $('Ambil Body Mentah').first().json;
const given = String(rawIn.signature || '');
const secrets = [settings.app_secret, settings.fb_app_secret].filter(Boolean);
const sigOk = !!rawIn.raw && secrets.some(secret => {
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(Buffer.from(rawIn.raw, 'utf8')).digest('hex');
  return given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
});
if (!sigOk) {
  // Dicatat maksimal sekali per 10 menit supaya tidak bisa dipakai membanjiri log
  const sdSig = $getWorkflowStaticData('global');
  if (Date.now() - Number(sdSig.badSigAt || 0) < 600000) return [];
  sdSig.badSigAt = Date.now();
  return [{ json: { kind: 'log', account_id: '', type: 'security', status: 'error', rule_id: '', rule_name: '', ig_user_id: '', username: '',
    ref_id: '', media_id: '', text: '', error: secrets.length ? 'Webhook ditolak: tanda tangan X-Hub-Signature-256 tidak cocok (cek App Secret)' : 'Webhook ditolak: app_secret belum disetel' } }];
}
if (settings.engine_enabled === 'false') return [inboxDone('skipped')]; // mode perawatan dari dasbor superadmin

const plans = loadPlans(settings);
const month = monthKey();
const billingBy = latestBy($('Baca Billing').all().map(i => i.json), 'account_id');
const usageRows = $('Baca Usage').all().map(i => i.json).filter(u => u.month === month);
const usageBy = latestBy(usageRows, 'account_id');
const creditBy = latestBy($('Baca Kredit').all().map(i => i.json), 'account_id');
const usage = {}; // account_id -> { dm, ai, ai_tokens, comments, changed }
const groups = {}; // owner grup -> { dm, ai } pemakaian bersama bulan ini + { used, granted } kredit AI
const accounts = {};
for (const it of $('Baca Akun').all()) if (it.json.ig_user_id) accounts[String(it.json.ig_user_id)] = it.json;
const accountList = Object.values(accounts);
// Akun TikTok & Page Facebook grup ikut dihitung di kuota bersama (account_id = open_id / page_id di wany_usage)
const ttList = $('Baca Akun TikTok').all().map(i => i.json).filter(a => a && a.open_id);
const pages = {};
for (const it of $('Baca Halaman FB').all()) if (it.json && it.json.page_id) pages[String(it.json.page_id)] = it.json;
const pageList = Object.values(pages);
const allSocial = accountList.concat(ttList, pageList);
const everyRule = $('Baca Rules').all().map(i => i.json).filter(r => r.id);
// Kontak yang automasinya sedang dijeda karena admin membalas manual: "<akun>:<kontak>" -> ms (Messenger, dan Instagram bila Inbox aktif)
const paused = {};
for (const it of $('Baca Kontak Dijeda').all()) {
  const c = it.json || {};
  if (c.account_id && c.ig_user_id && c.paused_until) paused[c.account_id + ':' + c.ig_user_id] = Date.parse(c.paused_until) || 0;
}
// Profil Messenger per Page (JSON di wany_fb_pages.messenger): sambutan, ice breaker, menu, lama jeda admin
function messengerCfg(a) {
  try { const c = JSON.parse((a && a.messenger) || '{}'); return c && typeof c === 'object' ? c : {}; } catch (e) { return {}; }
}
// Default 60 menit; 0 = tidak dijeda
const pauseMinutes = (c) => (c.pause_min === undefined || c.pause_min === null || c.pause_min === '' ? 60 : Math.max(0, Math.min(1440, Number(c.pause_min) || 0)));
// Payload tombol profil: WANY:ib:<id> (ice breaker), WANY:mn:<id> (menu)
function sysItem(c, payload) {
  const [, kind, id] = String(payload).split(':');
  const list = kind === 'ib' ? c.ice : kind === 'mn' ? c.menu : null;
  return Array.isArray(list) ? list.find(x => x && String(x.id) === String(id)) || null : null;
}
// Katalog & metode bayar per grup langganan (AI menjawab stok/harga dari sini, di semua kanal)
const prodBy = {};
for (const it of $('Baca Produk').all()) if (it.json && it.json.id && it.json.owner_id) (prodBy[String(it.json.owner_id)] = prodBy[String(it.json.owner_id)] || []).push(it.json);
const payBy = {};
for (const it of $('Baca Metode Bayar').all()) if (it.json && it.json.id && it.json.owner_id) (payBy[String(it.json.owner_id)] = payBy[String(it.json.owner_id)] || []).push(it.json);
// Pesanan terbuka (menunggu bayar / verifikasi): stok tersedia untuk AI + pencocokan bukti bayar
const openOrders = $('Baca Pesanan Terbuka').all().map(i => i.json).filter(o => o && o.order_id && o.owner_id);
// Riwayat DM per pengirim (dibaca Engine untuk pengirim pertama di webhook) -> konteks AI DM
const dmHist = {};
const loopHist = {}; // semua jenis log, untuk mengenali lawan bicara yang bot (lib_loop.js)
for (const it of $('Baca Riwayat DM').all()) {
  const e = it.json || {};
  if (e.ig_user_id) (loopHist[e.account_id + ':' + e.ig_user_id] = loopHist[e.account_id + ':' + e.ig_user_id] || []).push(e);
  if (e.ig_user_id && ['dm_in', 'dm_out', 'admin_reply'].includes(e.type) && e.status !== 'error' && e.text) (dmHist[String(e.account_id) + ':' + String(e.ig_user_id)] = dmHist[String(e.account_id) + ':' + String(e.ig_user_id)] || []).push(e);
}
const isPage = body.object === 'page';
// Pengirim DM Instagram yang akunnya juga terhubung ke Wanychat (ID pengirim berbeda per akun, jadi dikenali dari username)
const ownNames = new Set($('Baca Akun').all().map(i => i.json).filter(a => a && a.username && a.access_token).map(a => String(a.username).toLowerCase()));
const ownBot = (username) => !isPage && ownNames.has(String(username || '').toLowerCase());
const G = isPage
  ? 'https://graph.facebook.com/' + (settings.fb_graph_version || settings.graph_version || 'v23.0')
  : 'https://graph.instagram.com/' + (settings.graph_version || 'v23.0');
const out = [];

// Diisi per entry (setiap entry = satu akun Instagram / satu Page Facebook yang terhubung)
let token = '';
let accId = '';
let allRules = [];
let rules = [];
let account = {};
let plan = DEFAULT_PLANS[0];
let u = null;
let g = null;
let groupId = '';

// Dedupe: Meta bisa mengirim event yang sama lebih dari sekali
const sd = $getWorkflowStaticData('global');
if (!Array.isArray(sd.seen)) sd.seen = [];
const seen = (id) => {
  if (sd.seen.includes(id)) return true;
  sd.seen.push(id);
  if (sd.seen.length > 2000) sd.seen = sd.seen.slice(-1500);
  return false;
};

const log = (e) => out.push({ json: {
  kind: 'log',
  account_id: accId,
  type: e.type,
  status: e.status || 'ok',
  rule_id: e.rule ? String(e.rule.id) : '',
  rule_name: e.rule ? String(e.rule.name || '') : '',
  ig_user_id: e.uid || '',
  username: e.username || '',
  ref_id: e.ref || '',
  media_id: e.media || '',
  text: String(e.text || '').slice(0, 1000),
  error: e.error ? String(e.error).slice(0, 500) : '',
} });

// Inbox: setiap pesan masuk & keluar disimpan per percakapan (lib_chat.js); tidak melakukan apa pun bila Inbox belum aktif
const chat = chatBook();
const channel = isPage ? 'facebook' : 'instagram';
const chatOut = (r, uid, text, rule, extra) => chat.add(Object.assign({ gid: groupId, channel, acc: accId, contact: uid, dir: 'out', source: 'bot',
  mid: r.body && r.body.message_id, text, status: r.ok ? 'ok' : 'error', error: r.error, rule: rule ? rule.name : '' }, extra || {}));

// Kuota DM per bulan sesuai paket, dibagi bersama semua akun satu langganan; balasan komentar publik tidak dihitung
const dmLeft = () => g.dm < Number(plan.dm || 0);
const countDm = () => { u.dm++; g.dm++; u.changed = true; };
const wm = (text) => withWatermark(text, plan, settings);
const quotaLog = (e) => log(Object.assign({ type: 'quota', status: 'skipped', text: 'Kuota ' + e.what + ' paket ' + plan.name + ' bulan ini habis (' + e.limit + '). Upgrade di menu Langganan.' }, e));

async function call(method, path, payload, qs) {
  if (!token) return { ok: false, error: 'access_token belum diset di Pengaturan' };
  try {
    const res = await helpers.httpRequest({
      method, url: G + path, qs: Object.assign({}, qs || {}, { access_token: token }),
      body: payload, json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 20000,
    });
    const b = res.body || {};
    if (res.statusCode >= 400 || b.error) return { ok: false, error: (b.error && b.error.message) || ('HTTP ' + res.statusCode), body: b };
    return { ok: true, body: b };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
// Adapter endpoint per platform
const api = {
  replyComment: (cid, message) => call('POST', '/' + cid + (isPage ? '/comments' : '/replies'), { message }),
  // Messenger mewajibkan messaging_type; jendela 24 jam -> RESPONSE
  send: (recipient, message) => call('POST', '/' + (accId || 'me') + '/messages',
    isPage ? { recipient, message, messaging_type: 'RESPONSE' } : { recipient, message }),
  // Nama & foto hanya diminta bila Inbox aktif; tanpa Inbox cukup nama tampilan
  profile: async (uid, full) => {
    const r = await call('GET', '/' + uid, undefined, { fields: isPage ? 'name' + (full ? ',profile_pic' : '') : full ? 'name,username,profile_pic' : 'username' });
    const b = r.ok ? r.body : {};
    return { username: (isPage ? b.name : b.username) || '', name: b.name || '', avatar: b.profile_pic || '' };
  },
  hideComment: (cid) => call('POST', '/' + cid, { is_hidden: true }),
  likeComment: (cid) => call('POST', '/' + cid + '/likes'),
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();
const words = (s) => String(s || '').split(/[,\n]/).map(norm).filter(Boolean);
const lines = (s) => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
// Instagram: {username} = @handle. Facebook tidak punya handle publik: {username} & {nama} = nama profil
const fill = (tpl, username) => String(tpl || '')
  .replace(/\{username\}/gi, username ? (isPage ? username : '@' + username) : 'kak')
  .replace(/\{nama\}/gi, username || 'kak');

function postMatch(r, mediaId) {
  const ids = String(r.post_ids || '*').split(/[,\s]+/).filter(Boolean);
  return !ids.length || ids.includes('*') || ids.includes(String(mediaId));
}
function kwMatch(r, text) {
  const mode = r.match_mode || 'contains';
  if (mode === 'any') return true;
  const t = norm(text);
  const kws = words(r.keywords);
  if (!kws.length) return false;
  if (mode === 'exact') return kws.some(k => t === k);
  return kws.some(k => kwHit(t, k));
}
// "contains": keyword harus di awal kata ("harganya" cocok "harga", "gamau" tidak cocok "mau")
// dan tidak didahului kata penyangkal ("ga mau", "nggak minat") — itu dibiarkan ke AI.
const NEG = new Set(['ga', 'gak', 'gk', 'g', 'nga', 'ngga', 'nggak', 'enggak', 'engga', 'ndak', 'nda', 'tidak', 'tdk', 'tak', 'kagak', 'kaga', 'ogah', 'males', 'malas', 'jangan', 'belum', 'blm', 'gamau', 'nggamau', 'no', 'not']);
function kwHit(t, k) {
  const re = new RegExp('(^|[^\\p{L}\\p{N}])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gu');
  let m;
  while ((m = re.exec(t))) {
    const before = t.slice(0, m.index + m[1].length).match(/[\p{L}\p{N}]+/gu) || [];
    if (!NEG.has(before[before.length - 1])) return true;
  }
  return false;
}
function buttonFor(rule) {
  if (!rule.dm_button_title || !rule.dm_content) return undefined;
  return [{ content_type: 'text', title: String(rule.dm_button_title).slice(0, 20), payload: 'RULE:' + rule.id }];
}

// Pesan berisi konten + tombol link (button template Messenger, maks 640 karakter). Hanya Facebook; bila template
// ditolak, link digabung ke teks biasa.
function contentMessage(text, rule) {
  if (!isPage || !rule || !rule.dm_link_url || !rule.dm_link_title) return { text };
  return { attachment: { type: 'template', payload: { template_type: 'button', text: String(text).slice(0, 640),
    buttons: [{ type: 'web_url', url: String(rule.dm_link_url), title: String(rule.dm_link_title).slice(0, 20) }] } } };
}
async function sendContent(recipient, text, rule) {
  const message = contentMessage(text, rule);
  const r = await api.send(recipient, message);
  if (r.ok || !message.attachment) return Object.assign(r, { text });
  const text2 = text + '\n' + rule.dm_link_url;
  const r2 = await api.send(recipient, { text: text2 });
  return Object.assign(r2, { text: text2, error: r2.ok ? '' : r2.error + ' (dengan tombol link: ' + r.error + ')' });
}

// Private reply = DM pertama ke orang yang komentar (tidak perlu dia DM duluan).
// Tombol quick reply membuka jendela 24 jam begitu ditekan.
async function privateReply(commentId, rule, username) {
  const text = wm(fill(rule.dm_message, username));
  const quick = buttonFor(rule);
  if (!quick) return sendContent({ comment_id: commentId }, text, rule);
  const r = await api.send({ comment_id: commentId }, { text, quick_replies: quick });
  if (r.ok) return Object.assign(r, { text });
  // Fallback tanpa tombol: kirim konten langsung dalam satu pesan
  const text2 = wm(fill(rule.dm_message, username) + '\n\n' + fill(rule.dm_content, username));
  const r2 = await sendContent({ comment_id: commentId }, text2, rule);
  return Object.assign(r2, { error: r2.ok ? '' : r2.error + ' (dengan tombol: ' + r.error + ')' });
}

function queueFollowup(rule, uid, username) {
  if (!isTrue(rule.followup_enabled) || !plan.followup || !rule.followup_message || !uid) return;
  const delay = Number(rule.followup_delay_min) || 60;
  out.push({ json: {
    kind: 'followup', account_id: accId, ig_user_id: uid, username, rule_id: String(rule.id),
    due_at: new Date(Date.now() + delay * 60000).toISOString(),
    message: fill(rule.followup_message, username), status: 'pending',
  } });
}

// Komentar masuk dalam bentuk seragam; null = bukan komentar baru
function commentOf(ch) {
  const v = ch.value || {};
  if (isPage) {
    // Webhook Page: field "feed", item "comment", verb "add" (edit/hapus/like/post baru diabaikan)
    if (ch.field !== 'feed' || v.item !== 'comment' || v.verb !== 'add') return null;
    return { cid: String(v.comment_id || ''), uid: String((v.from && v.from.id) || ''), username: (v.from && v.from.name) || '',
      media: String(v.post_id || ''), text: v.message || '' };
  }
  if (ch.field !== 'comments' && ch.field !== 'live_comments') return null;
  return { cid: String(v.id || ''), uid: String((v.from && v.from.id) || ''), username: (v.from && v.from.username) || '',
    media: String((v.media && v.media.id) || ''), text: v.text || '' };
}

for (const entry of body.entry || []) {
  account = isPage ? pages[String(entry.id)] : accounts[String(entry.id)];
  if (!account || !account.access_token) continue; // akun / Page belum terhubung ke panel
  token = account.access_token;
  accId = String(isPage ? account.page_id : account.ig_user_id);
  const gid = groupOf(account);
  groupId = gid;
  const bill = billingBy[gid];
  if (bill && isTrue(bill.suspended)) continue; // dinonaktifkan superadmin
  plan = effectivePlan(bill, plans, loadTrial(settings));
  // melebihi jumlah akun paket (mis. setelah turun paket)
  if (isPage ? !fbActiveInGroup(account, pageList, plan) : !activeInGroup(account, accountList, plan)) continue;
  if (!groups[gid]) {
    const t = groupUsage(usageRows, allSocial, gid);
    const c = creditBy[gid] || {};
    groups[gid] = { dm: t.dm, ai: t.ai, granted: Number(c.granted) || 0, used: Number(c.used) || 0, changed: false };
  }
  g = groups[gid];
  if (!usage[accId]) {
    const row = usageBy[accId] || {};
    usage[accId] = { dm: Number(row.dm) || 0, ai: Number(row.ai) || 0, ai_tokens: Number(row.ai_tokens) || 0, comments: Number(row.comments) || 0, changed: false };
  }
  u = usage[accId];
  allRules = everyRule.filter(r => String(r.account_id) === accId);
  rules = allRules.filter(r => r.active === true || r.active === 'true');

  // ---------- Komentar ----------
  for (const ch of entry.changes || []) {
    const c = commentOf(ch);
    if (!c) continue;
    const { cid, uid, username, media, text } = c;
    if (!cid || seen('c:' + cid)) continue;
    if (uid && (uid === accId || uid === String(entry.id))) continue; // komentar akun / Page sendiri

    log({ type: 'comment_in', uid, username, ref: cid, media, text });
    u.comments++; u.changed = true;
    const cand = rules.filter(r => (r.channel || 'comment') === 'comment' && postMatch(r, media))
      // automasi khusus post didahulukan di atas automasi "semua post"
      .sort((a, b) => Number(allPostsRule(a)) - Number(allPostsRule(b)));

    // Moderasi (Facebook): komentar yang cocok rule "sembunyikan" disembunyikan dan tidak dibalas
    if (isPage) {
      const hideRule = cand.find(r => isTrue(r.hide_comment) && kwMatch(r, text));
      if (hideRule) {
        const r = await api.hideComment(cid);
        log({ type: 'fb_hide', status: r.ok ? 'ok' : 'error', rule: hideRule, uid, username, ref: cid, media, text, error: r.error });
        continue;
      }
    }
    const replyRules = cand.filter(r => !isTrue(r.hide_comment));
    const like = async (rule) => {
      if (!isPage || !isTrue(rule.like_comment)) return;
      const r = await api.likeComment(cid);
      log({ type: 'fb_like', status: r.ok ? 'ok' : 'error', rule, uid, username, ref: cid, media, error: r.error });
    };
    // Automasi post ini dulu (keyword, lalu AI-nya), baru automasi "semua post" (lib_priority.js)
    const aiReady = !!text.trim() && account.ai_enabled !== false && account.ai_enabled !== 'false' && settings.gemini_enabled !== 'false';
    const aiLeft = () => g.ai < Number(plan.ai || 0) || creditBalance(g) > 0;
    const picked = pickCommentRule(replyRules, text, () => aiReady && aiLeft());
    const rule = picked.rule;

    if (rule) {
      await like(rule);
      const variants = lines(rule.comment_replies);
      if (variants.length) {
        const reply = fill(pick(variants), username);
        const r = await api.replyComment(cid, reply);
        log({ type: 'comment_reply', status: r.ok ? 'ok' : 'error', rule, uid, username, ref: cid, media, text: reply, error: r.error });
      }
      if (rule.dm_message && !dmLeft()) {
        quotaLog({ what: 'DM', limit: plan.dm, rule, uid, username, ref: cid, media });
      } else if (rule.dm_message) {
        const r = await privateReply(cid, rule, username);
        if (r.ok) countDm();
        log({ type: 'private_reply', status: r.ok ? 'ok' : 'error', rule, uid: (r.body && r.body.recipient_id) || uid, username, ref: cid, media, text: r.text, error: r.error });
        if (r.ok) {
          const to = (r.body && r.body.recipient_id) || uid;
          queueFollowup(rule, to, username);
          chatOut(r, to, r.text, rule);
        }
      }
      continue;
    }

    // Kuota AI habis di semua tingkat: rule AI pertama dipakai untuk mencatat log kuota
    const aiRule = picked.aiRule || replyRules.find(r => isTrue(r.ai_fallback));
    if (aiRule && aiReady) {
      // Kuota AI paket dulu, lalu kredit top-up (tidak hangus)
      if (g.ai < Number(plan.ai || 0)) { u.ai++; g.ai++; }
      else if (creditBalance(g) > 0) { g.used++; g.changed = true; }
      else {
        if (Number(plan.ai || 0) > 0 || g.granted > 0) quotaLog({ what: 'balasan AI (dan kredit top-up)', limit: plan.ai, rule: aiRule, uid, username, ref: cid, media });
        continue;
      }
      await like(aiRule);
      const persona = (plan.persona && account.ai_persona) || settings.gemini_persona || '';
      // Konteks rule + katalog produk yang relevan dengan komentar (stok, harga, cara bayar)
      const aiContext = withCatalog(aiRule.ai_context, withAvailable(prodBy[gid], openOrders, gid), payBy[gid], text);
      // Estimasi token (±4 karakter/token): prompt + jawaban maks ~150 token
      u.ai_tokens += Math.ceil((persona.length + aiContext.length + text.length + 400) / 4) + 150;
      u.changed = true;
      out.push({ json: {
        kind: 'ai', platform: isPage ? 'facebook' : 'instagram', account_id: accId, comment_id: cid, ig_user_id: uid, username,
        media_id: media, comment_text: text,
        rule_id: String(aiRule.id), rule_name: aiRule.name || '', ai_context: aiContext,
        ai_reply_all: aiRule.ai_reply_all === true || aiRule.ai_reply_all === 'true',
        persona,
      } });
    }
  }

  // ---------- DM / tombol quick reply / Messenger (menu, ice breaker, link m.me) ----------
  const cfg = isPage ? messengerCfg(account) : {};
  // Bila app lain (mis. tool automasi lama) masih memegang percakapan, Meta mengirim ketukan tombol kita lewat entry.standby.
  // Hanya tombol milik automasi akun ini yang dilayani dari sana; pesan lain urusan app yang memegang percakapan.
  const ownTap = (m) => {
    const p = String((m && m.message && !m.message.is_echo && m.message.quick_reply && m.message.quick_reply.payload) || '');
    return p.startsWith('RULE:') && allRules.some(r => String(r.id) === p.slice(5));
  };
  const standby = (entry.standby || []).filter(ownTap);
  for (const m of (entry.messaging || []).concat(standby)) {
    const msg = m.message || {};
    const pb = m.postback;
    if (msg.is_deleted) {
      // Pesan ditarik pengirimnya: isi & lampirannya ikut dihapus dari Inbox
      if (msg.mid && chatOn(gid) && !seen('d:' + msg.mid)) out.push({ json: { kind: 'unsend', owner_id: gid, mid: String(msg.mid) } });
      continue;
    }
    if (msg.is_echo) {
      // Echo = pesan keluar dari akun ini. Bukan dari app Wanychat (admin membalas di Inbox Page / aplikasi Instagram) -> jeda automasi kontak itu
      const to = String((m.recipient && m.recipient.id) || '');
      const app = String(msg.app_id || '');
      const fromUs = isPage ? app === String(settings.fb_app_id || '') : !!app && [settings.ig_app_id, settings.fb_app_id].map(x => String(x || '')).includes(app);
      if (!to || to === accId || fromUs) continue;
      if (!isPage) {
        // Echo Instagram tidak menyebut app pengirim: dicocokkan dulu dengan pesan yang dikirim Wanychat (chat_echo.js, setelah jeda singkat)
        if (msg.mid && chatOn(gid) && !seen('e:' + msg.mid)) {
          const c = chatContent(msg);
          out.push({ json: { kind: 'echo', owner_id: gid, channel, account_id: accId, contact_id: to, conv_id: chatConvId(channel, accId, to), mid: String(msg.mid),
            type: c.type, text: c.text, media: JSON.stringify(c.media), sent_ms: Number(m.timestamp) || Date.now(),
            tap: !!(msg.quick_reply && msg.quick_reply.payload) } });
        }
        continue;
      }
      if (msg.mid && seen('e:' + msg.mid)) continue;
      const mins = pauseMinutes(cfg);
      const c = chatContent(msg);
      chat.add({ gid, channel, acc: accId, contact: to, dir: 'out', source: 'app', mid: msg.mid, type: c.type, text: c.text, media: c.media, at: m.timestamp });
      if (mins > 0) {
        const until = new Date(Date.now() + mins * 60000).toISOString();
        paused[accId + ':' + to] = Date.parse(until);
        out.push({ json: { kind: 'pause', account_id: accId, ig_user_id: to, paused_until: until } });
        log({ type: 'admin_reply', status: 'ok', uid: to, ref: msg.mid || '', text: chatLabel(c), error: '' });
      }
      continue;
    }
    // Link m.me?ref=...: percakapan lama -> event referral; percakapan baru -> postback Get Started + referral
    const ref = isPage ? (m.referral || (pb && pb.referral) || null) : null;
    const refCode = ref && ref.ref ? norm(ref.ref) : '';
    const uid = String((m.sender && m.sender.id) || '');
    const mid = msg.mid || (pb && pb.mid) || (refCode ? 'ref:' + uid + ':' + (m.timestamp || '') : '');
    if (!mid || seen('m:' + mid)) continue;
    if (!uid || uid === accId) continue;
    const text = msg.text || (pb && pb.title) || '';
    // Gambar (mis. bukti transfer): URL CDN Meta di attachments
    const images = (msg.attachments || []).filter(a => a && a.type === 'image' && a.payload && /^https:\/\//.test(String(a.payload.url || '')));
    const payload = (msg.quick_reply && msg.quick_reply.payload) || (pb && pb.payload) || '';
    const sys = isPage && payload.startsWith('WANY:') ? payload : '';

    const profile = await api.profile(uid, chatOn(gid));
    // Profil gagal dibaca: pakai nama dari riwayat supaya nama kontak tidak terhapus
    const username = profile.username || ((dmHist[accId + ':' + uid] || []).find(e => e.username) || {}).username || '';
    const content = chatContent(msg, pb);

    // DM masuk = jendela 24 jam terbuka; dicatat untuk follow-up
    out.push({ json: { kind: 'contact', account_id: accId, ig_user_id: uid, username, last_user_msg_at: new Date().toISOString() } });
    // Ketukan tombol dicatat bersama rule-nya supaya analitik per automasi menghitung tombol
    const tapRule = payload.startsWith('RULE:') ? allRules.find(r => String(r.id) === payload.slice(5)) || null : null;
    const inType = refCode ? 'ref_in' : tapRule || (payload && !sys) ? 'button_tap' : sys ? 'menu_tap' : 'dm_in';
    log({ type: inType, rule: tapRule, uid, username, ref: mid, text: refCode ? 'ref=' + refCode : text || chatLabel(content) });
    chat.add({ gid, channel, acc: accId, contact: uid, dir: 'in', source: 'customer', mid, type: refCode && !text ? 'button' : content.type, text: text || (refCode ? 'Membuka link m.me: ' + refCode : ''),
      media: content.media, at: m.timestamp, username, name: profile.name, avatar: profile.avatar });

    // Gambar tanpa teks dari pelanggan yang punya pesanan terbuka = bukti bayar: disimpan privat, status menunggu verifikasi
    if (images.length && !text.trim() && !payload && !refCode) {
      const po = proofOrder(openOrders, gid, accId, uid);
      if (po) {
        let buf = null;
        let err = '';
        try {
          const res = await helpers.httpRequest({ method: 'GET', url: images[0].payload.url, encoding: 'arraybuffer', returnFullResponse: true,
            ignoreHttpStatusErrors: true, timeout: 30000 });
          if (res.statusCode < 300 && res.body) buf = Buffer.from(res.body); else err = 'HTTP ' + res.statusCode;
        } catch (e) { err = e.message; }
        const st = buf ? proofFile(buf, po) : { ok: false, error: 'unduh gambar gagal: ' + err };
        if (st.ok) {
          const row = withProof(po, st);
          Object.assign(po, row);
          // Diunggah node "Unggah Bukti"; pesanan baru diperbarui setelah filenya benar-benar tersimpan (engine_proof.js)
          out.push({ json: { kind: 'proof', platform: channel, account_id: accId, owner_id: gid, ig_user_id: uid, username, order: row, put_url: st.put_url }, binary: st.binary });
        } else {
          const retry = proofRetry(st.error);
          if (retry) chatOut(await api.send({ id: uid }, { text: retry }), uid, retry, { name: 'Bukti bayar' });
          log({ type: 'order_proof', status: 'error', uid, username, ref: po.order_id, text: 'Bukti bayar pesanan #' + po.order_id, error: st.error });
        }
        continue;
      }
    }

    // Admin sedang membalas manual: automasi diam sampai jeda habis (bukti bayar di atas tetap dicatat).
    // Ketukan tombol automasi tetap dijawab: pelanggan meminta isinya, dan tanpa balasan tombolnya terlihat rusak.
    if (!tapRule && (paused[accId + ':' + uid] || 0) > Date.now()) {
      log({ type: 'paused', status: 'skipped', uid, username, ref: mid, text: isPage ? 'Automasi dijeda karena admin Page sedang membalas manual' : 'Automasi dijeda karena admin sedang membalas manual' });
      continue;
    }

    let rule = null;  // automasi yang dipakai (null = balasan profil Messenger: sambutan / ice breaker / menu)
    let label = '';   // nama di log untuk balasan profil Messenger
    let reply = '';
    let quick;
    let linkRule = null; // rule yang tombol link-nya ditempel ke pesan ini
    if (tapRule || payload.startsWith('RULE:')) {
      rule = tapRule;
      reply = rule ? rule.dm_content : '';
      linkRule = rule;
    } else if (refCode && rules.some(r => r.channel === 'ref' && norm(r.keywords) === refCode)) {
      rule = rules.find(r => r.channel === 'ref' && norm(r.keywords) === refCode);
      reply = rule.dm_message;
      quick = buttonFor(rule);
      linkRule = quick ? null : rule;
    } else if (sys === 'WANY:start' || (refCode && !sys)) {
      // Get Started tanpa link dikenal -> pesan selamat datang. Link m.me dengan ref tak dikenal di percakapan lama: diam
      reply = sys === 'WANY:start' ? String(cfg.welcome || '') : '';
      label = 'Pesan selamat datang';
    } else if (sys) {
      const item = sysItem(cfg, sys);
      reply = item ? String(item.reply || '') : '';
      label = item ? (item.q ? 'Ice breaker: ' + item.q : 'Menu: ' + (item.title || '')) : '';
    } else {
      rule = rules.find(r => r.channel === 'dm' && r.dm_message && kwMatch(r, text)) || null;
      reply = rule ? rule.dm_message : '';
      quick = rule ? buttonFor(rule) : undefined;
      linkRule = rule && !quick ? rule : null;
    }
    // Tidak ada rule/menu yang menjawab: AI menjawab dari konteks rule DM + katalog (stok, harga, cara bayar)
    if (!reply && !rule && !sys && !payload && !refCode && text.trim()) {
      const aiRule = rules.find(r => r.channel === 'dm' && isTrue(r.ai_fallback));
      if (aiRule && account.ai_enabled !== false && account.ai_enabled !== 'false' && settings.gemini_enabled !== 'false') {
        const loop = loopStop(loopHist[accId + ':' + uid], { text, known: ownBot(username) });
        if (loop) { log({ type: 'paused', status: 'skipped', rule: aiRule, uid, username, ref: mid, text: loop }); continue; }
        // Kuota AI paket dulu, lalu kredit top-up (sama seperti balasan komentar)
        if (g.ai < Number(plan.ai || 0)) { u.ai++; g.ai++; }
        else if (creditBalance(g) > 0) { g.used++; g.changed = true; }
        else {
          if (Number(plan.ai || 0) > 0 || g.granted > 0) quotaLog({ what: 'balasan AI (dan kredit top-up)', limit: plan.ai, rule: aiRule, uid, username, ref: mid });
          continue;
        }
        const persona = (plan.persona && account.ai_persona) || settings.gemini_persona || '';
        const hist = (dmHist[accId + ':' + uid] || []).sort((a, b) => Number(a.id) - Number(b.id)).slice(-10);
        // Pencatatan pesanan: kode produk + stok tersedia di konteks; produk dicocokkan juga dari chat terakhir pelanggan ("jadi 2 ya")
        const ordersOn = isTrue(aiRule.ai_orders);
        const q = ordersOn ? hist.filter(e => e.type === 'dm_in').slice(-3).map(e => e.text).concat(text).join(' ') : text;
        const aiContext = withCatalog(aiRule.ai_context, withAvailable(prodBy[gid], openOrders, gid), payBy[gid], q, { codes: ordersOn }) +
          (ordersOn ? ('\n\n' + openOrdersText(openOrders, accId, uid)).trimEnd() : '');
        u.ai_tokens += Math.ceil((persona.length + aiContext.length + hist.reduce((n, e) => n + String(e.text).length, 0) + text.length + 500) / 4) + 150;
        u.changed = true;
        out.push({ json: {
          kind: 'ai_dm', platform: isPage ? 'facebook' : 'instagram', account_id: accId, ig_user_id: uid, username, mid, text: text.slice(0, 1000),
          rule_id: String(aiRule.id), rule_name: aiRule.name || '', ai_context: aiContext, persona,
          history_text: hist.map(e => (e.type === 'dm_in' ? 'Pelanggan: ' : 'Admin: ') + String(e.text).replace(/\s+/g, ' ').slice(0, 300)).join('\n'),
          watermark: plan.watermark ? watermarkText(settings) : '',
          owner_id: gid, orders_on: ordersOn, order_rules: ordersOn ? ORDER_RULES : '',
        } });
        continue;
      }
    }
    if (!reply) continue;
    const logRule = rule || { id: '', name: label };
    const body = wm(fill(reply, username));
    const loop = payload || refCode ? '' : loopStop(loopHist[accId + ':' + uid], { text, body, known: ownBot(username) });
    if (loop) { log({ type: 'paused', status: 'skipped', rule: logRule, uid, username, ref: mid, text: loop }); continue; }
    if (!dmLeft()) { quotaLog({ what: 'DM', limit: plan.dm, rule: logRule, uid, username, ref: mid }); continue; }

    const r = quick ? Object.assign(await api.send({ id: uid }, { text: body, quick_replies: quick }), { text: body })
      : await sendContent({ id: uid }, body, linkRule);
    if (r.ok) countDm();
    if (!r.ok && standby.includes(m)) r.error += ' (percakapan ini masih dipegang aplikasi lain yang tersambung ke akun; putuskan aplikasi itu lalu coba lagi)';
    chatOut(r, uid, r.text, logRule);
    log({ type: 'dm_out', status: r.ok ? 'ok' : 'error', rule: logRule, uid, username, ref: mid, text: r.text, error: r.error });
    if (r.ok && rule && !tapRule) queueFollowup(rule, uid, username);
  }
}

for (const [id, x] of Object.entries(usage)) {
  if (x.changed) out.push({ json: { kind: 'usage', account_id: id, month, dm: x.dm, ai: x.ai, ai_tokens: x.ai_tokens, comments: x.comments } });
}
// Engine hanya menulis kolom `used`; `granted` ditulis workflow Billing/superadmin
for (const [id, x] of Object.entries(groups)) {
  if (x.changed) out.push({ json: { kind: 'credits', account_id: id, used: x.used } });
}
out.push(...chat.items());
out.push(inboxDone('done'));
return out;
