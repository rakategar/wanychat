// Verifikasi webhook WhatsApp dari Meta: balas hub.challenge bila verify token cocok.
// Diterima: verify_token (app Wanychat) atau token turunan untuk app Meta milik penjual (ditampilkan di panel).
const q = $('Webhook WA Verify').first().json.query || {};
const settings = {};
for (const it of $('Baca Settings Verify').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_wa.js
const given = String(q['hub.verify_token'] || '');
const ok = q['hub.mode'] === 'subscribe' && !!given && (given === String(settings.verify_token || '') || given === waVerifyToken());
return [{ json: { ok, body: ok ? String(q['hub.challenge'] || '') : 'verify token salah' } }];
