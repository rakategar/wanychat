// ---- lib_beta.js (disisipkan build.py lewat //#include) ----
// Mode beta (early access). Saat setting beta_mode = 'true', akun yang dibuat setelah beta_since baru bisa membuka
// dasbor setelah disetujui superadmin. Sebelum itu panel hanya menampilkan form pendaftaran / layar menunggu aktivasi,
// dan Admin API + Posting API menolak semua aksi selain auth.me, auth.logout, beta.apply.
// Tabel wany_beta: satu baris per akun Wanychat (kunci uid), status pending | approved | rejected + isi form pendaftaran.
// Akun reviewer (Meta App Review, Midtrans) selalu lolos, ditambah email di setting beta_allow.
const BETA_ALWAYS = ['appreview@remot.in', 'midtransreview@remot.in'];
const BETA_STATUSES = ['pending', 'approved', 'rejected'];
const BETA_PLATFORMS = ['instagram', 'tiktok', 'facebook', 'whatsapp', 'lainnya'];
const BETA_COLS = ['uid', 'email', 'name', 'status', 'platform', 'social', 'business', 'plan', 'note', 'applied_at', 'decided_at'];
const betaOn = (s) => String((s || {}).beta_mode || '') === 'true';
const betaEmail = (e) => String(e || '').trim().toLowerCase();
function betaAllowList(s) {
  const extra = String((s || {}).beta_allow || '').split(/[\s,;]+/).map(betaEmail).filter(Boolean);
  return BETA_ALWAYS.concat(extra);
}
const betaAllowed = (s, email) => !!betaEmail(email) && betaAllowList(s).includes(betaEmail(email));
const betaTime = (v) => { const t = v ? new Date(v).getTime() : 0; return isFinite(t) ? t : 0; };

// Baris wany_beta terbaru milik uid (tabel tanpa unique key: id terbesar menang)
function betaRowOf(rows, uid) {
  let best = null;
  for (const r of rows || []) if (r && r.id && String(r.uid) === String(uid) && (!best || Number(r.id) > Number(best.id))) best = r;
  return best;
}
// Waktu akun dibuat = createdAt baris wany_users paling awal untuk uid ini (ms, 0 = tidak diketahui)
function userCreatedMs(rows, uid) {
  let t = 0;
  for (const r of rows || []) {
    if (!r || String(r.uid) !== String(uid)) continue;
    const c = betaTime(r.createdAt);
    if (c && (!t || c < t)) t = c;
  }
  return t;
}

// Status akses panel satu akun Wanychat.
//   open     = mode beta mati (semua akun bebas)
//   allow    = email reviewer / daftar beta_allow
//   legacy   = akun dibuat sebelum mode beta dinyalakan (beta_since)
//   approved = disetujui superadmin
//   form     = belum mengisi form early access (ditahan)
//   pending  = form terkirim, menunggu review (ditahan)
//   rejected = ditolak (ditahan)
function betaState(s, user, row, createdMs) {
  const st = row && BETA_STATUSES.includes(String(row.status)) ? String(row.status) : '';
  const res = (status, access) => ({ mode: betaOn(s), status, access, applied: !!(row && row.applied_at) });
  if (!user) return res('form', false);
  if (!betaOn(s)) return res('open', true);
  if (betaAllowed(s, user.email)) return res('allow', true);
  if (st === 'approved') return res('approved', true);
  if (st === 'rejected') return res('rejected', false);
  if (st === 'pending') return res(row.applied_at ? 'pending' : 'form', false);
  const since = betaTime(s.beta_since);
  if (since && createdMs && createdMs < since) return res('legacy', true);
  return res('form', false);
}

// Bagian status yang dikirim ke panel pengguna (tanpa catatan internal admin)
function publicBeta(state, row, s) {
  const out = { mode: state.mode, status: state.status, access: state.access, applied: state.applied, app: null, wa_link: '' };
  if (row && row.applied_at) {
    out.app = { name: row.name || '', platform: row.platform || '', social: row.social || '', business: row.business || '',
      applied_at: row.applied_at || '', decided_at: row.decided_at || '' };
  }
  // Link grup WhatsApp beta hanya untuk peserta yang sudah disetujui (bukan reviewer / akun lama)
  if (state.status === 'approved') out.wa_link = String((s || {}).beta_wa_link || '');
  return out;
}

// Validasi isi form early access dari pengguna
function betaApplication(p, user) {
  p = p && typeof p === 'object' ? p : {};
  const line = (v, n) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const name = line(p.name || (user && user.name), 80);
  if (name.length < 2) return { error: 'Nama wajib diisi' };
  const platform = BETA_PLATFORMS.includes(String(p.platform)) ? String(p.platform) : '';
  if (!platform) return { error: 'Pilih platform media sosial utamamu' };
  const social = line(p.social, 100);
  if (social.replace(/^@+/, '').length < 2) return { error: 'Isi username / nama akun media sosialmu' };
  const business = String(p.business ?? '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1000);
  if (business.length < 10) return { error: 'Ceritakan bisnismu minimal 10 karakter' };
  if (p.agree !== true) return { error: 'Centang persetujuan kewajiban peserta beta' };
  return { app: { name, platform, social, business } };
}

// Baris wany_beta utuh (upsert menimpa semua kolom, jadi selalu kirim baris lengkap)
function betaRecord(user, cur, fields) {
  const b = {};
  for (const k of BETA_COLS) b[k] = cur && cur[k] !== undefined && cur[k] !== null ? cur[k] : '';
  b.uid = String(user.uid);
  b.email = betaEmail(user.email) || b.email;
  if (!b.name) b.name = String(user.name || '').slice(0, 80);
  b.applied_at = b.applied_at || null;
  b.decided_at = b.decided_at || null;
  return Object.assign(b, fields || {});
}
// ---- akhir lib_beta.js ----
