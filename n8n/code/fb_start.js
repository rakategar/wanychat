// Mulai hubungkan Facebook Page: arahkan ke dialog izin Facebook (Facebook Login for Business), simpan state anti-CSRF.
// ?from=onboarding -> state berakhiran "-ob" supaya callback kembali ke onboarding.
// Page yang dihubungkan dipilih user langsung di dialog Facebook ("pilih Page yang diizinkan").
const settings = {};
for (const it of $('Baca Settings FB Start').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_fb.js
const base = String(settings.public_url || '').replace(/\/$/, '');
const q = ($('Webhook FB Start').first().json.query) || {};
const onboarding = String(q.from || '') === 'onboarding';
const state = $input.first().json.state + (onboarding ? '-ob' : '');
if (!fbReady() || !base) {
  return [{ json: { location: base + '/#/' + (onboarding ? 'onboarding' : 'facebook') + '?error=' + encodeURIComponent('Koneksi Facebook belum diaktifkan admin.'), cookie: 'wany_fstate=; Path=/webhook; Max-Age=0' } }];
}
const params = { client_id: settings.fb_app_id, redirect_uri: fbRedirect(), response_type: 'code', state };
// Facebook Login for Business: izin diatur di "configuration"; tanpa itu izin diminta lewat scope (login biasa)
if (settings.fb_config_id) params.config_id = settings.fb_config_id;
else params.scope = FB_SCOPES;
return [{ json: {
  location: 'https://www.facebook.com/' + fbVersion() + '/dialog/oauth?' + Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&'),
  cookie: 'wany_fstate=' + state + '; Path=/webhook; HttpOnly; Secure; SameSite=Lax; Max-Age=900',
} }];
