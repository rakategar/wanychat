// ---- lib_chat_send.js (disisipkan build.py lewat //#include) ----
// Kirim satu pesan admin lewat API resmi Instagram / Messenger, dipakai balasan langsung dan balasan terjadwal.
// Meta tidak menerima teks dan lampiran dalam satu pesan, jadi satu baris = satu teks ATAU satu lampiran.
// Butuh `settings`, `helpers`, lib_s3.js, lib_chat.js.
const CHAT_MB = 1024 * 1024;
// Batas lampiran keluar menurut Meta (Instagram paling ketat): foto PNG/JPEG 8 MB; video, suara, PDF 25 MB
const CHAT_UP = {
  'image/jpeg': { t: 'image', ext: 'jpg', max: 8 * CHAT_MB }, 'image/png': { t: 'image', ext: 'png', max: 8 * CHAT_MB },
  'video/mp4': { t: 'video', ext: 'mp4', max: 25 * CHAT_MB }, 'video/quicktime': { t: 'video', ext: 'mov', max: 25 * CHAT_MB }, 'video/webm': { t: 'video', ext: 'webm', max: 25 * CHAT_MB },
  'audio/wav': { t: 'audio', ext: 'wav', max: 25 * CHAT_MB }, 'audio/mp4': { t: 'audio', ext: 'm4a', max: 25 * CHAT_MB },
  'application/pdf': { t: 'file', ext: 'pdf', max: 25 * CHAT_MB },
};
const CHAT_OUT_DIR = 'inbox/';
// Kunci lampiran keluar milik grup ini: inbox/<gid>/out-<40 hex>.<ext>
const chatOutKey = (gid, ext) => CHAT_OUT_DIR + gid + '/out-' + require('crypto').randomBytes(20).toString('hex') + '.' + ext;
const chatOutKeyOk = (gid, key) => String(key || '').startsWith(CHAT_OUT_DIR + gid + '/out-') && /\/out-[a-f0-9]{40}\.[a-z0-9]{3,4}$/.test(String(key));
const chatOutMime = (key) => Object.keys(CHAT_UP).find(m => String(key).endsWith('.' + CHAT_UP[m].ext)) || '';

// Lampiran yang diklaim browser sudah terunggah: benar ada di bucket, jenis dan ukurannya sesuai. '' = aman dikirim
async function chatOutBad(q) {
  const m = (q.media || [])[0];
  if (!m) return '';
  const h = await s3Request('HEAD', m.k);
  if (!h.ok) return h.status === 404 ? 'Lampiran belum selesai diunggah. Coba kirim lagi.' : 'Penyimpanan lampiran sedang tidak bisa diperiksa. Coba lagi sebentar.';
  const spec = CHAT_UP[m.m];
  const size = Number(h.headers['content-length']);
  if (!(size > 0) || size > spec.max || String(h.headers['content-type'] || '').split(';')[0] !== m.m) {
    await s3Request('DELETE', m.k);
    return 'Lampiran tidak valid. Pilih filenya lagi.';
  }
  return '';
}

async function chatDeliver({ channel, account_id, token, contact, text, media }) {
  const fb = channel === 'facebook';
  const m = (media || [])[0];
  // Meta mengunduh lampiran saat pesan dikirim; URL bertanda tangan cukup berlaku sebentar
  const message = m ? { attachment: { type: m.t, payload: { url: s3PresignGet(m.k, 3600) } } } : { text };
  const url = (fb ? 'https://graph.facebook.com/' + (settings.fb_graph_version || settings.graph_version || 'v23.0') : 'https://graph.instagram.com/' + (settings.graph_version || 'v23.0'))
    + '/' + account_id + '/messages';
  let r;
  try {
    const res = await helpers.httpRequest({ method: 'POST', url, qs: { access_token: token || '' },
      body: Object.assign({ recipient: { id: contact }, message }, fb ? { messaging_type: 'RESPONSE' } : {}),
      json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: m ? 40000 : 20000 });
    const b = res.body || {};
    const e = b.error || {};
    r = res.statusCode < 400 && !b.error ? { ok: true, mid: b.message_id || '' } : { ok: false, code: Number(e.code) || 0, sub: Number(e.error_subcode) || 0, error: e.message || 'HTTP ' + res.statusCode };
  } catch (err) {
    // Koneksi putus / timeout: Meta mungkin sudah menerima pesannya, jadi jangan disarankan kirim ulang begitu saja
    r = { ok: false, unsure: true, error: err.message };
  }
  r.why = r.ok ? '' : r.unsure ? 'Tidak ada jawaban dari Meta. Cek dulu di aplikasi apakah pesan ini sudah terkirim sebelum mengirim ulang.'
    : r.sub === 2534022 || /outside (of )?(the )?allowed window/i.test(r.error) ? 'Ditolak Meta: jendela balas 24 jam sudah lewat.'
    : r.code === 190 ? 'Izin akun tidak berlaku lagi. Hubungkan ulang akun di Pengaturan.'
    : 'Ditolak Meta: ' + r.error;
  return r;
}
// ---- akhir lib_chat_send.js ----
