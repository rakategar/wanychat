// ---- lib_wa.js (disisipkan build.py lewat //#include) ----
// WhatsApp Business Platform (Cloud API resmi Meta) lewat app Meta yang sama dengan Facebook. Butuh objek `settings`.
// Satu baris wany_wa_accounts = satu nomor WhatsApp Business (phone_number_id) milik grup langganan (owner_id).
// Token: System User access token permanen dari Meta Business Suite (izin whatsapp_business_messaging + _management).
const waVersion = () => settings.wa_graph_version || settings.fb_graph_version || settings.graph_version || 'v23.0';
const WAG = () => 'https://graph.facebook.com/' + waVersion();
// Webhook WhatsApp ditandatangani App Secret app Meta (sama dengan Page Facebook)
const waSecrets = () => [settings.fb_app_secret, settings.app_secret].filter(Boolean);
const waReady = () => waSecrets().length > 0;
const WA_ROW = ['phone_number_id', 'waba_id', 'display_phone', 'verified_name', 'access_token', 'token_error', 'owner_id', 'connected_at',
  'ai_enabled', 'ai_persona', 'quality'];
function waRow(a, fields) {
  const r = {};
  for (const k of WA_ROW) r[k] = a && a[k] !== undefined && a[k] !== null ? a[k] : '';
  r.ai_enabled = r.ai_enabled !== false && r.ai_enabled !== 'false';
  r.connected_at = r.connected_at || null;
  return Object.assign(r, fields || {});
}
// Data nomor yang boleh dikirim ke browser (tanpa token)
const waPublic = (a) => ({ phone_number_id: String(a.phone_number_id), waba_id: String(a.waba_id || ''), display_phone: a.display_phone || '',
  verified_name: a.verified_name || '', token_error: a.token_error || '', connected_at: a.connected_at || '', quality: a.quality || '',
  ai_enabled: a.ai_enabled !== false && a.ai_enabled !== 'false', ai_persona: a.ai_persona || '' });
async function waCall(helpers, method, path, token, opts) {
  opts = opts || {};
  try {
    const res = await helpers.httpRequest({
      method, url: path.startsWith('http') ? path : WAG() + path, qs: opts.qs || {},
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: opts.body, json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: opts.timeout || 20000,
    });
    let b = res.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = { raw: b }; } }
    b = b || {};
    if (res.statusCode >= 400 || b.error) return { ok: false, error: (b.error && (b.error.error_user_msg || b.error.message)) || ('HTTP ' + res.statusCode), code: b.error && b.error.code, body: b };
    return { ok: true, body: b };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
// 190 = token tidak valid / dicabut
const waTokenDead = (r) => !!r && !r.ok && (Number(r.code) === 190 || /access token|session has been invalidated/i.test(String(r.error || '')));
// Nomor WA aktif bila urutannya (terlama dulu) masih dalam batas akun paket (batas per platform, seperti Page Facebook)
function waActiveInGroup(w, list, plan) {
  const gid = String(w.owner_id || '');
  const rows = list.filter(a => a && a.phone_number_id && a.access_token && String(a.owner_id) === gid).sort((a, b) =>
    String(a.connected_at || a.createdAt || '').localeCompare(String(b.connected_at || b.createdAt || '')) || Number(a.id) - Number(b.id));
  const i = rows.findIndex(a => String(a.phone_number_id) === String(w.phone_number_id));
  return i >= 0 && i < Math.max(1, Number(plan.accounts) || 1);
}
// Pemakaian kuota WhatsApp dicatat di baris wany_usage "<group_id>:wa" (ikut dihitung groupUsage di semua workflow)
const waUsageKey = (gid) => String(gid) + ':wa';
// ---- akhir lib_wa.js ----
