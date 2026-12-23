// ---- lib_wa.js (disisipkan build.py lewat //#include) ----
// WhatsApp Business Platform (Cloud API resmi Meta) lewat app Meta yang sama dengan Facebook. Butuh objek `settings`.
// Satu baris wany_wa_accounts = satu nomor WhatsApp Business (phone_number_id) milik grup langganan (owner_id).
// Token: System User access token permanen dari Meta Business Suite (izin whatsapp_business_messaging + _management).
const waVersion = () => settings.wa_graph_version || settings.fb_graph_version || settings.graph_version || 'v23.0';
const WAG = () => 'https://graph.facebook.com/' + waVersion();
// Webhook WhatsApp ditandatangani App Secret app Meta. Dua mode nomor:
//  - app Wanychat (fb_app_id): token System User dari bisnis pemilik app Wanychat, webhook ditandatangani fb_app_secret
//  - app Meta milik penjual: penjual menyimpan App Secret app-nya (wany_wa_accounts.app_secret) dan mengarahkan webhook
//    app-nya ke /webhook/wany-wa; tanda tangan dengan secret itu hanya dipercaya untuk nomor yang menyimpan secret tsb.
const waSecrets = () => [settings.fb_app_secret, settings.app_secret].filter(Boolean);
const waReady = () => waSecrets().length > 0;
const WA_ROW = ['phone_number_id', 'waba_id', 'display_phone', 'verified_name', 'access_token', 'token_error', 'owner_id', 'connected_at',
  'ai_enabled', 'ai_persona', 'quality', 'app_id', 'app_secret', 'pin'];
const WA_SECRET_RE = /^[a-f0-9]{32}$/;
// Verify token webhook untuk app Meta milik penjual (turunan verify_token, jadi verify_token asli tidak pernah ditampilkan)
const waVerifyToken = () => settings.verify_token
  ? 'wany-wa-' + require('crypto').createHmac('sha256', String(settings.verify_token)).update('wanychat-wa-own-app').digest('hex').slice(0, 24) : '';
// Embedded Signup (popup Facebook, penjual tidak perlu membuka Meta for Developers): butuh app Wanychat + configuration ID
// Facebook Login for Business varian "WhatsApp Embedded Signup" (setelan wa_config_id)
const waSignupReady = () => !!(settings.fb_app_id && settings.fb_app_secret && /^\d{5,25}$/.test(String(settings.wa_config_id || '')));
// PIN verifikasi dua langkah 6 digit untuk mendaftarkan nomor ke Cloud API (disimpan supaya daftar ulang memakai PIN yang sama)
const waPin = (a) => (/^\d{6}$/.test(String((a && a.pin) || '')) ? String(a.pin) : String(100000 + (require('crypto').randomBytes(4).readUInt32BE(0) % 900000)));
// appsecret_proof: membuktikan token milik app dengan secret tersebut (Graph menolak bila tidak cocok)
const waProof = (token, secret) => require('crypto').createHmac('sha256', String(secret)).update(String(token)).digest('hex');
// Secret yang dipakai untuk memanggil Graph atas nama nomor ini (app sendiri -> secret penjual)
const waOwnSecret = (a) => (a && WA_SECRET_RE.test(String(a.app_secret || '')) ? String(a.app_secret) : '');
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
  ai_enabled: a.ai_enabled !== false && a.ai_enabled !== 'false', ai_persona: a.ai_persona || '',
  own_app: !!waOwnSecret(a), app_id: String(a.app_id || '') });
async function waCall(helpers, method, path, token, opts) {
  opts = opts || {};
  try {
    const res = await helpers.httpRequest({
      method, url: path.startsWith('http') ? path : WAG() + path,
      qs: Object.assign({}, opts.qs || {}, opts.secret && token ? { appsecret_proof: waProof(token, opts.secret) } : {}),
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: opts.body, json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: opts.timeout || 20000,
    });
    let b = res.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = { raw: b }; } }
    b = b || {};
    if (res.statusCode >= 400 || b.error) {
      const e = b.error || {};
      // error_data.details berisi alasan sebenarnya (mis. "WABA tidak terverifikasi"); message saja sering cuma "(#100) Invalid parameter"
      const details = String((e.error_data && e.error_data.details) || '').replace(/<[^>]*>/g, '').trim();
      const msg = e.error_user_msg || [e.message, details].filter(Boolean).join(' — ');
      return { ok: false, error: msg || ('HTTP ' + res.statusCode), code: e.code, body: b };
    }
    return { ok: true, body: b };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
// Penerima pesan: nomor telepon (wa_id) di field `to`; pelanggan yang memakai username WhatsApp bisa datang tanpa nomor, hanya
// dengan BSUID ("ID.1349…"), dan dibalas lewat field `recipient`
const WA_BSUID_RE = /^[A-Z]{2}\.[A-Za-z0-9._-]{1,200}$/;
const waTo = (uid) => (WA_BSUID_RE.test(String(uid)) ? { recipient: String(uid) } : { to: String(uid) });
// Popup Facebook baru bisa dipakai penjual umum setelah verifikasi bisnis + App Review (akses lanjutan) app Wanychat lolos.
// Sampai superadmin mengubah setelan ini ke "open", panel mengutamakan cara manual (app Meta milik penjual).
const waSignupOpen = () => String(settings.wa_signup_mode || 'review') === 'open';
// Nomor sudah siap di Cloud API? CONNECTED = terdaftar. is_on_biz_app + CLOUD_API = coexistence (nomor tetap dipakai di aplikasi
// WA Business): pendaftarannya diurus Meta, jadi POST /register tidak boleh dipanggil.
const WA_REG_FIELDS = 'status,is_on_biz_app,platform_type';
const waRegistered = (info) => !!info && (['CONNECTED', 'FLAGGED', 'RESTRICTED'].includes(String(info.status || ''))
  || (!!info.is_on_biz_app && info.platform_type === 'CLOUD_API'));
// Alasan POST /{phone_number_id}/register ditolak, dalam bahasa penjual
function waRegError(r) {
  const c = Number(r.code);
  const e = String(r.error || '');
  if (c === 133005) return 'Nomor ini sudah punya PIN verifikasi dua langkah. Isi PIN 6 digit yang lama, atau matikan verifikasi dua langkah nomor ini di WhatsApp Manager.';
  if (c === 133008 || c === 133009) return 'Terlalu banyak salah PIN. Tunggu dulu sebelum mencoba PIN lain.';
  if (c === 133016) return 'Nomor ini sudah terlalu sering didaftarkan (Meta membatasi 10 kali per 72 jam). Coba lagi setelah 3 hari.';
  if (c === 133006) return 'Nomor ini perlu diverifikasi ulang dengan kode SMS/telepon di WhatsApp Manager, lalu daftarkan lagi.';
  if (c === 133015) return 'Nomor ini baru saja dihapus dari WhatsApp. Tunggu 5 menit, lalu coba lagi.';
  if (/tidak terverifikasi|not verified|unverified/i.test(e)) return 'Meta belum menyetujui akun WhatsApp Business nomor ini, jadi nomor belum bisa didaftarkan. Tunggu peninjauan akun selesai (cek di WhatsApp Manager), lalu coba lagi. Pesan Meta: ' + e;
  return 'WhatsApp: ' + e;
}
// Hambatan kirim pesan dari health_status Graph (nomor, WABA, bisnis, app). 138xxx = panggilan suara, tidak dipakai Wanychat.
const WA_HEALTH = {
  141000: 'Nomor belum terdaftar di WhatsApp Cloud API. Klik "Daftarkan nomor".',
  141006: 'Metode pembayaran belum diatur di WhatsApp Manager. Yang terhambat hanya pesan yang kamu mulai duluan (template).',
  141010: 'Bisnis pemilik nomor belum lolos verifikasi Meta. Jumlah pesan yang kamu mulai duluan (template) dibatasi.',
};
function waHealth(info) {
  const out = [];
  for (const en of ((info && info.health_status && info.health_status.entities) || [])) {
    if (!en || !en.can_send_message || en.can_send_message === 'AVAILABLE') continue;
    for (const x of en.errors || []) {
      const code = Number(x && x.error_code) || 0;
      if (String(code).startsWith('138') || out.some(o => o.code === code)) continue;
      const text = WA_HEALTH[code] || [x.error_description, x.possible_solution].filter(Boolean).join(' ').slice(0, 300);
      if (text) out.push({ code, entity: String(en.entity_type || ''), text });
    }
  }
  return out;
}
// 190 = token tidak valid / dicabut
const waTokenDead = (r) => !!r && !r.ok && (Number(r.code) === 190 || /access token|session has been invalidated/i.test(String(r.error || '')));
// Nomor WA aktif bila urutannya (terlama dulu) masih dalam batas akun paket (batas per platform, seperti Page Facebook)
function waActiveInGroup(w, list, plan) {
  const gid = String(w.owner_id || '');
  const rows = list.filter(a => a && a.phone_number_id && a.access_token && String(a.owner_id) === gid).sort((a, b) =>
    String(a.connected_at || a.createdAt || '').localeCompare(String(b.connected_at || b.createdAt || '')) || Number(a.id) - Number(b.id));
  const i = rows.findIndex(a => String(a.phone_number_id) === String(w.phone_number_id));
  // Hanya paket dengan WhatsApp (plan.wa > 0, bawaan Bisnis): di paket lain pesan masuk dicatat tapi tidak dibalas
  return i >= 0 && i < waLimit(plan);
}
// Pemakaian kuota WhatsApp dicatat di baris wany_usage "<group_id>:wa" (ikut dihitung groupUsage di semua workflow)
const waUsageKey = (gid) => String(gid) + ':wa';
// ---- akhir lib_wa.js ----
