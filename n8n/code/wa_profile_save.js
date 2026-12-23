// Setelah node "Unggah Foto WA" mengirim foto ke Meta: simpan handle foto bersama field profil lain, lalu baca ulang profilnya.
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_wa.js
const req = $('Proses Permintaan').first().json;
const wa = $('Baca WhatsApp Grup').all().map(i => i.json).find(a => a && String(a.phone_number_id) === String(req.phone_number_id)) || {};
const call = (method, path, opts) => waCall(helpers, method, path, wa.access_token, Object.assign({ secret: waOwnSecret(wa) }, opts || {}));
const done = (response, status) => [{ json: { response, status: status || 200 } }];

const up = $input.first().json || {};
if (!up.h) {
  const e = up.error || {};
  return done({ ok: false, error: 'Foto gagal diunggah ke WhatsApp, profil belum diubah. ' + String((typeof e === 'string' ? e : e.error_user_msg || e.message) || 'Coba lagi.').slice(0, 300) }, 400);
}
const r = await waProfileWrite(call, wa.phone_number_id, req.fields || {}, String(up.h));
return r.ok ? done(r) : done({ ok: false, error: waTokenDead(r) ? 'Token WhatsApp tidak berlaku lagi. Hubungkan ulang nomor di menu WhatsApp.' : 'WhatsApp: ' + r.error }, 400);
