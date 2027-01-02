// Automasi komentar TikTok (dipanggil Schedule tiap 1 menit). Komentar baru diambil lewat polling:
// daftar video (jumlah komentar per video) -> hanya video yang jumlah komentarnya
// berubah yang dibaca komentarnya. Rule TikTok = baris wany_rules dengan channel "tiktok", account_id = open_id.
// Urutan per komentar: rule "sembunyikan" yang cocok -> sembunyikan; rule balasan yang cocok -> balas publik;
// tidak cocok & ada rule AI -> balasan AI (node DeepSeek di hilir). Komentar akun sendiri & balasan (anak komentar) dilewati.
//#include lib_plans.js
//#include lib_catalog.js
//#include lib_priority.js
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_tiktok.js
if (!ttReady() || settings.engine_enabled === 'false') return [];

const NOW = Date.now();
const BUDGET_MS = 20000; // putaran tiap 1 menit: baca/balas ≤ 20 dtk, sisanya untuk AI & log (batas eksekusi 58 dtk, tidak tumpang tindih)
const MAX_VIDEOS = 10; // video terbaru yang dipantau untuk rule "semua video"
const MAX_PAGES = 3; // halaman komentar (30/halaman) per video per putaran
const MAX_AI = 3; // balasan AI per putaran (sisanya di putaran berikut)
const MAX_RETRY = 3; // balasan yang gagal karena gangguan jaringan / server TikTok dicoba lagi di putaran berikut
const transient = (r) => r.code === -1 || Number(r.code) >= 500 && Number(r.code) < 600 || /EPROTO|ECONN|ETIMEDOUT|EAI_AGAIN|socket|timeout|TLS|SSL/i.test(String(r.error || ''));
const SEEN_KEEP = 600;
const QUIET_FAILS = 10; // gangguan sesaat baru dicatat ke log bila terjadi di 10 putaran berturut-turut (sekitar 10 menit)
const GONE_CONFIRM = 6; // video dianggap tidak tersedia setelah 6 putaran berturut-turut gagal
const GONE_RECHECK_MS = 6 * 3600000; // lalu dicek lagi tiap 6 jam (bisa saja dibuat publik lagi)
const freeMin = Math.max(1, Number(settings.tt_poll_free_min) || 1);
const paidMin = Math.max(1, Number(settings.tt_poll_paid_min) || 1);
// Balasan yang mirip dan beruntun bisa disaring TikTok (hanya terlihat oleh pemilik akun). Karena itu: satu jawaban untuk
// komentar yang sama dari orang yang sama, variasi bergantian, dan tidak berulang kali mengarahkan orang yang sama ke bio.
const SAME_COMMENT_MS = 10 * 60000;
const PERSON_KEEP_MS = 24 * 3600000;
const CHECK_AFTER_MS = 5 * 60000; // balasan dicek ulang sekali setelah 5 menit
const CHECK_MAX = 3; // pengecekan balasan per putaran per akun

const plans = loadPlans(settings);
const month = monthKey(NOW);
const igAll = $('Baca Akun IG').all().map(i => i.json).filter(a => a && a.ig_user_id);
const ttAll = $('Baca Akun TikTok').all().map(i => i.json).filter(a => a && a.open_id);
// Page Facebook grup ikut kuota AI bersama
const fbAll = $('Baca Halaman FB').all().map(i => i.json).filter(a => a && a.page_id);
const billingBy = latestBy($('Baca Billing').all().map(i => i.json), 'account_id');
const usageRows = $('Baca Usage').all().map(i => i.json).filter(u => u && u.month === month);
const usageBy = latestBy(usageRows, 'account_id');
const creditBy = latestBy($('Baca Kredit').all().map(i => i.json), 'account_id');
// Katalog & metode bayar per grup: AI menjawab stok/harga dari sini
const prodBy = {};
for (const it of $('Baca Produk').all()) if (it.json && it.json.id && it.json.owner_id) (prodBy[String(it.json.owner_id)] = prodBy[String(it.json.owner_id)] || []).push(it.json);
const payBy = {};
for (const it of $('Baca Metode Bayar').all()) if (it.json && it.json.id && it.json.owner_id) (payBy[String(it.json.owner_id)] = payBy[String(it.json.owner_id)] || []).push(it.json);
const everyRule = $('Baca Rules TikTok').all().map(i => i.json).filter(r => r && r.id && r.channel === 'tiktok' && isTrue(r.active));
// Lapis kedua anti-dobel: komentar yang sudah pernah dibalas/disembunyikan menurut log (static data bisa hilang bila eksekusi gagal)
const acted = new Set($('Baca Log TikTok').all().map(i => i.json).filter(e => e && e.ref_id).map(e => String(e.account_id) + ':' + String(e.ref_id)));

const sd = $getWorkflowStaticData('global');
if (!sd.tt || typeof sd.tt !== 'object') sd.tt = {};
const out = [];
const groups = {};
const usage = {};
let aiCount = 0;

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();
const words = (s) => String(s || '').split(/[,\n]/).map(norm).filter(Boolean);
const lines = (s) => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const BIO = /\b(bio|link|tautan|profil)/i;
// "PRIKITIWW", "prikitiw!!" dan "Prikitiww" dianggap komentar yang sama; emoji saja dibandingkan apa adanya
const gist = (s) => norm(s).replace(/[^\p{L}\p{N}]+/gu, '').replace(/(\p{L})\1+/gu, '$1') || norm(s);
// Variasi yang paling lama tidak dipakai akun ini; orang yang baru diarahkan ke bio diutamakan dapat variasi tanpa bio
function pickReply(variants, recent, avoidBio) {
  let pool = [...new Set(variants)];
  const noBio = pool.filter(v => !BIO.test(v));
  if (avoidBio && noBio.length) pool = noBio;
  const last = (v) => recent.lastIndexOf(v);
  const unused = pool.filter(v => last(v) < 0);
  if (unused.length) return pick(unused);
  return pool.sort((x, y) => last(x) - last(y))[0];
}
const fill = (tpl, username) => String(tpl || '')
  .replace(/\{username\}/gi, username ? '@' + username : 'kak')
  .replace(/\{nama\}/gi, username || 'kak');
const videoIds = (r) => String(r.post_ids || '*').split(/[,\s]+/).filter(Boolean);
const videoMatch = (r, vid) => { const ids = videoIds(r); return !ids.length || ids.includes('*') || ids.includes(String(vid)); };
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
const secs = (t) => { const n = Number(t); return Number.isFinite(n) ? (n > 1e12 ? Math.floor(n / 1000) : n) : Math.floor(new Date(t).getTime() / 1000) || 0; };

// Akun yang paling lama tidak diperiksa didahulukan (batas waktu per putaran)
const queue = ttAll
  .filter(a => a.access_token && a.owner_id && a.owner_id !== 'unlinked')
  .map(a => ({ a, st: sd.tt[String(a.open_id)] }))
  .sort((x, y) => Number((x.st && x.st.last) || 0) - Number((y.st && y.st.last) || 0));

// Akun yang sudah dilepas / tidak punya rule aktif: state dibuang, supaya saat automasi dinyalakan lagi komentar lama tidak ikut dibalas
const live = new Set(queue.map(q => String(q.a.open_id)));
for (const id of Object.keys(sd.tt)) if (!live.has(id) || !everyRule.some(r => String(r.account_id) === id)) delete sd.tt[id];

for (const { a } of queue) {
  if (Date.now() - NOW > BUDGET_MS) break;
  const oid = String(a.open_id);
  const rules = everyRule.filter(r => String(r.account_id) === oid);
  if (!rules.length) continue;
  const gid = String(a.owner_id);
  const bill = billingBy[gid];
  if (bill && isTrue(bill.suspended)) continue;
  const plan = effectivePlan(bill, plans, loadTrial(settings));
  if (!ttActiveInGroup(a, igAll, ttAll, plan)) continue;

  // Titik awal baca = saat rule diaktifkan (updatedAt), bukan run pertama: komentar yang masuk di antara
  // rule dibuat dan putaran berikutnya tetap terbaca. Dibatasi 30 menit ke belakang.
  const nowS = Math.floor(NOW / 1000);
  const ruleTimes = rules.map(r => secs(r.updatedAt || r.createdAt)).filter(n => n > 0);
  const ruleStart = ruleTimes.length ? Math.max(nowS - 1800, Math.min(nowS, ...ruleTimes)) : nowS;
  let st = sd.tt[oid];
  if (!st) st = sd.tt[oid] = { since: ruleStart, last: 0, videos: {}, seen: [] };
  if (!st.gone || typeof st.gone !== 'object') st.gone = {};
  if (!st.retry || typeof st.retry !== 'object') st.retry = {};
  else if (ruleStart < Number(st.since)) { st.since = ruleStart; st.videos = {}; } // state dibuat terlambat: baca ulang sekali
  if (!Array.isArray(st.recent)) st.recent = [];
  if (!Array.isArray(st.checks)) st.checks = [];
  if (!st.people || typeof st.people !== 'object') st.people = {};
  for (const k of Object.keys(st.people)) if (NOW - Number(st.people[k].at) > PERSON_KEEP_MS) delete st.people[k];
  const every = (Number(plan.price) > 0 ? paidMin : freeMin) * 60000;
  if (st.last && NOW - st.last < every - 30000) continue;
  st.last = NOW;

  const logBase = { account_id: oid, ig_user_id: '', username: '', ref_id: '', media_id: '', rule_id: '', rule_name: '' };
  const log = ({ rule, ...e }) => out.push({ json: Object.assign({ kind: 'log', status: 'ok' }, logBase, e, {
    rule_id: rule ? String(rule.id) : '', rule_name: rule ? String(rule.name || '') : '',
    text: String(e.text || '').slice(0, 1000), error: e.error ? String(e.error).slice(0, 500) : '' }) });
  // Galat koneksi dicatat maksimal sekali per jam per akun; galat yang sama dan belum pulih sekali per hari
  let bad = false;
  const logErr = (error) => {
    bad = true;
    if (NOW - Number(st.errAt || 0) <= (st.errMsg === error ? 86400000 : 3600000)) return;
    st.errAt = NOW; st.errMsg = error;
    log({ type: 'tt_error', status: 'error', error });
  };
  // Gangguan sesaat (DNS, timeout, server TikTok): dibaca ulang putaran berikut, dicatat hanya bila terus berlanjut
  let shaky = false;
  const readErr = (what, r) => {
    if (!ttTransient(r)) return logErr(what + ': ' + r.error);
    shaky = true;
    st.fails = Number(st.fails || 0) + 1;
    if (st.fails >= QUIET_FAILS) logErr(what + ' beberapa kali berturut-turut. Dicoba lagi otomatis. Detail: ' + r.error);
  };

  // Token 24 jam: diperbarui di sini bila hampir habis (selain refresh harian Scheduler)
  let token = a.access_token;
  if (!a.token_expires_at || new Date(a.token_expires_at).getTime() < NOW + 10 * 60000) {
    const r = await ttRefresh(a.refresh_token);
    if (r.ok && r.data.access_token) {
      const row = ttRow(a, ttTokenFields(r.data));
      token = row.access_token;
      out.push({ json: { kind: 'token', tt: row } });
    } else if (ttTransient(r)) {
      // Akun tidak ditandai rusak; token lama dipakai selama belum benar-benar habis
      if (!a.token_expires_at || new Date(a.token_expires_at).getTime() <= NOW) { readErr('Gagal memperpanjang token TikTok', r); continue; }
    } else {
      out.push({ json: { kind: 'token', tt: ttRow(a, { token_refresh_error: 'Refresh gagal: ' + r.error }) } });
      logErr('Token TikTok tidak bisa diperpanjang: ' + r.error + '. Hubungkan ulang akun TikTok.');
      continue;
    }
  }

  // Video yang dipantau: N terbaru (bila ada rule "semua video") + video yang dipilih rule
  const vr = await ttVideos(oid, token);
  if (!vr.ok) { readErr('Gagal membaca video TikTok', vr); continue; }
  const latest = (vr.data.videos || []).filter(v => v && v.item_id);
  const anyAll = rules.some(r => videoIds(r).includes('*') || !videoIds(r).length);
  const watch = new Map();
  if (anyAll) for (const v of latest.slice(0, MAX_VIDEOS)) watch.set(String(v.item_id), Number(v.comments));
  for (const r of rules) for (const id of videoIds(r)) {
    if (id === '*' || watch.has(id) || watch.size >= MAX_VIDEOS + 10) continue;
    const v = latest.find(x => String(x.item_id) === id);
    watch.set(id, v ? Number(v.comments) : NaN); // di luar 20 video terbaru: jumlah komentar tidak diketahui, selalu dibaca
  }

  for (const id of Object.keys(st.gone)) if (!watch.has(id)) delete st.gone[id];

  if (!groups[gid]) {
    const t = groupUsage(usageRows, igAll.concat(ttAll, fbAll), gid);
    const c = creditBy[gid] || {};
    groups[gid] = { ai: t.ai, granted: Number(c.granted) || 0, used: Number(c.used) || 0, changed: false };
  }
  const g = groups[gid];
  if (!usage[oid]) {
    const row = usageBy[oid] || {};
    usage[oid] = { dm: Number(row.dm) || 0, ai: Number(row.ai) || 0, ai_tokens: Number(row.ai_tokens) || 0, comments: Number(row.comments) || 0, changed: false };
  }
  const u = usage[oid];
  const seenSet = new Set(st.seen);
  // Rule sembunyikan dicek lebih dulu supaya spam tidak terlanjur dibalas; lalu rule video tertentu sebelum "video terbaru"
  const ordered = rules.slice().sort((x, y) => (isTrue(y.hide_comment) ? 1 : 0) - (isTrue(x.hide_comment) ? 1 : 0)
    || Number(allPostsRule(x)) - Number(allPostsRule(y)) || Number(x.id) - Number(y.id));

  for (const [vid, count] of watch) {
    if (Date.now() - NOW > BUDGET_MS) break;
    const known = st.videos[vid];
    if (Number.isFinite(count) && known !== undefined && Number(known) === count) continue;
    const cand = ordered.filter(r => videoMatch(r, vid));
    if (!cand.length) { st.videos[vid] = count; continue; }

    // Video yang sudah terbukti tidak tersedia hanya dicek sesekali
    const gone = st.gone[vid];
    if (gone && gone.n >= GONE_CONFIRM && NOW - Number(gone.at) < GONE_RECHECK_MS) continue;

    let cursor = '';
    let failed = null;
    const fresh = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const cr = await ttComments(oid, token, vid, cursor);
      if (!cr.ok) { failed = cr; break; }
      const list = cr.data.comments || [];
      let older = false;
      for (const c of list) {
        if (secs(c.create_time) < st.since) { older = true; continue; }
        fresh.push(c);
      }
      if (older || !cr.data.has_more || !cr.data.cursor) break;
      cursor = String(cr.data.cursor);
    }
    if (failed && ttVideoGone(failed)) {
      // Hanya video ini yang dilewati; video lain di akun yang sama tetap dibaca. Pemilik diberi tahu sekali per automasi
      const n = Number((gone && gone.n) || 0) + 1;
      st.gone[vid] = { n, at: NOW };
      if (n === GONE_CONFIRM) {
        const named = cand.filter(r => videoIds(r).includes(vid));
        for (const rule of named.length ? named : cand.slice(0, 1)) log({ type: 'tt_video_gone', status: 'skipped', rule, media_id: vid,
          text: 'Video ' + vid + ' tidak bisa dibaca lagi di TikTok, mungkin sudah dihapus. Komentar di video ini dilewati, video lain tetap jalan. Bila tidak dipakai lagi, ganti videonya atau hapus automasinya.' });
      }
      continue;
    }
    if (failed) { readErr('Gagal membaca komentar TikTok', failed); break; } // token/izin/jaringan: akun ini dicoba lagi putaran berikut
    if (gone) delete st.gone[vid];
    let done = true;

    fresh.sort((x, y) => secs(x.create_time) - secs(y.create_time)); // terlama dulu
    for (const c of fresh) {
      const cid = String(c.comment_id || '');
      if (!cid || seenSet.has(cid) || acted.has(oid + ':' + cid)) continue;
      if (c.owner === true || c.parent_comment_id && String(c.parent_comment_id) !== '0' && String(c.parent_comment_id) !== cid) { seenSet.add(cid); st.seen.push(cid); continue; }
      if (String(c.status || '').toUpperCase() === 'HIDDEN') { seenSet.add(cid); st.seen.push(cid); continue; }
      const text = String(c.text || '');
      const username = String(c.username || c.display_name || '');
      const who = { ig_user_id: String(c.user_id || ''), username, ref_id: cid, media_id: vid };

      // Rule "sembunyikan" yang cocok menang; selain itu automasi video ini dulu (keyword, lalu AI-nya),
      // baru automasi "video terbaru" (lib_priority.js)
      const hideRule = cand.find(r => isTrue(r.hide_comment) && kwMatch(r, text));
      const replyRules = cand.filter(r => !isTrue(r.hide_comment));
      const aiReady = !!text.trim() && settings.gemini_enabled !== 'false';
      const aiLeft = g.ai < Number(plan.ai || 0) || creditBalance(g) > 0;
      const picked = hideRule ? { rule: hideRule, aiRule: null } : pickCommentRule(replyRules, text, () => aiReady && aiLeft);
      const rule = picked.rule;
      const aiRule = rule ? null : picked.aiRule || replyRules.find(r => isTrue(r.ai_fallback));
      if (aiRule && aiReady && aiCount >= MAX_AI) { done = false; break; } // batas per putaran: sisanya putaran berikut
      seenSet.add(cid); st.seen.push(cid);
      const retrying = !!st.retry[cid];
      const pkey = vid + ':' + (who.ig_user_id || username);
      const person = (who.ig_user_id || username) && st.people[pkey] || null;
      const answered = (reply) => { if (who.ig_user_id || username) st.people[pkey] = { at: NOW, gist: gist(text), bio: BIO.test(reply) || !!(person && person.bio) }; };
      if (!retrying) { log(Object.assign({ type: 'tt_comment_in', text }, who)); u.comments++; u.changed = true; }
      // Gagal sementara (jaringan / server TikTok): komentar dibuka lagi untuk putaran berikut, tanpa log dobel
      const again = (r) => {
        if (r.ok || !transient(r) || (st.retry[cid] || 0) >= MAX_RETRY) { delete st.retry[cid]; return false; }
        st.retry[cid] = (st.retry[cid] || 0) + 1;
        seenSet.delete(cid); st.seen = st.seen.filter(x => x !== cid); done = false;
        return true;
      };

      if (!hideRule && (rule || aiRule && aiReady) && person && person.gist === gist(text) && NOW - Number(person.at) < SAME_COMMENT_MS) {
        log(Object.assign({ type: rule ? 'tt_reply' : 'tt_ai_reply', status: 'skipped', rule: rule || aiRule,
          text: 'Komentar yang sama dari orang ini baru saja dijawab. Tidak dibalas lagi supaya tidak dianggap spam oleh TikTok.' }, who));
        continue;
      }

      if (rule) {
        if (isTrue(rule.hide_comment)) {
          const r = await ttHide(oid, token, vid, cid, true);
          if (again(r)) continue;
          log(Object.assign({ type: 'tt_hide', status: r.ok ? 'ok' : 'error', rule, text, error: r.error }, who));
          continue;
        }
        const variants = lines(rule.comment_replies);
        if (variants.length) {
          const variant = pickReply(variants, st.recent, !!(person && person.bio));
          const reply = fill(variant, username).slice(0, 150);
          const r = await ttReplyComment(oid, token, vid, cid, reply);
          if (again(r)) continue;
          log(Object.assign({ type: 'tt_reply', status: r.ok ? 'ok' : 'error', rule, text: reply, error: r.error }, who));
          if (r.ok) {
            st.recent.push(variant);
            answered(reply);
            const rid = String((r.data && (r.data.comment_id || r.data.reply_id)) || '');
            if (rid) st.checks.push({ at: NOW, rid, cid, vid, username, rule_id: String(rule.id), rule_name: String(rule.name || '') });
          }
        }
        continue;
      }

      if (!aiRule || !aiReady) continue;
      // Kuota AI paket dulu (dibagi dengan Instagram), lalu kredit top-up
      if (g.ai < Number(plan.ai || 0)) { u.ai++; g.ai++; u.changed = true; }
      else if (creditBalance(g) > 0) { g.used++; g.changed = true; }
      else {
        if (Number(plan.ai || 0) > 0 || g.granted > 0) log(Object.assign({ type: 'quota', status: 'skipped', rule: aiRule,
          text: 'Kuota balasan AI (dan kredit top-up) paket ' + plan.name + ' bulan ini habis (' + plan.ai + '). Upgrade di menu Langganan.' }, who));
        continue;
      }
      aiCount++;
      answered('');
      const persona = (plan.persona && a.ai_persona) || settings.gemini_persona || '';
      const aiContext = withCatalog(aiRule.ai_context, prodBy[gid], payBy[gid], text);
      u.ai_tokens += Math.ceil((persona.length + aiContext.length + text.length + 400) / 4) + 80;
      out.push({ json: { kind: 'ai', account_id: oid, comment_id: cid, video_id: vid, ig_user_id: who.ig_user_id, username,
        comment_text: text.slice(0, 500), rule_id: String(aiRule.id), rule_name: aiRule.name || '', ai_context: aiContext, ai_reply_all: isTrue(aiRule.ai_reply_all), persona } });
    }
    // Jumlah komentar baru dicatat setelah semua komentar baru selesai; bila terpotong, video dibaca ulang putaran berikut
    if (done && Number.isFinite(count)) st.videos[vid] = count;
    else delete st.videos[vid];
  }

  // Cek ulang balasan: bila TikTok melaporkannya tidak publik / tidak ada, pemilik diberi tahu di Aktivitas.
  // API dibaca sebagai pemilik akun, jadi balasan yang disaring diam-diam bisa saja tetap terbaca normal di sini.
  const due = st.checks.filter(k => NOW - Number(k.at) >= CHECK_AFTER_MS).slice(0, CHECK_MAX);
  for (const k of due) {
    if (Date.now() - NOW > BUDGET_MS) break;
    const r = await ttReplies(oid, token, k.vid, k.cid);
    if (!r.ok && ttTransient(r) && (k.n || 0) < MAX_RETRY) { k.n = (k.n || 0) + 1; continue; }
    st.checks = st.checks.filter(x => x !== k);
    if (!r.ok || r.data.has_more) continue; // tidak bisa dipastikan: jangan menuduh
    const mine = (r.data.comments || []).find(c => String(c.comment_id) === k.rid);
    const status = mine ? String(mine.status || '').toUpperCase() : '';
    if (mine && (!status || status === 'PUBLIC')) continue;
    log({ type: 'tt_reply_hidden', status: 'skipped', rule: { id: k.rule_id, name: k.rule_name }, username: k.username, ref_id: k.rid, media_id: k.vid,
      text: 'Balasan sudah dikirim, tetapi tidak tampil di TikTok. Kemungkinan disaring TikTok atau sudah dihapus.' });
  }
  if (st.checks.length > 50) st.checks = st.checks.slice(-50);
  if (st.recent.length > 40) st.recent = st.recent.slice(-40);
  const pk = Object.keys(st.people);
  if (pk.length > 300) for (const k of pk.sort((x, y) => st.people[x].at - st.people[y].at).slice(0, pk.length - 300)) delete st.people[k];
  if (!shaky) st.fails = 0;
  if (!bad && !shaky) st.errMsg = '';
  if (st.seen.length > SEEN_KEEP) st.seen = st.seen.slice(-SEEN_KEEP);
  const rk = Object.keys(st.retry);
  if (rk.length > 200) for (const k of rk.slice(0, rk.length - 200)) delete st.retry[k];
  const vids = Object.keys(st.videos);
  if (vids.length > 60) for (const k of vids.slice(0, vids.length - 60)) delete st.videos[k];
}

for (const [id, x] of Object.entries(usage)) {
  if (x.changed) out.push({ json: { kind: 'usage', account_id: id, month, dm: x.dm, ai: x.ai, ai_tokens: x.ai_tokens, comments: x.comments } });
}
for (const [id, x] of Object.entries(groups)) {
  if (x.changed) out.push({ json: { kind: 'credits', account_id: id, used: x.used } });
}
return out;
