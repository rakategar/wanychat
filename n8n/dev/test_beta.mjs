#!/usr/bin/env node
// Uji unit mode beta (early access): status akses (lib_beta.js), gerbang Admin API & Posting API, form beta.apply
// (email ke tim), keputusan superadmin (setujui + paket hadiah + email link grup WhatsApp, tolak, tahan lagi, kirim ulang),
// setelan mode beta, dan daftar tab Early access.
//   node dev/test_beta.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const require = createRequire(import.meta.url)
const src = (f) => fs.readFileSync(path.join(CODE, f), 'utf8').replace(/^\/\/#include (\S+)$/gm, (_, g) => fs.readFileSync(path.join(CODE, g), 'utf8'))
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor

async function run(file, nodes, http = async () => ({ statusCode: 200, body: {} }), input = []) {
  const $ = (name) => {
    if (!(name in nodes)) throw new Error('node tidak ada di fixture: ' + name)
    const items = (Array.isArray(nodes[name]) ? nodes[name] : [nodes[name]]).map((json) => ({ json }))
    return { first: () => items[0] || { json: {} }, all: () => items, itemMatching: (i) => items[i] }
  }
  const fn = new AsyncFunction('$', '$input', '$getWorkflowStaticData', 'require', src(file))
  return (await fn.call({ helpers: { httpRequest: http } }, $, { all: () => input.map((json) => ({ json })), first: () => ({ json: input[0] || {} }) }, () => ({}), require)).map((i) => (i.binary ? { ...i.json, binary: i.binary } : i.json))
}
const lib = new Function('require', src('lib_beta.js') + '\nreturn { betaState, publicBeta, betaApplication, betaRecord, betaRowOf, userCreatedMs, betaAllowed, BETA_COLS };')(require)

let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 900))) }

const NOW = Date.now()
const iso = (ms) => new Date(ms).toISOString()
const DAY = 86400000
const SINCE = iso(NOW - 2 * DAY)
const future = iso(NOW + 30 * DAY)
const GID = 'u_' + 'a'.repeat(24)
const OTHER = 'u_' + 'b'.repeat(24)
const WA = 'https://chat.whatsapp.com/AbCdEfGh12345678'
const BETA_ON = [{ key: 'beta_mode', value: 'true' }, { key: 'beta_since', value: SINCE }, { key: 'beta_wa_link', value: WA }]
const S = (list) => Object.fromEntries(list.map((x) => [x.key, x.value]))
const APP = { name: 'Sari Kue', platform: 'instagram', social: '@sarikue', business: 'Jualan kue kering rumahan lewat Instagram.', agree: true }
const pendingRow = (extra = {}) => ({ id: 3, uid: GID, email: 'baru@test.id', name: 'Sari Kue', status: 'pending', platform: 'instagram', social: '@sarikue',
  business: 'Jualan kue kering rumahan lewat Instagram.', plan: '', note: '', applied_at: iso(NOW - 3600000), decided_at: null, ...extra })

// ---------------------------------------------------------------- lib_beta.js
console.log('Status akses (lib_beta.js)')
const u = { uid: GID, email: 'Baru@Test.id', name: 'Sari' }
const newMs = NOW - 3600000
const oldMs = NOW - 10 * DAY
let st = lib.betaState({}, u, null, newMs)
check('mode beta mati -> open, akses', st.status === 'open' && st.access === true && st.mode === false, st)
st = lib.betaState(S(BETA_ON), u, null, newMs)
check('mode beta, akun baru tanpa form -> form, ditahan', st.status === 'form' && st.access === false && st.mode === true, st)
st = lib.betaState(S(BETA_ON), u, null, oldMs)
check('akun yang dibuat sebelum beta_since -> legacy, akses', st.status === 'legacy' && st.access === true, st)
st = lib.betaState(S(BETA_ON), { ...u, email: 'AppReview@remot.in' }, null, newMs)
check('akun reviewer Meta (appreview@remot.in) selalu aktif', st.status === 'allow' && st.access, st)
st = lib.betaState(S(BETA_ON), { ...u, email: 'midtransreview@remot.in' }, lib.betaRowOf([pendingRow({ status: 'rejected' })], GID), newMs)
check('akun reviewer Midtrans tetap aktif walau ada baris ditolak', st.status === 'allow' && st.access, st)
st = lib.betaState(S(BETA_ON.concat([{ key: 'beta_allow', value: 'tim@remot.in, mitra@contoh.id' }])), { ...u, email: 'mitra@contoh.id' }, null, newMs)
check('email di beta_allow -> allow', st.status === 'allow' && st.access, st)
st = lib.betaState(S(BETA_ON), u, pendingRow(), newMs)
check('form terkirim -> pending, ditahan, applied', st.status === 'pending' && !st.access && st.applied, st)
st = lib.betaState(S(BETA_ON), u, pendingRow({ applied_at: null }), newMs)
check('baris pending tanpa applied_at (ditahan admin sebelum isi form) -> form', st.status === 'form' && !st.access, st)
st = lib.betaState(S(BETA_ON), u, pendingRow({ status: 'approved' }), newMs)
check('disetujui -> approved, akses', st.status === 'approved' && st.access, st)
st = lib.betaState(S(BETA_ON), u, pendingRow({ status: 'rejected' }), oldMs)
check('ditolak menang atas legacy (akun lama yang ditolak tetap ditahan)', st.status === 'rejected' && !st.access, st)
st = lib.betaState(S(BETA_ON), null, null, 0)
check('tanpa user -> tidak ada akses', !st.access, st)
check('baris terbaru (id terbesar) menang', lib.betaRowOf([pendingRow({ id: 2, status: 'rejected' }), pendingRow({ id: 9, status: 'approved' }), pendingRow({ id: 5 })], GID).status === 'approved')
check('waktu dibuat = createdAt paling awal milik uid', lib.userCreatedMs([{ uid: GID, createdAt: iso(NOW - DAY) }, { uid: GID, createdAt: iso(NOW - 5 * DAY) }, { uid: OTHER, createdAt: iso(NOW - 50 * DAY) }], GID) === NOW - 5 * DAY)
let pub = lib.publicBeta(lib.betaState(S(BETA_ON), u, pendingRow({ status: 'approved', note: 'rahasia admin' }), newMs), pendingRow({ status: 'approved', note: 'rahasia admin' }), S(BETA_ON))
check('publicBeta: link grup WA hanya untuk approved, catatan admin tidak bocor', pub.wa_link === WA && !JSON.stringify(pub).includes('rahasia') && pub.app.social === '@sarikue', pub)
pub = lib.publicBeta(lib.betaState(S(BETA_ON), { ...u, email: 'appreview@remot.in' }, null, newMs), null, S(BETA_ON))
check('publicBeta: reviewer tidak menerima link grup WA', pub.wa_link === '' && pub.app === null, pub)
pub = lib.publicBeta(lib.betaState(S(BETA_ON), u, pendingRow(), newMs), pendingRow(), S(BETA_ON))
check('publicBeta: pending tidak menerima link grup WA', pub.wa_link === '', pub)

let a = lib.betaApplication(APP, u)
check('form valid', a.app && a.app.platform === 'instagram' && a.app.name === 'Sari Kue', a)
check('form: nama kosong pakai nama akun', lib.betaApplication({ ...APP, name: '' }, u).app?.name === 'Sari')
check('form: platform tak dikenal ditolak', !!lib.betaApplication({ ...APP, platform: 'myspace' }, u).error)
check('form: username terlalu pendek ditolak', !!lib.betaApplication({ ...APP, social: '@a' }, u).error)
check('form: bisnis < 10 karakter ditolak', !!lib.betaApplication({ ...APP, business: 'kue' }, u).error)
check('form: tanpa centang persetujuan ditolak', !!lib.betaApplication({ ...APP, agree: 'true' }, u).error)
a = lib.betaApplication({ ...APP, name: 'Sari\n\tKue  ', social: '@sari\nkue', business: 'a'.repeat(5000) }, u)
check('form: baris baru di nama/username dibuang, bisnis dipotong 1000', a.app.name === 'Sari Kue' && a.app.social === '@sari kue' && a.app.business.length === 1000, a.app)
const rec = lib.betaRecord(u, null, { status: 'pending' })
check('betaRecord: semua kolom terisi (upsert tidak menimpa kolom dengan undefined)', lib.BETA_COLS.every((k) => k in rec) && rec.email === 'baru@test.id' && rec.applied_at === null, rec)

// ---------------------------------------------------------------- Admin API
console.log('Admin API: gerbang & form early access')
function apiNodes({ action, payload = {}, user = {}, created = iso(newMs), beta = [], settings = BETA_ON, billing = [] }) {
  const U = { id: 1, uid: GID, group_id: GID, email: 'baru@test.id', name: 'Sari', email_verified: true, createdAt: created, ...user }
  return {
    'Webhook API': { body: { action, payload }, headers: { origin: 'https://wanychat.test' } },
    'Baca Settings': [{ key: 'public_url', value: 'https://wanychat.test' }, { key: 'mail_from', value: 'halo@wanychat.test' }].concat(settings),
    'Cari Sesi': { token: 'h', user_id: GID, expires_at: future }, 'Baca User': [U], 'Baca Beta': beta.length ? beta : [{}],
    'Baca Akun Grup': [], 'Baca TikTok Grup': [], 'Baca Halaman FB Grup': [], 'Baca WhatsApp Grup': [], 'Cari WhatsApp': [],
    'Baca Billing Akun': billing, 'Baca Usage Akun': [], 'Baca Kredit': [], 'Baca Trial Grup': [], 'Baca Produk': [], 'Baca Metode Bayar': [],
    'Baca Media Grup': [], 'Baca Pesanan Grup': [], 'Baca Rules Akun': [],
  }
}
let out = await run('api_route.js', apiNodes({ action: 'auth.me' }))
check('auth.me akun baru: beta form, tanpa akses', out[0].route === 'direct' && out[0].response.ok && out[0].response.beta.status === 'form' && out[0].response.beta.access === false, out[0].response.beta)
for (const action of ['rules.list', 'billing.get', 'onboarding.save', 'accounts.switch', 'user.update', 'trial.start']) {
  out = await run('api_route.js', apiNodes({ action }))
  check(action + ' ditolak dengan beta_hold (403)', out[0].route === 'direct' && out[0].status === 403 && out[0].response.beta_hold === true && out[0].response.ok === false, out[0])
}
out = await run('api_route.js', apiNodes({ action: 'auth.logout' }))
check('auth.logout tetap boleh', out[0].route !== 'direct' || out[0].response.ok !== false, out[0])
out = await run('api_route.js', apiNodes({ action: 'rules.list', settings: [] }))
check('mode beta mati: aksi biasa jalan', !out[0].response.beta_hold, out[0])
out = await run('api_route.js', apiNodes({ action: 'rules.list', created: iso(oldMs) }))
check('akun lama (sebelum beta_since): aksi biasa jalan', !out[0].response.beta_hold, out[0])
out = await run('api_route.js', apiNodes({ action: 'rules.list', user: { email: 'appreview@remot.in' } }))
check('akun reviewer Meta: aksi biasa jalan', !out[0].response.beta_hold, out[0])
out = await run('api_route.js', apiNodes({ action: 'rules.list', user: { email: 'midtransreview@remot.in' } }))
check('akun reviewer Midtrans: aksi biasa jalan', !out[0].response.beta_hold, out[0])
out = await run('api_route.js', apiNodes({ action: 'rules.list', beta: [pendingRow({ status: 'approved' })] }))
check('disetujui: aksi biasa jalan', !out[0].response.beta_hold, out[0])

out = await run('api_route.js', apiNodes({ action: 'beta.apply', payload: APP }))
let m = out[0]
check('beta.apply pertama: route beta_apply, baris pending lengkap', m.route === 'beta_apply' && m.beta.status === 'pending' && m.beta.uid === GID && m.beta.social === '@sarikue' && !!m.beta.applied_at, m)
check('beta.apply pertama: tim dikabari ke contact@remot.in, Reply-To pendaftar', m.notify === true && m.mail && m.mail.to === 'contact@remot.in' && m.mail.reply_to === 'baru@test.id'
  && /Sari Kue/.test(m.mail.subject) && /sarikue/.test(m.mail.html) && /#\/admin\/beta/.test(m.mail.html), m.mail)
check('beta.apply pertama: respons status pending tanpa link grup', m.response.ok && m.response.beta.status === 'pending' && m.response.beta.access === false && m.response.beta.wa_link === '', m.response)
check('beta.apply: isi form di email di-escape', (await run('api_route.js', apiNodes({ action: 'beta.apply', payload: { ...APP, business: 'Kue <script>alert(1)</script> enak' } })))[0].mail.html.includes('&lt;script&gt;'))
out = await run('api_route.js', apiNodes({ action: 'beta.apply', payload: { ...APP, social: '@sarikue.official' }, beta: [pendingRow()] }))
m = out[0]
check('ubah data saat pending: tersimpan, applied_at tetap, tim tidak dikabari lagi', m.route === 'beta_apply' && m.beta.social === '@sarikue.official' && m.beta.applied_at === pendingRow().applied_at
  && m.notify === false && m.mail === null, m)
out = await run('api_route.js', apiNodes({ action: 'beta.apply', payload: APP, beta: [pendingRow({ applied_at: null, note: 'tahan' })] }))
check('baris ditahan admin tanpa form: kirim form = pendaftaran pertama (tim dikabari), catatan admin tetap', out[0].notify === true && out[0].beta.note === 'tahan', out[0])
out = await run('api_route.js', apiNodes({ action: 'beta.apply', payload: { ...APP, agree: false } }))
check('beta.apply tidak valid: 400 + pesan', out[0].route === 'direct' && out[0].status === 400 && /persetujuan/.test(out[0].response.error), out[0])
out = await run('api_route.js', apiNodes({ action: 'beta.apply', payload: APP, settings: [] }))
check('beta.apply saat mode beta mati: 409', out[0].status === 409, out[0])
out = await run('api_route.js', apiNodes({ action: 'beta.apply', payload: APP, beta: [pendingRow({ status: 'approved' })] }))
check('beta.apply saat sudah disetujui: 409', out[0].status === 409, out[0])
out = await run('api_route.js', apiNodes({ action: 'beta.apply', payload: APP, beta: [pendingRow({ status: 'rejected' })] }))
check('beta.apply saat ditolak: 409 (tidak bisa mengubah status sendiri)', out[0].status === 409 && !out[0].beta, out[0])
out = await run('api_route.js', apiNodes({ action: 'auth.me', beta: [pendingRow({ status: 'approved' })] }))
check('auth.me disetujui: link grup WhatsApp ada', out[0].response.beta.access && out[0].response.beta.wa_link === WA, out[0].response.beta)
out = await run('api_route.js', apiNodes({ action: 'auth.me', billing: [{ id: 1, account_id: GID, plan: 'pro', status: 'active', source: 'beta', period_end: future }], beta: [pendingRow({ status: 'approved' })] }))
check('hadiah beta tidak membuka free trial lagi', out[0].response.billing.trial.offer === false, out[0].response.billing.trial)

console.log('Posting API: gerbang')
function postNodes({ action = 'post.config', beta = [], created = iso(newMs), settings = BETA_ON } = {}) {
  return {
    'Webhook Posting': { body: { action, payload: {} }, headers: { origin: 'https://wanychat.test' } },
    'Baca Settings': [{ key: 'public_url', value: 'https://wanychat.test' }].concat(settings),
    'Cari Sesi': { token: 'h', user_id: GID, expires_at: future }, 'Baca User': [{ id: 1, uid: GID, group_id: GID, email: 'baru@test.id', createdAt: created }],
    'Baca Beta': beta.length ? beta : [{}], 'Baca Akun Grup': [], 'Baca TikTok Grup': [], 'Baca Halaman FB Grup': [], 'Baca Billing': [], 'Baca Posting': [], 'Baca Target': [], 'Baca Media': [],
  }
}
out = await run('post_route.js', postNodes())
check('Posting API: akun ditahan -> 403 beta_hold', out[0].status === 403 && out[0].response.beta_hold === true, out[0])
out = await run('post_route.js', postNodes({ beta: [pendingRow({ status: 'approved' })] }))
check('Posting API: disetujui -> jalan', out[0].response.ok === true, out[0])
out = await run('post_route.js', postNodes({ created: iso(oldMs) }))
check('Posting API: akun lama -> jalan', out[0].response.ok === true, out[0])

// ---------------------------------------------------------------- Superadmin
console.log('Superadmin: keputusan early access')
const PLANS = JSON.stringify([
  { id: 'free', name: 'Gratis', price: 0, dm: 100, ai: 0, rules: 2, accounts: 1 },
  { id: 'kreator', name: 'Kreator', price: 49000, dm: 1000, ai: 50, rules: 10, accounts: 1 },
  { id: 'pro', name: 'Pro', price: 99000, dm: 5000, ai: 300, rules: 50, accounts: 3 },
  { id: 'bisnis', name: 'Bisnis', price: 199000, dm: 20000, ai: 1000, rules: 200, accounts: 5, wa: 5 },
])
const USERS = [{ id: 1, uid: GID, group_id: GID, email: 'baru@test.id', name: 'Sari', createdAt: iso(newMs) },
  { id: 2, uid: OTHER, group_id: OTHER, email: 'lama@test.id', name: 'Lama', createdAt: iso(oldMs) }]
function saNodes({ action, payload = {}, beta = [pendingRow()], billing = [], settings = BETA_ON }) {
  return {
    'Webhook SA': { body: { action, payload }, headers: { 'x-wany-sa': '1', origin: 'https://wanychat.test', 'user-agent': 'UA' } },
    'Baca Settings': [{ key: 'public_url', value: 'https://wanychat.test' }, { key: 'mail_from', value: 'halo@wanychat.test' }, { key: 'plans', value: PLANS }].concat(settings),
    'Cari Sesi Admin': { token_hash: 'x', expires_at: future, ua: 'UA' },
    'Baca Billing': billing, 'Baca Kredit': [], 'Baca Users SA': USERS, 'Baca Beta SA': beta,
  }
}
const item = (o, route) => o.find((x) => x.route === route)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve', plan: 'pro', days: 30, note: 'kuliner' } }))
m = item(out, 'beta')
check('setujui: baris approved + decided_at + paket dicatat', m && m.beta.status === 'approved' && !!m.beta.decided_at && m.beta.plan === 'pro' && m.beta.note === 'kuliner' && m.beta.applied_at === pendingRow().applied_at, m)
check('setujui: billing Pro 30 hari, sumber beta', m.billing && m.billing.account_id === GID && m.billing.plan === 'pro' && m.billing.status === 'active' && m.billing.source === 'beta'
  && Math.abs(Date.parse(m.billing.period_end) - (NOW + 30 * DAY)) < 60000, m.billing)
check('setujui: email akses aktif berisi link grup WA + paket hadiah', m.mail && m.mail.to === 'baru@test.id' && m.mail.html.includes(WA) && /Pro/.test(m.mail.html) && /aktif/i.test(m.mail.subject), m.mail)
check('setujui: respons + audit', m.response.ok && m.response.billing_changed && m.response.mailed && !!item(out, 'audit'), m.response)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve', plan: 'none', send_mail: false } }))
m = item(out, 'beta')
check('setujui tanpa paket & tanpa email', m.beta.status === 'approved' && m.billing === null && m.mail === null && m.beta.plan === '', m)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve', plan: 'pro', days: 30 },
  billing: [{ id: 1, account_id: GID, plan: 'bisnis', status: 'active', source: 'midtrans', period_end: future }] }))
m = item(out, 'beta')
check('setujui saat berlangganan berbayar: billing tidak diubah + peringatan', m.billing === null && /tidak diubah/.test(m.response.warning) && m.beta.status === 'approved', m)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve', plan: 'kreator', days: 14 },
  billing: [{ id: 1, account_id: GID, plan: 'pro', status: 'trial', source: 'trial', period_end: future, note: 'catatan lama' }] }))
m = item(out, 'beta')
check('setujui saat free trial: diganti paket hadiah, catatan lama tetap', m.billing.plan === 'kreator' && m.billing.status === 'active' && m.billing.source === 'beta' && /catatan lama/.test(m.billing.note), m.billing)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve', plan: 'pro', days: 30 }, settings: [{ key: 'beta_mode', value: 'true' }, { key: 'beta_since', value: SINCE }] }))
m = item(out, 'beta')
check('setujui tanpa link grup WA: email tetap terkirim + peringatan', m.mail && !m.mail.html.includes('chat.whatsapp.com') && /Link grup WhatsApp belum diisi/.test(m.response.warning), m.response)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve', plan: 'free' } }))
check('paket gratis bukan hadiah: 400', out[0].route === 'direct' && out[0].status === 400, out[0])
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve', plan: 'pro', days: 999 } }))
check('lama > 365 hari: 400', out[0].status === 400, out[0])
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: 'u_zz', decision: 'approve' } }))
check('uid tidak valid: 400', out[0].status === 400, out[0])
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: 'u_' + 'c'.repeat(24), decision: 'approve' } }))
check('akun tidak ada: 404', out[0].status === 404, out[0])

const gift = [{ id: 1, account_id: GID, plan: 'pro', status: 'active', source: 'beta', period_end: future, note: 'peserta beta 30 hari' }]
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'reject' }, beta: [pendingRow({ status: 'approved', plan: 'pro' })], billing: gift }))
m = item(out, 'beta')
check('tolak peserta beta: status rejected, paket hadiah dihentikan, tanpa email', m.beta.status === 'rejected' && m.billing.plan === 'free' && m.billing.status === 'expired' && m.mail === null
  && /^akses beta dicabut/.test(m.billing.note), m)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'pending' }, beta: [pendingRow({ status: 'rejected' })],
  billing: [{ id: 1, account_id: GID, plan: 'bisnis', status: 'active', source: 'midtrans', period_end: future }] }))
m = item(out, 'beta')
check('tahan lagi: kembali pending, paket berbayar tidak disentuh', m.beta.status === 'pending' && m.billing === null, m)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'pending' }, beta: [] }))
m = item(out, 'beta')
check('tahan akun yang belum isi form: baris dibuat tanpa applied_at (tetap form)', m.beta.status === 'pending' && m.beta.applied_at === null && m.beta.email === 'baru@test.id'
  && lib.betaState(S(BETA_ON), USERS[0], m.beta, newMs).status === 'form', m.beta)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve', plan: 'pro', days: 7 }, beta: [pendingRow({ status: 'approved' })], billing: gift }))
m = item(out, 'beta')
check('setujui ulang peserta beta: catatan billing diganti, bukan ditumpuk', m.billing.note === 'peserta beta 7 hari', m.billing.note)

out = await run('sa_auth.js', saNodes({ action: 'sa.beta.resend', payload: { uid: GID }, beta: [pendingRow({ status: 'approved' })], billing: gift }))
m = item(out, 'mail')
check('kirim ulang email ke peserta disetujui', m && m.mail.to === 'baru@test.id' && m.mail.html.includes(WA) && m.response.ok, m)
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.resend', payload: { uid: GID } }))
check('kirim ulang ke yang belum disetujui: 400', out[0].status === 400, out[0])

console.log('Panduan undangan penguji (PDF di email persetujuan)')
out = await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve', plan: 'pro', days: 30 } }))
const appr = item(out, 'beta')
const PDFS = ['https://wanychat.test/panduan/undangan-penguji-instagram.pdf', 'https://wanychat.test/panduan/undangan-penguji-facebook.pdf']
check('setujui: email memuat link 2 panduan + akun tujuan undangan', PDFS.every((x) => appr.mail.html.includes(x) && appr.mail.text.includes(x)) && /akun Instagram @sarikue/.test(appr.mail.text), appr.mail.text)
check('setujui: 2 PDF diminta dilampirkan', JSON.stringify(appr.mail.attach.map((x) => x.url)) === JSON.stringify(PDFS), appr.mail.attach)
check('file panduan ada di web/public', PDFS.every((x) => fs.readFileSync(path.join(CODE, '../../web/public', new URL(x).pathname)).subarray(0, 5).toString() === '%PDF-'))
check('kirim ulang: PDF ikut dilampirkan', item(await run('sa_auth.js', saNodes({ action: 'sa.beta.resend', payload: { uid: GID }, beta: [pendingRow({ status: 'approved' })] })), 'mail').mail.attach.length === 2)
const tt = item(await run('sa_auth.js', saNodes({ action: 'sa.beta.decide', payload: { uid: GID, decision: 'approve' }, beta: [pendingRow({ platform: 'tiktok', social: '@tok' })] })), 'beta')
check('pendaftar TikTok: tidak menyebut username TikTok sebagai tujuan undangan', /akun media sosialmu/.test(tt.mail.text) && !tt.mail.text.includes('@tok'), tt.mail.text)
const pdf = Buffer.from('%PDF-1.4 isi')
let calls = 0
const okHttp = async () => { calls++; return { statusCode: 200, body: pdf } }
// Jalur keputusan: item masuk = baris tabel billing (tanpa mail), email diambil dari Cek Admin
let att = await run('mail_attach.js', { 'Cek Admin': out }, okHttp, [{ id: 7, account_id: GID }])
check('lampiran: jalur keputusan mengambil email dari Cek Admin, 2 PDF biner', att.length === 1 && att[0].mail.to === 'baru@test.id' && att[0].mail.attachments === 'panduan_instagram,panduan_facebook'
  && Buffer.from(att[0].binary.panduan_facebook.data, 'base64').equals(pdf) && att[0].binary.panduan_instagram.fileName === 'Panduan Undangan Penguji Instagram.pdf' && att[0].attach_error === '', att)
calls = 0
att = await run('mail_attach.js', { 'Cek Admin': out }, okHttp, [{ route: 'mail', mail: { to: 'a@b.id', subject: 'Promo' } }, { route: 'mail', mail: { to: 'c@d.id', subject: 'Promo' } }])
check('lampiran: email lain (pengumuman, tes) lewat apa adanya tanpa unduhan', att.length === 2 && calls === 0 && att.every((x) => !x.binary && x.mail.attachments === '') && att[1].mail.to === 'c@d.id', att)
att = await run('mail_attach.js', { 'Cek Admin': out }, async ({ url }) => (url.includes('facebook') ? { statusCode: 200, body: Buffer.from('<html>verifikasi') } : { statusCode: 200, body: pdf }), [appr])
check('lampiran: respons bukan PDF dilewati, email tetap dikirim + attach_error', att[0].mail.attachments === 'panduan_instagram' && !att[0].binary.panduan_facebook && /bukan PDF/.test(att[0].attach_error), att[0].attach_error)
att = await run('mail_attach.js', { 'Cek Admin': out }, async () => { throw new Error('timeout') }, [appr])
check('lampiran: jaringan gagal total, email tetap dikirim tanpa lampiran', att.length === 1 && att[0].mail.attachments === '' && !att[0].binary && /timeout/.test(att[0].attach_error), att[0])

console.log('Superadmin: setelan mode beta')
const saved = (o) => Object.fromEntries(o.filter((x) => x.route === 'settings_save').map((x) => [x.key, x.value]))
out = await run('sa_auth.js', saNodes({ action: 'sa.settings.save', payload: { values: { beta_mode: 'true' } }, settings: [] }))
let sv = saved(out)
check('nyalakan pertama kali: beta_since otomatis = sekarang', sv.beta_mode === 'true' && Math.abs(Date.parse(sv.beta_since) - NOW) < 60000, sv)
out = await run('sa_auth.js', saNodes({ action: 'sa.settings.save', payload: { values: { beta_since: '' } } }))
sv = saved(out)
check('beta_since dikosongkan saat mode menyala: diisi ulang sekarang (akun lama tidak ikut tertahan)', Math.abs(Date.parse(sv.beta_since) - NOW) < 60000, sv)
out = await run('sa_auth.js', saNodes({ action: 'sa.settings.save', payload: { values: { beta_since: '2020-01-01T00:00:00.000Z' } } }))
check('beta_since tanggal lampau boleh (menahan akun lama juga)', saved(out).beta_since === '2020-01-01T00:00:00.000Z', out)
out = await run('sa_auth.js', saNodes({ action: 'sa.settings.save', payload: { values: { beta_mode: 'false' } } }))
check('matikan mode beta: beta_since tidak diubah', saved(out).beta_mode === 'false' && !('beta_since' in saved(out)), saved(out))
for (const [k, v] of [['beta_wa_link', 'https://evil.example/chat'], ['beta_plan', 'free'], ['beta_days', '0'], ['beta_allow', 'bukan-email'], ['beta_since', 'kemarin']]) {
  out = await run('sa_auth.js', saNodes({ action: 'sa.settings.save', payload: { values: { [k]: v } } }))
  check('nilai tidak valid ditolak: ' + k + '=' + v, out[0].route === 'direct' && out[0].status === 400, out[0])
}
out = await run('sa_auth.js', saNodes({ action: 'sa.settings.save', payload: { values: { beta_wa_link: WA, beta_plan: 'bisnis', beta_days: '30', beta_allow: 'tim@remot.in, mitra@contoh.id' } }, settings: [] }))
check('setelan beta valid tersimpan', Object.keys(saved(out)).sort().join() === 'beta_allow,beta_days,beta_plan,beta_wa_link', saved(out))

console.log('Superadmin: tab Early access & daftar pengguna')
function dataNodes(action, { beta = [pendingRow()], settings = BETA_ON, users = USERS } = {}) {
  return {
    'Cek Admin': { action, params: {} },
    'Baca Settings': [{ key: 'public_url', value: 'https://wanychat.test' }, { key: 'plans', value: PLANS }].concat(settings),
    'Baca Akun SA': [], 'Baca Billing': [{ id: 1, account_id: GID, plan: 'pro', status: 'active', source: 'beta', period_end: future }], 'Baca Usage SA': [], 'Baca Pembayaran SA': [],
    'Baca Rules SA': [], 'Baca Events SA': [], 'Baca Audit SA': [], 'Baca Kredit': [], 'Baca Users SA': users.map((x) => ({ ...x })), 'Baca TikTok SA': [], 'Baca Beta SA': beta,
    'Baca Halaman FB SA': [], 'Baca WhatsApp SA': [], 'Baca Trial SA': [],
  }
}
const NEW2 = 'u_' + 'd'.repeat(24)
const users3 = USERS.concat([{ id: 3, uid: NEW2, group_id: NEW2, email: 'belum@test.id', name: 'Belum', createdAt: iso(NOW - 600000) }])
out = await run('sa_data.js', dataNodes('sa.beta', { users: users3 }))
let v = out[0].response.beta
check('sa.beta: mode, link, paket bawaan, akun selalu aktif', v.mode === true && v.wa_link === WA && v.plan === 'pro' && v.days === 30 && v.always.includes('appreview@remot.in'), v)
check('sa.beta: pendaftar pending + akun baru belum isi form, akun lama tidak masuk daftar', v.list.length === 2 && v.counts.pending === 1 && v.counts.form === 1
  && !v.list.some((x) => x.uid === OTHER), v.list.map((x) => [x.email, x.status]))
const row = v.list.find((x) => x.uid === GID)
check('sa.beta: isi form + billing ditampilkan', row.business.startsWith('Jualan') && row.platform === 'instagram' && row.billing.source === 'beta' && row.access_now === false, row)
check('sa.beta: daftar paket hadiah tanpa Gratis', out[0].response.plans.every((p) => p.id !== 'free') && out[0].response.plans.length === 3, out[0].response.plans)
out = await run('sa_data.js', dataNodes('sa.beta', { users: users3, settings: [{ key: 'beta_mode', value: 'false' }, { key: 'beta_since', value: SINCE }] }))
v = out[0].response.beta
check('sa.beta saat mode mati: daftar tetap bisa dikelola, akses sekarang terbuka', v.mode === false && v.list.length === 2 && v.list.every((x) => x.access_now === true), v.list)
out = await run('sa_data.js', dataNodes('sa.users', { users: users3 }))
const ub = Object.fromEntries(out[0].response.users.filter((x) => x.uid).map((x) => [x.uid, x.beta]))
check('sa.users: status early access per akun', ub[GID] === 'pending' && ub[OTHER] === 'legacy' && ub[NEW2] === 'form', ub)
out = await run('sa_data.js', dataNodes('sa.overview', { users: users3 }))
check('sa.overview: jumlah pendaftar menunggu review', out[0].response.overview.totals.beta_pending === 1, out[0].response.overview.totals)

console.log('Katalog publik')
out = await run('plans_public.js', { 'Baca Settings Paket': [{ key: 'beta_mode', value: 'true' }] })
check('plans.json: beta = true saat mode beta menyala', out[0].beta === true || out[0].response?.beta === true || JSON.stringify(out[0]).includes('"beta":true'), out[0])

console.log(failN ? `\n${pass} lulus, ${failN} GAGAL` : `\nOK ${pass} tes early access`)
process.exit(failN ? 1 : 0)
