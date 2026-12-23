// ---- lib_wa_profile.js (disisipkan build.py lewat //#include, setelah lib_wa.js) ----
// Profil bisnis WhatsApp: yang dilihat pelanggan saat membuka info nomor (GET/POST /{phone_number_id}/whatsapp_business_profile).
// Nama tampilan tidak termasuk: diubah lewat WhatsApp Manager dan ditinjau Meta.
const WA_PROFILE_FIELDS = 'about,address,description,email,profile_picture_url,websites,vertical';
const WA_VERTICALS = ['ALCOHOL', 'APPAREL', 'AUTO', 'BEAUTY', 'EDU', 'ENTERTAIN', 'EVENT_PLAN', 'FINANCE', 'GOVT', 'GROCERY', 'HEALTH', 'HOTEL',
  'NONPROFIT', 'ONLINE_GAMBLING', 'OTC_DRUGS', 'OTHER', 'PHYSICAL_GAMBLING', 'PROF_SERVICES', 'RESTAURANT', 'RETAIL', 'TRAVEL'];
const WA_PHOTO_MAX = 1024 * 1024;
// Jawaban Graph -> bentuk tetap untuk panel
function waProfileOut(body) {
  const d = ((body && body.data) || [])[0] || {};
  const s = (v) => String(v || '');
  return { about: s(d.about), address: s(d.address), description: s(d.description), email: s(d.email), photo_url: s(d.profile_picture_url),
    websites: (Array.isArray(d.websites) ? d.websites : []).map(s).filter(Boolean), vertical: s(d.vertical) };
}
// Hanya field yang dikirim panel (yang diubah pengguna) yang divalidasi & diteruskan ke Meta
function cleanWaProfile(x) {
  x = x && typeof x === 'object' ? x : {};
  const out = {};
  const len = (v) => [...v].length;
  const text = (k) => String(x[k] ?? '').replace(/\r\n?/g, '\n').trim();
  if (x.about !== undefined) {
    out.about = text('about').replace(/\s*\n\s*/g, ' ');
    if (!out.about) return { error: 'Info "Tentang" tidak boleh kosong (aturan WhatsApp).' };
    if (len(out.about) > 139) return { error: 'Info "Tentang" maksimal 139 karakter.' };
  }
  for (const [k, max, label] of [['description', 512, 'Deskripsi'], ['address', 256, 'Alamat']]) {
    if (x[k] === undefined) continue;
    out[k] = text(k);
    if (len(out[k]) > max) return { error: label + ' maksimal ' + max + ' karakter.' };
  }
  if (x.email !== undefined) {
    out.email = text('email');
    if (out.email && (out.email.length > 128 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(out.email))) return { error: 'Email tidak valid.' };
  }
  if (x.websites !== undefined) {
    out.websites = (Array.isArray(x.websites) ? x.websites : []).map(v => String(v || '').trim()).filter(Boolean)
      .map(v => (/^https?:\/\//i.test(v) ? v : 'https://' + v));
    if (out.websites.length > 2) return { error: 'Situs web maksimal 2.' };
    if (out.websites.some(v => v.length > 256 || !/^https?:\/\/[^\s/?#@]+\.[^\s/?#@]{2,}([/?#]\S*)?$/i.test(v))) return { error: 'Alamat situs web tidak valid. Contoh: https://tokokamu.com' };
  }
  if (x.vertical !== undefined) {
    out.vertical = String(x.vertical || '');
    if (!WA_VERTICALS.includes(out.vertical)) return { error: 'Pilih kategori bisnis.' };
  }
  return Object.keys(out).length ? { fields: out } : { error: 'Tidak ada perubahan.' };
}
// Foto dari panel: JPEG base64. Isinya diperiksa, bukan hanya namanya.
function cleanWaPhoto(v) {
  const s = String(v || '').replace(/^data:image\/jpeg;base64,/, '');
  if (!s || s.length > WA_PHOTO_MAX * 1.4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return { error: 'Foto tidak valid atau terlalu besar (maks 1 MB).' };
  const b = Buffer.from(s, 'base64');
  if (b.length > WA_PHOTO_MAX || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return { error: 'Foto harus JPEG, maksimal 1 MB.' };
  return { base64: b.toString('base64'), size: b.length };
}
// ---- akhir lib_wa_profile.js ----
