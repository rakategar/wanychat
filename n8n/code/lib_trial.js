// ---- lib_trial.js (disisipkan build.py lewat //#include, butuh lib_plans.js + lib_user.js) ----
// Free trial: sekali seumur hidup, dan dikunci ke identitas yang mahal dibuat ulang.
// Akun Google/email gampang dibuat berulang, akun Instagram/TikTok yang ingin diotomasi tidak: jadi kunci utamanya
// adalah ID akun sosial. Setiap ID IG/TikTok yang pernah ada di grup yang memakai trial tercatat di wany_trials
// (kolom social_ids) dan tidak bisa membuka trial lagi, siapa pun pemilik akun Wanychat-nya.
// Lapisan tambahan: email ternormalisasi (alias Gmail), ID perangkat (localStorage), dan batas per IP.

// Domain email sekali pakai yang paling sering dipakai (bukan daftar lengkap, cukup untuk farming kasual)
const TRIAL_DISPOSABLE = ['mailinator.com', 'guerrillamail.com', 'guerrillamail.info', 'sharklasers.com', 'grr.la', '10minutemail.com',
  'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmail.net', 'tempmailo.com', 'tempr.email', 'throwawaymail.com', 'yopmail.com',
  'yopmail.net', 'getnada.com', 'nada.email', 'dispostable.com', 'maildrop.cc', 'mintemail.com', 'trashmail.com', 'fakeinbox.com',
  'mohmal.com', 'emailondeck.com', 'mailnesia.com', 'mytemp.email', 'moakt.com', 'tmail.ws', 'tmpmail.org', 'tmpmail.net',
  'burnermail.io', 'spamgourmet.com', 'inboxkitten.com', 'emailfake.com', 'luxusmail.org', 'dropmail.me', '1secmail.com',
  '1secmail.org', '1secmail.net', 'linshiyouxiang.net', 'mail.tm', 'mailpoof.com', 'cuvox.de', 'armyspy.com', 'dayrep.com',
  'einrot.com', 'fleckens.hu', 'gustr.com', 'jourrapide.com', 'rhyta.com', 'superrito.com', 'teleworm.us'];

// Kunci email: huruf kecil, tanpa "+tag", dan untuk Gmail titik di nama diabaikan (a.b.c@gmail = abc@gmail)
function trialEmailKey(email) {
  const e = normEmail(email);
  const at = e.lastIndexOf('@');
  if (at < 1) return '';
  let local = e.slice(0, at).split('+')[0];
  let domain = e.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return sha256('trial-email:' + local + '@' + domain);
}
const trialDomain = (email) => normEmail(email).split('@').pop();
const trialIpKey = (ip) => (ip ? sha256('trial-ip:' + ip) : '');
const trialDeviceKey = (d) => (/^[a-f0-9]{32}$/.test(String(d || '')) ? sha256('trial-dev:' + d) : '');
const socialKey = (kind, id) => kind + ':' + String(id);
// Nomor WhatsApp ternormalisasi ("+62 811-2345" / "0811-2345" -> "wn:628112345"), kosong bila bukan nomor
function waPhoneKey(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  return d.length >= 8 ? 'wn:' + d : '';
}
const socialList = (s) => String(s || '').split(',').filter(Boolean);
const joinSocial = (list) => (list.length ? ',' + Array.from(new Set(list)).join(',') + ',' : '');

// Cek kelayakan trial. Semua input sudah dibaca workflow; fungsi ini murni (diuji di n8n/dev/test_trial.mjs).
// r = { cfg, user, billing, social: ['ig:1','tt:x'], emailKey, deviceKey, ipKey, ledger: [baris wany_trials], now }
// Hasil { ok, code, error }
function trialCheck(r) {
  const cfg = r.cfg, u = r.user || {}, b = r.billing, now = r.now || Date.now();
  const no = (code, error) => ({ ok: false, code, error });
  if (!cfg.enabled) return no('disabled', 'Free trial sedang tidak tersedia.');
  if (!(isTrueUser(u.email_verified) || u.google_sub)) return no('unverified', 'Verifikasi emailmu dulu untuk memulai free trial.');
  if (TRIAL_DISPOSABLE.includes(trialDomain(u.email))) return no('disposable', 'Free trial tidak tersedia untuk email sementara. Pakai email utamamu.');
  const gid = String(u.group_id || u.uid);
  const ledger = (r.ledger || []).filter(x => x && x.id);
  if (ledger.some(x => String(x.group_id) === gid || String(x.user_id) === String(u.uid))) return no('used', 'Akun ini sudah pernah memakai free trial.');
  if (b && b.plan && b.plan !== 'free' && b.status !== 'expired' && b.status !== 'trial_ended') return no('paid', 'Paketmu sudah aktif, free trial tidak diperlukan.');
  if (b && (b.last_order_id || ['doku', 'midtrans', 'admin', 'beta'].includes(String(b.source || '')))) return no('paid_before', 'Free trial khusus untuk pengguna baru yang belum pernah berlangganan.');
  if (!r.social.length) return no('no_account', 'Hubungkan akun Instagram, Page Facebook, atau TikTok dulu, lalu mulai free trial.');
  const used = new Set();
  for (const x of ledger) for (const s of socialList(x.social_ids)) used.add(s);
  if (r.social.some(s => used.has(s))) return no('social_used', 'Akun Instagram, Facebook, TikTok, atau nomor WhatsApp yang terhubung sudah pernah memakai free trial. Free trial berlaku sekali per akun media sosial.');
  if (r.emailKey && ledger.some(x => x.email_key === r.emailKey)) return no('email_used', 'Email ini sudah pernah memakai free trial.');
  if (r.deviceKey && ledger.some(x => x.device === r.deviceKey)) return no('device_used', 'Perangkat ini sudah pernah dipakai untuk free trial.');
  if (r.ipKey) {
    const since = now - cfg.ip_days * 86400000;
    const n = ledger.filter(x => x.ip_key === r.ipKey && new Date(x.createdAt || x.started_at || 0).getTime() > since).length;
    if (n >= cfg.ip_max) return no('ip_limit', 'Terlalu banyak free trial dari jaringan ini. Hubungi admin Wanychat kalau ini keliru.');
  }
  return { ok: true, code: 'ok', error: '' };
}
// ---- akhir lib_trial.js ----
