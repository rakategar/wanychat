// ---- lib_fb.js (disisipkan build.py lewat //#include) ----
// Facebook Page + Messenger lewat Graph API (app Meta yang sama dengan Instagram). Butuh objek `settings`.
// Page token yang diturunkan dari long-lived user token tidak kedaluwarsa (kecuali izin dicabut / password diganti).
const FB_SCOPES = 'pages_show_list,pages_manage_metadata,pages_read_engagement,pages_read_user_content,pages_manage_engagement,pages_messaging,business_management';
// Izin membuat post di Page; hanya diminta lewat tombol "Izinkan posting" (login biasa) atau lewat konfigurasi Login for Business
const FB_PUBLISH_SCOPE = 'pages_manage_posts';
// Webhook Page: komentar (feed) + pesan & tombol Messenger + link m.me (referral) + pesan keluar Page (echo, untuk jeda saat admin membalas)
const FB_SUB_FIELDS = 'feed,messages,messaging_postbacks,messaging_referrals,message_echoes';
const fbVersion = () => settings.fb_graph_version || settings.graph_version || 'v23.0';
const FBG = () => 'https://graph.facebook.com/' + fbVersion();
const fbSecret = () => settings.fb_app_secret || settings.app_secret || '';
const fbReady = () => !!(settings.fb_app_id && fbSecret());
const fbRedirect = () => String(settings.public_url || '').replace(/\/$/, '') + '/webhook/wany-fb-cb';
// Baris lengkap wany_fb_pages (upsert menimpa semua kolom)
const FB_ROW = ['page_id', 'name', 'avatar', 'category', 'access_token', 'token_error', 'owner_id', 'connected_at', 'ai_enabled', 'ai_persona', 'scope', 'messenger'];
function fbRow(a, fields) {
  const r = {};
  for (const k of FB_ROW) r[k] = a && a[k] !== undefined && a[k] !== null ? a[k] : '';
  r.ai_enabled = r.ai_enabled !== false && r.ai_enabled !== 'false';
  r.connected_at = r.connected_at || null;
  return Object.assign(r, fields || {});
}
// Data Page yang boleh dikirim ke browser (tanpa token)
const fbPublic = (a) => ({ page_id: String(a.page_id), name: a.name || '', avatar: a.avatar || '', category: a.category || '',
  token_error: a.token_error || '', connected_at: a.connected_at || '', ai_enabled: a.ai_enabled !== false && a.ai_enabled !== 'false',
  ai_persona: a.ai_persona || '', messenger: fbCfg(a) });
// Profil Messenger tersimpan (JSON di kolom messenger)
function fbCfg(a) { try { const c = JSON.parse((a && a.messenger) || '{}'); return c && typeof c === 'object' ? c : {}; } catch (e) { return {}; } }
// Panggilan Graph API dengan token Page; galat dikembalikan sebagai { ok: false, error, code }
async function fbCall(helpers, method, path, token, opts) {
  opts = opts || {};
  try {
    const res = await helpers.httpRequest({
      method, url: path.startsWith('http') ? path : FBG() + path, qs: Object.assign({}, opts.qs || {}, token ? { access_token: token } : {}),
      body: opts.body, json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: opts.timeout || 20000,
    });
    let b = res.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = { raw: b }; } }
    b = b || {};
    if (res.statusCode >= 400 || b.error) return { ok: false, error: (b.error && b.error.message) || ('HTTP ' + res.statusCode), code: b.error && b.error.code, body: b };
    return { ok: true, body: b };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
// Kode 190 = token tidak valid / izin dicabut -> user perlu menghubungkan ulang
const fbTokenDead = (r) => !!r && !r.ok && (Number(r.code) === 190 || /access token|session has been invalidated/i.test(String(r.error || '')));
// ---- akhir lib_fb.js ----
