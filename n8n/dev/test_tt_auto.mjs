#!/usr/bin/env node
// Uji unit automasi komentar TikTok: menjalankan code/tt_auto.js (+ tt_ai_send.js) dengan TikTok API tiruan
// dan static data yang bertahan antar putaran (tanpa n8n, tanpa akun TikTok asli).   node dev/test_tt_auto.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const require = createRequire(import.meta.url)
const src = (f) => fs.readFileSync(path.join(CODE, f), 'utf8').replace(/^\/\/#include (\S+)$/gm, (_, g) => fs.readFileSync(path.join(CODE, g), 'utf8'))
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor

// ---- TikTok tiruan: video + komentar per akun, mencatat semua panggilan
function fakeTikTok() {
  const api = { videos: [], comments: {}, calls: [], replies: [], hidden: [], failVideos: false, refreshOk: true, gone: [], throws: [], netDown: '' }
  api.http = async (o) => {
    const p = o.url.replace(/^.*\/open_api\/v1\.3/, '')
    api.calls.push(p)
    if (api.netDown) throw new Error(api.netDown)
    if (api.throws.length) { const m = api.throws.shift(); if (m) throw new Error(m) }
    const ok = (data) => ({ statusCode: 200, body: { code: 0, message: 'OK', data } })
    if (p.startsWith('/tt_user/oauth2/refresh_token')) return api.refreshOk ? ok({ access_token: 'baru', expires_in: 86400, refresh_token: 'r2', refresh_token_expires_in: 31536000 }) : { statusCode: 200, body: { code: 40001, message: 'invalid refresh' } }
    if (p.startsWith('/business/video/list')) return api.failVideos ? { statusCode: 200, body: { code: 40105, message: 'access token expired' } } : ok({ videos: api.videos, has_more: false })
    if (p.startsWith('/business/comment/list')) {
      if (api.gone.includes(o.qs.video_id)) return { statusCode: 200, body: { code: 40002, message: '`video_id` is invalid, please validate your param.' } }
      const list = (api.comments[o.qs.video_id] || []).slice().sort((a, b) => b.create_time - a.create_time)
      const start = Number(o.qs.cursor || 0)
      return ok({ comments: list.slice(start, start + 30), cursor: start + 30, has_more: start + 30 < list.length })
    }
    if (p.startsWith('/business/comment/reply/list')) return ok({ comments: api.replyList || [], has_more: false })
    if (p.startsWith('/business/comment/reply/create')) { api.replies.push(o.body); return ok({ comment_id: 'r' + api.replies.length }) }
    if (p.startsWith('/business/comment/hide')) { api.hidden.push(o.body); return ok({}) }
    return { statusCode: 404, body: { code: 404, message: 'unknown ' + p } }
  }
  return api
}

async function run(file, nodes, http, sd, input) {
  const $ = (name) => {
    if (!(name in nodes)) throw new Error('node tidak ada di fixture: ' + name)
    const items = (Array.isArray(nodes[name]) ? nodes[name] : [nodes[name]]).map((json) => ({ json }))
    return { first: () => items[0] || { json: {} }, all: () => items, itemMatching: (i) => items[i] }
  }
  const inp = (input || []).map((json) => ({ json }))
  const fn = new AsyncFunction('$', '$input', '$getWorkflowStaticData', 'require', src(file))
  return (await fn.call({ helpers: { httpRequest: http } }, $, { all: () => inp, first: () => inp[0] }, () => sd, require)).map((i) => i.json)
}

const NOW_S = () => Math.floor(Date.now() / 1000)
const future = new Date(Date.now() + 30 * 86400000).toISOString()
const tokenOk = new Date(Date.now() + 20 * 3600000).toISOString()
const GID = 'u_' + 'a'.repeat(24)
const OID = '-000tiktokopenid1'
const settings = [{ key: 'tiktok_app_id', value: '1' }, { key: 'tiktok_secret', value: 's' }]
const ttAcc = (extra = {}) => ({ id: 1, open_id: OID, owner_id: GID, access_token: 'tok', refresh_token: 'r', token_expires_at: tokenOk, username: 'toko', connected_at: '2026-11-01T00:00:00Z', ...extra })
const rule = (id, extra = {}) => ({ id, account_id: OID, channel: 'tiktok', active: true, name: 'R' + id, post_ids: '*', keywords: 'harga', match_mode: 'contains', comment_replies: 'Cek DM ya {username}', ai_fallback: false, ai_context: '', hide_comment: false, ...extra })
const comment = (id, vid, text, ago = 0, extra = {}) => ({ comment_id: id, video_id: vid, text, username: 'pembeli' + id, user_id: 'u' + id, create_time: NOW_S() - ago, owner: false, status: 'PUBLIC', ...extra })
const kreator = [{ id: 1, account_id: GID, plan: 'kreator', period_end: future }]

function fixture({ rules = [rule(1)], accounts = [ttAcc()], ig = [], billing = [], usage = [], credits = [], logs = [], extraSettings = [], products = [], methods = [] } = {}) {
  return {
    'Baca Settings': settings.concat(extraSettings), 'Baca Rules TikTok': rules, 'Baca Akun TikTok': accounts, 'Baca Akun IG': ig,
    'Baca Billing': billing, 'Baca Usage': usage, 'Baca Kredit': credits, 'Baca Log TikTok': logs, 'Baca Halaman FB': [], 'Baca Produk': products, 'Baca Metode Bayar': methods,
  }
}

// Jawaban DeepSeek seperti dari node HTTP Request
const llm = (content, finish_reason = 'stop') => ({ choices: [{ index: 0, finish_reason, message: { role: 'assistant', content } }] })
let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 500))) }
const kinds = (out, k) => out.filter((x) => x.kind === k)
const logs = (out, t) => out.filter((x) => x.kind === 'log' && x.type === t)
// Lewati jeda polling antar putaran (interval paket) tanpa menunggu
const age = (sd, ms = 3600000) => { for (const s of Object.values(sd.tt || {})) s.last -= ms }

console.log('Polling & baseline')
let api = fakeTikTok(); let sd = {}
api.videos = [{ item_id: '7001', comments: 2 }, { item_id: '7002', comments: 0 }]
api.comments['7001'] = [comment('c1', '7001', 'harga berapa kak', 3600), comment('c2', '7001', 'mantap', 7200)]
let out = await run('tt_auto.js', fixture(), api.http, sd)
check('putaran pertama: komentar lama tidak dibalas', api.replies.length === 0 && logs(out, 'tt_comment_in').length === 0, { out, replies: api.replies })
check('putaran pertama: state baseline tersimpan', sd.tt && sd.tt[OID] && sd.tt[OID].since > 0 && sd.tt[OID].videos['7001'] === 2, sd)

api.calls = []
out = await run('tt_auto.js', fixture(), api.http, sd)
check('Gratis: putaran berikut < 30 menit dilewati (tanpa panggilan API)', api.calls.length === 0, api.calls)

age(sd); api.calls = []
out = await run('tt_auto.js', fixture(), api.http, sd)
check('jumlah komentar tidak berubah -> komentar tidak dibaca', !api.calls.some((c) => c.startsWith('/business/comment/list')), api.calls)

console.log('Balas keyword')
api.comments['7001'].push(comment('c3', '7001', 'Kak HARGA paket ini?', -5))
api.videos[0].comments = 3
age(sd); api.calls = []
out = await run('tt_auto.js', fixture(), api.http, sd)
check('komentar baru cocok keyword -> dibalas', api.replies.length === 1 && api.replies[0].comment_id === 'c3' && api.replies[0].text === 'Cek DM ya @pembelic3', api.replies)
check('log tt_comment_in + tt_reply tercatat', logs(out, 'tt_comment_in').length === 1 && logs(out, 'tt_reply')[0].status === 'ok' && logs(out, 'tt_reply')[0].rule_id === '1' && logs(out, 'tt_reply')[0].media_id === '7001', out)
check('usage komentar TikTok dicatat per open_id', kinds(out, 'usage')[0]?.account_id === OID && kinds(out, 'usage')[0]?.comments === 1, kinds(out, 'usage'))
check('item log tidak membawa objek rule', !out.some((x) => 'rule' in x), out[0])

api.videos[0].comments = 4 // jumlah berubah (balasan kita sendiri) -> dibaca ulang, tapi tidak dobel
api.comments['7001'].push(comment('r1', '7001', 'Cek DM ya @pembelic3', -6, { owner: true }))
age(sd)
out = await run('tt_auto.js', fixture(), api.http, sd)
check('tidak membalas dua kali & mengabaikan komentar akun sendiri', api.replies.length === 1 && logs(out, 'tt_comment_in').length === 0, { replies: api.replies, out })

// static data hilang (mis. eksekusi gagal) -> log jadi pengaman
const sd2 = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
const api2 = fakeTikTok(); api2.videos = api.videos; api2.comments = api.comments
out = await run('tt_auto.js', fixture({ logs: [{ account_id: OID, type: 'tt_reply', ref_id: 'c3' }] }), api2.http, sd2)
check('state hilang: komentar yang sudah dibalas menurut log tidak dibalas lagi', api2.replies.length === 0, api2.replies)

console.log('Sembunyikan spam & urutan rule')
api = fakeTikTok(); sd = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
api.videos = [{ item_id: '7001', comments: 3 }]
api.comments['7001'] = [comment('s1', '7001', 'main slot gacor di sini'), comment('s2', '7001', 'halo kak'), comment('s3', '7001', 'balasan', 0, { parent_comment_id: 's2' })]
const rules = [rule(1, { match_mode: 'any', comment_replies: 'Makasih {username}!' }), rule(2, { keywords: 'slot, judi', hide_comment: true, comment_replies: '' })]
out = await run('tt_auto.js', fixture({ rules }), api.http, sd)
check('rule sembunyikan didahulukan dari rule "semua"', api.hidden.length === 1 && api.hidden[0].comment_id === 's1' && api.hidden[0].action === 'HIDE', api.hidden)
check('spam tidak dibalas, komentar biasa dibalas', api.replies.length === 1 && api.replies[0].comment_id === 's2', api.replies)
check('balasan (anak komentar) dilewati', !api.replies.some((r) => r.comment_id === 's3') && !logs(out, 'tt_comment_in').some((l) => l.ref_id === 's3'), out)
check('log tt_hide tercatat', logs(out, 'tt_hide').length === 1 && logs(out, 'tt_hide')[0].rule_id === '2', logs(out, 'tt_hide'))

console.log('Video tertentu')
api = fakeTikTok(); sd = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
api.videos = [{ item_id: '7001', comments: 1 }, { item_id: '7002', comments: 1 }]
api.comments['7001'] = [comment('v1', '7001', 'harga?')]; api.comments['7002'] = [comment('v2', '7002', 'harga?')]
out = await run('tt_auto.js', fixture({ rules: [rule(1, { post_ids: '7002' })] }), api.http, sd)
check('rule video tertentu hanya membalas video itu', api.replies.length === 1 && api.replies[0].video_id === '7002', api.replies)
check('video lain tidak dibaca komentarnya', !api.calls.some((c) => c.startsWith('/business/comment/list')) || api.calls.filter((c) => c.startsWith('/business/comment/list')).length === 1, api.calls)

console.log('Balasan AI & kuota')
const aiRule = rule(1, { keywords: 'harga', comment_replies: 'Cek DM', ai_fallback: true, ai_context: 'Kaos 50rb' })
api = fakeTikTok(); sd = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
api.videos = [{ item_id: '7001', comments: 2 }]
api.comments['7001'] = [comment('a1', '7001', 'ada ukuran XL?'), comment('a2', '7001', 'harga?')]
out = await run('tt_auto.js', fixture({ rules: [aiRule] }), api.http, sd)
check('Gratis tanpa kredit: AI tidak dipanggil & tanpa log kuota', kinds(out, 'ai').length === 0 && logs(out, 'quota').length === 0 && api.replies.length === 1, out)

api = fakeTikTok(); sd = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
api.videos = [{ item_id: '7001', comments: 1 }]
api.comments['7001'] = [comment('a1', '7001', 'ada ukuran XL?')]
out = await run('tt_auto.js', fixture({ rules: [aiRule], billing: kreator }), api.http, sd)
const ai = kinds(out, 'ai')[0]
check('Kreator: komentar tidak cocok -> antre balasan AI', ai && ai.comment_id === 'a1' && ai.video_id === '7001' && ai.account_id === OID && ai.ai_context === 'Kaos 50rb', out)
check('Kreator: pemakaian AI dicatat', kinds(out, 'usage')[0]?.ai === 1, kinds(out, 'usage'))

// Katalog grup masuk ke konteks AI (stok & harga), katalog grup lain tidak
api = fakeTikTok(); sd = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
api.videos = [{ item_id: '7001', comments: 1 }]
api.comments['7001'] = [comment('k1', '7001', 'kaos hitam ready?')]
out = await run('tt_auto.js', fixture({ rules: [aiRule], billing: kreator,
  products: [{ id: 1, owner_id: GID, name: 'Kaos Hitam', price: 65000, stock: 4, unit: 'pcs', active: true }, { id: 2, owner_id: 'lain', name: 'Kaos Rahasia', price: 1, stock: 1, active: true }],
  methods: [{ id: 1, owner_id: GID, kind: 'bank', label: 'BCA', account_no: '123456', account_name: 'Toko', active: true }] }), api.http, sd)
const aiCat = kinds(out, 'ai')[0]
check('AI TikTok: konteks memuat stok & harga katalog grup + konteks rule', aiCat && /Kaos Hitam.*Rp65\.000.*stok 4 pcs/.test(aiCat.ai_context) && aiCat.ai_context.startsWith('Kaos 50rb'), aiCat)
check('AI TikTok: katalog grup lain tidak bocor, rekening hanya bila ditanya', aiCat && !/Rahasia/.test(aiCat.ai_context) && !/BCA/.test(aiCat.ai_context), aiCat)

api = fakeTikTok(); sd = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
api.videos = [{ item_id: '7001', comments: 1 }]
api.comments['7001'] = [comment('a1', '7001', 'ada ukuran XL?')]
// kuota AI Kreator (50) sudah habis dipakai akun Instagram grup yang sama
const igUsage = [{ id: 1, account_id: '17000000000000001', month: new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7), ai: 50, dm: 0 }]
const igAcc = [{ id: 1, ig_user_id: '17000000000000001', owner_id: GID, access_token: 't', connected_at: '2026-10-01T00:00:00Z' }]
const bisnis = [{ id: 1, account_id: GID, plan: 'bisnis', period_end: future }]
out = await run('tt_auto.js', fixture({ rules: [aiRule], billing: [{ ...kreator[0], plan: 'pro' }], ig: igAcc, usage: [{ ...igUsage[0], ai: 1000 }] }), api.http, sd)
check('kuota AI dibagi dengan Instagram: habis -> log kuota, tanpa AI', kinds(out, 'ai').length === 0 && logs(out, 'quota').length === 1, out)

api = fakeTikTok(); sd = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
api.videos = [{ item_id: '7001', comments: 1 }]
api.comments['7001'] = [comment('a1', '7001', 'ada ukuran XL?')]
out = await run('tt_auto.js', fixture({ rules: [aiRule], billing: bisnis, ig: igAcc, usage: [{ ...igUsage[0], ai: 5000 }], credits: [{ id: 1, account_id: GID, granted: 5, used: 1 }] }), api.http, sd)
check('kuota habis tapi ada kredit top-up -> AI jalan, kredit terpakai', kinds(out, 'ai').length === 1 && kinds(out, 'credits')[0]?.used === 2 && kinds(out, 'credits')[0]?.account_id === GID, out)

api = fakeTikTok(); sd = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
api.videos = [{ item_id: '7001', comments: 12 }]
api.comments['7001'] = Array.from({ length: 12 }, (_, i) => comment('m' + i, '7001', 'pertanyaan ' + i, 100 - i))
out = await run('tt_auto.js', fixture({ rules: [aiRule], billing: bisnis }), api.http, sd)
// MAX_AI di tt_auto.js = 3 balasan AI per putaran
check('maks 3 balasan AI per putaran', kinds(out, 'ai').length === 3 && sd.tt[OID].videos['7001'] === undefined, { n: kinds(out, 'ai').length, st: sd.tt[OID].videos })
const aiDone = kinds(out, 'ai').map((x) => x.comment_id)
for (let round = 0; round < 3; round++) {
  age(sd)
  out = await run('tt_auto.js', fixture({ rules: [aiRule], billing: bisnis }), api.http, sd)
  aiDone.push(...kinds(out, 'ai').map((x) => x.comment_id))
}
check('sisa komentar AI diproses putaran berikut tanpa dobel', aiDone.length === 12 && new Set(aiDone).size === 12 && sd.tt[OID].videos['7001'] === 12, aiDone)

console.log('Prioritas video tertentu')
api = fakeTikTok(); sd = { tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } }
api.videos = [{ item_id: '7001', comments: 2 }, { item_id: '7002', comments: 1 }]
api.comments['7001'] = [comment('v1', '7001', 'harga berapa kak?'), comment('v2', '7001', 'ukuran XL ada?', 90)]
api.comments['7002'] = [comment('v3', '7002', 'harga berapa kak?')]
const umum = { ...rule(1), name: 'Semua video', comment_replies: 'UMUM', match_mode: 'any' }
const khusus = { ...rule(2), name: 'Video 7001', post_ids: '7001', keywords: 'harga', comment_replies: 'KHUSUS', ai_fallback: true, ai_context: 'Kaos' }
out = await run('tt_auto.js', fixture({ rules: [umum, khusus], billing: bisnis }), api.http, sd)
const replyOf = (cid) => api.replies.find((x) => x.comment_id === cid)?.text
check('video 7001: keyword automasi video itu menang atas "semua video"', replyOf('v1') === 'KHUSUS', api.replies)
check('video 7001: komentar lain dijawab AI automasi video itu', !replyOf('v2') && kinds(out, 'ai').some((x) => x.comment_id === 'v2' && x.rule_id === '2'), out)
check('video lain tetap memakai automasi "semua video"', replyOf('v3') === 'UMUM', api.replies)

console.log('Kirim balasan AI')
const aiItems = [{ kind: 'ai', account_id: OID, comment_id: 'a1', video_id: '7001', ig_user_id: 'ua1', username: 'b', rule_id: '1', rule_name: 'R' }]
const tokenItem = { kind: 'token', tt: { open_id: OID, access_token: 'segar' } }
api = fakeTikTok()
let tokenSeen = ''
const http2 = async (o) => { tokenSeen = o.headers['Access-Token']; return api.http(o) }
let sent = await run('tt_ai_send.js', { 'Baca Settings': settings, 'Baca Akun TikTok': [ttAcc()], 'Proses TikTok': [tokenItem], 'Rute TikTok': aiItems }, http2, {},
  [llm('"Ada kak, ukuran XL ready! Cek keranjang kuning ya ' + 'x'.repeat(200) + '"')])
check('balasan AI dipotong <= 150 karakter & memakai token hasil refresh', api.replies[0].text.length <= 150 && tokenSeen === 'segar' && sent[0].type === 'tt_ai_reply' && sent[0].status === 'ok', { sent, r: api.replies })
sent = await run('tt_ai_send.js', { 'Baca Settings': settings, 'Baca Akun TikTok': [ttAcc()], 'Proses TikTok': [], 'Rute TikTok': aiItems }, api.http, {}, [llm('SKIP')])
check('AI menjawab SKIP -> tidak dibalas', sent[0].status === 'skipped' && api.replies.length === 1, sent)

console.log('Akun & token')
api = fakeTikTok(); sd = {}
out = await run('tt_auto.js', fixture({ rules: [] }), api.http, sd)
check('tanpa rule aktif -> tidak memanggil TikTok', api.calls.length === 0 && out.length === 0, api.calls)
out = await run('tt_auto.js', fixture({ rules: [rule(1, { active: false })] }), api.http, sd)
check('rule nonaktif -> tidak memanggil TikTok', api.calls.length === 0, api.calls)
out = await run('tt_auto.js', fixture({ billing: [{ id: 1, account_id: GID, plan: 'free', suspended: true }] }), api.http, sd)
check('akun dinonaktifkan superadmin -> dilewati', api.calls.length === 0, api.calls)
out = await run('tt_auto.js', fixture({ ig: igAcc }), api.http, sd)
check('paket Gratis: IG + TikTok masing-masing 1 -> TikTok tetap aktif', api.calls.length > 0, api.calls)
api = fakeTikTok(); sd = {}
out = await run('tt_auto.js', fixture({ accounts: [ttAcc(), ttAcc({ open_id: 'tt-kedua', connected_at: '2030-01-01T00:00:00Z' })] }), api.http, sd)
check('paket Gratis: TikTok kedua tidak aktif', !api.calls.some((c) => c.includes('tt-kedua')) && api.calls.length > 0, api.calls)
api = fakeTikTok(); sd = {}
out = await run('tt_auto.js', fixture({ accounts: [ttAcc({ owner_id: 'unlinked', access_token: '' })] }), api.http, sd)
check('akun TikTok dilepas -> dilewati', api.calls.length === 0, api.calls)

api = fakeTikTok(); sd = {}
api.videos = [{ item_id: '7001', comments: 0 }]
out = await run('tt_auto.js', fixture({ accounts: [ttAcc({ token_expires_at: new Date(Date.now() + 60000).toISOString() })] }), api.http, sd)
check('token hampir habis -> diperpanjang & disimpan', kinds(out, 'token')[0]?.tt.access_token === 'baru' && api.calls[1].startsWith('/business/video/list'), out)
api = fakeTikTok(); api.refreshOk = false; sd = {}
out = await run('tt_auto.js', fixture({ accounts: [ttAcc({ token_expires_at: new Date(Date.now() - 60000).toISOString() })] }), api.http, sd)
check('refresh gagal -> error dicatat, video tidak dibaca', /Refresh gagal/.test(kinds(out, 'token')[0]?.tt.token_refresh_error) && logs(out, 'tt_error').length === 1 && api.calls.length === 1, out)
age(sd)
out = await run('tt_auto.js', fixture({ accounts: [ttAcc({ token_expires_at: new Date(Date.now() - 60000).toISOString() })] }), api.http, sd)
check('error yang sama tidak dicatat ulang dalam 1 jam', logs(out, 'tt_error').length === 0, out)

api = fakeTikTok(); api.failVideos = true; sd = {}
out = await run('tt_auto.js', fixture(), api.http, sd)
check('gagal membaca video -> log error', logs(out, 'tt_error').length === 1 && /expired/.test(logs(out, 'tt_error')[0].error), out)

console.log('Video tidak tersedia & gangguan jaringan')
api = fakeTikTok(); sd = {}
const two = fixture({ rules: [rule(1, { post_ids: '9001', name: 'Hilang' }), rule(2, { post_ids: '7001' })] })
api.gone = ['9001']; api.videos = [{ item_id: '7001', comments: 1 }]; api.comments['7001'] = [comment('g1', '7001', 'harga?', 5)]
sd.tt = { [OID]: { since: NOW_S() - 60, last: 0, videos: {}, seen: [] } }
let all = []
for (let i = 0; i < 9; i++) { all.push(...await run('tt_auto.js', two, api.http, sd)); age(sd, 120000) }
check('video dihapus tidak menghentikan video lain di akun itu', api.replies.length === 1 && api.replies[0].comment_id === 'g1', all)
check('video dihapus: tidak ada tt_error, satu catatan "dilewati" dengan nama automasinya', logs(all, 'tt_error').length === 0 && logs(all, 'tt_video_gone').length === 1 && logs(all, 'tt_video_gone')[0].status === 'skipped' && logs(all, 'tt_video_gone')[0].rule_name === 'Hilang' && logs(all, 'tt_video_gone')[0].media_id === '9001', all)
const goneReads = () => api.calls.filter((c) => c.startsWith('/business/comment/list')).length
let before = goneReads()
check('video dihapus: setelah 6 kali gagal tidak dibaca tiap putaran', before === 6 + 1, before)
sd.tt[OID].gone['9001'].at -= 7 * 3600000; api.gone = []; api.comments['9001'] = [comment('g2', '9001', 'harga dong', 1)]
out = await run('tt_auto.js', two, api.http, sd)
check('video tersedia lagi -> automasinya jalan lagi', api.replies.length === 2 && !sd.tt[OID].gone['9001'], out)

const DNS = 'getaddrinfo EAI_AGAIN business-api.tiktok.com'
api = fakeTikTok(); sd = {}; api.videos = [{ item_id: '7001', comments: 0 }]; api.throws = [DNS]
out = await run('tt_auto.js', fixture(), api.http, sd)
check('DNS gagal sesaat -> diulang di putaran yang sama, tanpa log', logs(out, 'tt_error').length === 0 && api.calls.filter((c) => c.startsWith('/business/video/list')).length === 2, [out, api.calls])
api = fakeTikTok(); sd = {}; api.netDown = 'timeout of 20000ms exceeded'; all = []
for (let i = 0; i < 4; i++) { all.push(...await run('tt_auto.js', fixture(), api.http, sd)); age(sd, 120000) }
check('timeout 4 putaran -> belum dicatat, tidak diulang di putaran yang sama', logs(all, 'tt_error').length === 0 && api.calls.length === 4, [all, api.calls])
for (let i = 0; i < 7; i++) { all.push(...await run('tt_auto.js', fixture(), api.http, sd)); age(sd, 120000) }
check('timeout terus berlanjut -> dicatat sekali', logs(all, 'tt_error').length === 1 && /berturut-turut/.test(logs(all, 'tt_error')[0].error), all)
api.netDown = ''
out = await run('tt_auto.js', fixture(), api.http, sd)
check('pulih -> hitungan gagal kembali nol', sd.tt[OID].fails === 0 && sd.tt[OID].errMsg === '', sd)
api = fakeTikTok(); sd = {}; api.throws = ['timeout of 20000ms exceeded']; api.videos = [{ item_id: '7001', comments: 0 }]
out = await run('tt_auto.js', fixture({ accounts: [ttAcc({ token_expires_at: new Date(Date.now() + 60000).toISOString() })] }), api.http, sd)
check('refresh terganggu sesaat, token masih berlaku -> tetap jalan, akun tidak ditandai rusak', kinds(out, 'token').length === 0 && api.calls[1].startsWith('/business/video/list') && logs(out, 'tt_error').length === 0, [out, api.calls])
api = fakeTikTok(); sd = {}; api.videos = [{ item_id: '7001', comments: 1 }]; api.comments['7001'] = [comment('p1', '7001', 'harga', 5)]
sd.tt = { [OID]: { since: NOW_S() - 60, last: 0, videos: {}, seen: [] } }; api.throws = [null, null, 'read ECONNRESET']
out = await run('tt_auto.js', fixture(), api.http, sd)
check('koneksi putus saat membalas -> tidak langsung dikirim ulang (cegah dobel)', api.calls.filter((c) => c.startsWith('/business/comment/reply')).length === 1, api.calls)

console.log('Balasan tidak seperti spam')
api = fakeTikTok(); api.videos = [{ item_id: '7001', comments: 2 }]
const orang = { username: 'sonsonn', user_id: 'u9' }
const fresh = () => ({ tt: { [OID]: { since: NOW_S() - 600, last: 0, videos: {}, seen: [] } } })
const varian = [rule(1, { keywords: 'prikitiw, mau, harga', comment_replies: 'A {username} cek bio\nA {username} cek bio\nB {username} link di bio\nC {username} siap' })]
sd = fresh(); api.comments['7001'] = [comment('k1', '7001', 'PRIKITIWW', 20, orang), comment('k2', '7001', 'Prikitiww', 10, orang)]
out = await run('tt_auto.js', fixture({ rules: varian }), api.http, sd)
check('komentar sama dari orang sama (beda huruf besar) -> satu balasan, satu dilewati', api.replies.length === 1 && api.replies[0].comment_id === 'k1' && logs(out, 'tt_reply').map((l) => l.status).join() === 'ok,skipped', out)
api.comments['7001'].push(comment('k3', '7001', 'prikitiw', 0, { username: 'lain', user_id: 'u8' })); api.videos[0].comments = 4; age(sd)
await run('tt_auto.js', fixture({ rules: varian }), api.http, sd)
check('komentar sama dari orang lain tetap dibalas, teks tidak diulang', api.replies.length === 2 && api.replies[1].text[0] !== api.replies[0].text[0], api.replies)
sd = fresh(); sd.tt[OID].people = { '7001:u9': { at: Date.now() - 60000, gist: 'halo', bio: true } }; api.replies = []
await run('tt_auto.js', fixture({ rules: varian }), api.http, sd)
check('orang yang sudah diarahkan ke bio dapat variasi tanpa bio', api.replies[0].text === 'C @sonsonn siap', api.replies)
sd.tt[OID].people['7001:u9'].at -= 11 * 60000; api.replies = []; api.videos[0].comments = 6; age(sd)
api.comments['7001'].push(comment('k4', '7001', 'prikitiw', 0, orang)); await run('tt_auto.js', fixture({ rules: varian }), api.http, sd)
check('setelah 10 menit komentar yang sama dibalas lagi', api.replies.some((r) => r.comment_id === 'k4'), api.replies)
const ids = sd.tt[OID].checks.map((k) => k.rid)
for (const k of sd.tt[OID].checks) k.at -= 6 * 60000
api.replyList = ids.slice(1).map((id) => ({ comment_id: id, status: 'PUBLIC' })); age(sd)
out = await run('tt_auto.js', fixture({ rules: varian }), api.http, sd)
check('balasan yang hilang di TikTok dicatat sekali, yang publik tidak', ids.length > 0 && logs(out, 'tt_reply_hidden').length === ids.filter((id) => !api.replyList.some((x) => x.comment_id === id)).length && sd.tt[OID].checks.length === 0, [ids, out])

const schedNodes = { 'Baca Settings TikTok Token': settings }
api = fakeTikTok(); api.netDown = 'timeout of 20000ms exceeded'
out = await run('sched_tt_refresh.js', schedNodes, api.http, {}, [ttAcc()])
check('refresh harian: gangguan jaringan -> akun tidak ditandai rusak', out.length === 0, out)
api = fakeTikTok(); api.refreshOk = false
out = await run('sched_tt_refresh.js', schedNodes, api.http, {}, [ttAcc()])
check('refresh harian: token ditolak TikTok -> tetap ditandai', /Refresh gagal/.test(out[0]?.token_refresh_error), out)

sd = { tt: { [OID]: { since: 1, last: 0, videos: {}, seen: [] }, '-000lain': { since: 1 } } }
out = await run('tt_auto.js', fixture({ rules: [] }), fakeTikTok().http, sd)
check('state akun tanpa rule / sudah dilepas dibuang', Object.keys(sd.tt).length === 0, sd)

console.log(`\n${pass} lolos, ${failN} gagal`)
process.exit(failN ? 1 : 0)
