// Mulai "Lanjut dengan Google": arahkan ke halaman izin Google, simpan state anti-CSRF di cookie
const s = {};
for (const it of $('Baca Settings Google').all()) if (it.json.key) s[it.json.key] = it.json.value ?? '';
const base = String(s.public_url || '').replace(/\/$/, '');
const state = $input.first().json.state;
if (!s.google_client_id) {
  return [{ json: { location: base + '/#/login?error=' + encodeURIComponent('Login Google belum diaktifkan admin.'), cookie: 'wany_gstate=; Path=/webhook; Max-Age=0' } }];
}
// Google menolak OAuth di WebView aplikasi (403 disallowed_useragent) dan user terjebak di halaman error Google.
// Kembalikan ke halaman masuk dengan penjelasan. Daftar UA sama dengan web/src/inapp.ts.
const ua = String((($('Webhook Google').first().json.headers) || {})['user-agent'] || '');
const inApp = /Instagram/i.test(ua) ? 'Instagram' : /musical_ly|BytedanceWebview|TikTok/i.test(ua) ? 'TikTok'
  : /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook' : /\bLine\//.test(ua) ? 'LINE' : /Android.*; wv\)/.test(ua) ? 'aplikasi' : '';
// ?force=1 (tombol uji dari #/login?gtest=1): lewati pemblokiran supaya perilaku Google di WebView bisa dites
const force = String(((($('Webhook Google').first().json.query) || {}).force) || '') === '1';
if (inApp && !force) {
  return [{ json: { location: base + '/#/login?error=' + encodeURIComponent('Login Google tidak bisa di browser bawaan ' + inApp + '. Daftar/masuk pakai email, atau buka Wanychat di Chrome/Safari.'), cookie: 'wany_gstate=; Path=/webhook; Max-Age=0' } }];
}
const params = {
  client_id: s.google_client_id,
  redirect_uri: base + '/webhook/wany-google-cb',
  response_type: 'code',
  scope: 'openid email profile',
  state,
  prompt: 'select_account',
};
return [{ json: {
  location: 'https://accounts.google.com/o/oauth2/v2/auth?' + Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&'),
  cookie: 'wany_gstate=' + state + '; Path=/webhook; HttpOnly; Secure; SameSite=Lax; Max-Age=900',
} }];
