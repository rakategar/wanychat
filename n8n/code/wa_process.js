// Proses webhook WhatsApp Business Platform (Cloud API resmi, object "whatsapp_business_account").
// Per pesan masuk: tandai dibaca -> tombol RULE: (balas konten) -> keyword automasi DM (balas teks / tombol) -> balasan AI
// (konteks automasi AI + katalog + riwayat chat; node DeepSeek di hilir). Rule WhatsApp = wany_rules channel "dm",
// account_id = phone_number_id. Kontak (jendela layanan 24 jam) di wany_contacts: account_id = phone_number_id, ig_user_id = wa_id (atau BSUID).
//#include lib_plans.js
//#include lib_catalog.js
//#include lib_loop.js
const crypto = require('crypto');
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_wa.js
//#include lib_s3.js
//#include lib_orders.js

const rawIn = $('Ambil Body Mentah').first().json;
const given = String(rawIn.signature || '');
const sigMatch = (secret) => {
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(Buffer.from(rawIn.raw, 'utf8')).digest('hex');
  return given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
};
const waList = $('Baca WhatsApp').all().map(i => i.json).filter(a => a && a.phone_number_id);
const waBy = {};
for (const a of waList) if (a.access_token && a.owner_id && a.owner_id !== 'unlinked') waBy[String(a.phone_number_id)] = a;
// Body dibaca dulu hanya untuk tahu nomor mana yang disebut; isinya baru dipercaya setelah tanda tangan cocok.
let body = {};
try { body = JSON.parse(rawIn.raw || '{}') || {}; } catch (e) { body = {}; }
const named = new Set();
for (const en of body.entry || []) for (const ch of en.changes || []) {
  const id = ch && ch.value && ch.value.metadata && ch.value.metadata.phone_number_id;
  if (id) named.add(String(id));
}
// trustAll: ditandatangani app Wanychat. Selain itu hanya nomor yang App Secret-nya cocok dengan tanda tangan yang diproses.
let trustAll = !!rawIn.raw && waSecrets().some(sigMatch);
const trusted = new Set();
if (!trustAll && rawIn.raw) {
  for (const id of named) { const sec = waOwnSecret(waBy[id]); if (sec && sigMatch(sec)) trusted.add(id); }
}
const sigOk = trustAll || trusted.size > 0;
if (!sigOk) {
  const sdSig = $getWorkflowStaticData('global');
  if (Date.now() - Number(sdSig.badSigAt || 0) < 600000) return [];
  sdSig.badSigAt = Date.now();
  // Dicatat di nomor yang disebut (bila terhubung) supaya penjual yang memakai app sendiri melihat App Secret-nya salah
  const one = [...named].filter(id => waBy[id]);
  return [{ json: { kind: 'log', account_id: one.length === 1 ? one[0] : '', type: 'security', status: 'error', rule_id: '', rule_name: '', ig_user_id: '', username: '',
    ref_id: '', media_id: '', text: '', error: waReady() ? 'Webhook WhatsApp ditolak: tanda tangan X-Hub-Signature-256 tidak cocok (cek App Secret app Meta yang mengirim webhook)' : 'Webhook WhatsApp ditolak: fb_app_secret belum disetel' } }];
}
if (body.object !== 'whatsapp_business_account' || settings.engine_enabled === 'false') return [];

const plans = loadPlans(settings);
const month = monthKey();
const billingBy = latestBy($('Baca Billing').all().map(i => i.json), 'account_id');
const usageRows = $('Baca Usage').all().map(i => i.json).filter(u => u && u.month === month);
const usageBy = latestBy(usageRows, 'account_id');
const creditBy = latestBy($('Baca Kredit').all().map(i => i.json), 'account_id');
// Akun sosial lain grup: kuota DM/AI dibagi bersama
const others = $('Baca Akun IG').all().map(i => i.json).filter(a => a && a.ig_user_id)
  .concat($('Baca Akun TikTok').all().map(i => i.json).filter(a => a && a.open_id), $('Baca Halaman FB').all().map(i => i.json).filter(a => a && a.page_id));
const everyRule = $('Baca Rules').all().map(i => i.json).filter(r => r && r.id && r.channel === 'dm' && isTrue(r.active));
const prodBy = {};
for (const it of $('Baca Produk').all()) if (it.json && it.json.id && it.json.owner_id) (prodBy[String(it.json.owner_id)] = prodBy[String(it.json.owner_id)] || []).push(it.json);
const payBy = {};
for (const it of $('Baca Metode Bayar').all()) if (it.json && it.json.id && it.json.owner_id) (payBy[String(it.json.owner_id)] = payBy[String(it.json.owner_id)] || []).push(it.json);
const hist = {};
const loopHist = {}; // semua jenis log, untuk mengenali lawan bicara yang bot (lib_loop.js)
const ownPhones = new Set(waList.filter(a => a.access_token).map(a => String(a.display_phone || '').replace(/\D/g, '')).filter(Boolean));
for (const it of $('Baca Riwayat WA').all()) {
  const e = it.json || {};
  if (e.ig_user_id) (loopHist[e.account_id + ':' + e.ig_user_id] = loopHist[e.account_id + ':' + e.ig_user_id] || []).push(e);
  if (e.ig_user_id && ['dm_in', 'dm_out'].includes(e.type) && e.status !== 'error' && e.text) (hist[e.account_id + ':' + e.ig_user_id] = hist[e.account_id + ':' + e.ig_user_id] || []).push(e);
}
const mediaBase = String(settings.media_public_base || '').replace(/\/$/, '');
// Pesanan terbuka (menunggu bayar / verifikasi): stok tersedia untuk AI + pencocokan bukti bayar
const openOrders = $('Baca Pesanan Terbuka').all().map(i => i.json).filter(o => o && o.order_id && o.owner_id);

const sd = $getWorkflowStaticData('global');
if (!Array.isArray(sd.seen)) sd.seen = [];
const seen = (id) => {
  if (sd.seen.includes(id)) return true;
  sd.seen.push(id);
  if (sd.seen.length > 2000) sd.seen = sd.seen.slice(-1500);
  return false;
};

const out = [];
const groups = {};
const usage = {};
let accId = '';
const log = (e) => out.push({ json: {
  kind: 'log', account_id: accId, type: e.type, status: e.status || 'ok', rule_id: e.rule ? String(e.rule.id || '') : '', rule_name: e.rule ? String(e.rule.name || '') : '',
  ig_user_id: e.uid || '', username: e.username || '', ref_id: e.ref || '', media_id: e.media || '', text: String(e.text || '').slice(0, 1000),
  error: e.error ? String(e.error).slice(0, 500) : '',
} });

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();
const words = (s) => String(s || '').split(/[,\n]/).map(norm).filter(Boolean);
const fill = (tpl, name) => String(tpl || '').replace(/\{username\}|\{nama\}/gi, name || 'kak');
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
function kwMatch(r, text) {
  const mode = r.match_mode || 'contains';
  if (mode === 'any') return true;
  const t = norm(text);
  const kws = words(r.keywords);
  if (!kws.length) return false;
  if (mode === 'exact') return kws.some(k => t === k);
  return kws.some(k => kwHit(t, k));
}

for (const entry of body.entry || []) {
  for (const ch of entry.changes || []) {
    if (ch.field !== 'messages') continue;
    const v = ch.value || {};
    const pnid = String((v.metadata && v.metadata.phone_number_id) || '');
    const account = waBy[pnid];
    if (!account) continue; // nomor belum / tidak lagi terhubung ke panel
    if (!trustAll && !trusted.has(pnid)) continue; // ditandatangani app lain: bukan untuk nomor ini
    accId = pnid;
    const token = account.access_token;
    const gid = String(account.owner_id);
    const bill = billingBy[gid];
    if (bill && isTrue(bill.suspended)) continue;
    const plan = effectivePlan(bill, plans, loadTrial(settings));
    const active = waActiveInGroup(account, waList, plan);
    if (!groups[gid]) {
      const t = groupUsage(usageRows, others, gid);
      const c = creditBy[gid] || {};
      groups[gid] = { dm: t.dm, ai: t.ai, granted: Number(c.granted) || 0, used: Number(c.used) || 0, changed: false };
    }
    const g = groups[gid];
    const uKey = waUsageKey(gid);
    if (!usage[uKey]) {
      const row = usageBy[uKey] || {};
      usage[uKey] = { dm: Number(row.dm) || 0, ai: Number(row.ai) || 0, ai_tokens: Number(row.ai_tokens) || 0, comments: Number(row.comments) || 0, changed: false };
    }
    const u = usage[uKey];
    const wm = (text) => withWatermark(text, plan, settings);
    const secret = waOwnSecret(account);
    const send = (message) => waCall(helpers, 'POST', '/' + pnid + '/messages', token,
      { secret, body: Object.assign({ messaging_product: 'whatsapp' }, message.status ? {} : { recipient_type: 'individual' }, message) });
    const rules = everyRule.filter(r => String(r.account_id) === pnid);
    const names = {};
    for (const c of v.contacts || []) for (const id of [c && c.wa_id, c && c.user_id]) if (id) names[String(id)] = (c.profile && c.profile.name) || '';

    // Status kirim gagal (mis. di luar jendela 24 jam, nomor tidak terdaftar WA) dicatat supaya terlihat di Aktivitas
    for (const st of v.statuses || []) {
      if (st.status !== 'failed' || !st.id || seen('s:' + st.id)) continue;
      const er = (st.errors || [])[0] || {};
      log({ type: 'wa_status', status: 'error', uid: String(st.recipient_id || st.recipient_user_id || ''), ref: st.id, error: (er.code ? er.code + ' ' : '') + (er.title || er.message || 'gagal terkirim') });
    }

    for (const m of v.messages || []) {
      // Pelanggan dengan username WhatsApp bisa datang tanpa nomor telepon: dikenali lewat BSUID (from_user_id)
      const uid = String(m.from || m.from_user_id || '');
      const mid = String(m.id || '');
      if (!uid || !mid || seen('w:' + mid)) continue;
      const username = names[uid] || '';
      let text = '';
      let payload = '';
      if (m.type === 'text') text = (m.text && m.text.body) || '';
      else if (m.type === 'interactive') {
        const r = (m.interactive && (m.interactive.button_reply || m.interactive.list_reply)) || {};
        payload = String(r.id || ''); text = r.title || '';
      } else if (m.type === 'button') { payload = String((m.button && m.button.payload) || ''); text = (m.button && m.button.text) || ''; }
      else if (m.type === 'image') text = '[gambar]' + (m.image && m.image.caption ? ' ' + m.image.caption : '');
      else text = '[' + (m.type || 'pesan') + ']';

      // Pesan masuk = jendela layanan 24 jam terbuka
      out.push({ json: { kind: 'contact', account_id: pnid, ig_user_id: uid, username, last_user_msg_at: new Date().toISOString() } });
      const tapRule = payload.startsWith('RULE:') ? rules.find(r => String(r.id) === payload.slice(5)) || null : null;
      log({ type: tapRule || payload ? 'button_tap' : 'dm_in', rule: tapRule, uid, username, ref: mid, media: m.type === 'image' && m.image ? String(m.image.id || '') : '', text });
      if (!active) continue; // melebihi jumlah akun paket: pesan dicatat, tidak dibalas
      // Centang biru (dibaca); gagal tidak menghentikan balasan
      await send({ status: 'read', message_id: mid });
      // Gambar dari pelanggan yang punya pesanan terbuka = bukti bayar: diunduh lewat Media API, disimpan privat
      const po = m.type === 'image' && m.image && m.image.id ? proofOrder(openOrders, gid, pnid, uid) : null;
      if (po) {
        let buf = null;
        let err = '';
        const meta = await waCall(helpers, 'GET', '/' + String(m.image.id).replace(/[^\w.-]/g, ''), token, { secret });
        if (!meta.ok || !/^https:\/\//.test(String((meta.body || {}).url || ''))) err = meta.error || 'URL media kosong';
        else if (Number(meta.body.file_size) > ORDER_PROOF_MAX) err = 'gambar lebih dari 5 MB';
        else {
          try {
            const res = await helpers.httpRequest({ method: 'GET', url: meta.body.url, headers: { Authorization: 'Bearer ' + token }, encoding: 'arraybuffer',
              returnFullResponse: true, ignoreHttpStatusErrors: true, timeout: 30000 });
            if (res.statusCode < 300 && res.body) buf = Buffer.from(res.body); else err = 'HTTP ' + res.statusCode;
          } catch (e) { err = e.message; }
        }
        const st = buf ? proofFile(buf, po) : { ok: false, error: /5 MB/.test(err) ? err : 'unduh gambar gagal: ' + err };
        if (st.ok) {
          const row = withProof(po, st);
          Object.assign(po, row);
          // Diunggah node "Unggah Bukti"; pesanan baru diperbarui setelah filenya benar-benar tersimpan (wa_proof.js)
          out.push({ json: { kind: 'proof', account_id: pnid, ig_user_id: uid, username, order: row, put_url: st.put_url }, binary: st.binary });
        } else {
          const retry = proofRetry(st.error);
          if (retry) await send({ ...waTo(uid), type: 'text', text: { body: retry, preview_url: false } });
          log({ type: 'order_proof', status: 'error', uid, username, ref: po.order_id, text: 'Bukti bayar pesanan #' + po.order_id, error: st.error });
        }
        continue;
      }
      if (m.type !== 'text' && m.type !== 'interactive' && m.type !== 'button') continue; // gambar/suara/dll: dibiarkan untuk admin

      let rule = null;
      let reply = '';
      let button = null;
      if (tapRule) { rule = tapRule; reply = tapRule.dm_content || ''; }
      else if (!payload) {
        rule = rules.find(r => r.dm_message && kwMatch(r, text)) || null;
        if (rule) { reply = rule.dm_message; if (rule.dm_button_title && rule.dm_content) button = { id: 'RULE:' + rule.id, title: String(rule.dm_button_title).slice(0, 20) }; }
      }
      if (reply) {
        const msg = wm(fill(reply, username)).slice(0, button ? 1024 : 4096);
        const loop = payload ? '' : loopStop(loopHist[pnid + ':' + uid], { text, body: msg, known: ownPhones.has(uid) });
        if (loop) { log({ type: 'paused', status: 'skipped', rule, uid, username, ref: mid, text: loop }); continue; }
        if (!(g.dm < Number(plan.dm || 0))) {
          log({ type: 'quota', status: 'skipped', rule, uid, username, ref: mid, text: 'Kuota DM paket ' + plan.name + ' bulan ini habis (' + plan.dm + '). Upgrade di menu Langganan.' });
          continue;
        }
        const r = await send(button
          ? { ...waTo(uid), type: 'interactive', interactive: { type: 'button', body: { text: msg }, action: { buttons: [{ type: 'reply', reply: button }] } } }
          : { ...waTo(uid), type: 'text', text: { body: msg, preview_url: true } });
        if (r.ok) { u.dm++; g.dm++; u.changed = true; }
        log({ type: 'dm_out', status: r.ok ? 'ok' : 'error', rule, uid, username, ref: mid, text: msg, error: r.ok ? '' : r.error });
        continue;
      }
      if (payload || !text.trim()) continue;

      // Tidak cocok automasi: balasan AI dari konteks automasi AI + katalog + riwayat chat
      const aiRule = rules.find(r => isTrue(r.ai_fallback));
      if (!aiRule || account.ai_enabled === false || account.ai_enabled === 'false' || settings.gemini_enabled === 'false') continue;
      const loop = loopStop(loopHist[pnid + ':' + uid], { text, known: ownPhones.has(uid) });
      if (loop) { log({ type: 'paused', status: 'skipped', rule: aiRule, uid, username, ref: mid, text: loop }); continue; }
      if (g.ai < Number(plan.ai || 0)) { u.ai++; g.ai++; }
      else if (creditBalance(g) > 0) { g.used++; g.changed = true; }
      else {
        if (Number(plan.ai || 0) > 0 || g.granted > 0) log({ type: 'quota', status: 'skipped', rule: aiRule, uid, username, ref: mid,
          text: 'Kuota balasan AI (dan kredit top-up) paket ' + plan.name + ' bulan ini habis (' + plan.ai + '). Upgrade di menu Langganan.' });
        continue;
      }
      const persona = (plan.persona && account.ai_persona) || settings.gemini_persona || '';
      const h = (hist[pnid + ':' + uid] || []).sort((a, b) => Number(a.id) - Number(b.id)).slice(-10);
      // Pencatatan pesanan: kode produk + stok tersedia di konteks; produk dicocokkan juga dari chat terakhir pelanggan ("jadi 2 ya")
      const ordersOn = isTrue(aiRule.ai_orders);
      const q = ordersOn ? h.filter(e => e.type === 'dm_in').slice(-3).map(e => e.text).concat(text).join(' ') : text;
      const aiContext = withCatalog(aiRule.ai_context, withAvailable(prodBy[gid], openOrders, gid), payBy[gid], q, { codes: ordersOn }) +
        (ordersOn ? ('\n\n' + openOrdersText(openOrders, pnid, uid)).trimEnd() : '');
      u.ai_tokens += Math.ceil((persona.length + aiContext.length + h.reduce((n, e) => n + String(e.text).length, 0) + text.length + 500) / 4) + 150;
      u.changed = true;
      // Pelanggan menanyakan cara bayar: gambar QRIS aktif ikut dikirim setelah jawaban AI
      const qris = payIntent(text) && mediaBase ? (payBy[gid] || []).filter(x => x.kind === 'qris' && x.image_key && x.active !== false && x.active !== 'false')
        .slice(0, 2).map(x => ({ url: mediaBase + '/' + x.image_key, caption: x.label || 'QRIS' })) : [];
      out.push({ json: {
        kind: 'ai', platform: 'whatsapp', account_id: pnid, ig_user_id: uid, username, mid, text: text.slice(0, 1000),
        rule_id: String(aiRule.id), rule_name: aiRule.name || '', ai_context: aiContext, persona,
        history_text: h.map(e => (e.type === 'dm_in' ? 'Pelanggan: ' : 'Admin: ') + String(e.text).replace(/\s+/g, ' ').slice(0, 300)).join('\n'),
        watermark: plan.watermark ? watermarkText(settings) : '', qris: JSON.stringify(qris),
        owner_id: gid, orders_on: ordersOn, order_rules: ordersOn ? ORDER_RULES : '',
      } });
    }
  }
}

for (const [id, x] of Object.entries(usage)) {
  if (x.changed) out.push({ json: { kind: 'usage', account_id: id, month, dm: x.dm, ai: x.ai, ai_tokens: x.ai_tokens, comments: x.comments } });
}
for (const [id, x] of Object.entries(groups)) {
  if (x.changed) out.push({ json: { kind: 'credits', account_id: id, used: x.used } });
}
return out;
