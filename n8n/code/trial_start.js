// Mulai free trial: cek kelayakan terhadap seluruh ledger wany_trials, lalu siapkan baris billing + ledger.
// Input: $('Proses Permintaan').trial_req (disusun api_route.js), $('Baca Semua Trial') (seluruh ledger).
//#include lib_plans.js
//#include lib_user.js
//#include lib_trial.js
const q = $('Proses Permintaan').first().json.trial_req;
const ledger = $('Baca Semua Trial').all().map(i => i.json).filter(r => r && r.id);
const chk = trialCheck({ cfg: q.cfg, user: q.user, billing: q.billing, social: q.social || [], emailKey: q.emailKey,
  deviceKey: q.deviceKey, ipKey: q.ipKey, ledger });
if (!chk.ok) return [{ json: { ok: false, response: { ok: false, error: chk.error, code: chk.code } } }];

const now = new Date();
const ends = new Date(now.getTime() + q.cfg.days * 86400000).toISOString();
const b = Object.assign({
  account_id: q.gid, plan: 'free', status: 'free', period_end: null, subscription_id: '', subscription_name: '',
  cancel_at_period_end: false, suspended: false, source: '', card_hint: '', last_order_id: '', note: '',
}, q.billing || {});
Object.assign(b, { account_id: q.gid, plan: q.plan, status: 'trial', period_end: ends, source: 'trial', note: 'free trial ' + q.cfg.days + ' hari',
  subscription_id: '', subscription_name: '', cancel_at_period_end: false });
return [{ json: {
  ok: true,
  response: { ok: true, trial: { active: true, ends_at: ends, plan: q.plan, plan_name: q.plan_name, days: q.cfg.days } },
  billing: b,
  trial: { group_id: q.gid, user_id: q.uid, email_key: q.emailKey, device: q.deviceKey, ip_key: q.ipKey,
    social_ids: joinSocial(q.social), plan: q.plan, started_at: now.toISOString(), ends_at: ends, status: 'active' },
} }];
