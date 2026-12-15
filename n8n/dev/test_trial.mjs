#!/usr/bin/env node
// Uji unit free trial: aturan kelayakan (lib_trial.js), paket efektif selama/sesudah trial (lib_plans.js),
// dan trial_start.js dengan ledger tiruan.   node dev/test_trial.mjs
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const require = createRequire(import.meta.url)
const src = (f) => fs.readFileSync(path.join(CODE, f), 'utf8').replace(/^\/\/#include (\S+)$/gm, (_, g) => fs.readFileSync(path.join(CODE, g), 'utf8'))
const lib = new Function('require', src('lib_plans.js') + src('lib_user.js') + src('lib_trial.js') +
  '\nreturn { trialCheck, trialEmailKey, trialDeviceKey, trialIpKey, loadTrial, loadPlans, effectivePlan, joinSocial, waPhoneKey, trialChoices };')(require)
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
async function runStart(req, ledger) {
  const nodes = { 'Proses Permintaan': { trial_req: req }, 'Baca Semua Trial': ledger }
  const $ = (n) => { const items = [].concat(nodes[n]).map((json) => ({ json })); return { first: () => items[0], all: () => items } }
  return (await new AsyncFunction('$', 'require', src('trial_start.js'))($, require))[0].json
}

let pass = 0
const t = (name, fn) => Promise.resolve().then(fn).then(() => { pass++; console.log('ok  ', name) }, (e) => { console.error('GAGAL', name, '\n', e); process.exitCode = 1 })

const cfg = lib.loadTrial({})
const plans = lib.loadPlans({})
const DAY = 86400000
const u = (o) => Object.assign({ uid: 'u_a', group_id: 'u_a', email: 'rina.toko@gmail.com', email_verified: true, google_sub: '' }, o)
const base = (o) => Object.assign({ cfg, user: u(), billing: null, social: ['ig:111'], emailKey: lib.trialEmailKey('rina.toko@gmail.com'),
  deviceKey: lib.trialDeviceKey('a'.repeat(32)), ipKey: lib.trialIpKey('1.2.3.4'), ledger: [] }, o)
const row = (o) => Object.assign({ id: 1, group_id: 'u_old', user_id: 'u_old', email_key: 'x', device: 'y', ip_key: 'z', social_ids: ',ig:999,', createdAt: new Date().toISOString() }, o)

await t('pengguna baru dengan akun IG lolos', () => assert.equal(lib.trialCheck(base()).ok, true))
await t('trial mati lewat setting', () => assert.equal(lib.trialCheck(base({ cfg: lib.loadTrial({ trial: '{"enabled":false}' }) })).code, 'disabled'))
await t('email belum terverifikasi ditolak', () => assert.equal(lib.trialCheck(base({ user: u({ email_verified: false }) })).code, 'unverified'))
await t('login Google dianggap terverifikasi', () => assert.equal(lib.trialCheck(base({ user: u({ email_verified: false, google_sub: '1' }) })).ok, true))
await t('email sekali pakai ditolak', () => assert.equal(lib.trialCheck(base({ user: u({ email: 'a@mailinator.com' }) })).code, 'disposable'))
await t('belum ada akun sosial ditolak', () => assert.equal(lib.trialCheck(base({ social: [] })).code, 'no_account'))
await t('grup yang sudah pernah trial ditolak', () => assert.equal(lib.trialCheck(base({ ledger: [row({ group_id: 'u_a' })] })).code, 'used'))
await t('akun IG yang pernah trial di akun Google lain ditolak', () =>
  assert.equal(lib.trialCheck(base({ ledger: [row({ social_ids: ',ig:111,tt:abc,' })] })).code, 'social_used'))
await t('akun TikTok yang pernah trial ditolak', () =>
  assert.equal(lib.trialCheck(base({ social: ['tt:abc'], ledger: [row({ social_ids: ',ig:5,tt:abc,' })] })).code, 'social_used'))
await t('ID akun mirip tidak salah cocok (ig:11 vs ig:111)', () =>
  assert.equal(lib.trialCheck(base({ ledger: [row({ social_ids: ',ig:11,' })] })).ok, true))
await t('alias Gmail (titik dan +tag) dianggap email yang sama', () => {
  const k = lib.trialEmailKey('Rina.Toko+promo@googlemail.com')
  assert.equal(k, lib.trialEmailKey('rinatoko@gmail.com'))
  assert.equal(lib.trialCheck(base({ ledger: [row({ email_key: k })] })).code, 'email_used')
})
await t('titik di email non-Gmail tetap dibedakan', () => assert.notEqual(lib.trialEmailKey('a.b@yahoo.com'), lib.trialEmailKey('ab@yahoo.com')))
await t('perangkat yang sama ditolak', () =>
  assert.equal(lib.trialCheck(base({ ledger: [row({ device: lib.trialDeviceKey('a'.repeat(32)) })] })).code, 'device_used'))
await t('ID perangkat tidak valid diabaikan', () => assert.equal(lib.trialDeviceKey('<script>'), ''))
await t('batas IP: 3 trial dalam 30 hari ditolak, yang lama tidak dihitung', () => {
  const ip = lib.trialIpKey('1.2.3.4')
  const recent = [1, 2, 3].map((i) => row({ id: i, ip_key: ip, social_ids: ',ig:' + i + '0,' }))
  assert.equal(lib.trialCheck(base({ ledger: recent })).code, 'ip_limit')
  const old = recent.map((r) => Object.assign({}, r, { createdAt: new Date(Date.now() - 40 * DAY).toISOString() }))
  assert.equal(lib.trialCheck(base({ ledger: old })).ok, true)
})
await t('pernah berlangganan ditolak', () =>
  assert.equal(lib.trialCheck(base({ billing: { plan: 'free', status: 'expired', last_order_id: 'WNY1', source: 'doku' } })).code, 'paid_before'))
await t('paket berbayar aktif ditolak', () =>
  assert.equal(lib.trialCheck(base({ billing: { plan: 'pro', status: 'active', period_end: new Date(Date.now() + DAY).toISOString() } })).code, 'paid'))

await t('selama trial: fitur Pro, kuota dibatasi', () => {
  const p = lib.effectivePlan({ plan: 'pro', status: 'trial', period_end: new Date(Date.now() + DAY).toISOString() }, plans, cfg)
  assert.equal(p.id, 'pro'); assert.equal(p.persona, true); assert.equal(p.dm, 1000); assert.equal(p.ai, 100); assert.equal(p.posts, 30); assert.equal(p.trial, true)
})
await t('trial habis langsung Gratis (tanpa masa tenggang)', () =>
  assert.equal(lib.effectivePlan({ plan: 'pro', status: 'trial', period_end: new Date(Date.now() - 60000).toISOString() }, plans, cfg).id, 'free'))
await t('paket berbayar biasa tetap punya masa tenggang', () =>
  assert.equal(lib.effectivePlan({ plan: 'pro', status: 'active', period_end: new Date(Date.now() - DAY).toISOString() }, plans, cfg).id, 'pro'))

const req = { gid: 'u_a', uid: 'u_a', user: u(), billing: null, social: ['ig:111', 'tt:abc'], plan: 'pro', plan_name: 'Pro', cfg,
  emailKey: lib.trialEmailKey('rina.toko@gmail.com'), deviceKey: lib.trialDeviceKey('b'.repeat(32)), ipKey: lib.trialIpKey('9.9.9.9') }
await t('trial_start: billing trial 14 hari + ledger berisi semua akun sosial', async () => {
  const r = await runStart(req, [{}])
  assert.equal(r.ok, true)
  assert.equal(r.billing.status, 'trial'); assert.equal(r.billing.plan, 'pro'); assert.equal(r.billing.source, 'trial')
  const days = (new Date(r.billing.period_end) - Date.now()) / DAY
  assert.ok(days > 13.9 && days <= 14)
  assert.equal(r.trial.social_ids, ',ig:111,tt:abc,')
  assert.equal(r.trial.group_id, 'u_a')
})
await t('trial_start: ditolak bila ledger sudah memuat akun IG', async () => {
  const r = await runStart(req, [row({ social_ids: ',ig:111,' })])
  assert.equal(r.ok, false); assert.equal(r.response.code, 'social_used')
})
async function runSync(billing, trials) {
  const nodes = { 'Baca Settings Sync': [{}], 'Baca Billing Sync': billing, 'Baca Pembayaran Sync': [{}], 'Baca Kredit Sync': [{}], 'Baca Trial Sync': trials }
  const $ = (n) => { const items = [].concat(nodes[n]).map((json) => ({ json })); return { first: () => items[0], all: () => items } }
  return (await new AsyncFunction('$', 'require', src('billing_sync.js')).call({ helpers: {} }, $, require)).map((i) => i.json)
}
await t('sinkron harian: trial habis -> Gratis (trial_ended), ledger selesai, tidak dihapus', async () => {
  const out = await runSync([{ id: 1, account_id: 'u_a', plan: 'pro', status: 'trial', period_end: new Date(Date.now() - 1000).toISOString(), source: 'trial' }],
    [{ id: 7, group_id: 'u_a', status: 'active', social_ids: ',ig:1,' }])
  const b = out.find((x) => x.kind === 'billing').billing
  assert.equal(b.plan, 'free'); assert.equal(b.status, 'trial_ended'); assert.equal(b.source, 'trial')
  assert.deepEqual(out.find((x) => x.kind === 'trial').trial, { id: 7, status: 'ended' })
  assert.ok(out.some((x) => x.kind === 'audit' && x.action === 'trial_ended'))
})
await t('sinkron harian: trial masih berjalan tidak diubah', async () => {
  const out = await runSync([{ id: 1, account_id: 'u_a', plan: 'pro', status: 'trial', period_end: new Date(Date.now() + DAY).toISOString() }],
    [{ id: 7, group_id: 'u_a', status: 'active' }])
  assert.equal(out.length, 0)
})
await t('sinkron harian: trial yang sudah bayar ditandai converted', async () => {
  const out = await runSync([{ id: 1, account_id: 'u_a', plan: 'pro', status: 'active', period_end: new Date(Date.now() + 40 * DAY).toISOString(), source: 'doku' }],
    [{ id: 7, group_id: 'u_a', status: 'active' }])
  assert.deepEqual(out.find((x) => x.kind === 'trial').trial, { id: 7, status: 'converted' })
})

await t('trial bawaan = paket Kreator 14 hari, tanpa WhatsApp', () => {
  assert.equal(cfg.plan, 'kreator'); assert.equal(cfg.days, 14)
  const p = lib.effectivePlan({ plan: 'kreator', status: 'trial', period_end: new Date(Date.now() + DAY).toISOString() }, plans, cfg)
  assert.equal(p.id, 'kreator'); assert.equal(p.trial, true); assert.equal(p.wa, 0)
})
await t('nomor WhatsApp dinormalisasi (0811 = +62 811)', () => {
  assert.equal(lib.waPhoneKey('+62 811-2345-678'), 'wn:628112345678')
  assert.equal(lib.waPhoneKey('0811 2345 678'), 'wn:628112345678')
  assert.equal(lib.waPhoneKey(''), '')
})
await t('nomor WhatsApp yang pernah trial (ID nomor baru) ditolak', () =>
  assert.equal(lib.trialCheck(base({ social: ['wa:2', 'wn:628112345678'], ledger: [row({ social_ids: ',wa:1,wn:628112345678,' })] })).code, 'social_used'))
await t('sinkron harian: akun lama ditautkan saat trial grup baru -> trial dihentikan', async () => {
  const out = await runSync([{ id: 1, account_id: 'u_b', plan: 'kreator', status: 'trial', period_end: new Date(Date.now() + 5 * DAY).toISOString(), source: 'trial' }],
    [{ id: 3, group_id: 'u_a', status: 'ended', social_ids: ',ig:1,', started_at: new Date(Date.now() - 30 * DAY).toISOString() },
      { id: 8, group_id: 'u_b', status: 'active', social_ids: ',ig:2,ig:1,', started_at: new Date(Date.now() - 2 * DAY).toISOString() }])
  const b = out.find((x) => x.kind === 'billing').billing
  assert.equal(b.plan, 'free'); assert.equal(b.status, 'trial_ended')
  assert.ok(out.some((x) => x.kind === 'audit' && x.action === 'trial_revoked' && /ig:1/.test(x.detail)))
  assert.deepEqual(out.find((x) => x.kind === 'trial').trial, { id: 8, status: 'ended' })
})
await t('sinkron harian: grup lain yang mulai belakangan tidak menghentikan trial yang lebih dulu', async () => {
  const out = await runSync([{ id: 1, account_id: 'u_a', plan: 'kreator', status: 'trial', period_end: new Date(Date.now() + 5 * DAY).toISOString(), source: 'trial' }],
    [{ id: 3, group_id: 'u_a', status: 'active', social_ids: ',ig:1,', started_at: new Date(Date.now() - 3 * DAY).toISOString() },
      { id: 8, group_id: 'u_b', status: 'ended', social_ids: ',ig:1,', started_at: new Date(Date.now() - 1 * DAY).toISOString() }])
  assert.equal(out.filter((x) => x.kind === 'billing').length, 0)
})

await t('trial bisa Kreator atau Pro (setting lama "pro" tetap menawarkan keduanya)', () => {
  assert.deepEqual(lib.trialChoices(plans, cfg).map((x) => x.id), ['kreator', 'pro'])
  const old = lib.loadTrial({ trial: '{"plan":"pro"}' })
  assert.deepEqual(old.plans, ['kreator', 'pro'])
  const only = lib.loadTrial({ trial: '{"plans":["pro"]}' })
  assert.deepEqual(lib.trialChoices(plans, only).map((x) => x.id), ['pro'])
  const p = lib.effectivePlan({ plan: 'pro', status: 'trial', period_end: new Date(Date.now() + DAY).toISOString() }, plans, cfg)
  assert.equal(p.id, 'pro'); assert.equal(p.trial, true); assert.equal(p.dm, 1000); assert.equal(p.wa, 0)
})

console.log(`\n${pass} uji lulus`)
