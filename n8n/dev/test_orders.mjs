#!/usr/bin/env node
// Uji unit pesanan dari chat: penanda [[ORDER]] AI -> pesanan + ringkasan + QRIS, stok tersedia (ditahan pesanan terbuka),
// bukti bayar (WhatsApp Media API & lampiran Instagram/Messenger) ke bucket privat, serta konfirmasi/tolak/batal di Admin API.
//   node dev/test_orders.mjs
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'

const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const require = createRequire(import.meta.url)
const src = (f) => fs.readFileSync(path.join(CODE, f), 'utf8').replace(/^\/\/#include (\S+)$/gm, (_, g) => fs.readFileSync(path.join(CODE, g), 'utf8'))
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor

async function run(file, nodes, http, { sd = {}, input = [] } = {}) {
  nodes = Object.assign({ 'Baca Pesanan Terbuka': [], 'Baca Pesanan Grup': [], 'Baca Produk': [], 'Baca Metode Bayar': [], 'Baca Beta': [] }, nodes)
  const $ = (name) => {
    if (!(name in nodes)) throw new Error('node tidak ada di fixture: ' + name)
    const items = (Array.isArray(nodes[name]) ? nodes[name] : [nodes[name]]).map((json) => ({ json }))
    return { first: () => items[0] || { json: {} }, all: () => items, itemMatching: (i) => items[i] }
  }
  const inp = input.map((json) => ({ json }))
  const fn = new AsyncFunction('$', '$input', '$getWorkflowStaticData', 'require', src(file))
  return (await fn.call({ helpers: { httpRequest: http } }, $, { all: () => inp, first: () => inp[0] || { json: {} } }, () => sd, require)).map((i) => (i.binary ? { ...i.json, binary: i.binary } : i.json))
}
// Seperti di workflow: keluaran "proof" -> node HTTP "Unggah Bukti" -> node "Bukti Tersimpan"
async function runProof(file, nodes, api, opts) {
  const out = await run(file, nodes, api.http, opts)
  const proofs = out.filter((x) => x.kind === 'proof')
  if (!proofs.length) return out
  const input = []
  for (const x of proofs) {
    try {
      const r = await api.http({ method: 'PUT', url: x.put_url, body: Buffer.from(x.binary.file.data, 'base64'), headers: { 'content-type': x.binary.file.mimeType } })
      input.push({ data: r.body, statusCode: r.statusCode, headers: {} })
    } catch (e) { input.push({ error: { message: e.message } }) }
  }
  const wa = file === 'wa_process.js'
  return out.filter((x) => x.kind !== 'proof').concat(await run(wa ? 'wa_proof.js' : 'engine_proof.js', { ...nodes, [wa ? 'Rute WhatsApp' : 'Rute Aksi']: proofs }, api.http, { input }))
}
// Pustaka saja (tanpa node n8n): kembalikan fungsi-fungsi lib_orders.js
const lib = new Function('require', src('lib_catalog.js') + '\n' + src('lib_orders.js') +
  '\nreturn { parseOrderMarker, buildOrder, withAvailable, reservedBy, orderStatus, orderSummary, chunkText, proofOrder, sniffImage, productCode, catalogContext };')(require)

// Jawaban DeepSeek seperti dari node HTTP Request
const llm = (content, finish_reason = 'stop') => ({ choices: [{ index: 0, finish_reason, message: { role: 'assistant', content } }] })
let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 700))) }

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)])
// HTTP tiruan: Graph (WA / IG / FB), unduhan media, dan bucket S3
function fakeHttp(opts = {}) {
  const api = { calls: [], puts: [] }
  api.http = async (o) => {
    const url = String(o.url)
    api.calls.push({ method: o.method, url, qs: o.qs || {}, body: o.body, headers: o.headers || {} })
    if (url.startsWith('https://acc.r2.test/')) {
      if (o.method === 'PUT') { api.puts.push({ url, body: o.body, headers: o.headers }); if (opts.s3Down) throw new Error('ETIMEDOUT'); return { statusCode: opts.s3Fail ? 500 : 200, body: '' } }
      return { statusCode: 200, body: '' }
    }
    if (url.startsWith('https://lookaside.wa.test/') || url.startsWith('https://cdn.fbsbx.test/')) {
      return { statusCode: 200, body: opts.download || JPEG }
    }
    const p = url.replace(/^https:\/\/graph\.(facebook|instagram)\.com\/v[\d.]+/, '')
    if (o.method === 'GET' && /^\/wamedia\d+$/.test(p)) {
      return { statusCode: 200, body: { url: 'https://lookaside.wa.test/m/' + p.slice(1), mime_type: 'image/jpeg', file_size: opts.fileSize || JPEG.length } }
    }
    if (o.method === 'POST' && /\/messages$/.test(p)) {
      if (opts.sendFail && (!o.body.status) && opts.sendFail(o.body)) return { statusCode: 400, body: { error: { message: opts.sendFailMsg || 'gagal', code: 10 } } }
      return { statusCode: 200, body: o.body.status ? { success: true } : { messages: [{ id: 'wamid.out' }], message_id: 'm.out' } }
    }
    return { statusCode: 200, body: { success: true } }
  }
  api.sends = () => api.calls.filter((c) => c.method === 'POST' && /\/messages$/.test(c.url) && !(c.body || {}).status)
  return api
}

const GID = 'u_' + 'a'.repeat(24)
const OTHER = 'u_' + 'b'.repeat(24)
const PN = '1060000000000001'
const PAGE = '1029384756'
const IG = '17841400000000001'
const CUST = '6281234567890'
const future = new Date(Date.now() + 30 * 86400000).toISOString()
const kreator = [{ id: 1, account_id: GID, plan: 'kreator', period_end: future }]
// WhatsApp hanya di paket Bisnis
const bisnis = [{ id: 1, account_id: GID, plan: 'bisnis', period_end: future }]
const SECRET = 'b'.repeat(32)
const S3 = [{ key: 's3_endpoint', value: 'https://acc.r2.test' }, { key: 's3_bucket', value: 'wany' }, { key: 's3_access_key', value: 'AK' },
  { key: 's3_secret_key', value: 'SK' }, { key: 's3_region', value: 'auto' }]
const settings = [{ key: 'fb_app_secret', value: SECRET }, { key: 'app_secret', value: SECRET }, { key: 'media_public_base', value: 'https://media.wany.test' }].concat(S3)
const products = [
  { id: 1, owner_id: GID, sku: 'KP-01', name: 'Kaos Polos Hitam', price: 75000, stock: 3, unit: 'pcs', active: true },
  { id: 2, owner_id: GID, sku: '', name: 'Topi Rajut', price: 40000, stock: 10, unit: 'pcs', active: true },
  { id: 3, owner_id: GID, sku: 'KP-03', name: 'Kaos Lama', price: 50000, stock: 9, active: false },
  { id: 4, owner_id: OTHER, sku: 'KP-01', name: 'Punya Toko Lain', price: 1, stock: 99, active: true },
]
const methods = [
  { id: 1, owner_id: GID, kind: 'bank', label: 'BCA', account_no: '1234567890', account_name: 'Toko Kaos', active: true },
  { id: 2, owner_id: GID, kind: 'qris', label: 'QRIS Toko', image: 'md1', image_key: 'u/qris.jpg', active: true },
]
const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString()
const hoursAhead = (h) => new Date(Date.now() + h * 3600000).toISOString()
const order = (id, extra = {}) => ({ id: Number(String(id).replace(/\D/g, '')) || 1, order_id: id, owner_id: GID, channel: 'whatsapp', account_id: PN, contact_id: CUST,
  contact_name: 'Budi', items: JSON.stringify([{ product_id: 1, code: 'KP-01', name: 'Kaos Polos Hitam', qty: 2, price: 75000, unit: 'pcs' }]),
  subtotal: 150000, unique_code: 123, total: 150123, status: 'menunggu_bayar', proof_key: '', proof_hash: '', proof_at: null, note: '',
  expires_at: hoursAhead(10), paid_at: null, created_at: hoursAgo(2), ...extra })

// ------------------------------------------------------------------ pustaka
console.log('Penanda pesanan & susun pesanan')
let m = lib.parseOrderMarker('Siap kak, saya catat ya!\n[[ORDER KP-01=2, P2 = 1]]')
check('penanda diurai + dibuang dari teks', m.clean === 'Siap kak, saya catat ya!' && m.lines.length === 2 && m.lines[0].code === 'KP-01' && m.lines[1].qty === 1, m)
m = lib.parseOrderMarker('Oke [[order kp-01 x 3]] ya')
check('format "x" dan huruf kecil diterima', m.lines && m.lines[0].code === 'kp-01' && m.lines[0].qty === 3 && m.clean === 'Oke  ya'.replace('  ', ' ') || m.clean === 'Oke  ya', m)
m = lib.parseOrderMarker('Halo kak [[ORDER KP-01=')
check('penanda terpotong tidak bocor ke pelanggan', m.lines === null && !m.clean.includes('[['), m)
check('tanpa penanda: lines null', lib.parseOrderMarker('Ready kak').lines === null)

const base = { products, orders: [], gid: GID, channel: 'whatsapp', account_id: PN, contact_id: CUST, contact_name: 'Budi', settings: {} }
let b = lib.buildOrder(Object.assign({}, base, { lines: [{ code: 'kp-01', qty: 2 }, { code: 'P2', qty: 1 }, { code: 'KP-01', qty: 1 }] }))
check('pesanan: baris digabung, harga dari katalog grup sendiri', b.order && JSON.parse(b.order.items).length === 2 && JSON.parse(b.order.items)[0].qty === 3
  && b.order.subtotal === 3 * 75000 + 40000, b)
check('pesanan: kode unik 1-999 ditambahkan ke total', b.order.unique_code >= 1 && b.order.unique_code <= 999 && b.order.total === b.order.subtotal + b.order.unique_code, b.order)
check('pesanan: status menunggu_bayar, batas bayar 24 jam', b.order.status === 'menunggu_bayar' && Math.abs(Date.parse(b.order.expires_at) - Date.now() - 24 * 3600000) < 60000, b.order)
check('pesanan: nomor pesanan W<yymmdd>-XXXX', /^W\d{6}-[A-Z2-9]{4}$/.test(b.order.order_id), b.order.order_id)
b = lib.buildOrder(Object.assign({}, base, { lines: [{ code: 'KP-01', qty: 1 }] , settings: { order_expiry_hours: '6' } }))
check('order_expiry_hours dipakai', Math.abs(Date.parse(b.order.expires_at) - Date.now() - 6 * 3600000) < 60000, b.order)
b = lib.buildOrder(Object.assign({}, base, { lines: [{ code: 'KP-01', qty: 2 }], orders: [order('W1', { contact_id: '628999', items: JSON.stringify([{ product_id: 1, qty: 2 }]) })] }))
check('stok ditahan pesanan orang lain -> ditolak, sebut sisa', !b.order && b.reason === 'stock' && /tinggal 1/.test(b.error), b)
b = lib.buildOrder(Object.assign({}, base, { lines: [{ code: 'KP-01', qty: 2 }], orders: [order('W1', { contact_id: '628999', expires_at: hoursAgo(1), items: JSON.stringify([{ product_id: 1, qty: 2 }]) })] }))
check('pesanan kedaluwarsa tidak menahan stok', b.order && b.order.subtotal === 150000, b)
b = lib.buildOrder(Object.assign({}, base, { lines: [{ code: 'KP-03', qty: 1 }] }))
check('produk nonaktif = tidak ada di katalog', b.reason === 'unknown', b)
b = lib.buildOrder(Object.assign({}, base, { lines: [{ code: 'KP-01', qty: 0 }] }))
check('jumlah 0 ditolak', b.reason === 'qty', b)
b = lib.buildOrder(Object.assign({}, base, { lines: [{ code: 'P2', qty: 1 }], orders: [order('W1'), order('W2'), order('W3')] }))
check('maks 3 pesanan terbuka per pelanggan', b.reason === 'too_many', b)
b = lib.buildOrder(Object.assign({}, base, { lines: [{ code: 'KP-01', qty: 2 }], orders: [order('W1', { created_at: hoursAgo(0.1) })] }))
check('pesanan sama dalam 30 menit tidak dobel', b.reason === 'duplicate' && b.order.order_id === 'W1', b)
const av = lib.withAvailable(products, [order('W1'), order('W2', { status: 'menunggu_verifikasi', expires_at: hoursAgo(5) }), order('W3', { status: 'lunas' })], GID)
check('stok tersedia = stok - pesanan terbuka (verifikasi tetap menahan, lunas tidak)', av.find((p) => p.id === 1).stock === 0 && av.find((p) => p.id === 2).stock === 10, av)
check('status kedaluwarsa dihitung saat dibaca', lib.orderStatus(order('W1', { expires_at: hoursAgo(1) })) === 'kedaluwarsa' && lib.orderStatus(order('W1')) === 'menunggu_bayar')
const sum = lib.orderSummary(Object.assign(order('W9'), {}), methods.concat({ id: 9, owner_id: GID, kind: 'ewallet', label: 'DANA', account_no: '0811', account_name: 'X', active: false }), (s) => '*' + s + '*')
check('ringkasan: total tebal, rekening aktif, QRIS disebut, nonaktif tidak', sum.includes('*Total bayar: Rp150.123*') && sum.includes('BCA 1234567890 a.n. Toko Kaos')
  && sum.includes('QRIS QRIS Toko') && !sum.includes('DANA') && /bukti transfer/.test(sum), sum)
const parts = lib.chunkText('a'.repeat(600) + '\n\n' + 'b'.repeat(600) + '\n\n' + 'c'.repeat(100), 1000)
check('teks panjang dipecah per paragraf <= 1000', parts.length === 2 && parts.every((x) => x.length <= 1000), parts.map((x) => x.length))
const ctx = lib.catalogContext(products.filter((p) => p.owner_id === GID), [], 'topi rajut', { codes: true })
check('konteks katalog menampilkan kode (sku atau P<id>)', ctx.includes('Topi Rajut [kode: P2]'), ctx)
check('cek magic byte gambar', lib.sniffImage(JPEG).mime === 'image/jpeg' && lib.sniffImage(Buffer.from('%PDF-1.4 xxxxxxxx')) === null)

// ------------------------------------------------------------------ WhatsApp
const wa = (extra = {}) => ({ id: 1, phone_number_id: PN, waba_id: '2000000000001', display_phone: '+62 811-0000-0001', owner_id: GID, access_token: 'EAAtok1', ai_enabled: true, ...extra })
const aiRule = (extra = {}) => ({ id: 9, account_id: PN, channel: 'dm', active: true, name: 'AI', keywords: '', dm_message: '', ai_fallback: true, ai_context: 'Toko kaos.', ai_orders: true, ...extra })
const textMsg = (id, body, from = CUST) => ({ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } })
const imgMsg = (id, mediaId, from = CUST) => ({ from, id, type: 'image', image: { id: mediaId, mime_type: 'image/jpeg' } })
const waBody = (messages) => ({ object: 'whatsapp_business_account', entry: [{ id: '2000000000001', changes: [{ field: 'messages',
  value: { messaging_product: 'whatsapp', metadata: { phone_number_id: PN }, contacts: [{ profile: { name: 'Budi' }, wa_id: messages[0].from }], messages } }] }] })
function waFixture({ body, rules = [aiRule()], open = [], history = [] }) {
  const raw = JSON.stringify(body)
  return {
    'Ambil Body Mentah': { raw, signature: 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw).digest('hex') }, 'Baca Settings': settings,
    'Baca WhatsApp': [wa()], 'Baca Akun IG': [], 'Baca Akun TikTok': [], 'Baca Halaman FB': [], 'Baca Rules': rules, 'Baca Billing': bisnis, 'Baca Usage': [],
    'Baca Kredit': [], 'Baca Produk': products, 'Baca Metode Bayar': methods, 'Baca Riwayat WA': history, 'Baca Pesanan Terbuka': open,
  }
}

console.log('WhatsApp: konteks AI untuk pencatatan pesanan')
let api = fakeHttp()
let out = await run('wa_process.js', waFixture({ body: waBody([textMsg('wamid.1', 'jadi 2 ya kak')]),
  history: [{ id: 5, account_id: PN, ig_user_id: CUST, type: 'dm_in', status: 'ok', text: 'kaos polos hitam ready?' }], open: [order('W1', { contact_id: '628999', qty: 1, items: JSON.stringify([{ product_id: 1, qty: 1 }]) })] }), api.http)
let ai = out.find((x) => x.kind === 'ai')
check('item AI: orders_on + aturan pesanan + grup', ai && ai.orders_on === true && /\[\[ORDER/.test(ai.order_rules) && ai.owner_id === GID, ai)
check('konteks: produk dari chat sebelumnya + kode + stok tersedia (3-1=2)', ai && ai.ai_context.includes('Kaos Polos Hitam [kode: KP-01]: Rp75.000/pcs, stok 2 pcs'), ai && ai.ai_context)
out = await run('wa_process.js', waFixture({ body: waBody([textMsg('wamid.2', 'kaos hitam ready?')]), rules: [aiRule({ ai_orders: false })] }), fakeHttp().http)
ai = out.find((x) => x.kind === 'ai')
check('automasi tanpa pesanan: tanpa kode & aturan', ai && ai.orders_on === false && ai.order_rules === '' && !ai.ai_context.includes('[kode:'), ai)
out = await run('wa_process.js', waFixture({ body: waBody([textMsg('wamid.3', 'pesananku gimana kak?')]), open: [order('W1')] }), fakeHttp().http)
ai = out.find((x) => x.kind === 'ai')
check('konteks: pesanan terbuka pelanggan ikut (status)', ai && ai.ai_context.includes('#W1') && ai.ai_context.includes('menunggu pembayaran'), ai && ai.ai_context)

console.log('WhatsApp: penanda AI -> pesanan + ringkasan + QRIS')
const waAi = (extra = {}) => ({ kind: 'ai', platform: 'whatsapp', account_id: PN, ig_user_id: CUST, username: 'Budi', mid: 'wamid.10', rule_id: '9', rule_name: 'AI',
  watermark: '', qris: '[]', owner_id: GID, orders_on: true, ...extra })
const waSendNodes = (item, open = []) => ({ 'Baca Settings': settings, 'Baca WhatsApp': [wa()], 'Rute WhatsApp': [item], 'Baca Produk': products, 'Baca Metode Bayar': methods, 'Baca Pesanan Terbuka': open })
api = fakeHttp()
out = await run('wa_ai_send.js', waSendNodes(waAi({ qris: JSON.stringify([{ url: 'https://media.wany.test/u/qris.jpg', caption: 'QRIS Toko' }]) })), api.http,
  { input: [llm('Siap kak Budi, 2 kaos hitam ya.\n[[ORDER KP-01=2]]')] })
let s = api.sends()
check('jawaban AI terkirim tanpa penanda', s[0] && s[0].body.text.body === 'Siap kak Budi, 2 kaos hitam ya.', s[0])
check('ringkasan pesanan terkirim (tebal WA, total, rekening)', s[1] && s[1].body.text.body.includes('*Pesanan #W') && /Total bayar: Rp150\.\d{3}/.test(s[1].body.text.body), s[1])
check('QRIS dikirim sekali setelah ringkasan', s.length === 3 && s[2].body.type === 'image' && s[2].body.image.link === 'https://media.wany.test/u/qris.jpg', s.map((x) => x.body.type))
const ord = out.find((x) => x.kind === 'order')
check('item order ke tabel: baris utuh, tanggal kosong = null', ord && ord.order.owner_id === GID && ord.order.channel === 'whatsapp' && ord.order.contact_id === CUST
  && ord.order.proof_at === null && ord.order.paid_at === null && ord.order.status === 'menunggu_bayar', ord)
check('log order_new', out.some((x) => x.kind === 'log' && x.type === 'order_new' && x.ref_id === ord.order.order_id), out)
api = fakeHttp()
out = await run('wa_ai_send.js', waSendNodes(waAi({ orders_on: false })), api.http, { input: [llm('Oke kak [[ORDER KP-01=2]]')] })
check('automasi tanpa pesanan: penanda dibuang, tidak ada pesanan', api.sends().length === 1 && api.sends()[0].body.text.body === 'Oke kak' && !out.some((x) => x.kind === 'order'), out)
api = fakeHttp()
out = await run('wa_ai_send.js', waSendNodes(waAi()), api.http, { input: [llm('Siap\n[[ORDER KP-01=5]]')] })
s = api.sends()
check('stok kurang: pelanggan diberi tahu, tanpa pesanan', s.length === 2 && /tinggal 3/.test(s[1].body.text.body) && !out.some((x) => x.kind === 'order')
  && out.some((x) => x.type === 'order_error' && x.status === 'skipped'), out)
api = fakeHttp({ sendFail: (b) => /Pesanan #/.test((b.text || {}).body || '') })
out = await run('wa_ai_send.js', waSendNodes(waAi()), api.http, { input: [llm('Siap\n[[ORDER KP-01=1]]')] })
check('ringkasan gagal terkirim -> pesanan tidak dibuat', !out.some((x) => x.kind === 'order') && out.some((x) => x.type === 'order_error' && x.status === 'error'), out)
api = fakeHttp({ sendFail: () => true })
out = await run('wa_ai_send.js', waSendNodes(waAi()), api.http, { input: [llm('Siap\n[[ORDER KP-01=1]]')] })
check('jawaban AI gagal -> tidak lanjut ke pesanan', api.sends().length === 1 && !out.some((x) => x.kind === 'order'), out)

console.log('WhatsApp: bukti bayar')
api = fakeHttp()
const sd = {}
out = await runProof('wa_process.js', waFixture({ body: waBody([imgMsg('wamid.20', 'wamedia777')]), open: [order('W1')] }), api, { sd })
const up = out.find((x) => x.kind === 'order')
check('bukti: status menunggu_verifikasi + hash + key privat', up && up.order.status === 'menunggu_verifikasi' && up.order.proof_hash === crypto.createHash('sha256').update(JPEG).digest('hex')
  && /^proofs\/u_a+\/W1-[a-f0-9]{12}-[a-f0-9]{12}\.jpg$/.test(up.order.proof_key) && up.order.total === 150123, up)
check('bukti: diunduh dengan token Bearer lalu diunggah utuh ke URL bertanda tangan', api.calls.some((c) => c.url.startsWith('https://lookaside.wa.test/') && c.headers.Authorization === 'Bearer EAAtok1')
  && api.puts.length === 1 && api.puts[0].url.startsWith('https://acc.r2.test/wany/proofs/') && JPEG.equals(api.puts[0].body) && api.puts[0].headers['content-type'] === 'image/jpeg'
  && api.puts[0].url.includes(up.order.proof_key) && /SignedHeaders=content-length%3Bcontent-type%3Bhost.*X-Amz-Signature=[a-f0-9]{64}$/.test(api.puts[0].url), api.puts)
check('bukti: pelanggan dapat konfirmasi diterima (bukan lunas)', api.sends().some((c) => /bukti pembayaran untuk pesanan #W1 sudah kami terima/.test(c.body.text.body)) && !api.sends().some((c) => /lunas/i.test(c.body.text.body)), api.sends())
check('bukti: log order_proof ok, tidak ada balasan AI', out.some((x) => x.type === 'order_proof' && x.status === 'ok') && !out.some((x) => x.kind === 'ai'), out)
api = fakeHttp({ download: Buffer.from('%PDF-1.4 bukan gambar sama sekali') })
out = await run('wa_process.js', waFixture({ body: waBody([imgMsg('wamid.21', 'wamedia778')]), open: [order('W1')] }), api.http)
check('bukan gambar: pelanggan diminta kirim ulang, status tetap', !out.some((x) => x.kind === 'order') && api.sends().some((c) => /Kirim ulang/.test(c.body.text.body)), out)
api = fakeHttp({ fileSize: 6 * 1024 * 1024 })
out = await run('wa_process.js', waFixture({ body: waBody([imgMsg('wamid.22', 'wamedia779')]), open: [order('W1')] }), api.http)
check('lebih dari 5 MB: tidak diunduh', !api.calls.some((c) => c.url.startsWith('https://lookaside')) && out.some((x) => x.type === 'order_proof' && /5 MB/.test(x.error)), out)
api = fakeHttp({ s3Fail: true })
out = await runProof('wa_process.js', waFixture({ body: waBody([imgMsg('wamid.23', 'wamedia780')]), open: [order('W1')] }), api)
check('bucket gagal: dicatat, pelanggan tidak disuruh kirim ulang', !out.some((x) => x.kind === 'order') && !api.sends().length && out.some((x) => x.type === 'order_proof' && x.status === 'error' && x.error === 'unggah bukti gagal: HTTP 500'), out)
api = fakeHttp({ s3Down: true })
out = await runProof('wa_process.js', waFixture({ body: waBody([imgMsg('wamid.27', 'wamedia784')]), open: [order('W1')] }), api)
check('bucket tidak menjawab: pesanan tidak berubah, alasannya dicatat', !out.some((x) => x.kind === 'order') && !api.sends().length && out.some((x) => x.type === 'order_proof' && /ETIMEDOUT/.test(x.error)), out)
api = fakeHttp()
out = await run('wa_process.js', waFixture({ body: waBody([imgMsg('wamid.24', 'wamedia781')]), open: [order('W1', { contact_id: '628999' })] }), api.http)
check('gambar tanpa pesanan terbuka: tidak diproses', !api.puts.length && !out.some((x) => x.kind === 'order'), out)
out = await run('wa_process.js', waFixture({ body: waBody([imgMsg('wamid.25', 'wamedia782')]), open: [order('W1', { expires_at: hoursAgo(80) })] }), fakeHttp().http)
check('pesanan lewat batas > 3 hari: bukti tidak dicocokkan', !out.some((x) => x.kind === 'order'), out)
out = await runProof('wa_process.js', waFixture({ body: waBody([imgMsg('wamid.26', 'wamedia783')]), open: [order('W1', { expires_at: hoursAgo(5) })] }), fakeHttp())
check('bukti telat (< 3 hari lewat batas) tetap diterima', out.some((x) => x.kind === 'order' && x.order.status === 'menunggu_verifikasi'), out)

// ------------------------------------------------------------------ Instagram / Messenger
console.log('Instagram / Messenger: pesanan + bukti bayar')
const igAi = (extra = {}) => ({ kind: 'ai_dm', platform: 'instagram', account_id: IG, ig_user_id: 'igs1', username: 'budi', mid: 'm1', rule_id: '9', rule_name: 'AI',
  watermark: '', owner_id: GID, orders_on: true, ...extra })
const engSend = (item) => ({ 'Baca Settings': settings, 'Baca Akun': [{ ig_user_id: IG, access_token: 'igtok', owner_id: GID }], 'Baca Halaman FB': [{ page_id: PAGE, access_token: 'pgtok', owner_id: GID }],
  'Rute Aksi': [item], 'Baca Produk': products, 'Baca Metode Bayar': methods, 'Baca Pesanan Terbuka': [] })
api = fakeHttp()
out = await run('engine_ai_dm_send.js', engSend(igAi()), api.http, { input: [llm('Siap kak!\n[[ORDER KP-01=1, P2=2]]')] })
s = api.sends()
check('IG: jawaban tanpa penanda, ringkasan polos (tanpa *), QRIS sebagai lampiran gambar', s[0].body.message.text === 'Siap kak!' && /Pesanan #W/.test(s[1].body.message.text)
  && !s[1].body.message.text.includes('*') && s[s.length - 1].body.message.attachment.payload.url === 'https://media.wany.test/u/qris.jpg', s.map((x) => x.body.message))
check('IG: semua pesan <= 1000 karakter', s.every((x) => !x.body.message.text || x.body.message.text.length <= 1000))
const igOrd = out.find((x) => x.kind === 'order')
check('IG: pesanan channel instagram, total 75rb + 80rb + kode unik', igOrd && igOrd.order.channel === 'instagram' && igOrd.order.subtotal === 155000 && igOrd.order.account_id === IG, igOrd)
api = fakeHttp()
out = await run('engine_ai_dm_send.js', engSend(igAi({ platform: 'facebook', account_id: PAGE, ig_user_id: 'psid1' })), api.http, { input: [llm('Oke\n[[ORDER P2=1]]')] })
check('Messenger: messaging_type RESPONSE + pesanan facebook', api.sends().every((x) => x.body.messaging_type === 'RESPONSE') && out.find((x) => x.kind === 'order').order.channel === 'facebook', out)

const SIG = (raw) => 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw).digest('hex')
function engineFixture(body, open) {
  const raw = JSON.stringify(body)
  return { 'Webhook IG Event': { body }, 'Ambil Body Mentah': { raw, signature: SIG(raw) }, 'Cek Tanda Tangan': { key: 'k1' }, 'Baca Settings': settings,
    'Baca Akun': [{ ig_user_id: IG, username: 'tokokaos', access_token: 'igtok', owner_id: GID, ai_enabled: true }], 'Baca Akun TikTok': [], 'Baca Halaman FB': [],
    'Baca Rules': [aiRule({ account_id: IG })], 'Baca Billing': kreator, 'Baca Usage': [], 'Baca Kredit': [], 'Baca Kontak Dijeda': [], 'Baca Produk': products,
    'Baca Metode Bayar': methods, 'Baca Riwayat DM': [], 'Baca Pesanan Terbuka': open }
}
const igImg = (mid, url) => ({ object: 'instagram', entry: [{ id: IG, time: Date.now(), messaging: [{ sender: { id: 'igs1' }, recipient: { id: IG }, timestamp: Date.now(),
  message: { mid, attachments: [{ type: 'image', payload: { url } }] } }] }] })
api = fakeHttp()
out = await runProof('engine_process.js', engineFixture(igImg('mid.img1', 'https://cdn.fbsbx.test/x.jpg'), [order('W5', { channel: 'instagram', account_id: IG, contact_id: 'igs1' })]), api)
check('IG: lampiran gambar + pesanan terbuka -> bukti tersimpan', out.some((x) => x.kind === 'order' && x.order.order_id === 'W5' && x.order.status === 'menunggu_verifikasi') && api.puts.length === 1 && JPEG.equals(api.puts[0].body), out)
check('IG: ack terkirim, dm_in tercatat sebagai [gambar]', api.sends().some((c) => /sudah kami terima/.test(c.body.message.text)) && out.some((x) => x.type === 'dm_in' && x.text === '[gambar]'), out)
api = fakeHttp()
out = await run('engine_process.js', engineFixture(igImg('mid.img2', 'https://cdn.fbsbx.test/y.jpg'), []), api.http)
check('IG: gambar tanpa pesanan -> tidak diunduh', !api.puts.length && !api.calls.some((c) => c.url.startsWith('https://cdn.fbsbx')) && !out.some((x) => x.kind === 'order'), out)

// ------------------------------------------------------------------ Admin API
console.log('Admin API: halaman Pesanan')
const USER = { id: 1, uid: GID, group_id: GID, email: 'toko@test.id' }
const SESSION = { token: 'h', user_id: GID, expires_at: future }
function apiFixture({ action, payload = {}, orders = [], prods = products.filter((p) => p.owner_id === GID), waRows = [wa()] }) {
  return {
    'Webhook API': { body: { action, payload }, headers: { origin: 'https://wanychat.test' } },
    'Baca Settings': settings.concat([{ key: 'public_url', value: 'https://wanychat.test' }]),
    'Cari Sesi': SESSION, 'Baca User': USER, 'Baca Akun Grup': [{ ig_user_id: IG, username: 'tokokaos', access_token: 'igtok', owner_id: GID }], 'Baca TikTok Grup': [],
    'Baca Halaman FB Grup': [{ page_id: PAGE, name: 'Toko Kaos', access_token: 'pgtok', owner_id: GID }], 'Baca WhatsApp Grup': waRows, 'Cari WhatsApp': [],
    'Baca Billing Akun': kreator, 'Baca Usage Akun': [], 'Baca Kredit': [], 'Baca Trial Grup': [], 'Baca Produk': prods, 'Baca Metode Bayar': methods,
    'Baca Media Grup': [], 'Baca Pesanan Grup': orders, 'Baca Rules Akun': [],
  }
}
const proofed = (id, extra = {}) => order(id, { status: 'menunggu_verifikasi', proof_key: 'proofs/' + GID + '/' + id + '-abc.jpg', proof_hash: 'h1', proof_at: hoursAgo(1), ...extra })
out = await run('api_route.js', apiFixture({ action: 'orders.list', orders: [order('W1', { expires_at: hoursAgo(1) }), proofed('W2'), proofed('W3'), order('W4', { owner_id: OTHER })] }), fakeHttp().http)
let res = out[0].response
check('orders.list: hanya grup sendiri, status kedaluwarsa dihitung', res.orders.length === 3 && res.orders.find((o) => o.order_id === 'W1').status === 'kedaluwarsa', res)
const w2 = res.orders.find((o) => o.order_id === 'W2')
check('orders.list: URL bukti bertanda tangan sementara (bukan publik), hash dobel ditandai', /^https:\/\/acc\.r2\.test\/wany\/proofs\/.+X-Amz-Expires=3600.+X-Amz-Signature=/.test(w2.proof_url)
  && w2.proof_duplicate === true && !JSON.stringify(res).includes('h1'), w2)
check('orders.list: nama akun kanal + item terurai', w2.account_name === '+62 811-0000-0001' && w2.items[0].name === 'Kaos Polos Hitam', w2)

api = fakeHttp()
out = await run('api_route.js', apiFixture({ action: 'orders.confirm', payload: { order_id: 'W2' }, orders: [proofed('W2')] }), api.http)
check('confirm: route order_save, status lunas, paid_at', out[0].route === 'order_save' && out[0].order.status === 'lunas' && !!out[0].order.paid_at && out[0].order.proof_key, out[0])
check('confirm: stok katalog dikurangi (3-2=1)', JSON.stringify(out[0].stock) === JSON.stringify([{ id: 1, owner_id: GID, stock: 1 }]), out[0].stock)
check('confirm: pelanggan WA dikabari', out[0].response.notified === true && api.sends().some((c) => c.body.to === CUST && /dikonfirmasi/.test(c.body.text.body)), api.calls)
out = await run('api_route.js', apiFixture({ action: 'orders.confirm', payload: { order_id: 'W2' }, orders: [proofed('W2', { items: JSON.stringify([{ product_id: 1, name: 'Kaos Polos Hitam', qty: 5, price: 75000 }]) })] }), fakeHttp().http)
check('confirm: stok kurang -> jadi 0 + peringatan', out[0].stock[0].stock === 0 && /Stok tidak cukup/.test(out[0].response.warning), out[0])
out = await run('api_route.js', apiFixture({ action: 'orders.confirm', payload: { order_id: 'W2' }, orders: [proofed('W2', { status: 'lunas' })] }), fakeHttp().http)
check('confirm: pesanan lunas tidak bisa dikonfirmasi ulang (stok tidak terpotong dua kali)', out[0].route === 'direct' && out[0].response.ok === false, out[0])
out = await run('api_route.js', apiFixture({ action: 'orders.confirm', payload: { order_id: 'W4' }, orders: [order('W4', { owner_id: OTHER })] }), fakeHttp().http)
check('confirm: pesanan grup lain tidak ditemukan', out[0].response.ok === false && out[0].status === 404, out[0])
api = fakeHttp()
out = await run('api_route.js', apiFixture({ action: 'orders.reject', payload: { order_id: 'W2', note: 'nominal kurang' }, orders: [proofed('W2')] }), api.http)
check('reject: kembali menunggu_bayar, batas bayar baru, alasan ke pelanggan, stok tidak berubah', out[0].order.status === 'menunggu_bayar' && Date.parse(out[0].order.expires_at) > Date.now() + 23 * 3600000
  && out[0].stock.length === 0 && api.sends().some((c) => /nominal kurang/.test(c.body.text.body)), out[0])
check('reject: bukti lama dilepas, hash disimpan di proof_prev', out[0].order.proof_hash === '' && out[0].order.proof_key === '' && out[0].order.proof_prev === 'h1', out[0].order)
out = await run('api_route.js', apiFixture({ action: 'orders.list', orders: [proofed('W2', { proof_hash: 'h9', proof_prev: 'h1,h9' }), proofed('W3', { proof_hash: 'h5' })] }), fakeHttp().http)
check('orders.list: foto yang sama dengan bukti yang pernah ditolak = duplikat', out[0].response.orders.find((o) => o.order_id === 'W2').proof_duplicate === true
  && out[0].response.orders.find((o) => o.order_id === 'W3').proof_duplicate === false, out[0].response.orders)
out = await run('api_route.js', apiFixture({ action: 'orders.reject', payload: { order_id: 'W1' }, orders: [order('W1')] }), fakeHttp().http)
check('reject: hanya untuk bukti yang menunggu dicek', out[0].response.ok === false, out[0])
api = fakeHttp()
out = await run('api_route.js', apiFixture({ action: 'orders.cancel', payload: { order_id: 'W1', notify: false }, orders: [order('W1', { channel: 'facebook', account_id: PAGE, contact_id: 'psid1' })] }), api.http)
check('cancel: status batal tanpa mengabari bila notify false', out[0].order.status === 'batal' && api.sends().length === 0 && out[0].response.notify_error === '', out[0])
api = fakeHttp({ sendFail: (b) => b.messaging_type === 'RESPONSE' })
out = await run('api_route.js', apiFixture({ action: 'orders.cancel', payload: { order_id: 'W1' }, orders: [order('W1', { channel: 'facebook', account_id: PAGE, contact_id: 'psid1' })] }), api.http)
check('Messenger di luar 24 jam: coba ulang dengan tag POST_PURCHASE_UPDATE', out[0].response.notified === true && api.sends().some((c) => c.body.tag === 'POST_PURCHASE_UPDATE'), api.sends())
api = fakeHttp({ sendFail: () => true, sendFailMsg: 'Re-engagement message' })
out = await run('api_route.js', apiFixture({ action: 'orders.confirm', payload: { order_id: 'W2' }, orders: [proofed('W2')] }), api.http)
check('WA di luar 24 jam: tetap lunas, panel diberi tahu kabari manual', out[0].order.status === 'lunas' && out[0].response.notified === false && /Kabari manual/.test(out[0].response.notify_error), out[0].response)
out = await run('api_route.js', apiFixture({ action: 'auth.me', orders: [proofed('W2'), proofed('W3'), order('W1')] }), fakeHttp().http)
check('auth.me: orders_pending = jumlah bukti menunggu dicek', out[0].response.orders_pending === 2, out[0].response.orders_pending)
out = await run('api_route.js', apiFixture({ action: 'products.list', orders: [order('W1'), order('W9', { status: 'batal' })] }), fakeHttp().http)
check('products.list: jumlah dipesan + kode', out[0].response.products.find((p) => p.id === 1).reserved === 2 && out[0].response.products.find((p) => p.id === 2).code === 'P2', out[0].response.products)
out = await run('api_route.js', apiFixture({ action: 'rules.save', payload: { type: 'whatsapp', rule: { name: 'AI', ai_fallback: true, ai_orders: true } } }), fakeHttp().http)
check('rules.save WA: ai_orders tersimpan', out[0].route === 'rules_save' && out[0].ai_orders === true, out[0])
out = await run('api_route.js', apiFixture({ action: 'rules.save', payload: { type: 'whatsapp', rule: { name: 'K', keywords: 'harga', dm_message: 'x', ai_orders: true } } }), fakeHttp().http)
check('rules.save WA: ai_orders hanya bila AI aktif', out[0].ai_orders === false, out[0])

console.log(failN ? `\n${pass} lulus, ${failN} GAGAL` : `\nOK ${pass} tes pesanan`)
process.exit(failN ? 1 : 0)
