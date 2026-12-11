#!/usr/bin/env node
// Uji unit WhatsApp Business Platform (Cloud API resmi): menjalankan code/wa_process.js dan wa_ai_send.js
// dengan Graph API tiruan (tanpa n8n, tanpa nomor WhatsApp asli).
//   node dev/test_wa.mjs
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'

const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const require = createRequire(import.meta.url)
const src = (f) => fs.readFileSync(path.join(CODE, f), 'utf8').replace(/^\/\/#include (\S+)$/gm, (_, g) => fs.readFileSync(path.join(CODE, g), 'utf8'))
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor

async function run(file, nodes, http, { sd = {}, input = [] } = {}) {
  const $ = (name) => {
    if (!(name in nodes)) throw new Error('node tidak ada di fixture: ' + name)
    const items = (Array.isArray(nodes[name]) ? nodes[name] : [nodes[name]]).map((json) => ({ json }))
    return { first: () => items[0] || { json: {} }, all: () => items, itemMatching: (i) => items[i] }
  }
  const inp = input.map((json) => ({ json }))
  const fn = new AsyncFunction('$', '$input', '$getWorkflowStaticData', 'require', src(file))
  return (await fn.call({ helpers: { httpRequest: http } }, $, { all: () => inp, first: () => inp[0] || { json: {} } }, () => sd, require)).map((i) => i.json)
}

function fakeGraph(routes = {}) {
  const api = { calls: [] }
  api.http = async (o) => {
    const url = o.url.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, '')
    api.calls.push({ method: o.method, path: url, qs: o.qs || {}, body: o.body, auth: (o.headers || {}).Authorization })
    for (const [k, v] of Object.entries(routes)) {
      const [m, re] = k.split(' ')
      if (m === o.method && new RegExp('^' + re + '$').test(url)) return typeof v === 'function' ? v(o) : v
    }
    if (o.method === 'POST' && /\/messages$/.test(url)) return { statusCode: 200, body: o.body.status ? { success: true } : { messages: [{ id: 'wamid.out' }] } }
    return { statusCode: 200, body: { success: true } }
  }
  api.find = (method, re) => api.calls.filter((c) => c.method === method && re.test(c.path))
  api.sends = () => api.find('POST', /\/messages$/).filter((c) => !c.body.status)
  return api
}

let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 600))) }
const logs = (out, t) => out.filter((x) => x.kind === 'log' && x.type === t)

const GID = 'u_' + 'a'.repeat(24)
const PN = '1060000000000001'
const PN2 = '1060000000000002'
const future = new Date(Date.now() + 30 * 86400000).toISOString()
const kreator = [{ id: 1, account_id: GID, plan: 'kreator', period_end: future }]
const SECRET = 'b'.repeat(32)
const settings = [{ key: 'fb_app_secret', value: SECRET }, { key: 'media_public_base', value: 'https://media.wanychat.test/' }]
const wa = (id = PN, extra = {}) => ({ id: Number(id.slice(-3)), phone_number_id: id, waba_id: '2000000000001', display_phone: '+62 811-0000-000' + id.slice(-1),
  owner_id: GID, access_token: 'EAAtok' + id.slice(-1), connected_at: '2026-11-0' + id.slice(-1) + 'T00:00:00Z', ai_enabled: true, ...extra })
const rule = (id, extra = {}) => ({ id, account_id: PN, channel: 'dm', active: true, name: 'R' + id, keywords: 'harga', match_mode: 'contains',
  dm_message: 'Halo {nama}, ini daftar harganya', dm_button_title: '', dm_content: '', ai_fallback: false, ai_context: '', ...extra })
const aiRule = (extra = {}) => rule(9, { keywords: '', dm_message: '', ai_fallback: true, ai_context: 'Toko kaos polos.', ...extra })
const textMsg = (id, body, from = '6281234567890') => ({ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } })
const waBody = (messages, { pn = PN, statuses, name = 'Budi' } = {}) => ({ object: 'whatsapp_business_account', entry: [{ id: '2000000000001', changes: [{ field: 'messages',
  value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '628110000000', phone_number_id: pn },
    contacts: messages && messages.length ? [{ profile: { name }, wa_id: messages[0].from }] : undefined, messages, statuses } }] }] })
const products = [
  { id: 1, owner_id: GID, sku: 'KP-01', name: 'Kaos Polos Hitam', price: 75000, stock: 3, unit: 'pcs', active: true },
  { id: 2, owner_id: GID, sku: 'KP-02', name: 'Kaos Polos Putih', price: 75000, stock: 0, unit: 'pcs', active: true },
]
const methods = [
  { id: 1, owner_id: GID, kind: 'bank', label: 'BCA', account_no: '1234567890', account_name: 'Toko Kaos', active: true },
  { id: 2, owner_id: GID, kind: 'qris', label: 'QRIS Toko', image: 'md1', image_key: 'u/qris.jpg', active: true },
]

function fixture({ body, secret = SECRET, rules = [rule(1)], accounts = [wa()], billing = kreator, usage = [], credits = [], history = [], extraSettings = [] }) {
  const raw = JSON.stringify(body)
  const signature = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex')
  return {
    'Ambil Body Mentah': { raw, signature }, 'Baca Settings': settings.concat(extraSettings), 'Baca WhatsApp': accounts,
    'Baca Akun IG': [], 'Baca Akun TikTok': [], 'Baca Halaman FB': [], 'Baca Rules': rules, 'Baca Billing': billing, 'Baca Usage': usage,
    'Baca Kredit': credits, 'Baca Produk': products, 'Baca Metode Bayar': methods, 'Baca Riwayat WA': history,
  }
}

console.log('WhatsApp: keyword automasi -> balasan teks')
let api = fakeGraph()
let out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.1', 'Kak HARGA berapa?')]) }), api.http)
let s = api.sends()
check('balas ke nomor pengirim lewat /{phone_number_id}/messages', s.length === 1 && s[0].path === '/' + PN + '/messages' && s[0].body.to === '6281234567890', api.calls)
check('body Cloud API benar (messaging_product, type text, {nama})', s[0].body.messaging_product === 'whatsapp' && s[0].body.type === 'text' && s[0].body.text.body.startsWith('Halo Budi'), s[0])
check('token Bearer nomor dipakai', s[0].auth === 'Bearer EAAtok1', s[0].auth)
check('pesan ditandai dibaca', api.find('POST', /\/messages$/).some((c) => c.body.status === 'read' && c.body.message_id === 'wamid.1'), api.calls)
check('kontak (jendela 24 jam) disimpan', out.some((x) => x.kind === 'contact' && x.account_id === PN && x.ig_user_id === '6281234567890' && x.username === 'Budi'), out)
check('log dm_in + dm_out', logs(out, 'dm_in').length === 1 && logs(out, 'dm_out')[0].status === 'ok', out)
const use = out.find((x) => x.kind === 'usage')
check('kuota DM dicatat di baris <grup>:wa', use && use.account_id === GID + ':wa' && use.dm === 1, use)

console.log('WhatsApp: tombol balasan + tap tombol')
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.2', 'harga')]), rules: [rule(1, { dm_button_title: 'Kirim katalog', dm_content: 'https://toko.id/katalog' })] }), api.http)
s = api.sends()
check('pesan interaktif dengan tombol RULE:id', s[0] && s[0].body.type === 'interactive' && s[0].body.interactive.action.buttons[0].reply.id === 'RULE:1', s[0])
api = fakeGraph()
const tap = { from: '6281234567890', id: 'wamid.3', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'RULE:1', title: 'Kirim katalog' } } }
out = await run('wa_process.js', fixture({ body: waBody([tap]), rules: [rule(1, { dm_button_title: 'Kirim katalog', dm_content: 'https://toko.id/katalog' })] }), api.http)
s = api.sends()
check('tap tombol mengirim konten rule', s.length === 1 && s[0].body.text.body.includes('https://toko.id/katalog'), s)
check('log button_tap', logs(out, 'button_tap').length === 1, out)

console.log('WhatsApp: dedupe, tanda tangan, nomor tak dikenal, status gagal')
api = fakeGraph()
const sd = {}
await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.4', 'harga')]) }), api.http, { sd })
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.4', 'harga')]) }), api.http, { sd })
check('wamid yang sama tidak dibalas dua kali', api.sends().length === 1 && !out.some((x) => x.kind === 'log' && x.type === 'dm_in'), out)
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.5', 'harga')]), secret: 'c'.repeat(32) }), api.http)
check('tanda tangan salah -> ditolak + log security', api.calls.length === 0 && logs(out, 'security').length === 1, out)
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.6', 'harga')], { pn: '999' }) }), api.http)
check('nomor yang tidak terhubung diabaikan', api.calls.length === 0 && out.length === 0, out)
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody(undefined, { statuses: [{ id: 'wamid.o1', status: 'failed', recipient_id: '628', errors: [{ code: 131047, title: 'Re-engagement message' }] }, { id: 'wamid.o2', status: 'delivered' }] }) }), api.http)
check('status gagal dicatat (wa_status)', logs(out, 'wa_status').length === 1 && logs(out, 'wa_status')[0].error.includes('131047'), out)
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: { object: 'page', entry: [] } }), api.http)
check('object selain whatsapp_business_account diabaikan', out.length === 0, out)

console.log('WhatsApp: batas paket, kuota, gambar')
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.7', 'harga')], { pn: PN2 }), accounts: [wa(), wa(PN2)], billing: [] }), api.http)
check('nomor ke-2 di paket free: dicatat, tidak dibalas', api.calls.length === 0 && logs(out, 'dm_in').length === 1, out)
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.8', 'harga')]), billing: [], usage: [{ account_id: GID + ':wa', month: new Date().toLocaleString('sv', { timeZone: 'Asia/Jakarta' }).slice(0, 7), dm: 100000 }] }), api.http)
check('kuota DM habis -> log quota, tidak dikirim', api.sends().length === 0 && logs(out, 'quota').length === 1, out)
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([{ from: '628', id: 'wamid.9', type: 'image', image: { id: 'img1', caption: 'bukti tf' } }]), rules: [aiRule()] }), api.http)
check('gambar dicatat (media_id) dan tidak dijawab AI', api.sends().length === 0 && logs(out, 'dm_in')[0].media_id === 'img1' && !out.some((x) => x.kind === 'ai'), out)

console.log('WhatsApp: AI + katalog + QRIS')
api = fakeGraph()
const history = [{ id: 1, account_id: PN, ig_user_id: '6281234567890', type: 'dm_in', status: 'ok', text: 'halo' },
  { id: 2, account_id: PN, ig_user_id: '6281234567890', type: 'dm_out', status: 'ok', text: 'Halo kak, ada yang bisa dibantu?' }]
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.10', 'kaos polos hitam ready? bayarnya bisa qris?')]), rules: [rule(1), aiRule()], history }), api.http)
let ai = out.find((x) => x.kind === 'ai')
check('item AI dibuat untuk pesan tanpa keyword', ai && ai.platform === 'whatsapp' && ai.account_id === PN && ai.ig_user_id === '6281234567890', out)
check('konteks AI berisi katalog (stok 3)', ai && /Kaos Polos Hitam/.test(ai.ai_context) && /stok 3/.test(ai.ai_context), ai && ai.ai_context)
check('konteks AI berisi metode bayar (pertanyaan bayar)', ai && /BCA/.test(ai.ai_context), ai && ai.ai_context)
check('riwayat chat ikut', ai && ai.history_text.includes('Pelanggan: halo') && ai.history_text.includes('Admin: Halo kak'), ai)
const q = JSON.parse(ai.qris)
check('QRIS aktif disiapkan dengan URL publik', q.length === 1 && q[0].url === 'https://media.wanychat.test/u/qris.jpg', q)
check('kuota AI dicatat', out.find((x) => x.kind === 'usage').ai === 1, out)
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.11', 'kaos ready?')]), rules: [aiRule()], accounts: [wa(PN, { ai_enabled: false })] }), api.http)
check('AI dimatikan di nomor -> tidak ada item AI', !out.some((x) => x.kind === 'ai'), out)
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.12', 'kaos ready?')]), rules: [aiRule()] }), api.http)
check('tanpa pertanyaan bayar: QRIS tidak dikirim', JSON.parse(out.find((x) => x.kind === 'ai').qris).length === 0, out)

console.log('WhatsApp: kirim jawaban AI')
api = fakeGraph()
const aiItem = { kind: 'ai', platform: 'whatsapp', account_id: PN, ig_user_id: '6281234567890', username: 'Budi', mid: 'wamid.10', rule_id: '9', rule_name: 'R9',
  watermark: 'via Wanychat', qris: JSON.stringify([{ url: 'https://media.wanychat.test/u/qris.jpg', caption: 'QRIS Toko' }, { url: 'http://evil/x.jpg', caption: 'x' }]) }
out = await run('wa_ai_send.js', { 'Baca Settings': settings, 'Baca WhatsApp': [wa()], 'Rute WhatsApp': [aiItem] }, api.http, { input: [{ text: '"Ready kak, stok 3."' }] })
s = api.sends()
check('jawaban AI terkirim + watermark, tanpa tanda kutip', s[0] && s[0].body.text.body === 'Ready kak, stok 3.\n\nvia Wanychat' && s[0].body.to === '6281234567890', s)
check('QRIS https dikirim sebagai gambar link, http ditolak', s.length === 2 && s[1].body.type === 'image' && s[1].body.image.link.startsWith('https://media'), s)
check('log dm_out untuk teks + gambar', logs(out, 'dm_out').length === 2, out)
api = fakeGraph()
out = await run('wa_ai_send.js', { 'Baca Settings': settings, 'Baca WhatsApp': [wa()], 'Rute WhatsApp': [aiItem] }, api.http, { input: [{ text: 'SKIP' }] })
check('SKIP -> tidak dikirim, log ai_dm skipped', api.calls.length === 0 && logs(out, 'ai_dm')[0].status === 'skipped', out)
api = fakeGraph({ 'POST /\\d+/messages': { statusCode: 400, body: { error: { message: 'Re-engagement message', code: 131047 } } } })
out = await run('wa_ai_send.js', { 'Baca Settings': settings, 'Baca WhatsApp': [wa()], 'Rute WhatsApp': [aiItem] }, api.http, { input: [{ text: 'Halo' }] })
check('gagal kirim -> log error, QRIS tidak dikirim', api.calls.length === 1 && logs(out, 'dm_out')[0].status === 'error', out)

console.log('Admin API: tautkan & kelola nomor WhatsApp')
const USER = { id: 1, uid: GID, group_id: GID, email: 'toko@test.id' }
const SESSION = { token: 'h', user_id: GID, expires_at: future, wa_phone_id: '' }
function apiFixture({ action, payload = {}, accounts = [], found = [], rules = [], billing = kreator, session = SESSION, extraSettings = [] }) {
  return {
    'Webhook API': { body: { action, payload }, headers: { origin: 'https://wanychat.test' } },
    'Baca Settings': settings.concat([{ key: 'public_url', value: 'https://wanychat.test' }, { key: 'fb_app_id', value: '4227' }], extraSettings),
    'Cari Sesi': session, 'Baca User': USER, 'Baca Akun Grup': [], 'Baca TikTok Grup': [], 'Baca Halaman FB Grup': [], 'Baca WhatsApp Grup': accounts,
    'Cari WhatsApp': found, 'Baca Billing Akun': billing, 'Baca Usage Akun': [], 'Baca Kredit': [], 'Baca Trial Grup': [], 'Baca Produk': [],
    'Baca Metode Bayar': [], 'Baca Media Grup': [], 'Baca Rules Akun': rules,
  }
}
const TOKEN = 'EAA' + 'x'.repeat(60)
const connectRoutes = {
  ['GET /' + PN]: { statusCode: 200, body: { id: PN, display_phone_number: '+62 811-0000-0001', verified_name: 'Toko Kaos', quality_rating: 'GREEN' } },
  'GET /2000000000001/phone_numbers': { statusCode: 200, body: { data: [{ id: PN }] } },
}
api = fakeGraph(connectRoutes)
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN } }), api.http)
check('wa.connect: nomor diverifikasi lalu disimpan (route wa_update)', out[0].route === 'wa_update' && out[0].wa.phone_number_id === PN && out[0].wa.owner_id === GID
  && out[0].wa.verified_name === 'Toko Kaos' && out[0].wa.access_token === TOKEN, out)
check('wa.connect: webhook WABA dilanggan', api.find('POST', /^\/2000000000001\/subscribed_apps$/).length === 1, api.calls)
check('wa.connect: token tidak dikirim balik ke browser', !JSON.stringify(out[0].response).includes(TOKEN), out[0].response)
api = fakeGraph(Object.assign({}, connectRoutes, { 'GET /2000000000001/phone_numbers': { statusCode: 200, body: { data: [{ id: '777' }] } } }))
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN } }), api.http)
check('wa.connect: nomor bukan milik WABA ditolak', out[0].route === 'direct' && out[0].response.ok === false && api.find('POST', /subscribed_apps/).length === 0, out)
api = fakeGraph(connectRoutes)
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN },
  found: [wa(PN, { owner_id: 'u_lain' })] }), api.http)
check('wa.connect: nomor milik grup lain ditolak', out[0].response.ok === false && /akun Wanychat lain/.test(out[0].response.error) && api.calls.length === 0, out)
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN2, waba_id: '2000000000001', access_token: TOKEN },
  accounts: [wa()], billing: [] }), fakeGraph().http)
check('wa.connect: batas nomor paket free', out[0].response.ok === false && /maksimal 1 nomor/.test(out[0].response.error), out)
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: 'pendek' } }), fakeGraph().http)
check('wa.connect: token tidak valid ditolak tanpa memanggil Graph', out[0].response.ok === false, out)

out = await run('api_route.js', apiFixture({ action: 'rules.save', payload: { type: 'whatsapp', rule: { name: 'Harga', keywords: 'harga', dm_message: 'Cek katalog', followup_enabled: true } }, accounts: [wa()] }), fakeGraph().http)
check('rules.save WA: channel dm, follow-up dimatikan, account_id = phone_number_id', out[0].route === 'rules_save' && out[0].channel === 'dm' && out[0].account_id === PN && out[0].followup_enabled === false, out)
out = await run('api_route.js', apiFixture({ action: 'rules.save', payload: { type: 'whatsapp', rule: { name: 'AI', ai_fallback: true, ai_context: 'Toko kaos' } }, accounts: [wa()] }), fakeGraph().http)
check('rules.save WA: automasi AI-only tanpa keyword boleh', out[0].route === 'rules_save' && out[0].ai_fallback === true && out[0].keywords === '', out)
out = await run('api_route.js', apiFixture({ action: 'rules.save', payload: { type: 'whatsapp', rule: { name: 'X', dm_message: 'halo' } }, accounts: [wa()] }), fakeGraph().http)
check('rules.save WA: pesan tetap tanpa keyword ditolak', out[0].response && out[0].response.ok === false, out)
out = await run('api_route.js', apiFixture({ action: 'rules.list', payload: { type: 'whatsapp' }, accounts: [wa()],
  rules: [rule(1), rule(2, { account_id: '999' }), rule(3, { channel: 'comment' })] }), fakeGraph().http)
check('rules.list WA: hanya rule dm nomor ini', out[0].response.rules.length === 1 && out[0].response.rules[0].id === 1, out)

out = await run('api_route.js', apiFixture({ action: 'accounts.switch', payload: { type: 'whatsapp', id: PN2 }, accounts: [wa(), wa(PN2)] }), fakeGraph().http)
check('accounts.switch WA: sesi menyimpan wa_phone_id', out[0].route === 'session_switch' && out[0].wa === PN2, out)
api = fakeGraph()
out = await run('api_route.js', apiFixture({ action: 'accounts.unlink', payload: { type: 'whatsapp', id: PN }, accounts: [wa()] }), api.http)
check('accounts.unlink WA: token dihapus, owner unlinked, WABA berhenti langganan', out[0].route === 'wa_unlink' && out[0].wa.owner_id === 'unlinked'
  && out[0].wa.access_token === '' && api.find('DELETE', /^\/2000000000001\/subscribed_apps$/).length === 1, out)
api = fakeGraph()
out = await run('api_route.js', apiFixture({ action: 'accounts.unlink', payload: { type: 'whatsapp', id: PN }, accounts: [wa(), wa(PN2)] }), api.http)
check('accounts.unlink WA: WABA tetap dilanggan bila nomor lain masih terhubung', api.find('DELETE', /subscribed_apps/).length === 0, api.calls)
out = await run('api_route.js', apiFixture({ action: 'auth.me', accounts: [wa()], session: Object.assign({}, SESSION, { wa_phone_id: PN }) }), fakeGraph().http)
check('auth.me: whatsapp + daftar akun, tanpa token', out[0].response.whatsapp.phone_number_id === PN && out[0].response.accounts.some((a) => a.type === 'whatsapp')
  && !JSON.stringify(out[0].response).includes('EAAtok'), out)
out = await run('api_route.js', apiFixture({ action: 'events.list', payload: { type: 'whatsapp' }, accounts: [wa()] }), fakeGraph().http)
check('events.list WA: dibatasi ke phone_number_id', out[0].route === 'events_list' && out[0].account_id === PN, out)
api = fakeGraph({ ['GET /' + PN]: { statusCode: 401, body: { error: { message: 'Error validating access token', code: 190 } } } })
out = await run('api_route.js', apiFixture({ action: 'wa.status', accounts: [wa()] }), api.http)
check('wa.status: token mati dicatat (token_error)', out[0].route === 'wa_update' && /tidak berlaku/.test(out[0].wa.token_error) && out[0].response.connected === true, out)

console.log(failN ? `\n${pass} lulus, ${failN} GAGAL` : `\nOK ${pass} tes`)
process.exit(failN ? 1 : 0)
