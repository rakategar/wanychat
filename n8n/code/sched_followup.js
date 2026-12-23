// Kirim follow-up yang sudah jatuh tempo (Instagram & Messenger Page Facebook). Keduanya hanya mengizinkan pesan biasa
// jika user mengirim pesan / menekan tombol dalam 24 jam terakhir.
//#include lib_plans.js
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_chat.js
//#include lib_loop.js
const chat = chatBook();
const contacts = {};
for (const it of $('Baca Kontak').all()) if (it.json.ig_user_id) contacts[it.json.account_id + ':' + it.json.ig_user_id] = it.json;
const accounts = {};
for (const it of $('Baca Akun').all()) if (it.json.ig_user_id) accounts[String(it.json.ig_user_id)] = it.json;
// Page Facebook: account_id follow-up = page_id
const pages = {};
for (const it of $('Baca Halaman FB').all()) if (it.json && it.json.page_id) pages[String(it.json.page_id)] = it.json;
const pageList = Object.values(pages);
const G = 'https://graph.instagram.com/' + (settings.graph_version || 'v23.0');
const GF = 'https://graph.facebook.com/' + (settings.fb_graph_version || settings.graph_version || 'v23.0');
const plans = loadPlans(settings);
const month = monthKey();
const billingBy = latestBy($('Baca Billing').all().map(i => i.json), 'account_id');
const usageRows = $('Baca Usage').all().map(i => i.json).filter(u => u.month === month);
const usageBy = latestBy(usageRows, 'account_id');
const accountList = Object.values(accounts);
const socialList = accountList.concat(pageList); // TikTok tidak mengirim DM, jadi tidak memengaruhi kuota DM
const usage = {};
const groups = {}; // kuota DM dibagi bersama per langganan
const groupOfId = (id) => { if (!groups[id]) groups[id] = groupUsage(usageRows, socialList, id); return groups[id]; };
const useOf = (id) => {
  if (!usage[id]) {
    const r = usageBy[id] || {};
    usage[id] = { dm: Number(r.dm) || 0, ai: Number(r.ai) || 0, ai_tokens: Number(r.ai_tokens) || 0, comments: Number(r.comments) || 0, changed: false };
  }
  return usage[id];
};
const now = Date.now();
const DAY = 24 * 3600 * 1000;
const out = [];

// Satu kontak bisa memicu automasi yang sama berkali-kali: hanya jadwal terbarunya yang dikirim, bukan satu follow-up per pesan
const pending = $('Baca Follow Up Pending').all().map(i => i.json).filter(f => f && f.id && f.status === 'pending');
const dueMs = (f) => new Date(f.due_at).getTime() || 0;
const fuKey = (f) => [f.account_id, f.ig_user_id, f.rule_id].join(':');
const newest = {};
for (const f of pending) {
  const n = newest[fuKey(f)];
  if (!n || dueMs(f) > dueMs(n) || (dueMs(f) === dueMs(n) && Number(f.id) > Number(n.id))) newest[fuKey(f)] = f;
}

// Kontak yang dikenali sebagai bot dalam 24 jam terakhir tidak dikirimi follow-up: pesan itu akan memancingnya membalas lagi
const bots = new Set($('Baca Jeda Bot').all().map(i => i.json)
  .filter(e => e && String(e.text || '').startsWith(LOOP_MARK) && now - new Date(e.createdAt).getTime() < DAY).map(e => e.account_id + ':' + e.ig_user_id));

for (const f of pending) {
  if (bots.has(f.account_id + ':' + f.ig_user_id)) {
    out.push({ json: { kind: 'update', id: f.id, status: 'expired', sent_at: null, error: 'lawan bicara sepertinya bot' } });
    continue;
  }
  if (newest[fuKey(f)] !== f) {
    out.push({ json: { kind: 'update', id: f.id, status: 'expired', sent_at: null, error: 'digabung dengan follow-up yang lebih baru' } });
    continue;
  }
  const due = new Date(f.due_at).getTime();
  if (!(due <= now)) continue;

  const c = contacts[f.account_id + ':' + f.ig_user_id];
  const page = pages[String(f.account_id)];
  const acc = page || accounts[String(f.account_id)];
  const lastMsg = c && c.last_user_msg_at ? new Date(c.last_user_msg_at).getTime() : 0;
  const windowOpen = lastMsg && now - lastMsg < DAY - 5 * 60000;

  if (!acc || !acc.access_token) {
    out.push({ json: { kind: 'update', id: f.id, status: 'error', sent_at: null, error: 'akun tidak terhubung' } });
    continue;
  }
  if (settings.engine_enabled === 'false') continue;
  const gid = groupOf(acc);
  const bill = billingBy[gid];
  const plan = effectivePlan(bill, plans, loadTrial(settings));
  const u = useOf(String(f.account_id));
  const gu = groupOfId(gid);
  const inactive = page ? !fbActiveInGroup(page, pageList, plan) : !activeInGroup(acc, accountList, plan);
  if ((bill && isTrue(bill.suspended)) || inactive || !plan.followup || gu.dm >= Number(plan.dm || 0)) {
    out.push({ json: { kind: 'update', id: f.id, status: 'expired', sent_at: null, error: bill && isTrue(bill.suspended) ? 'akun dinonaktifkan'
      : inactive ? 'akun melebihi jumlah akun paket ' + plan.name : !plan.followup ? 'follow-up tidak termasuk paket ' + plan.name : 'kuota DM bulan ini habis' } });
    continue;
  }
  const text = withWatermark(f.message, plan, settings);
  // Admin sedang membalas manual: tahan follow-up sampai jeda habis (lalu tetap dibatasi jendela 24 jam)
  const pausedUntil = c && c.paused_until ? new Date(c.paused_until).getTime() : 0;
  if (pausedUntil > now) {
    if (now - due > DAY) out.push({ json: { kind: 'update', id: f.id, status: 'expired', sent_at: null, error: 'automasi dijeda karena admin membalas manual' } });
    continue;
  }
  if (!windowOpen) {
    // Tunggu user berinteraksi; kalau 24 jam lewat jatuh tempo, anggap kedaluwarsa
    if (now - due > DAY) {
      out.push({ json: { kind: 'update', id: f.id, status: 'expired', sent_at: null, error: 'user tidak membuka percakapan (jendela 24 jam tertutup)' } });
    }
    continue;
  }

  let ok = false;
  let error = '';
  let mid = '';
  try {
    const res = await helpers.httpRequest({
      method: 'POST', url: page ? GF + '/' + page.page_id + '/messages' : G + '/' + acc.ig_user_id + '/messages',
      qs: { access_token: acc.access_token },
      body: page ? { recipient: { id: f.ig_user_id }, message: { text }, messaging_type: 'RESPONSE' } : { recipient: { id: f.ig_user_id }, message: { text } },
      json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 20000,
    });
    const b = res.body || {};
    ok = res.statusCode < 400 && !b.error;
    mid = b.message_id || '';
    if (!ok) error = (b.error && b.error.message) || ('HTTP ' + res.statusCode);
  } catch (err) {
    error = err.message;
  }
  if (ok) { u.dm++; gu.dm++; u.changed = true; }
  chat.add({ gid, channel: page ? 'facebook' : 'instagram', acc: f.account_id, contact: f.ig_user_id, dir: 'out', source: 'bot', mid, text,
    status: ok ? 'ok' : 'error', error, rule: 'Follow-up' });
  out.push({ json: { kind: 'update', id: f.id, status: ok ? 'sent' : 'error', sent_at: ok ? new Date().toISOString() : null, error } });
  out.push({ json: {
    kind: 'log', account_id: String(f.account_id || ''), type: 'followup', status: ok ? 'ok' : 'error', rule_id: String(f.rule_id || ''), rule_name: '',
    ig_user_id: f.ig_user_id, username: f.username || '', ref_id: String(f.id), media_id: '', text, error,
  } });
}
for (const [id, x] of Object.entries(usage)) {
  if (x.changed) out.push({ json: { kind: 'usage', account_id: id, month, dm: x.dm, ai: x.ai, ai_tokens: x.ai_tokens, comments: x.comments } });
}
out.push(...chat.items());
return out;
