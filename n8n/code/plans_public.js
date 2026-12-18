// Daftar paket untuk halaman landing (di-cache CDN Vercel, jadi jarang memicu eksekusi)
//#include lib_plans.js
const settings = {};
for (const it of $('Baca Settings Paket').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
const plans = loadPlans(settings).map(x => ({
  id: x.id, name: x.name, price: Number(x.price) || 0, dm: Number(x.dm) || 0, ai: Number(x.ai) || 0,
  rules: Number(x.rules) || 0, followup: !!x.followup, persona: !!x.persona,
  accounts: Number(x.accounts) || 1, analytics: !!x.analytics, watermark: !!x.watermark,
  wa: waLimit(x), // nomor WhatsApp Business (0 = tidak tersedia; bawaan hanya Bisnis)
}));
const tc = loadTrial(settings);
const ch = trialChoices(plans, tc);
const tp = ch[0];
const trial = tc.enabled && tp ? { days: tc.days, plan: tp.id, plan_name: tp.name, plans: ch.map(x => x.id), dm: tc.dm, ai: tc.ai } : null;
// beta = mode early access: akun baru menunggu persetujuan tim sebelum bisa membuka dasbor
return [{ json: { ok: true, plans, topups: loadTopups(settings), trial, signup_open: settings.signup_open !== 'false', beta: settings.beta_mode === 'true' } }];
