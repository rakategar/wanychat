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
  // Bacaan opsional (alwaysOutputData di workflow): kosong bila fixture tidak mengisinya
  nodes = Object.assign({ 'Baca Pesanan Terbuka': [], 'Baca Pesanan Grup': [], 'Baca Produk': [], 'Baca Metode Bayar': [], 'Baca Beta': [] }, nodes)
  const $ = (name) => {
    if (!(name in nodes)) throw new Error('node tidak ada di fixture: ' + name)
    const items = (Array.isArray(nodes[name]) ? nodes[name] : [nodes[name]]).map((json) => ({ json }))
    return { first: () => items[0] || { json: {} }, all: () => items, itemMatching: (i) => items[i] }
  }
  const inp = input.map((json) => ({ json }))
  const fn = new AsyncFunction('$', '$input', '$getWorkflowStaticData', 'require', src(file))
  return (await fn.call({ helpers: { httpRequest: http } }, $, { all: () => inp, first: () => inp[0] || { json: {} } }, () => sd, require)).map((i) => Object.assign(i.json, i.binary ? { $binary: i.binary } : {}))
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

// Jawaban DeepSeek seperti dari node HTTP Request
const llm = (content, finish_reason = 'stop') => ({ choices: [{ index: 0, finish_reason, message: { role: 'assistant', content } }] })
let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 600))) }
const logs = (out, t) => out.filter((x) => x.kind === 'log' && x.type === t)

const GID = 'u_' + 'a'.repeat(24)
const PN = '1060000000000001'
const PN2 = '1060000000000002'
const future = new Date(Date.now() + 30 * 86400000).toISOString()
// WhatsApp hanya tersedia di paket Bisnis (plan.wa > 0)
const bisnis = [{ id: 1, account_id: GID, plan: 'bisnis', period_end: future }]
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

function fixture({ body, secret = SECRET, rules = [rule(1)], accounts = [wa()], billing = bisnis, usage = [], credits = [], history = [], extraSettings = [] }) {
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

console.log('WhatsApp: paket tanpa WhatsApp (Kreator) -> dicatat, tidak dibalas')
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.k1', 'Kak HARGA berapa?')]), billing: kreator }), api.http)
check('Kreator: tidak ada balasan terkirim', api.sends().length === 0, api.calls)
check('Kreator: pesan masuk tetap dicatat', logs(out, 'dm_in').length === 1, out)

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
const five = ['1060000000000011', '1060000000000012', '1060000000000013', '1060000000000014', '1060000000000015'].map((x, i) => wa(x, { connected_at: '2026-01-0' + (i + 1) }))
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.7', 'harga')], { pn: PN2 }), accounts: five.concat([wa(PN2, { connected_at: '2026-02-01' })]) }), api.http)
check('nomor ke-6 di paket Bisnis (maks 5): dicatat, tidak dibalas', api.calls.length === 0 && logs(out, 'dm_in').length === 1, out)
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.8', 'harga')]), usage: [{ account_id: GID + ':wa', month: new Date().toLocaleString('sv', { timeZone: 'Asia/Jakarta' }).slice(0, 7), dm: 100000 }] }), api.http)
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

console.log('WhatsApp: rem percakapan berulang (lawan bicara juga bot)')
const past = (n, text, everySec, type = 'dm_out') => Array.from({ length: n }, (_, i) => ({ id: 100 + i, account_id: PN, ig_user_id: '6281234567890', type, status: 'ok', text, createdAt: new Date(Date.now() - (i + 1) * everySec * 1000).toISOString() }))
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.40', 'harga')]) }), api.http)
const sameText = api.sends()[0].body.text?.body || api.sends()[0].body.interactive.body.text
for (const [name, h, stop] of [['3 pesan automasi yang sama dalam 10 menit', past(3, sameText, 20), true], ['2 pesan yang sama', past(2, sameText, 20), false],
  ['pesan sama tapi sudah lama', past(3, sameText, 700), false], ['3 jawaban berbeda', past(3, 'Halo kak', 20), false], ['15 balasan dalam 5 menit', past(15, 'Halo kak', 15), true]]) {
  api = fakeGraph()
  out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.41', 'harga')]), history: h }), api.http)
  check(name + (stop ? ' -> berhenti membalas' : ' -> tetap dibalas'), stop ? !api.sends().length && logs(out, 'paused').length === 1 && logs(out, 'dm_in').length === 1 : api.sends().length === 1 && !logs(out, 'paused').length, out)
}
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.42', 'kaos ready?')]), rules: [aiRule()], history: past(15, 'Halo kak', 15) }), fakeGraph().http)
check('AI: 15 balasan dalam 5 menit -> berhenti, kuota AI tidak terpakai', !out.some((x) => x.kind === 'ai' || x.kind === 'usage') && logs(out, 'paused').length === 1, out)
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.43', 'kaos ready?')]), rules: [aiRule()], history: past(10, 'Halo kak', 15) }), fakeGraph().http)
check('AI: pelanggan yang aktif bertanya tetap dijawab', out.some((x) => x.kind === 'ai'), out)
const AI_TEXT = 'Halo kak, terima kasih sudah menghubungi kami. Untuk harga dan stok, silakan sebutkan produknya ya kak.'
// Balasan panjang 5 detik setelah pesan kita, berturut-turut (dari yang terlama)
const duel = (n) => Array.from({ length: n }, (_, i) => [['dm_in', AI_TEXT + i, 10 * (n - i)], ['dm_out', 'Jawaban ' + i, 10 * (n - i) - 5]]).flat()
  .map(([type, text, ago], k) => ({ id: k + 1, account_id: PN, ig_user_id: '6281234567890', type, status: 'ok', text, createdAt: new Date(Date.now() - ago * 1000).toISOString() }))
const other = (extra) => wa(PN2, { owner_id: 'u_lain', display_phone: '+62 812-3456-7890', ...extra })
for (const [name, h, accounts, stop] of [['AI luar, balasan cepat ke-3', duel(3), [wa()], true], ['AI luar, baru 2 kali', duel(2), [wa()], false],
  ['nomor yang juga terhubung ke Wanychat, 2 kali', duel(2), [wa(), other()], true]]) {
  out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.44', AI_TEXT + 'x')]), rules: [aiRule()], accounts, history: h }), fakeGraph().http)
  check(name + (stop ? ' -> dijeda' : ' -> dijawab'), out.some((x) => x.kind === 'ai') === !stop && logs(out, 'paused').length === (stop ? 1 : 0), out)
}

console.log('WhatsApp: kirim jawaban AI')
api = fakeGraph()
const aiItem = { kind: 'ai', platform: 'whatsapp', account_id: PN, ig_user_id: '6281234567890', username: 'Budi', mid: 'wamid.10', rule_id: '9', rule_name: 'R9',
  watermark: 'via Wanychat', qris: JSON.stringify([{ url: 'https://media.wanychat.test/u/qris.jpg', caption: 'QRIS Toko' }, { url: 'http://evil/x.jpg', caption: 'x' }]) }
out = await run('wa_ai_send.js', { 'Baca Settings': settings, 'Baca WhatsApp': [wa()], 'Rute WhatsApp': [aiItem] }, api.http, { input: [llm('"Ready kak, stok 3."')] })
s = api.sends()
check('jawaban AI terkirim + watermark, tanpa tanda kutip', s[0] && s[0].body.text.body === 'Ready kak, stok 3.\n\nvia Wanychat' && s[0].body.to === '6281234567890', s)
check('QRIS https dikirim sebagai gambar link, http ditolak', s.length === 2 && s[1].body.type === 'image' && s[1].body.image.link.startsWith('https://media'), s)
check('log dm_out untuk teks + gambar', logs(out, 'dm_out').length === 2, out)
api = fakeGraph()
out = await run('wa_ai_send.js', { 'Baca Settings': settings, 'Baca WhatsApp': [wa()], 'Rute WhatsApp': [aiItem] }, api.http, { input: [llm('SKIP')] })
check('SKIP -> tidak dikirim, log ai_dm skipped', api.calls.length === 0 && logs(out, 'ai_dm')[0].status === 'skipped', out)
api = fakeGraph({ 'POST /\\d+/messages': { statusCode: 400, body: { error: { message: 'Re-engagement message', code: 131047 } } } })
out = await run('wa_ai_send.js', { 'Baca Settings': settings, 'Baca WhatsApp': [wa()], 'Rute WhatsApp': [aiItem] }, api.http, { input: [llm('Halo')] })
check('gagal kirim -> log error, QRIS tidak dikirim', api.calls.length === 1 && logs(out, 'dm_out')[0].status === 'error', out)

console.log('Admin API: tautkan & kelola nomor WhatsApp')
const USER = { id: 1, uid: GID, group_id: GID, email: 'toko@test.id' }
const SESSION = { token: 'h', user_id: GID, expires_at: future, wa_phone_id: '' }
function apiFixture({ action, payload = {}, accounts = [], found = [], owners = [], rules = [], billing = bisnis, session = SESSION, extraSettings = [] }) {
  return {
    'Webhook API': { body: { action, payload }, headers: { origin: 'https://wanychat.test' } },
    'Baca Settings': settings.concat([{ key: 'public_url', value: 'https://wanychat.test' }, { key: 'fb_app_id', value: '4227' }], extraSettings),
    'Cari Sesi': session, 'Baca User': USER, 'Baca Akun Grup': [], 'Baca TikTok Grup': [], 'Baca Halaman FB Grup': [], 'Baca WhatsApp Grup': accounts,
    'Cari WhatsApp': found, 'Pemilik WhatsApp': owners, 'Baca Billing Akun': billing, 'Baca Usage Akun': [], 'Baca Kredit': [], 'Baca Trial Grup': [], 'Baca Produk': [],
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
  found: [wa(PN, { owner_id: 'u_lain' })], owners: [{ uid: 'u_lain', email: 'appreview@test.id' }] }), api.http)
check('wa.connect: nomor milik grup lain ditolak, email pemilik disamarkan', out[0].response.ok === false && /akun Wanychat lain \(ap\*\*\*@test\.id\)/.test(out[0].response.error)
  && api.find('POST', /./).length === 0, out)
api = fakeGraph(Object.assign({}, connectRoutes, { ['GET /' + PN]: (o) => (o.headers.Authorization === 'Bearer ' + TOKEN ? connectRoutes['GET /' + PN]
  : { statusCode: 401, body: { error: { message: 'Error validating access token', code: 190 } } }) }))
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN },
  found: [wa(PN, { owner_id: 'u_lain', ai_persona: 'rahasia pemilik lama' })] }), api.http)
check('wa.connect: token pemilik lama mati -> boleh diambil alih, setelan lama tidak terbawa', out[0].route === 'wa_takeover' && out[0].wa.owner_id === GID
  && out[0].wa.access_token === TOKEN && out[0].wa.ai_persona === '', out)
api = fakeGraph({ ['GET /' + PN]: { statusCode: 401, body: { error: { message: 'Error validating access token', code: 190 } } } })
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN },
  found: [wa(PN, { owner_id: 'u_lain' })], owners: [{ uid: 'u_lain', email: 'appreview@test.id' }] }), api.http)
check('wa.connect: tanpa token yang sah, email pemilik lain tidak bocor', out[0].response.ok === false && !/test\.id/.test(out[0].response.error), out)
const pending = (extra = {}) => Object.assign({}, connectRoutes, { ['GET /' + PN]: { statusCode: 200, body: { id: PN, display_phone_number: '+62 811-0000-0001', status: 'PENDING', ...extra } } })
api = fakeGraph(pending())
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN, pin: '112233' } }), api.http)
check('wa.connect: nomor PENDING langsung didaftarkan ke Cloud API dengan PIN penjual', (api.find('POST', /\/register$/)[0] || { body: {} }).body.pin === '112233'
  && out[0].wa.pin === '112233' && out[0].response.warning === '' && !JSON.stringify(out[0].response).includes('112233'), out)
api = fakeGraph(Object.assign(pending(), { ['POST /' + PN + '/register']: { statusCode: 400, body: { error: { message: '(#100) Invalid parameter', code: 100, error_data: { details: 'WABA tidak terverifikasi' } } } } }))
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN } }), api.http)
check('wa.connect: pendaftaran ditolak -> tetap tersimpan + alasan jelas', out[0].route === 'wa_update' && /belum menyetujui akun WhatsApp Business/.test(out[0].response.warning), out[0].response)
for (const [nama, extra] of [['CONNECTED', { status: 'CONNECTED' }], ['coexistence', { is_on_biz_app: true, platform_type: 'CLOUD_API' }]]) {
  api = fakeGraph(pending(extra))
  out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN } }), api.http)
  check('wa.connect: nomor ' + nama + ' tidak didaftarkan ulang', out[0].route === 'wa_update' && api.find('POST', /\/register$/).length === 0, api.calls)
}
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN, pin: '12' } }), fakeGraph().http)
check('wa.connect: PIN bukan 6 angka ditolak', out[0].response.ok === false && /6 angka/.test(out[0].response.error), out)
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN2, waba_id: '2000000000001', access_token: TOKEN },
  accounts: [wa()], billing: [] }), fakeGraph().http)
check('wa.connect: paket Gratis tidak bisa WhatsApp (khusus Bisnis)', out[0].response.ok === false && /paket Bisnis/.test(out[0].response.error), out)
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN2, waba_id: '2000000000001', access_token: TOKEN },
  accounts: [wa()], billing: kreator }), fakeGraph().http)
check('wa.connect: paket Kreator juga ditolak (WhatsApp khusus Bisnis)', out[0].response.ok === false && /paket Bisnis/.test(out[0].response.error), out)
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN2, waba_id: '2000000000001', access_token: TOKEN },
  accounts: ['1060000000000011', '1060000000000012', '1060000000000013', '1060000000000014', '1060000000000015'].map((x) => wa(x)) }), fakeGraph().http)
check('wa.connect: batas 5 nomor paket Bisnis', out[0].response.ok === false && /maksimal 5 nomor/.test(out[0].response.error), out)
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
api = fakeGraph({ ['GET /' + PN]: { statusCode: 200, body: { id: PN, status: 'PENDING', platform_type: 'NOT_APPLICABLE', health_status: { can_send_message: 'BLOCKED', entities: [
  { entity_type: 'PHONE_NUMBER', can_send_message: 'BLOCKED', errors: [{ error_code: 141000, error_description: 'x' }, { error_code: 138024, error_description: 'SIP' }] },
  { entity_type: 'BUSINESS', can_send_message: 'LIMITED', errors: [{ error_code: 141010, error_description: 'x' }] }, { entity_type: 'APP', can_send_message: 'AVAILABLE' }] } } } })
out = await run('api_route.js', apiFixture({ action: 'wa.status', accounts: [wa()] }), api.http)
check('wa.status: belum terdaftar + hambatan dari Meta dijelaskan', out[0].response.registered === false && out[0].response.health.map((h) => h.code).join() === '141000,141010', out[0].response)
api = fakeGraph({ ['GET /' + PN]: (o) => (/health_status/.test(o.qs.fields) ? { statusCode: 400, body: { error: { message: '(#100) Tried accessing nonexisting field', code: 100 } } }
  : { statusCode: 200, body: { id: PN, status: 'CONNECTED' } }) })
out = await run('api_route.js', apiFixture({ action: 'wa.status', accounts: [wa()] }), api.http)
check('wa.status: field tambahan tidak didukung -> tetap terbaca', out[0].response.registered === true && out[0].response.error === '', out[0].response)


console.log('Mode app Meta milik penjual (App Secret per nomor)')
const OWN = 'c'.repeat(32)
const proofOf = (token, secret) => crypto.createHmac('sha256', secret).update(token).digest('hex')
// Graph tiruan yang memeriksa appsecret_proof seperti Graph asli: token -> secret app pemiliknya
function proofGraph(owners, routes = {}) {
  const g = fakeGraph(routes)
  const inner = g.http
  g.http = async (o) => {
    const token = String((o.headers || {}).Authorization || '').replace(/^Bearer /, '')
    const proof = (o.qs || {}).appsecret_proof
    if (proof && owners[token] && proof !== proofOf(token, owners[token])) {
      g.calls.push({ method: o.method, path: o.url, qs: o.qs || {}, body: o.body, rejected: true })
      return { statusCode: 400, body: { error: { message: 'Invalid appsecret_proof provided in the API argument', code: 100 } } }
    }
    return inner(o)
  }
  return g
}
api = proofGraph({ EAAtok1: OWN })
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.o1', 'harga')]), secret: OWN, accounts: [wa(PN, { app_secret: OWN }), wa(PN2)] }), api.http)
s = api.sends()
check('webhook bertanda tangan App Secret penjual diproses untuk nomornya', s.length === 1 && s[0].path === '/' + PN + '/messages', api.calls)
check('kirim memakai appsecret_proof app penjual', s[0] && s[0].qs.appsecret_proof === proofOf('EAAtok1', OWN), s[0])
const readCall = api.find('POST', /\/messages$/).find((c) => c.body.status === 'read')
check('mark-read tanpa recipient_type', readCall && !('recipient_type' in readCall.body), readCall)
check('balasan teks tetap recipient_type individual', s[0] && s[0].body.recipient_type === 'individual', s[0])

api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.o2', 'harga')], { pn: PN2 }), secret: OWN,
  accounts: [wa(PN, { app_secret: OWN }), wa(PN2)], rules: [rule(1, { account_id: PN2 })] }), api.http)
check('secret penjual A tidak dipercaya untuk nomor B (pnid dipalsukan)', api.calls.length === 0 && logs(out, 'security').length === 1 && logs(out, 'security')[0].account_id === PN2, out)

api = fakeGraph()
const two = waBody([textMsg('wamid.o3', 'harga')])
two.entry.push(waBody([textMsg('wamid.o4', 'harga', '6289999999999')], { pn: PN2 }).entry[0])
out = await run('wa_process.js', fixture({ body: two, secret: OWN, accounts: [wa(PN, { app_secret: OWN }), wa(PN2)],
  rules: [rule(1), rule(2, { account_id: PN2 })] }), api.http)
s = api.sends()
check('payload campuran: hanya nomor yang secret-nya cocok yang diproses', s.length === 1 && s[0].path === '/' + PN + '/messages' && !out.some((x) => x.account_id === PN2), { s, out })

api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.o5', 'harga')]), secret: 'd'.repeat(32), accounts: [wa(PN, { app_secret: OWN })] }), api.http)
check('App Secret salah -> ditolak + log security di nomor tsb', api.calls.length === 0 && logs(out, 'security')[0] && logs(out, 'security')[0].account_id === PN, out)

api = fakeGraph()
out = await run('wa_process.js', fixture({ body: waBody([textMsg('wamid.o6', 'harga')]), accounts: [wa(PN, { app_secret: OWN })] }), api.http)
check('tanda tangan app Wanychat tetap diterima untuk nomor mode app sendiri', api.sends().length === 1, api.calls)

api = fakeGraph()
out = await run('wa_ai_send.js', { 'Baca Settings': settings, 'Baca WhatsApp': [wa(PN, { app_secret: OWN })], 'Rute WhatsApp': [aiItem] }, api.http, { input: [llm('Ready kak')] })
check('kirim AI nomor app sendiri memakai proof app penjual', api.sends().length >= 1 && api.sends().every((c) => c.qs.appsecret_proof === proofOf('EAAtok1', OWN)), api.calls)

console.log('Verifikasi webhook (GET hub.challenge)')
const vSet = [{ key: 'verify_token', value: 'rahasia-verify' }]
const verify = (tok) => run('wa_verify.js', { 'Webhook WA Verify': { query: { 'hub.mode': 'subscribe', 'hub.verify_token': tok, 'hub.challenge': '12345' } }, 'Baca Settings Verify': vSet }, null)
out = await verify('rahasia-verify')
check('verify token admin diterima', out[0].ok === true && out[0].body === '12345', out)
const setup = await run('api_route.js', apiFixture({ action: 'wa.setup', extraSettings: vSet }), fakeGraph().http)
const derived = setup[0].response.verify_token
check('wa.setup: token turunan, bukan verify_token admin, tanpa secret', /^wany-wa-[a-f0-9]{24}$/.test(derived) && !JSON.stringify(setup[0].response).includes('rahasia-verify')
  && !JSON.stringify(setup[0].response).includes(SECRET) && setup[0].response.webhook_url === 'https://wanychat.test/webhook/wany-wa', setup)
out = await verify(derived)
check('verify token turunan diterima', out[0].ok === true, out)
out = await verify('salah')
check('verify token salah ditolak', out[0].ok === false && out[0].body !== '12345', out)

console.log('wa.connect mode app sendiri')
const routesApp = (id) => Object.assign({}, connectRoutes, { 'GET /app': { statusCode: 200, body: { id, name: 'App Toko' } } })
api = proofGraph({ [TOKEN]: OWN }, routesApp('5550001'))
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN, app_secret: OWN.toUpperCase() } }), api.http)
check('connect app sendiri: tersimpan dengan app_secret + app_id', out[0].route === 'wa_update' && out[0].wa.app_secret === OWN && out[0].wa.app_id === '5550001', out)
check('connect app sendiri: semua panggilan Graph memakai proof app penjual', api.calls.length >= 4 && api.calls.every((c) => c.qs.appsecret_proof === proofOf(TOKEN, OWN)), api.calls)
check('connect app sendiri: secret tidak dikirim ke browser', !JSON.stringify(out[0].response).includes(OWN) && out[0].response.whatsapp.own_app === true, out[0].response)
api = proofGraph({ [TOKEN]: 'e'.repeat(32) }, routesApp('5550001'))
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN, app_secret: OWN } }), api.http)
check('connect app sendiri: App Secret salah -> pesan jelas, tidak berlangganan', out[0].response.ok === false && /App Secret tidak cocok/.test(out[0].response.error)
  && api.find('POST', /subscribed_apps/).length === 0, out)
api = proofGraph({ [TOKEN]: OWN }, routesApp('5550001'))
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN } }), api.http)
check('connect mode Wanychat dengan token app lain -> diarahkan ke mode app sendiri', out[0].response.ok === false && /App Meta sendiri/.test(out[0].response.error), out)
out = await run('api_route.js', apiFixture({ action: 'wa.connect', payload: { phone_number_id: PN, waba_id: '2000000000001', access_token: TOKEN, app_secret: 'xyz' } }), fakeGraph().http)
check('connect: App Secret bukan 32 hex ditolak', out[0].response.ok === false && /32 karakter/.test(out[0].response.error), out)
api = fakeGraph()
out = await run('api_route.js', apiFixture({ action: 'accounts.unlink', payload: { type: 'whatsapp', id: PN }, accounts: [wa(PN, { app_secret: OWN, app_id: '5550001' })] }), api.http)
check('unlink app sendiri: app_secret dihapus, unsubscribe pakai proof penjual', out[0].wa.app_secret === '' && out[0].wa.app_id === ''
  && api.find('DELETE', /subscribed_apps/)[0].qs.appsecret_proof === proofOf('EAAtok1', OWN), { out, calls: api.calls })
api = fakeGraph({ ['GET /' + PN]: { statusCode: 200, body: { id: PN, display_phone_number: '+62 811-0000-0001', verified_name: '', quality_rating: '' } },
  'GET /2000000000001/subscribed_apps': { statusCode: 200, body: { data: [{ whatsapp_business_api_data: { id: '5550001' } }] } } })
out = await run('api_route.js', apiFixture({ action: 'wa.status', accounts: [wa(PN, { app_secret: OWN, app_id: '5550001', display_phone: '+62 811-0000-0001' })], extraSettings: vSet }), api.http)
check('wa.status app sendiri: langganan dicek ke app penjual + verify token turunan', out[0].response.subscribed === true && out[0].response.own_app === true
  && out[0].response.verify_token === derived && !JSON.stringify(out[0].response).includes(OWN), out[0].response)


console.log('wa.signup (Embedded Signup)')
const BTOKEN = 'EAAB' + 'z'.repeat(60)
const esSet = [{ key: 'wa_config_id', value: '1234567890' }]
const esRoutes = Object.assign({}, connectRoutes, { 'GET /oauth/access_token': { statusCode: 200, body: { access_token: BTOKEN, token_type: 'bearer' } } })
const ES_CODE = 'AQ' + 'c'.repeat(40)
out = await run('api_route.js', apiFixture({ action: 'wa.signup', payload: { phone_number_id: PN, waba_id: '2000000000001', code: ES_CODE } }), fakeGraph(esRoutes).http)
check('signup: tanpa wa_config_id ditolak', out[0].response.ok === false && /belum disiapkan/.test(out[0].response.error), out)
out = await run('api_route.js', apiFixture({ action: 'wa.setup', extraSettings: esSet }), fakeGraph().http)
check('wa.setup: data popup (app_id, config_id) tanpa secret', out[0].response.signup && out[0].response.signup.config_id === '1234567890' && out[0].response.signup.app_id === '4227'
  && !JSON.stringify(out[0].response).includes(SECRET), out[0].response)
api = fakeGraph(esRoutes)
out = await run('api_route.js', apiFixture({ action: 'wa.signup', payload: { phone_number_id: PN, waba_id: '2000000000001', code: ES_CODE }, extraSettings: esSet }), api.http)
const ex = api.find('GET', /oauth\/access_token/)[0]
check('signup: kode ditukar server-ke-server dengan app id + secret', ex && ex.qs.code === ES_CODE && ex.qs.client_id === '4227' && ex.qs.client_secret === SECRET, api.calls)
check('signup: webhook WABA dilanggan + nomor didaftarkan dengan PIN 6 digit', api.find('POST', /^\/2000000000001\/subscribed_apps$/).length === 1
  && /^\d{6}$/.test((api.find('POST', new RegExp('^/' + PN + '/register$'))[0] || { body: {} }).body.pin), api.calls)
check('signup: tersimpan dengan token bisnis + PIN, app Wanychat', out[0].route === 'wa_update' && out[0].wa.access_token === BTOKEN && out[0].wa.app_id === '4227'
  && out[0].wa.app_secret === '' && /^\d{6}$/.test(out[0].wa.pin) && out[0].wa.owner_id === GID, out[0].wa)
check('signup: token & PIN tidak dikirim ke browser', !JSON.stringify(out[0].response).includes(BTOKEN) && !JSON.stringify(out[0].response).includes(out[0].wa.pin) && out[0].response.warning === '', out[0].response)
api = fakeGraph(esRoutes)
out = await run('api_route.js', apiFixture({ action: 'wa.signup', payload: { phone_number_id: PN, waba_id: '2000000000001', code: ES_CODE }, extraSettings: esSet,
  accounts: [wa(PN, { pin: '424242' })] }), api.http)
check('signup ulang: PIN lama dipakai', api.find('POST', new RegExp('^/' + PN + '/register$'))[0].body.pin === '424242' && out[0].wa.pin === '424242', api.calls)
api = fakeGraph(Object.assign({}, esRoutes, { 'GET /oauth/access_token': { statusCode: 400, body: { error: { message: 'code expired' } } } }))
out = await run('api_route.js', apiFixture({ action: 'wa.signup', payload: { phone_number_id: PN, waba_id: '2000000000001', code: ES_CODE }, extraSettings: esSet }), api.http)
check('signup: kode kedaluwarsa -> gagal, tidak berlangganan', out[0].response.ok === false && api.find('POST', /subscribed_apps/).length === 0, out)
api = fakeGraph(Object.assign({}, esRoutes, { ['POST /' + PN + '/register']: { statusCode: 400, body: { error: { message: 'Two step verification PIN mismatch' } } } }))
out = await run('api_route.js', apiFixture({ action: 'wa.signup', payload: { phone_number_id: PN, waba_id: '2000000000001', code: ES_CODE }, extraSettings: esSet }), api.http)
check('signup: daftar nomor gagal -> tetap tersimpan + peringatan', out[0].route === 'wa_update' && /Daftarkan nomor/.test(out[0].response.warning), out[0].response)
out = await run('api_route.js', apiFixture({ action: 'wa.signup', payload: { phone_number_id: PN, waba_id: '2000000000001', code: ES_CODE }, extraSettings: esSet,
  found: [wa(PN, { owner_id: 'grup-lain' })] }), fakeGraph(esRoutes).http)
check('signup: nomor milik grup lain ditolak', out[0].response.ok === false && /akun Wanychat lain/.test(out[0].response.error), out)
api = fakeGraph()
out = await run('api_route.js', apiFixture({ action: 'wa.register', accounts: [wa(PN, { pin: '135790' })] }), api.http)
check('wa.register: daftar ulang memakai PIN tersimpan', api.find('POST', new RegExp('^/' + PN + '/register$'))[0].body.pin === '135790' && out[0].response.ok === true, { out, calls: api.calls })
api = fakeGraph({ ['POST /' + PN + '/register']: { statusCode: 400, body: { error: { message: 'Two step verification PIN mismatch', code: 133005 } } } })
out = await run('api_route.js', apiFixture({ action: 'wa.register', accounts: [wa()] }), api.http)
check('wa.register: nomor sudah punya PIN -> minta PIN lama', out[0].response.need_pin === true && /PIN 6 digit/.test(out[0].response.error) && out[0].status === 400, out)
api = fakeGraph()
out = await run('api_route.js', apiFixture({ action: 'wa.register', payload: { pin: '778899' }, accounts: [wa(PN, { pin: '135790' })] }), api.http)
check('wa.register: PIN dari penjual dipakai dan disimpan', api.find('POST', /\/register$/)[0].body.pin === '778899' && out[0].wa.pin === '778899' && !JSON.stringify(out[0].response).includes('778899'), out)

console.log('wa.signup tanpa data nomor lengkap (coexistence / event popup hilang)')
const signup = (payload, routes, extra = {}) => { api = fakeGraph(Object.assign({}, esRoutes, routes)); return run('api_route.js', apiFixture({ action: 'wa.signup', payload: { code: ES_CODE, ...payload }, extraSettings: esSet, ...extra }), api.http) }
const nums = (...ids) => ({ 'GET /2000000000001/phone_numbers': { statusCode: 200, body: { data: ids.map((x) => (typeof x === 'string' ? { id: x } : x)) } } })
out = await signup({ waba_id: '2000000000001' })
check('hanya waba_id: nomor satu-satunya di WABA dipakai', out[0].route === 'wa_update' && out[0].wa.phone_number_id === PN && out[0].wa.waba_id === '2000000000001', out)
out = await signup({}, { 'GET /debug_token': (o) => ({ statusCode: 200, body: { data: o.qs.input_token === BTOKEN && o.headers.Authorization === 'Bearer 4227|' + SECRET
  ? { granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['2000000000001'] }, { scope: 'whatsapp_business_messaging' }] } : {} } }) })
check('hanya kode: WABA dibaca dari izin token', out[0].route === 'wa_update' && out[0].wa.phone_number_id === PN, out)
out = await signup({}, { 'GET /debug_token': { statusCode: 200, body: { data: { granular_scopes: [{ scope: 'whatsapp_business_management' }] } } } })
check('hanya kode, tanpa WABA di token -> pesan jelas', out[0].response.ok === false && /klik Selesai/.test(out[0].response.error), out)
out = await signup({ waba_id: '2000000000001' }, nums({ id: PN, last_onboarded_time: '2026-01-01T00:00:00+0000' }, { id: PN2, last_onboarded_time: '2026-12-01T00:00:00+0000' }))
check('beberapa nomor: yang terakhir di-onboarding dipakai', out[0].wa && out[0].wa.phone_number_id === PN2, out)
out = await signup({ waba_id: '2000000000001' }, nums(PN, PN2), { accounts: [wa()] })
check('beberapa nomor: yang belum terhubung dipakai', out[0].wa && out[0].wa.phone_number_id === PN2, out)
out = await signup({ waba_id: '2000000000001' }, nums(PN, PN2))
check('beberapa nomor tanpa petunjuk -> diminta memilih', out[0].response.ok === false && /pilih satu nomor/.test(out[0].response.error) && api.find('POST', /./).length === 0, out)
out = await signup({ waba_id: '2000000000001' }, {}, { found: [wa(PN, { owner_id: 'u_lain' })] })
check('nomor yang baru diketahui belakangan tetap dicek pemiliknya', out[0].response.ok === false && /akun Wanychat lain/.test(out[0].response.error) && api.find('POST', /./).length === 0, out)
out = await signup({ waba_id: '2000000000001' }, { ['GET /' + PN]: { statusCode: 200, body: { id: PN, status: 'PENDING', is_on_biz_app: true, platform_type: 'CLOUD_API' } } })
check('coexistence: tidak memanggil /register', out[0].route === 'wa_update' && api.find('POST', /\/register$/).length === 0 && out[0].wa.pin === '', out)
out = await run('api_route.js', apiFixture({ action: 'wa.setup', extraSettings: esSet }), fakeGraph().http)
check('wa.setup: popup Facebook bawaan belum dibuka untuk umum', out[0].response.signup.open === false, out[0].response)
out = await run('api_route.js', apiFixture({ action: 'wa.setup', extraSettings: esSet.concat([{ key: 'wa_signup_mode', value: 'open' }]) }), fakeGraph().http)
check('wa.setup: wa_signup_mode open', out[0].response.signup.open === true, out[0].response)
out = await run('api_route.js', apiFixture({ action: 'wa.report', payload: { event: 'CANCEL' } }), fakeGraph().http)
check('wa.report diterima', out[0].route === 'direct' && out[0].response.ok === true, out)

console.log('Pelanggan dengan username WhatsApp (tanpa nomor, hanya BSUID)')
const BS = 'ID.13491208655302741918'
const noPhone = { object: 'whatsapp_business_account', entry: [{ id: '2000000000001', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: PN },
  contacts: [{ profile: { name: 'Sari', username: 'sari' }, user_id: BS }], messages: [{ from_user_id: BS, id: 'wamid.b1', type: 'text', text: { body: 'harga' } }] } }] }] }
api = fakeGraph()
out = await run('wa_process.js', fixture({ body: noPhone }), api.http)
s = api.sends()
check('dibalas lewat field recipient, bukan to', s.length === 1 && s[0].body.recipient === BS && !('to' in s[0].body) && s[0].body.text.body.startsWith('Halo Sari'), s)
check('kontak & log memakai BSUID', out.some((x) => x.kind === 'contact' && x.ig_user_id === BS) && logs(out, 'dm_in')[0].ig_user_id === BS, out)
api = fakeGraph()
await run('wa_ai_send.js', { 'Baca Settings': settings, 'Baca WhatsApp': [wa()], 'Rute WhatsApp': [{ ...aiItem, ig_user_id: BS }] }, api.http, { input: [llm('Ready kak')] })
check('jawaban AI ke BSUID', api.sends().length === 2 && api.sends().every((c) => c.body.recipient === BS && !('to' in c.body)), api.sends())

console.log('Profil bisnis WhatsApp (bio, foto, alamat, ...) dan nama tampilan')
const PROFILE = { about: 'Kaos polos', address: 'Bandung', description: 'Toko kaos', email: 'a@toko.id', websites: ['https://toko.id/'], vertical: 'APPAREL', profile_picture_url: 'https://pps.whatsapp.net/x.jpg', messaging_product: 'whatsapp' }
const profRoutes = { ['GET /' + PN + '/whatsapp_business_profile']: { statusCode: 200, body: { data: [PROFILE] } },
  ['GET /' + PN]: { statusCode: 200, body: { verified_name: 'Toko Kaos', name_status: 'APPROVED', new_display_name: 'Toko Kaos Raka', new_name_status: 'PENDING_REVIEW' } } }
const PROF = new RegExp('^/' + PN + '/whatsapp_business_profile$')
const prof = async (action, payload, routes = {}, acc = wa(PN, { app_id: '4227' })) => { api = fakeGraph(Object.assign({}, profRoutes, routes)); out = await run('api_route.js', apiFixture({ action, payload, accounts: acc ? [acc] : [] }), api.http); return out[0] }
let o1 = await prof('wa.profile')
check('wa.profile: profil + status nama dari Meta', o1.response.ok && o1.response.profile.about === 'Kaos polos' && o1.response.profile.photo_url === PROFILE.profile_picture_url
  && o1.response.name.current === 'Toko Kaos' && o1.response.name.requested_status === 'PENDING_REVIEW' && o1.response.name.can_apply === false && !JSON.stringify(o1.response).includes('EAAtok'), o1)
o1 = await prof('wa.profile', {}, { ['GET /' + PN]: (o) => (/new_display_name/.test(o.qs.fields) ? { statusCode: 400, body: { error: { message: 'nonexisting field', code: 100 } } } : { statusCode: 200, body: { verified_name: 'Toko Kaos' } }) })
check('wa.profile: field nama baru tidak dikenal -> tetap terbaca', o1.response.ok && o1.response.name.current === 'Toko Kaos', o1)
o1 = await prof('wa.profile', {}, { ['GET /' + PN]: { statusCode: 200, body: { verified_name: 'Toko Kaos', new_display_name: 'Baru', new_name_status: 'APPROVED' } } })
check('nama baru disetujui -> bisa dipasang', o1.response.name.can_apply === true, o1)
o1 = await prof('wa.profile', {}, { ['GET /' + PN]: { statusCode: 200, body: { verified_name: 'Toko Kaos', new_display_name: 'Baru', new_name_status: 'APPROVED', is_on_biz_app: true } } })
check('coexistence: nama baru tidak didaftarkan ulang dari panel', o1.response.name.can_apply === false, o1)
o1 = await prof('wa.profile', {}, {}, null)
check('wa.profile tanpa nomor -> 409', o1.status === 409, o1)
o1 = await prof('wa.profile.save', { about: ' Halo ', websites: ['toko.id', ' '] })
s = api.find('POST', PROF)
check('hanya field yang dikirim panel yang disimpan', s.length === 1 && JSON.stringify(s[0].body) === JSON.stringify({ messaging_product: 'whatsapp', about: 'Halo', websites: ['https://toko.id'] }) && o1.response.ok && !o1.response.not_cleared.length, { s, o1 })
o1 = await prof('wa.profile.save', { address: '', websites: [] })
check('field yang tidak jadi dikosongkan Meta dilaporkan', o1.response.ok && o1.response.not_cleared.join() === 'Alamat,Website', o1)
o1 = await prof('wa.profile.save', { vertical: '' }, { ['GET /' + PN + '/whatsapp_business_profile']: { statusCode: 200, body: { data: [{ ...PROFILE, vertical: 'UNDEFINED' }] } } })
check('kategori yang dikosongkan (UNDEFINED di Meta) dianggap kosong', o1.response.ok && !o1.response.not_cleared.length && o1.response.profile.vertical === '', o1)
for (const [label, p] of [['bio kosong', { about: ' ' }], ['bio terlalu panjang', { about: 'x'.repeat(140) }], ['deskripsi terlalu panjang', { description: 'x'.repeat(513) }], ['email salah', { email: 'abc' }],
  ['website salah', { websites: ['bukan alamat'] }], ['website lebih dari 2', { websites: ['a.id', 'b.id', 'c.id'] }], ['kategori asing', { vertical: 'APA' }], ['tidak ada perubahan', {}], ['foto bukan gambar', { photo: 'data:image/jpeg;base64,' + Buffer.from('<html>').toString('base64') }],
  ['foto format lain', { photo: 'data:image/svg+xml;base64,AAAA' }], ['foto terlalu besar', { photo: 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(2100000)]).toString('base64') }]]) {
  o1 = await prof('wa.profile.save', p)
  check('ditolak sebelum memanggil Meta: ' + label, o1.response.ok === false && o1.status === 400 && !api.calls.length, { o1, calls: api.calls })
}
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)])
const PHOTO = 'data:image/jpeg;base64,' + JPG.toString('base64')
const upRoute = { 'POST /4227/uploads': { statusCode: 200, body: { id: 'upload:MTph?sig=ARZ' } } }
o1 = await prof('wa.profile.save', { photo: PHOTO, about: 'Baru' }, upRoute)
s = api.find('POST', /\/uploads$/)
check('foto: sesi unggah dibuka, isi file diteruskan ke node unggah', o1.route === 'wa_photo' && s[0].qs.file_length === JPG.length && s[0].qs.file_type === 'image/jpeg' && o1.upload.url.endsWith('/upload:MTph?sig=ARZ')
  && o1.upload.auth === 'OAuth EAAtok1' && o1.$binary.photo.data === JPG.toString('base64') && o1.fields.about === 'Baru' && !api.find('POST', PROF).length, { o1, s })
o1 = await prof('wa.profile.save', { photo: PHOTO }, { 'POST /5550001/uploads': upRoute['POST /4227/uploads'] }, wa(PN, { app_id: '5550001', app_secret: 'c'.repeat(32) }))
check('foto app sendiri: app penjual + appsecret_proof', o1.route === 'wa_photo' && /\?sig=ARZ&appsecret_proof=[a-f0-9]{64}$/.test(o1.upload.url), o1)
o1 = await prof('wa.profile.save', { photo: PHOTO }, { 'GET /app': { statusCode: 200, body: { id: '777' } }, 'POST /777/uploads': upRoute['POST /4227/uploads'] }, wa(PN, { app_secret: 'c'.repeat(32) }))
check('foto: ID app dicari dari token bila belum tersimpan', o1.route === 'wa_photo' && api.find('POST', /^\/777\/uploads$/).length === 1, o1)
const photoSave = async (up, routes = {}) => { api = fakeGraph(Object.assign({}, profRoutes, routes)); return (await run('wa_profile_save.js', { 'Baca Settings': settings, 'Baca WhatsApp Grup': [wa(PN2), wa()], 'Proses Permintaan': [{ phone_number_id: PN, fields: { about: 'Baru' } }] }, api.http, { input: [up] }))[0] }
o1 = await photoSave({ h: '2:c2Ft' })
s = api.find('POST', PROF)
check('handle foto disimpan bersama field lain memakai token nomor itu', s.length === 1 && s[0].body.profile_picture_handle === '2:c2Ft' && s[0].body.about === 'Baru' && s[0].auth === 'Bearer EAAtok1' && o1.status === 200 && o1.response.ok, { s, o1 })
for (const up of [{ error: { message: 'Invalid file' } }, { error: 'Invalid file' }, {}]) {
  o1 = await photoSave(up)
  check('unggah foto gagal -> profil tidak diubah ' + JSON.stringify(up), o1.status === 400 && /belum diubah/.test(o1.response.error) && !api.calls.length, o1)
}
o1 = await photoSave({ h: 'x' }, { ['POST /' + PN + '/whatsapp_business_profile']: { statusCode: 400, body: { error: { message: 'Bad image', code: 100 } } } })
check('Meta menolak foto -> alasannya diteruskan', o1.status === 400 && /Bad image/.test(o1.response.error), o1)
o1 = await prof('wa.name.save', { name: '  Toko  Kaos Raka ' })
check('wa.name.save: nama baru diajukan', api.find('POST', new RegExp('^/' + PN + '$'))[0].qs.new_display_name === 'Toko Kaos Raka' && o1.response.name.requested === 'Toko Kaos Raka', { o1, calls: api.calls })
for (const [act, p] of [['wa.profile', {}], ['wa.profile.save', { about: 'x' }], ['wa.name.save', { name: 'Toko Baru' }], ['wa.register', {}]]) {
  o1 = await prof(act, { ...p, phone_number_id: PN2 })
  check(act + ': nomor sudah berganti di tab lain -> tidak menyentuh nomor yang salah', o1.status === 409 && !api.calls.length, o1)
  o1 = await prof(act, { ...p, phone_number_id: PN })
  check(act + ': nomor cocok -> jalan', o1.response.ok === true, o1)
}
o1 = await prof('wa.name.save', { name: 'ab' })
check('wa.name.save: nama terlalu pendek ditolak', o1.status === 400 && !api.calls.length, o1)

console.log(failN ? `\n${pass} lulus, ${failN} GAGAL` : `\nOK ${pass} tes`)
process.exit(failN ? 1 : 0)
