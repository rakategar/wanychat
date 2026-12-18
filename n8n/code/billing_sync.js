// Harian: cek ulang order DOKU/Midtrans yang masih pending (cadangan kalau notifikasi terlewat), turunkan paket yang sudah lewat masa tenggang.
//#include lib_plans.js
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings Sync').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_pay.js
//#include lib_doku.js
//#include lib_midtrans.js

const out = [];
const audit = (action, target, detail) => out.push({ json: { kind: 'audit', actor: 'scheduler', action, target: String(target || ''), detail: String(detail || '').slice(0, 1000), ip: '' } });
const plans = loadPlans(settings);
const billingBy = latestBy($('Baca Billing Sync').all().map(i => i.json), 'account_id');
const creditBy = latestBy($('Baca Kredit Sync').all().map(i => i.json), 'account_id');
const now = Date.now();
const DAY = 24 * 3600 * 1000;

// 1) Order pending dari 3 hari terakhir: tanya status ke gateway asalnya. Lebih lama dari itu: tandai kedaluwarsa.
const pending = $('Baca Pembayaran Sync').all().map(i => i.json)
  .filter(x => x.order_id && x.status === 'pending' && (x.kind === 'checkout' || x.kind === 'topup') && x.account_id);
for (const known of pending.slice(0, 40)) {
  const age = now - new Date(known.createdAt || 0).getTime();
  if (age < 10 * 60 * 1000) continue;
  if (!gatewayReady(gatewayOf(known)) || age > 3 * DAY) {
    if (age > 3 * DAY) out.push({ json: { kind: 'payment', payment: Object.assign({}, known, { status: 'expire', note: 'kedaluwarsa (sinkron harian)' }) } });
    continue;
  }
  const r = await payStatus(known);
  if (!r.ok) {
    // 404 = pelanggan tidak pernah memilih metode bayar
    if (r.notFound && age > DAY) out.push({ json: { kind: 'payment', payment: Object.assign({}, known, { status: 'expire', note: 'tidak pernah dibayar' }) } });
    continue;
  }
  const res = applyPayment(r.norm, known, billingBy[String(known.account_id)], plans, creditBy[String(known.account_id)]);
  if (res.payment.status === known.status && !res.billing && !res.credits && !res.audits.length) continue;
  res.payment.note = res.payment.note || 'disinkron harian';
  out.push({ json: { kind: 'payment', payment: res.payment } });
  if (res.billing) { out.push({ json: { kind: 'billing', billing: res.billing } }); billingBy[String(known.account_id)] = res.billing; }
  if (res.credits) { out.push({ json: { kind: 'credits', credits: res.credits } }); creditBy[String(known.account_id)] = Object.assign({}, creditBy[String(known.account_id)], res.credits); }
  for (const a of res.audits) audit(a[0], a[1], a[2] + ' (sinkron)');
}

// 2) Trial yang habis: langsung turun ke Gratis (tanpa masa tenggang), ledger ditandai selesai.
//    Ledger tidak pernah dihapus: ID akun sosial di dalamnya tetap tidak bisa trial lagi.
//    Node "Baca Trial Sync" membaca seluruh ledger (bukan hanya yang aktif) supaya pemakaian ulang akun sosial bisa dideteksi.
const allTrials = $('Baca Trial Sync').all().map(i => i.json).filter(r => r && r.id);
const trialBy = {};
for (const t of allTrials) if (String(t.status || 'active') === 'active') trialBy[String(t.group_id)] = t;
// 2a) Celah "tautkan akun lama saat trial": grup B memulai trial dengan akun sosial baru, lalu menautkan akun yang
//     sudah pernah trial di grup lain. Akun yang ditautkan selama trial dicatat ke ledger (auth.me), jadi di sini
//     trial B dihentikan bila satu ID akun sosialnya sudah ada di ledger grup lain yang mulai lebih dulu.
const startedAt = (t) => new Date(t.started_at || t.createdAt || 0).getTime() || 0;
const trialSocial = (t) => String(t.social_ids || '').split(',').filter(Boolean);
for (const t of Object.values(trialBy)) {
  const cur = billingBy[String(t.group_id)];
  if (!cur || cur.status !== 'trial') continue;
  const mine = trialSocial(t);
  const clash = allTrials.find(o => String(o.group_id) !== String(t.group_id) && startedAt(o) < startedAt(t) && trialSocial(o).some(x => mine.includes(x)));
  if (!clash) continue;
  const shared = trialSocial(clash).filter(x => mine.includes(x));
  const b = billingRow(cur, cur.account_id);
  Object.assign(b, { plan: 'free', status: 'trial_ended', period_end: new Date(now).toISOString(), subscription_id: '', cancel_at_period_end: false,
    note: 'free trial dihentikan: akun sosial sudah pernah trial' });
  out.push({ json: { kind: 'billing', billing: b } });
  billingBy[String(cur.account_id)] = b;
  audit('trial_revoked', b.account_id, 'free trial dihentikan, akun ' + shared.join(' ') + ' sudah pernah trial di grup ' + clash.group_id);
}
for (const cur of Object.values(billingBy)) {
  if (cur.status !== 'trial') continue;
  const end = cur.period_end ? new Date(cur.period_end).getTime() : 0;
  if (end && end > now) continue;
  const b = billingRow(cur, cur.account_id);
  Object.assign(b, { plan: 'free', status: 'trial_ended', subscription_id: '', cancel_at_period_end: false });
  out.push({ json: { kind: 'billing', billing: b } });
  billingBy[String(cur.account_id)] = b;
  audit('trial_ended', b.account_id, 'free trial ' + cur.plan + ' selesai ' + new Date(end || now).toISOString().slice(0, 10));
}
// Ledger yang billing-nya sudah bukan trial lagi (habis atau sudah bayar) ditandai selesai; hadiah early access bukan konversi
for (const t of Object.values(trialBy)) {
  const b = billingBy[String(t.group_id)];
  if (!b || b.status !== 'trial') out.push({ json: { kind: 'trial', trial: { id: Number(t.id), status: b && b.status === 'active' && b.source !== 'beta' ? 'converted' : 'ended' } } });
}

// 3) Paket berbayar yang lewat masa aktif + tenggang turun ke Gratis
for (const cur of Object.values(billingBy)) {
  if (!cur.plan || cur.plan === 'free' || cur.status === 'trial') continue;
  const end = cur.period_end ? new Date(cur.period_end).getTime() : 0;
  if (end && end + GRACE_MS < now) {
    const b = billingRow(cur, cur.account_id);
    audit('plan_expired', b.account_id, b.plan + ' habis ' + new Date(end).toISOString().slice(0, 10) + ', turun ke Gratis');
    Object.assign(b, { plan: 'free', status: 'expired', subscription_id: '', cancel_at_period_end: false });
    out.push({ json: { kind: 'billing', billing: b } });
  }
}
return out;
