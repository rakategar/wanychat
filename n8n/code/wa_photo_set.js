// Foto profil WhatsApp, langkah terakhir: handle hasil unggah (node "Unggah Foto WA") dipasang ke profil bisnis.
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_wa.js
//#include lib_wa_profile.js
const wa = $('Proses Permintaan').first().json.wa;
const up = $input.first().json || {};
let b = up.body;
if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
b = b || {};
const done = (response, status) => [{ json: { response, status: status || 200 } }];
const fail = (error) => done({ ok: false, error }, 400);
if (!b.h) return fail('Foto gagal diunggah ke WhatsApp: ' + ((b.error && (b.error.error_user_msg || b.error.message)) || ('HTTP ' + (up.statusCode || '-'))) + '. Coba lagi.');
const call = (method, body, qs) => waCall(helpers, method, '/' + wa.phone_number_id + '/whatsapp_business_profile', wa.access_token, { secret: waOwnSecret(wa), body, qs });
const set = await call('POST', { messaging_product: 'whatsapp', profile_picture_handle: String(b.h) });
if (!set.ok) return fail('WhatsApp menolak foto ini: ' + set.error);
const r = await call('GET', undefined, { fields: WA_PROFILE_FIELDS });
return done({ ok: true, profile: r.ok ? waProfileOut(r.body) : null });
