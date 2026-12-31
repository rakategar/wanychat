#!/usr/bin/env node
// Uji unit Inbox: pencatatan pesan di Engine / AI / follow-up / kabar pesanan, jeda saat admin membalas, echo Instagram,
// salin lampiran, Inbox API, dan setelan superadmin. Graph API & bucket tiruan (tanpa n8n).
//   node n8n/dev/test_inbox.mjs
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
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
  const inp = input.map(({ binary, ...json }) => (binary ? { json, binary } : { json }))
  const fn = new AsyncFunction('$', '$input', '$getWorkflowStaticData', 'require', src(file))
  return (await fn.call({ helpers: { httpRequest: http } }, $, { all: () => inp, first: () => inp[0] || { json: {} } }, () => ({}), require)).map((i) => (i.binary ? { ...i.json, binary: i.binary } : i.json))
}
// Jawaban DeepSeek seperti dari node HTTP Request
const llm = (content, finish_reason = 'stop') => ({ choices: [{ index: 0, finish_reason, message: { role: 'assistant', content } }] })
let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 700))) }

const GID = 'u_' + 'a'.repeat(24), OTHER = 'u_' + 'b'.repeat(24)
const IG = '17840000000000001', PAGE = '110000000000001', UID = '7700001'
const SECRET = 'a'.repeat(32)
const ago = (min) => new Date(Date.now() - min * 60000).toISOString()
const base = { app_secret: SECRET, fb_app_id: '222', ig_app_id: '111', public_url: 'https://wanychat.test', inbox_mode: 'on' }
const S = (extra = {}) => Object.entries({ ...base, ...extra }).map(([key, value]) => ({ key, value }))
const S3 = { s3_endpoint: 'https://r2.test', s3_bucket: 'b', s3_access_key: 'K'.repeat(20), s3_secret_key: 'S'.repeat(40) }
const igAcc = { id: 1, ig_user_id: IG, username: 'warung', access_token: 'tok', owner_id: GID, ai_enabled: true, connected_at: ago(9999) }
const dmRule = (extra = {}) => ({ id: 1, account_id: IG, name: 'Harga', active: true, channel: 'dm', keywords: 'harga', match_mode: 'contains', dm_message: 'Halo {nama}', post_ids: '*', ...extra })
const pro = [{ id: 1, account_id: GID, plan: 'pro', period_end: new Date(Date.now() + 9e9).toISOString() }]
function engine({ messaging, standby, changes, settings = {}, rules = [dmRule()], paused = [], open = [], history = [], object = 'instagram' }) {
  const body = { object, entry: [{ id: object === 'page' ? PAGE : IG, messaging, standby, changes }] }
  const raw = JSON.stringify(body)
  return { 'Webhook IG Event': { body }, 'Ambil Body Mentah': { raw, signature: 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw).digest('hex') }, 'Cek Tanda Tangan': { key: 'k' },
    'Baca Settings': S(settings), 'Baca Akun': [igAcc], 'Baca Akun TikTok': [], 'Baca Halaman FB': [{ id: 1, page_id: PAGE, name: 'Toko', access_token: 'ptok', owner_id: GID, connected_at: ago(999) }],
    'Baca Rules': rules, 'Baca Billing': pro, 'Baca Usage': [], 'Baca Kredit': [], 'Baca Kontak Dijeda': paused, 'Baca Produk': [], 'Baca Metode Bayar': [], 'Baca Riwayat DM': history, 'Baca Pesanan Terbuka': open }
}
function graph(over = {}) {
  const calls = []
  const http = async (o) => {
    calls.push(o)
    if (over.fail && o.method === 'POST' && /\/messages$/.test(o.url)) return { statusCode: 400, body: { error: over.fail } }
    if (/r2\.test/.test(o.url)) return { statusCode: 200, body: Buffer.from(''), headers: {} }
    if (/cdn\.test/.test(o.url)) return { statusCode: 200, body: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), headers: { 'content-type': over.type || 'image/jpeg' } }
    if (o.method === 'POST' && /\/messages$/.test(o.url)) return { statusCode: 200, body: { recipient_id: o.body.recipient.id || UID, message_id: 'mid.out' + calls.length } }
    return { statusCode: over.noProfile ? 400 : 200, body: over.noProfile ? { error: { message: 'x' } } : { username: 'nadia.r', name: 'Nadia', profile_pic: 'https://x.fbcdn.net/p.jpg' } }
  }
  return { http, calls, sent: () => calls.filter((c) => c.method === 'POST' && /\/messages$/.test(c.url)) }
}
const dm = (message, extra = {}) => ({ sender: { id: UID }, recipient: { id: IG }, timestamp: Date.now(), message, ...extra })
const kind = (out, k) => out.filter((x) => x.kind === k)
const CHAT = ['msg', 'conv_in', 'conv_out', 'media', 'echo', 'unsend']

console.log('Engine: pencatatan pesan')
let g = graph()
let out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'm1', text: 'harga?' })] }), g.http)
let m = kind(out, 'msg')
check('pesan pelanggan + balasan bot dicatat berurutan', m.length === 2 && m[0].source === 'customer' && m[0].mid === 'm1' && m[1].source === 'bot' && /^mid\.out/.test(m[1].mid) && m[1].rule_name === 'Harga', out)
let c = kind(out, 'conv_in')
check('satu baris percakapan: identitas kontak + pesan terakhir', c.length === 1 && c[0].username === 'nadia.r' && c[0].name === 'Nadia' && c[0].last_dir === 'out' && c[0].last_in_at && !kind(out, 'conv_out').length, c)
g = graph()
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'm1', text: 'harga?' })], settings: { inbox_mode: 'off' } }), g.http)
check('Inbox mati: tidak ada yang dicatat, balasan tetap jalan', !out.some((x) => CHAT.includes(x.kind)) && g.sent().length === 1 && g.calls.find((x) => x.method === 'GET').qs.fields === 'username', out)
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'm1', text: 'harga?' })], settings: { inbox_mode: 'test', inbox_groups: OTHER } }), graph().http)
check('mode uji: grup lain tidak dicatat', !out.some((x) => CHAT.includes(x.kind)), out)
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'm1', text: 'harga?' })], settings: { inbox_mode: 'test', inbox_groups: OTHER + ',' + GID } }), graph().http)
check('mode uji: grup terdaftar dicatat', kind(out, 'msg').length === 2, out)
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'm1', text: 'halo' })], history: [{ id: 1, account_id: IG, ig_user_id: UID, username: 'lama.r', type: 'dm_in', status: 'ok', text: 'x' }] }), graph({ noProfile: true }).http)
check('profil gagal dibaca: nama lama dipertahankan', kind(out, 'conv_in')[0]?.username === 'lama.r', out)
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'm1', text: 'harga?' })] }), graph({ fail: { message: 'ditolak' } }).http)
check('balasan gagal: tercatat gagal, cuplikan tetap pesan pelanggan', kind(out, 'msg')[1]?.status === 'error' && kind(out, 'conv_in')[0].last_dir === 'in', out)
out = await run('engine_process.js', engine({ changes: [{ field: 'comments', value: { id: 'c1', from: { id: UID, username: 'nadia.r' }, media: { id: 'p1' }, text: 'harga' } }], rules: [dmRule({ channel: 'comment', comment_replies: '' })] }), graph().http)
check('private reply komentar: conv_out (tanpa pesan masuk)', kind(out, 'msg').length === 1 && kind(out, 'conv_out').length === 1 && !kind(out, 'conv_in').length, out)

const typed = async (message) => kind(await run('engine_process.js', engine({ messaging: [dm({ mid: 'x', ...message })], rules: [] }), graph().http), 'msg')[0]
const U = 'https://cdn.test/a'
check('foto', (await typed({ attachments: [{ type: 'image', payload: { url: U } }] })).type === 'image')
check('pesan suara', (await typed({ attachments: [{ type: 'audio', payload: { url: U } }] })).type === 'audio')
check('postingan dibagikan', (await typed({ attachments: [{ type: 'ig_reel', payload: { url: U, title: 'Reel' } }] })).type === 'share')
check('sebut di story', (await typed({ attachments: [{ type: 'story_mention', payload: { url: U } }] })).type === 'story_mention')
const st = await typed({ text: 'cantik', reply_to: { story: { url: U, id: '1' } } })
check('balas story: teks + tautan story', st.type === 'story_reply' && st.text === 'cantik' && JSON.parse(st.media)[0].t === 'story', st)
check('jenis tidak didukung', (await typed({ is_unsupported: true })).type === 'unsupported')
check('alamat bukan https dibuang', (await typed({ attachments: [{ type: 'image', payload: { url: 'javascript:alert(1)' } }] })).media === '')
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'x', reply_to: { story: { url: U } }, text: 'a' })], rules: [] }), graph().http)
check('story tidak disalin ke bucket', !kind(out, 'media').length, out)
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'x', is_deleted: true })] }), graph().http)
check('pesan ditarik', kind(out, 'unsend')[0]?.mid === 'x' && !kind(out, 'msg').length, out)

console.log('Engine: ketukan tombol lewat standby (app lain memegang percakapan)')
const tapRules = [dmRule({ id: 7, channel: 'comment', dm_content: 'Ini videonya' }), dmRule()]
const tap = (payload, mid = 't1') => dm({ mid, text: 'Send it', quick_reply: { payload } })
g = graph()
out = await run('engine_process.js', engine({ standby: [tap('RULE:7')], rules: tapRules }), g.http)
check('tombol Wanychat dibalas, dicatat, dan membuka jendela 24 jam', g.sent().length === 1 && g.sent()[0].body.message.text.startsWith('Ini videonya')
  && out.some((x) => x.type === 'button_tap' && x.rule_id === '7') && out.some((x) => x.type === 'dm_out' && x.status === 'ok') && kind(out, 'contact').length === 1, out)
g = graph()
out = await run('engine_process.js', engine({ messaging: [tap('RULE:7')], standby: [tap('RULE:7')], rules: tapRules }), g.http)
check('event yang sama di dua jalur: dibalas sekali', g.sent().length === 1, out)
g = graph()
out = await run('engine_process.js', engine({ standby: [tap('LAIN:1'), tap('RULE:99', 't2'), dm({ mid: 't3', text: 'harga?' }), { sender: { id: IG }, recipient: { id: UID }, message: { mid: 't4', text: 'x', is_echo: true, quick_reply: { payload: 'RULE:7' } } }], rules: tapRules }), g.http)
check('standby lain (tombol app lain, rule tak dikenal, teks, echo) diabaikan', !g.sent().length && !out.some((x) => x.kind === 'log'), out)
out = await run('engine_process.js', engine({ standby: [tap('RULE:7')], rules: tapRules }), graph({ fail: { message: 'ditolak' } }).http)
check('ditolak Meta: log menyebut aplikasi lain', /^ditolak \(.*aplikasi lain/.test(out.find((x) => x.type === 'dm_out')?.error || ''), out)

console.log('Engine: admin membalas')
const paused = [{ account_id: IG, ig_user_id: UID, paused_until: new Date(Date.now() + 6e5).toISOString() }]
g = graph()
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'm2', text: 'harga?' })], paused }), g.http)
check('dijeda: pesan tetap dicatat, bot diam', !g.sent().length && kind(out, 'msg').length === 1 && out.some((x) => x.type === 'paused'), out)
g = graph()
g = graph()
out = await run('engine_process.js', engine({ messaging: [tap('RULE:7')], paused, rules: tapRules }), g.http)
check('dijeda: ketukan tombol automasi tetap dijawab', g.sent().length === 1 && out.some((x) => x.type === 'dm_out' && x.status === 'ok') && !out.some((x) => x.type === 'paused'), out)
g = graph()
const order = { id: 1, order_id: 'W1', owner_id: GID, channel: 'instagram', account_id: IG, contact_id: UID, items: '[]', total: 1000, status: 'menunggu_bayar', created_at: ago(5), expires_at: new Date(Date.now() + 9e6).toISOString() }
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'm3', attachments: [{ type: 'image', payload: { url: U } }] })], paused, open: [order], settings: S3 }), g.http)
check('dijeda: bukti bayar tetap diterima', kind(out, 'proof').length === 1 && kind(out, 'msg').length === 1, out)
const proofNodes = { 'Baca Settings': S(S3), 'Baca Akun': [igAcc], 'Baca Halaman FB': [], 'Rute Aksi': kind(out, 'proof') }
g = graph(); out = await run('engine_proof.js', proofNodes, g.http, [{ data: '', statusCode: 200 }])
check('bukti tersimpan: pesanan diperbarui, konfirmasi tercatat di Inbox', kind(out, 'order')[0]?.order.status === 'menunggu_verifikasi' && g.sent().length === 1
  && kind(out, 'msg')[0]?.rule_name === 'Bukti bayar' && kind(out, 'conv_out')[0]?.contact_id === UID, out)
g = graph(); out = await run('engine_proof.js', proofNodes, g.http, [{ data: '', statusCode: 403 }])
check('bukti gagal diunggah: pesanan tetap, pelanggan tidak diberi konfirmasi', out.length === 1 && out[0].status === 'error' && /HTTP 403/.test(out[0].error) && !g.sent().length, out)
const echo = (extra = {}) => ({ sender: { id: IG }, recipient: { id: UID }, timestamp: Date.now(), message: { mid: 'e1', text: 'Siap kak', is_echo: true, ...extra } })
out = await run('engine_process.js', engine({ messaging: [echo()] }), graph().http)
check('echo Instagram diteruskan untuk dicocokkan, belum menjeda', kind(out, 'echo')[0]?.contact_id === UID && !kind(out, 'pause').length && !kind(out, 'msg').length, out)
out = await run('engine_process.js', engine({ messaging: [echo({ app_id: 111 })] }), graph().http)
check('echo ber-app_id Wanychat dilewati', !kind(out, 'echo').length, out)
out = await run('engine_process.js', engine({ messaging: [echo()], settings: { inbox_mode: 'off' } }), graph().http)
check('Inbox mati: echo diabaikan seperti sebelumnya', !kind(out, 'echo').length, out)
out = await run('engine_process.js', engine({ object: 'page', messaging: [{ sender: { id: PAGE }, recipient: { id: UID }, timestamp: Date.now(), message: { mid: 'pe', text: 'Hai', is_echo: true, app_id: 9 } }] }), graph().http)
check('Messenger: balasan admin langsung menjeda + dicatat', kind(out, 'pause').length === 1 && kind(out, 'msg')[0]?.source === 'app', out)

const e = { owner_id: GID, channel: 'instagram', account_id: IG, contact_id: UID, conv_id: `instagram:${IG}:${UID}`, mid: 'e1', type: 'text', text: 'Siap kak', media: '[]', sent_ms: Date.now() }
out = await run('chat_echo_new.js', { 'Tunggu Echo': [e, { ...e, mid: 'e2' }] }, undefined, [{ id: 5, owner_id: GID, mid: 'e1' }])
check('echo kiriman sendiri disaring', out.length === 1 && out[0].mid === 'e2', out)
const conv = (lastIn) => ({ id: 1, conv_id: e.conv_id, owner_id: GID, username: 'nadia.r', last_in_at: lastIn })
out = await run('chat_echo.js', { 'Baca Settings': S(), 'Echo Baru': [e], 'Baca Percakapan Echo': [conv(ago(3))] })
check('balasan dari aplikasi: dicatat, jeda 60 menit, log', kind(out, 'msg')[0]?.source === 'app' && kind(out, 'conv_echo').length === 1 && Date.parse(kind(out, 'pause')[0]?.paused_until) > Date.now() + 3500000 && kind(out, 'log')[0]?.type === 'admin_reply', out)
out = await run('chat_echo.js', { 'Baca Settings': S(), 'Echo Baru': [e], 'Baca Percakapan Echo': [conv(new Date(e.sent_ms - 1500).toISOString())] })
check('balasan otomatis bawaan Instagram (< 5 detik): dicatat tanpa menjeda', kind(out, 'msg').length === 1 && !kind(out, 'pause').length, out)
out = await run('engine_process.js', engine({ messaging: [echo({ quick_reply: { payload: 'RULE:7' } })] }), graph().http)
const tapped = kind(out, 'echo')[0]
check('echo ketukan tombol dari akun sendiri ditandai', tapped?.tap === true, out)
out = await run('chat_echo_new.js', { 'Tunggu Echo': [tapped] }, undefined, [])
out = await run('chat_echo.js', { 'Baca Settings': S(), 'Echo Baru': out, 'Baca Percakapan Echo': [conv(ago(3))] })
check('ketukan tombol dari akun sendiri: dicatat tanpa menjeda', kind(out, 'msg').length === 1 && !kind(out, 'pause').length && !kind(out, 'log').length, out)

console.log('AI, follow-up, kabar pesanan, lampiran')
const ai = { platform: 'instagram', account_id: IG, ig_user_id: UID, username: 'nadia.r', mid: 'm1', rule_id: '1', rule_name: 'AI', owner_id: GID }
const aiNodes = (over = {}) => ({ 'Baca Settings': S(over), 'Baca Akun': [igAcc], 'Baca Halaman FB': [], 'Baca Produk': [], 'Baca Metode Bayar': [], 'Baca Pesanan Terbuka': [], 'Rute Aksi': [ai] })
out = await run('engine_ai_dm_send.js', aiNodes(), graph().http, [llm('Ready kak')])
check('jawaban AI dicatat dengan sumber ai', kind(out, 'msg')[0]?.source === 'ai' && kind(out, 'conv_out').length === 1, out)
out = await run('engine_ai_dm_send.js', aiNodes({ inbox_mode: 'off' }), graph().http, [llm('Ready kak')])
check('Inbox mati: AI tidak mencatat', out.length === 1, out)
const fu = (paused_until) => ({ 'Baca Jeda Bot': [], 'Baca Settings': S(), 'Baca Akun': [igAcc], 'Baca Halaman FB': [], 'Baca Kontak': [{ account_id: IG, ig_user_id: UID, last_user_msg_at: ago(60), paused_until }], 'Baca Billing': pro, 'Baca Usage': [],
  'Baca Follow Up Pending': [{ id: 1, status: 'pending', account_id: IG, ig_user_id: UID, due_at: ago(5), message: 'Masih minat?' }] })
out = await run('sched_followup.js', fu(null), graph().http)
check('follow-up dicatat', kind(out, 'msg')[0]?.rule_name === 'Follow-up', out)
g = graph(); out = await run('sched_followup.js', fu(new Date(Date.now() + 6e5).toISOString()), g.http)
check('follow-up Instagram ditahan saat admin membalas', !g.sent().length && !out.length, out)
const many = fu(null)
const fuRow = (id, min, extra = {}) => ({ id, status: 'pending', account_id: IG, ig_user_id: UID, rule_id: '1', due_at: ago(min), message: 'Masih minat?', ...extra })
many['Baca Follow Up Pending'] = [fuRow(1, 25), fuRow(2, 24), fuRow(3, 22), fuRow(4, 22), fuRow(5, 25, { ig_user_id: '88' }), fuRow(6, 25, { rule_id: '2' })]
many['Baca Kontak'].push({ account_id: IG, ig_user_id: '88', last_user_msg_at: ago(30) })
g = graph(); out = await run('sched_followup.js', many, g.http)
const fuSt = Object.fromEntries(kind(out, 'update').map((x) => [x.id, x.status]))
check('follow-up kembar: hanya jadwal terbaru per kontak dan automasi yang dikirim', g.sent().length === 3 && JSON.stringify(fuSt) === JSON.stringify({ 1: 'expired', 2: 'expired', 3: 'expired', 4: 'sent', 5: 'sent', 6: 'sent' }), { fuSt, n: g.sent().length })
many['Baca Follow Up Pending'] = [fuRow(1, 5), fuRow(2, -20)]
g = graph(); out = await run('sched_followup.js', many, g.http)
check('kontak memicu automasi lagi: jadwal lama diganti yang baru', !g.sent().length && kind(out, 'update').length === 1 && out[0].id === 1 && out[0].status === 'expired', out)

const flagged = (hours, text = 'Automasi ke kontak ini dijeda 1 jam: pesan masuknya selalu sama. Lawan bicara sepertinya bot atau AI juga.') =>
  ({ ...fu(null), 'Baca Jeda Bot': [{ account_id: IG, ig_user_id: UID, type: 'paused', text, createdAt: ago(hours * 60) }] })
g = graph(); out = await run('sched_followup.js', flagged(1.5), g.http)
check('follow-up tidak dikirim ke kontak yang dikenali bot', !g.sent().length && out.length === 1 && out[0].status === 'expired' && /bot/.test(out[0].error), out)
for (const [name, data] of [['tanda bot lebih dari 24 jam lalu', flagged(25)], ['jeda karena admin membalas', flagged(1, 'Admin membalas manual')]]) {
  g = graph(); out = await run('sched_followup.js', data, g.http)
  check(name + ': follow-up tetap dikirim', g.sent().length === 1, out)
}

console.log('Engine: lawan bicara juga bot atau AI')
// Simulasi percakapan dengan jam buatan: lawan membalas setiap `sec` detik, riwayat dibangun dari log yang ditulis Engine
async function talk({ rounds, sec, say, rules, name = 'toko.lain', gapAfterStop = 0, tap }) {
  const log = []
  const res = { replies: 0, paused: 0, followups: 0, marks: 0 }
  let clock = 0
  for (let n = 0; n < rounds; n++) {
    clock += (res.paused ? gapAfterStop : 0) + sec
    const history = log.map((e, k) => ({ ...e, id: k + 1, createdAt: new Date(Date.now() - (clock - e.t) * 1000).toISOString() }))
    const ev = tap && tap(n) ? { sender: { id: UID }, recipient: { id: IG }, timestamp: Date.now(), message: { mid: 't' + n, text: 'Lihat', quick_reply: { payload: 'RULE:1' } } } : dm({ mid: 't' + n, text: say(n) })
    const o = await run('engine_process.js', engine({ messaging: [ev], history, rules }), graph({ noProfile: true }).http)
    for (const x of kind(o, 'log')) log.push({ ...x, t: clock })
    res.replies += o.filter((x) => x.type === 'dm_out').length
    res.paused += o.filter((x) => x.type === 'paused').length
    res.marks += o.filter((x) => x.type === 'paused' && /dijeda 1 jam/.test(x.text)).length
    res.followups += kind(o, 'followup').length
    // Jawaban AI dikirim node berikutnya; log-nya ditulis sesaat setelah pesan masuk
    for (const x of kind(o, 'ai_dm')) { log.push({ account_id: IG, ig_user_id: UID, username: name, type: 'dm_out', status: 'ok', text: 'Jawaban AI ' + n + ' untuk pelanggan', t: clock + 4 }); res.replies++ }
    if (!log.some((e) => e.username)) log[0].username = name
  }
  return res
}
const AI_TEXT = (n) => 'Halo kak, terima kasih sudah menghubungi kami. Untuk harga dan stok, silakan sebutkan produknya ya kak. ' + n
const kw = [dmRule({ keywords: 'harga', followup_enabled: true, followup_message: 'Jadi kak?', dm_button_title: 'Lihat', dm_content: 'Ini daftarnya' })]
const aiDm = [dmRule({ keywords: 'zzz', ai_fallback: true, ai_context: 'Toko' })]
let tk = await talk({ rounds: 34, sec: 5, say: AI_TEXT, rules: kw })
check('keyword lawan AI luar: berhenti setelah 3 balasan (dulu 34)', tk.replies === 3 && tk.followups === 3 && tk.marks === 1 && tk.paused === 31, tk)
tk = await talk({ rounds: 34, sec: 9, say: AI_TEXT, rules: aiDm })
check('AI lawan AI luar: berhenti setelah 3 balasan', tk.replies === 3 && tk.marks === 1, tk)
tk = await talk({ rounds: 34, sec: 25, say: () => 'Pesan otomatis: toko buka jam 9 sampai 17 setiap hari kerja', rules: aiDm })
check('AI lawan balasan otomatis yang selalu sama (lambat): berhenti', tk.replies === 3 && tk.marks === 1, tk)
tk = await talk({ rounds: 34, sec: 5, say: AI_TEXT, rules: kw, name: 'WARUNG' })
check('sesama akun Wanychat: berhenti setelah 2 balasan', tk.replies === 2 && tk.marks === 1, tk)
tk = await talk({ rounds: 12, sec: 5, say: AI_TEXT, rules: aiDm, gapAfterStop: 600 })
check('dijeda 1 jam sejak dikenali, tidak diperpanjang oleh pesan berikutnya', tk.replies === 6 && tk.paused === 6 && tk.marks === 1, tk)
const human = ['halo kak', 'harga paket pro berapa ya?', 'oke', 'kalau mau bayar pakai qris bisa kak?', 'bisa coba dulu nggak sebelum bayar bulanannya kak?', 'sip', 'makasih kak', 'eh satu lagi', 'kalau akun instagram saya ada dua, apa harus bayar dua kali juga?', 'oh gitu', 'siap kak', 'nanti saya daftar']
tk = await talk({ rounds: 12, sec: 18, say: (n) => human[n], rules: aiDm })
check('pelanggan sungguhan, 12 pesan: selalu dijawab', tk.replies === 12 && !tk.paused, tk)
tk = await talk({ rounds: 12, sec: 18, say: (n) => human[n], rules: aiDm, name: 'warung' })
check('menguji dari akun Wanychat sendiri dengan mengetik biasa: tetap dijawab', tk.replies === 12 && !tk.paused, tk)
tk = await talk({ rounds: 6, sec: 5, say: AI_TEXT, rules: kw, tap: (n) => n >= 4 })
check('ketukan tombol tetap dilayani walau kontak dijeda', tk.replies === 5 && tk.paused === 1, tk)
const said = (n, text, sec) => Array.from({ length: n }, (_, i) => ({ id: 50 - i, account_id: IG, ig_user_id: UID, username: 'nadia.r', type: 'dm_out', status: 'ok', text, createdAt: new Date(Date.now() - (i + 1) * sec * 1000).toISOString() }))
out = await run('engine_process.js', engine({ messaging: [dm({ mid: 'l3', text: 'ada apa kak' })], history: said(15, 'Halo kak', 10), rules: aiDm }), graph().http)
check('batas keras: 15 balasan dalam 5 menit', !kind(out, 'ai_dm').length && out.some((x) => x.type === 'paused') && kind(out, 'msg').length === 1, out)

const med = { mid: 'm1', owner_id: GID, media: JSON.stringify([{ t: 'image', u: U, n: '' }, { t: 'story', u: U, n: '' }]) }
// Rantai seperti di workflow: daftar lampiran -> unduh -> cek -> unggah -> catat
async function copyMedia(list, { type = 'image/jpeg', size = 9, get = 200, put = 200 } = {}, settings = S3) {
  const nodes = { 'Baca Settings': S(settings) }
  const files = await run('chat_media.js', nodes, undefined, list)
  const got = files.map(() => (get ? { statusCode: get, headers: { 'content-type': type, 'content-length': String(size) }, binary: { file: { data: 'eA==', mimeType: 'text/plain' } } } : { error: { message: 'ETIMEDOUT' } }))
  const puts = await run('chat_media_put.js', { ...nodes, 'Salin Lampiran': files }, undefined, got)
  return { files, puts, rows: await run('chat_media_saved.js', { 'Cek Lampiran': puts }, undefined, puts.map(() => ({ statusCode: put, data: '' }))) }
}
let cp = await copyMedia([med])
let ml = JSON.parse(cp.rows[0]?.media || '[]')
check('lampiran disalin ke kunci privat acak', cp.rows[0]?.has_media && new RegExp('^inbox/' + GID + '/[a-f0-9]{40}-0$').test(ml[0].k) && ml[0].m === 'image/jpeg' && !ml[1].k, cp)
check('unggahan: URL bertanda tangan ke kunci yang sama, isi file diteruskan', cp.puts.length === 1 && cp.puts[0].put_url.startsWith('https://r2.test/b/' + ml[0].k + '?') && /SignedHeaders=content-type%3Bhost&/.test(cp.puts[0].put_url)
  && cp.puts[0].binary.file.data === 'eA==' && cp.puts[0].binary.file.mimeType === 'image/jpeg', cp.puts)
cp = await copyMedia([med], { type: 'text/html' })
check('HTML disimpan sebagai unduhan biasa', JSON.parse(cp.rows[0].media)[0].m === 'application/octet-stream' && cp.puts[0].binary.file.mimeType === 'application/octet-stream', cp)
cp = await copyMedia([{ ...med, media: JSON.stringify([{ t: 'image', u: U, n: '' }, { t: 'video', u: U, n: '' }]) }, { ...med, mid: 'm2' }])
check('beberapa lampiran & pesan: satu baris per pesan, kunci berbeda', cp.rows.length === 2 && JSON.parse(cp.rows[0].media).every((x, i) => x.k.endsWith('-' + i)) && cp.rows[1].mid === 'm2', cp.rows)
for (const [name, o] of [['CDN menolak', { get: 403 }], ['CDN tidak menjawab', { get: 0 }], ['file lebih dari 25 MB', { size: 26 * 1024 * 1024 }], ['bucket menolak', { put: 403 }]]) {
  check(name + ': pesan tetap memakai URL asli', (await copyMedia([med], o)).rows.length === 0)
}
check('bucket belum disetel: pesan tetap memakai URL asli', (await copyMedia([med], {}, {})).files.length === 0)
g = graph(); out = await run('chat_purge.js', { 'Baca Settings': S(S3) }, g.http, [{ id: 3, mid: 'm1', owner_id: GID, media: JSON.stringify([{ t: 'image', k: 'inbox/a/b-0' }, { t: 'image', k: 'proofs/jangan' }]) }])
check('hapus lampiran hanya di folder inbox/', out[0]?.id === 3 && g.calls.length === 1 && g.calls[0].method === 'DELETE', g.calls)

console.log('Inbox API')
const CV = `instagram:${IG}:${UID}`
const TOK = { id: 1, token: 't', user_id: GID, expires_at: new Date(Date.now() + 9e6).toISOString() }
const routeNodes = (action, payload = {}, o = {}) => ({ 'Webhook Inbox': { headers: { origin: o.origin ?? 'https://wanychat.test' }, body: { action, payload } }, 'Baca Settings': S(o.settings), 'Cari Sesi': o.session ?? TOK,
  'Baca User': [{ id: 1, uid: GID, group_id: GID, email: 'a@b.id', createdAt: ago(99) }], 'Baca Beta': [], 'Baca Billing Akun': o.billing || pro, 'Baca Akun Grup': o.accounts || [igAcc], 'Baca Halaman FB Grup': [] })
const route = async (...a) => (await run('inbox_route.js', routeNodes(...a)))[0]
let r = await route('inbox.sync')
check('sync', r.route === 'sync' && r.gid === GID && r.conv === 'none' && r.accounts[0].id === IG, r)
check('sesi kedaluwarsa 401', (await route('inbox.sync', {}, { session: { ...TOK, expires_at: ago(1) } })).status === 401)
check('origin lain 403', (await route('inbox.sync', {}, { origin: 'https://jahat.test' })).status === 403)
check('Inbox mati 403', (await route('inbox.sync', {}, { settings: { inbox_mode: 'off' } })).status === 403)
check('mode beta menahan akun baru', (await route('inbox.sync', {}, { settings: { beta_mode: 'true', beta_since: ago(500) } })).response?.beta_hold === true)
check('akun dinonaktifkan 403', (await route('inbox.sync', {}, { billing: [{ ...pro[0], suspended: true }] })).status === 403)
check('percakapan akun lain 404', (await route('inbox.thread', { conv: 'instagram:999:1' })).status === 404)
check('akun yang sudah dilepas 404', (await route('inbox.thread', { conv: CV }, { accounts: [{ ...igAcc, access_token: '' }] })).status === 404)
check('conv berisi karakter lain ditolak', (await route('inbox.thread', { conv: CV + "' OR 1" })).status === 404)
check('kirim: teks kosong ditolak', (await route('inbox.send', { conv: CV, text: '  ', ref: 'abcdefgh1' })).status === 400)
check('kirim: tanpa ref ditolak', (await route('inbox.send', { conv: CV, text: 'a' })).status === 400)
check('kirim: batas 1000 byte (emoji = 4)', (await route('inbox.send', { conv: CV, text: '😀'.repeat(251), ref: 'abcdefgh1' })).status === 400)
r = await route('inbox.send', { conv: CV, text: ' Halo ', ref: 'abcdefgh1' })
check('kirim', r.route === 'send' && r.text === 'Halo' && r.contact_id === UID, r)
check('jeda terlalu lama ditolak', (await route('inbox.pause', { conv: CV, minutes: 99999 })).status === 400)

const crow = (extra = {}) => ({ id: 1, conv_id: CV, owner_id: GID, channel: 'instagram', account_id: IG, contact_id: UID, username: 'nadia.r', last_at: ago(1), last_in_at: ago(1), updatedAt: ago(1), ...extra })
const q = { gid: GID, conv: CV, account_id: IG, contact_id: UID, channel: 'instagram', accounts: [{ channel: 'instagram', id: IG }], text: 'Halo', media: [], ref: 'abcdefgh1', after: '', cursor: 'c' }
const sync = async (rows, qx = {}) => (await run('inbox_sync.js', { 'Baca Settings': S(), 'Cek Permintaan': { ...q, ...qx }, 'Baca Jeda': [], 'Baca Percakapan': rows, 'Baca Pesan Baru': [] }))[0]
r = await sync([crow(), crow({ id: 2, conv_id: 'b', read_at: ago(0) }), crow({ id: 3, conv_id: 'c', done_at: ago(0) }), crow({ id: 4, conv_id: 'd', last_in_at: null }), crow({ id: 5, conv_id: 'e', account_id: '999' })])
check('belum dibaca / selesai dihitung; bot-saja & akun terlepas disembunyikan', r.response.unread === 1 && r.response.conversations.map((x) => x.id).join() === CV + ',b,c' && r.response.conversations[2].done, r)
r = await sync([crow()], { seen: true })
check('percakapan yang sedang dilihat ditandai dibaca', r.mark && r.response.unread === 0, r)
const pre = async (o = {}) => (await run('inbox_presend.js', { 'Baca Settings': S(), 'Cek Permintaan': q, 'Baca Percakapan Kirim': [o.conv || crow()], 'Cari Kiriman': o.dup || [{}] }))[0]
r = await pre(); check('sebelum kirim: baris sending', r.route === 'send' && r.status === 'sending' && r.client_ref === q.ref, r)
r = await pre({ conv: crow({ last_in_at: ago(1441) }) }); check('jendela 24 jam tertutup', r.status === 409 && r.response.closed, r)
r = await pre({ dup: [{ id: 9, mid: 'x', client_ref: q.ref, text: 'Halo', dir: 'out', status: 'ok' }] }); check('kiriman dobel tidak dikirim ulang', r.route === 'direct' && r.response.message.id === 9, r)
const send = (http, contact = {}) => run('inbox_send.js', { 'Baca Settings': S(), 'Cek Permintaan': q, 'Catat Kiriman': { id: 7, mid: 'send:x', text: 'Halo', dir: 'out', source: 'admin' }, 'Baca Percakapan Kirim': [crow()], 'Baca Kontak Kirim': [contact], 'Baca Akun Grup': [igAcc], 'Baca Halaman FB Grup': [] }, http)
out = await send(graph().http, { ig_user_id: UID, paused_until: new Date(Date.now() + 864e5).toISOString() })
check('terkirim: pesan, percakapan, jeda (tidak memendekkan jeda yang lebih lama), log', kind(out, 'msg')[0].status === 'ok' && kind(out, 'conv')[0].read_at && Date.parse(kind(out, 'pause')[0].paused_until) > Date.now() + 8e7 && kind(out, 'log')[0].type === 'admin_reply', out)
out = await send(graph({ fail: { message: 'outside of allowed window', error_subcode: 2534022 } }).http)
check('ditolak Meta: alasan jelas, bot tidak dijeda', /24 jam/.test(kind(out, 'resp')[0].response.message.error) && !kind(out, 'pause').length, out)
out = await send(async () => { throw new Error('timeout') })
check('koneksi putus: diminta cek dulu sebelum kirim ulang', /Cek dulu/.test(kind(out, 'resp')[0].response.message.error), out)

console.log('Inbox: lampiran, jadwal, catatan, label')
const OUT = `inbox/${GID}/out-${'a'.repeat(40)}.jpg`, PDF = OUT.replace('.jpg', '.pdf')
const s3on = { settings: S3 }
r = await route('inbox.upload', { conv: CV, mime: 'image/jpeg', size: 1000 }, s3on)
check('unggah: URL bertanda tangan ke folder grup sendiri', r.status === 200 && new RegExp(`^inbox/${GID}/out-[a-f0-9]{40}\\.jpg$`).test(r.response.key) && /X-Amz-Signature/.test(r.response.url), r)
check('unggah: jenis asing, terlalu besar, kosong, percakapan lain, bucket mati ditolak', (await route('inbox.upload', { conv: CV, mime: 'image/svg+xml', size: 9 }, s3on)).status === 400
  && (await route('inbox.upload', { conv: CV, mime: 'constructor', size: 9 }, s3on)).status === 400 && (await route('inbox.upload', { conv: CV, mime: 'image/png', size: 9e6 }, s3on)).status === 400
  && (await route('inbox.upload', { conv: CV, mime: 'image/png', size: 0 }, s3on)).status === 400 && (await route('inbox.upload', { conv: 'instagram:9:9', mime: 'image/png', size: 9 }, s3on)).status === 404
  && (await route('inbox.upload', { conv: CV, mime: 'image/png', size: 9 })).status === 503)
check('kirim: kunci lampiran grup lain / bentuk lain ditolak', (await route('inbox.send', { conv: CV, ref: 'abcdefgh1', media: { key: OUT.replace(GID, OTHER) } })).status === 400
  && (await route('inbox.send', { conv: CV, ref: 'abcdefgh1', media: { key: `inbox/${GID}/out-../../x.jpg` } })).status === 400)
r = await route('inbox.send', { conv: CV, ref: 'abcdefgh1', text: 'ikut', media: { key: PDF, name: 'menu.pdf' } })
check('kirim: lampiran PDF jadi jenis file, teks tidak digabung', r.route === 'send' && r.text === '' && r.media[0].t === 'file' && r.media[0].n === 'menu.pdf', r)
const soon = (min) => new Date(Date.now() + min * 60000).toISOString()
check('jadwal: waktu lampau ditolak, akan datang diterima', (await route('inbox.schedule', { conv: CV, ref: 'abcdefgh1', text: 'x', at: ago(1) })).status === 400
  && (await route('inbox.schedule', { conv: CV, ref: 'abcdefgh1', text: 'x', at: 'besok' })).status === 400 && (await route('inbox.schedule', { conv: CV, ref: 'abcdefgh1', text: 'x', at: soon(60) })).route === 'schedule')
check('catatan: kosong / kepanjangan ditolak, baris ber-source note', (await route('inbox.note', { conv: CV, ref: 'abcdefgh1', text: ' ' })).status === 400
  && (await route('inbox.note', { conv: CV, ref: 'abcdefgh1', text: 'x'.repeat(2001) })).status === 400 && (await route('inbox.note', { conv: CV, ref: 'abcdefgh1', text: 'ok' })).row.source === 'note')
check('label: id aneh ditolak, dobel dibuang', (await route('inbox.label', { conv: CV, labels: ['x,y'] })).status === 400 && (await route('inbox.label', { conv: CV, labels: ['a'.repeat(12), 'a'.repeat(12)] })).labels === 'a'.repeat(12))
check('pengingat: lampau & ngawur ditolak, kosong = hapus', (await route('inbox.remind', { conv: CV, at: ago(5) })).status === 400 && (await route('inbox.remind', { conv: CV, at: 'x' })).status === 400
  && (await route('inbox.remind', { conv: CV, at: '' })).remind_at === null && (await route('inbox.remind', { conv: CV, at: soon(9) })).route === 'set_remind')
check('kit: tanpa nama / jenis asing / hapus tanpa id ditolak', (await route('inbox.kit_save', { kind: 'label', name: ' ' })).status === 400 && (await route('inbox.kit_save', { kind: 'x', name: 'a' })).status === 400
  && (await route('inbox.kit_del', { kind: 'label' })).status === 400 && (await route('inbox.kit_save', { kind: 'reply', name: 'a' })).status === 400)
check('jadwal/batal/catatan/label/favorit/pengingat percakapan lain 404', (await Promise.all(['inbox.schedule', 'inbox.unschedule', 'inbox.note', 'inbox.note_del', 'inbox.label', 'inbox.star', 'inbox.remind'].map((a) => route(a, { conv: 'instagram:9:9', ref: 'abcdefgh1' })))).every((x) => x.status === 404))

const head = (size, type, status = 200) => async (o) => (o.method === 'HEAD' ? { statusCode: status, body: '', headers: { 'content-length': String(size), 'content-type': type } } : { statusCode: 204, body: '', headers: {} })
const mq = { ...q, text: '', media: [{ t: 'image', k: OUT, m: 'image/jpeg', n: 'a.jpg' }] }
const preM = async (http) => (await run('inbox_presend.js', { 'Baca Settings': S(S3), 'Cek Permintaan': mq, 'Baca Percakapan Kirim': [crow()], 'Cari Kiriman': [{}] }, http))[0]
r = await preM(head(5000, 'image/jpeg')); check('lampiran ada di bucket: siap dikirim', r.route === 'send' && r.type === 'image' && r.has_media === true, r)
check('lampiran belum terunggah / jenis beda / kebesaran ditolak', (await preM(head(0, '', 404))).status === 400 && (await preM(head(5000, 'text/html'))).status === 400 && (await preM(head(9e6, 'image/jpeg'))).status === 400)
const sch = async (o = {}) => (await run('inbox_schedule.js', { 'Baca Settings': S(S3), 'Cek Permintaan': { ...q, at: soon(o.min ?? 60), ...o.q }, 'Baca Percakapan Jadwalkan': [o.conv || crow()], 'Baca Antrean': o.rows || [{}] }, o.http))[0]
r = await sch(); check('jadwal disimpan pending', r.route === 'save' && r.status === 'pending' && r.response.scheduled.ref === q.ref, r)
check('jadwal di luar 24 jam ditolak', (await sch({ min: 1439 })).status === 409)
r = await sch({ rows: [{ id: 1, ref: q.ref, text: 'Halo', send_at: soon(5), status: 'pending' }] }); check('jadwal dobel tidak disimpan ulang', r.route === 'direct' && r.response.ok, r)
check('antrean dibatasi 200', (await sch({ rows: Array.from({ length: 200 }, (_, i) => ({ id: i + 1, ref: 'r' + i, status: 'pending' })) })).status === 429)

const job = (extra = {}) => ({ id: 1, ref: 'jobjob001', owner_id: GID, conv_id: CV, channel: 'instagram', account_id: IG, contact_id: UID, text: 'Halo lagi', media: '', send_at: ago(1), status: 'sending', ...extra })
const worker = (jobs, http, o = {}) => run('inbox_worker.js', { 'Baca Settings Jadwal': S({ ...S3, ...o.settings }), 'Klaim Terjadwal': jobs, 'Baca Akun Jadwal': o.accounts || [igAcc], 'Baca Halaman Jadwal': [], 'Baca Billing Jadwal': o.billing || pro,
  'Pilih Percakapan Jadwal': o.convs || [crow()] }, http)
g = graph(); out = await worker([job()], g.http)
check('terjadwal terkirim: status, pesan, percakapan, log; bot tidak dijeda', kind(out, 'job')[0].status === 'sent' && kind(out, 'msg')[0].status === 'ok' && kind(out, 'conv').length === 1 && kind(out, 'log').length === 1 && !kind(out, 'pause').length, out)
g = graph(); out = await worker([job({ id: 2, ref: 'jobjob002', text: 'B', send_at: ago(1) }), job({ text: 'A', send_at: ago(2) })], g.http)
check('dua jadwal satu percakapan: urut jam kirim', g.sent().map((x) => x.body.message.text).join() === 'A,B', g.sent())
g = graph(); out = await worker([job({ text: '', media: JSON.stringify(mq.media) })], g.http)
check('terjadwal lampiran: URL bertanda tangan', g.sent()[0].body.message.attachment.type === 'image' && /X-Amz-Signature/.test(g.sent()[0].body.message.attachment.payload.url), g.sent())
g = graph(); out = await worker([job()], g.http, { convs: [crow({ last_in_at: ago(1445) })] })
check('terjadwal lewat 24 jam: gagal dan dicatat', !g.sent().length && kind(out, 'job')[0].status === 'failed' && kind(out, 'msg')[0].status === 'error', out)
g = graph(); out = await worker([job()], g.http, { accounts: [] })
check('akun dilepas: gagal tanpa menulis ke percakapan', !g.sent().length && kind(out, 'job')[0].status === 'failed' && !kind(out, 'msg').length, out)
g = graph(); out = await worker([job()], g.http, { settings: { inbox_mode: 'off' } }); check('Inbox dimatikan: jadwal tidak dikirim', !g.sent().length && kind(out, 'job')[0].status === 'failed', out)
g = graph(); out = await worker([job()], g.http, { billing: [{ ...pro[0], suspended: true }] }); check('akun dinonaktifkan: jadwal tidak dikirim', !g.sent().length, out)
out = await run('inbox_stuck.js', {}, undefined, [job()]); check('jadwal macet: tidak dikirim ulang, admin diberi tahu', out[0].status === 'error' && /tidak pasti/.test(out[0].error) && out[0].source === 'admin', out)

const kitRow = { id: 1, uid: 'b'.repeat(12), owner_id: GID, kind: 'label', name: 'VIP', color: 'red' }
const kit = async (op, item, rows = [kitRow]) => (await run('inbox_kit.js', { 'Cek Permintaan': { gid: GID, op, item }, 'Baca Kit': rows }))[0]
check('kit: daftar, baru, ubah, hapus', (await kit('list')).response.items[0].name === 'VIP' && /^[a-f0-9]{12}$/.test((await kit('save', { kind: 'label', uid: '', name: 'Baru', color: '', body: '' })).uid)
  && (await kit('save', { kind: 'label', uid: kitRow.uid, name: 'vip', color: '', body: '' })).route === 'save' && (await kit('del', { kind: 'label', uid: kitRow.uid })).route === 'del')
check('kit: nama dobel, tidak ditemukan, penuh ditolak', (await kit('save', { kind: 'label', uid: '', name: 'vip' })).status === 409 && (await kit('del', { kind: 'label', uid: 'c'.repeat(12) })).status === 404
  && (await kit('save', { kind: 'label', uid: '', name: 'x' }, Array.from({ length: 30 }, (_, i) => ({ ...kitRow, id: i + 1, uid: String(i).padStart(12, '0'), name: 'L' + i })))).status === 409)
const th = (await run('inbox_thread.js', { 'Baca Settings': S(), 'Cek Permintaan': { ...q, older: false }, 'Baca Percakapan Satu': [crow({ labels: 'x,y', starred: true, remind_at: ago(1), read_at: ago(0) })], 'Baca Kontak': [{}], 'Baca Pesan': [{}], 'Baca Pesanan Kontak': [{}],
  'Baca Terjadwal': [job({ status: 'pending', send_at: soon(9) }), job({ id: 3, ref: 'jobjob003', status: 'pending', send_at: soon(5) })] }))[0]
check('isi percakapan: jadwal urut, label, favorit, pengingat', th.response.scheduled.map((x) => x.ref).join() === 'jobjob003,jobjob001' && th.response.conversation.labels.length === 2 && th.response.conversation.starred && th.response.conversation.remind_at, th)
r = await sync([crow({ read_at: ago(0), remind_at: ago(1) })]); check('pengingat jatuh tempo ikut dihitung', r.response.unread === 1, r)

console.log('Superadmin: setelan Inbox')
const saNodes = (values) => ({ 'Baca Users SA': [{ id: 1, uid: GID, group_id: GID, email: 'uji@toko.id' }], 'Baca Beta SA': [], 'Baca Billing': [], 'Baca Settings': S({ inbox_mode: 'off' }),
  'Cari Sesi Admin': { token_hash: 'h', expires_at: new Date(Date.now() + 9e6).toISOString() }, 'Webhook SA': { headers: { 'x-wany-sa': '1', origin: 'https://wanychat.test' }, body: { action: 'sa.settings.save', payload: { values } } } })
try {
  out = await run('sa_auth.js', saNodes({ inbox_mode: 'test', inbox_test: 'UJI@toko.id' }))
  check('email penguji diubah menjadi grup', out.some((x) => x.key === 'inbox_groups' && x.value === GID) && out.some((x) => x.key === 'inbox_mode' && x.value === 'test'), out)
  out = await run('sa_auth.js', saNodes({ inbox_test: 'tidakada@toko.id' }))
  check('email tanpa akun ditolak', !out.some((x) => x.route === 'settings_save') && /tidakada/.test(JSON.stringify(out)), out)
} catch (err) { check('sa_auth berjalan', false, err.message) }

console.log(`\n${pass} lolos, ${failN} gagal`)
process.exit(failN ? 1 : 0)
