#!/usr/bin/env node
// Uji unit integrasi Facebook Page: menjalankan code/engine_process.js, engine_ai_send.js, fb_callback.js,
// sched_followup.js, dan sched_fb_check.js dengan Graph API tiruan (tanpa n8n, tanpa akun Facebook asli).
//   node dev/test_fb.mjs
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
  nodes = Object.assign({ 'Baca Pesanan Terbuka': [], 'Baca Pesanan Grup': [], 'Baca Produk': [], 'Baca Metode Bayar': [] }, nodes)
  const $ = (name) => {
    if (!(name in nodes)) throw new Error('node tidak ada di fixture: ' + name)
    const items = (Array.isArray(nodes[name]) ? nodes[name] : [nodes[name]]).map((json) => ({ json }))
    return { first: () => items[0] || { json: {} }, all: () => items, itemMatching: (i) => items[i] }
  }
  const inp = input.map((json) => ({ json }))
  const fn = new AsyncFunction('$', '$input', '$getWorkflowStaticData', 'require', src(file))
  return (await fn.call({ helpers: { httpRequest: http } }, $, { all: () => inp, first: () => inp[0] || { json: {} } }, () => sd, require)).map((i) => i.json)
}

// ---- Graph API tiruan: mencatat semua panggilan; respons bisa diatur per pola URL
function fakeGraph(routes = {}) {
  const api = { calls: [] }
  api.http = async (o) => {
    const url = o.url.replace(/^https:\/\/graph\.(facebook|instagram)\.com\/v[\d.]+/, '')
    const host = /graph\.facebook\.com/.test(o.url) ? 'fb' : /graph\.instagram\.com/.test(o.url) ? 'ig' : 'other'
    api.calls.push({ method: o.method, host, path: url, qs: o.qs || {}, body: o.body })
    for (const [k, v] of Object.entries(routes)) {
      const [m, re] = k.split(' ')
      if (m === o.method && new RegExp('^' + re + '$').test(url)) return typeof v === 'function' ? v(o) : v
    }
    if (o.method === 'POST' && /\/messages$/.test(url)) return { statusCode: 200, body: { recipient_id: 'psid-' + (o.body.recipient.comment_id || o.body.recipient.id), message_id: 'm.1' } }
    if (o.method === 'GET' && /^\/[\w-]+$/.test(url) && o.qs.fields === 'name') return { statusCode: 200, body: { name: 'Budi Santoso' } }
    return { statusCode: 200, body: { success: true, id: 'x1' } }
  }
  api.find = (method, re) => api.calls.filter((c) => c.method === method && re.test(c.path))
  return api
}

// Jawaban DeepSeek seperti dari node HTTP Request
const llm = (content, finish_reason = 'stop') => ({ choices: [{ index: 0, finish_reason, message: { role: 'assistant', content } }] })
let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 600))) }
const logs = (out, t) => out.filter((x) => x.kind === 'log' && x.type === t)

const GID = 'u_' + 'a'.repeat(24)
const PAGE = '110000000000001'
const PAGE2 = '110000000000002'
const IG = '17840000000000001'
const future = new Date(Date.now() + 30 * 86400000).toISOString()
const kreator = [{ id: 1, account_id: GID, plan: 'kreator', period_end: future }]
const IG_SECRET = 'a'.repeat(32)
const FB_SECRET = 'b'.repeat(32)
const settings = [{ key: 'app_secret', value: IG_SECRET }, { key: 'fb_app_secret', value: FB_SECRET }, { key: 'fb_app_id', value: '4227152544202744' },
  { key: 'public_url', value: 'https://wanychat.test' }]
const page = (id = PAGE, extra = {}) => ({ id: Number(id.slice(-3)), page_id: id, name: 'Toko ' + id.slice(-1), owner_id: GID, access_token: 'ptok' + id.slice(-1),
  connected_at: '2026-11-0' + id.slice(-1) + 'T00:00:00Z', ai_enabled: true, ai_persona: '', ...extra })
const rule = (id, extra = {}) => ({ id, account_id: PAGE, channel: 'comment', active: true, name: 'R' + id, post_ids: '*', keywords: 'harga', match_mode: 'contains',
  comment_replies: 'Sudah kami kirim ke inbox ya {username}', dm_message: 'Halo {nama}, ini infonya', dm_button_title: 'Kirim link', dm_content: 'https://toko.id/katalog',
  followup_enabled: true, followup_delay_min: 60, followup_message: 'Masih minat {nama}?', ai_fallback: false, ai_context: '', hide_comment: false, like_comment: false, ...extra })
const feed = (cid, text, extra = {}) => ({ field: 'feed', value: { item: 'comment', verb: 'add', comment_id: cid, post_id: PAGE + '_900000000000001', message: text,
  from: { id: 'fbuser' + cid, name: 'Budi Santoso' }, created_time: Math.floor(Date.now() / 1000), ...extra } })

function engineFixture({ body, secret = FB_SECRET, rules = [rule(1)], pages = [page()], ig = [], billing = kreator, usage = [], credits = [], extraSettings = [], paused = [], products = [], methods = [], history = [] }) {
  const raw = JSON.stringify(body)
  const signature = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex')
  return {
    'Webhook IG Event': { body }, 'Ambil Body Mentah': { raw, signature }, 'Cek Tanda Tangan': { key: 'k1' },
    'Baca Settings': settings.concat(extraSettings), 'Baca Akun': ig, 'Baca Akun TikTok': [], 'Baca Halaman FB': pages, 'Baca Rules': rules,
    'Baca Billing': billing, 'Baca Usage': usage, 'Baca Kredit': credits, 'Baca Kontak Dijeda': paused, 'Baca Produk': products, 'Baca Metode Bayar': methods, 'Baca Riwayat DM': history,
  }
}
const pageEvent = (changes, messaging, id = PAGE) => ({ object: 'page', entry: [{ id, time: Date.now(), changes, messaging }] })

console.log('Engine: komentar Page -> balasan + private reply Messenger')
let api = fakeGraph()
let out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c1', 'Kak HARGA berapa?')]) }), api.http)
const replyCall = api.find('POST', /^\/c1\/comments$/)[0]
check('balas komentar lewat graph.facebook.com/{comment}/comments', replyCall && replyCall.host === 'fb' && replyCall.qs.access_token === 'ptok1', api.calls)
check('{username} di Facebook = nama tanpa @', replyCall && replyCall.body.message === 'Sudah kami kirim ke inbox ya Budi Santoso', replyCall)
const pr = api.find('POST', new RegExp('^/' + PAGE + '/messages$'))[0]
check('private reply ke comment_id + messaging_type RESPONSE + tombol', pr && pr.body.recipient.comment_id === 'c1' && pr.body.messaging_type === 'RESPONSE'
  && pr.body.message.quick_replies[0].payload === 'RULE:1' && pr.body.message.text === 'Halo Budi Santoso, ini infonya', pr)
check('log komentar & private reply ber-account_id Page', logs(out, 'comment_in')[0]?.account_id === PAGE && logs(out, 'private_reply')[0]?.status === 'ok', out)
check('follow-up dijadwalkan ke PSID', out.some((x) => x.kind === 'followup' && x.account_id === PAGE && x.ig_user_id === 'psid-c1'), out)
check('kuota DM Page tercatat', out.some((x) => x.kind === 'usage' && x.account_id === PAGE && x.dm === 1 && x.comments === 1), out)
check('antrean inbox ditandai selesai', out.some((x) => x.kind === 'inbox' && x.status === 'done'), out)

console.log('Engine: moderasi')
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c2', 'slot gacor deposit 10rb')]),
  rules: [rule(1), rule(2, { name: 'Spam', keywords: 'slot, judi, gacor', hide_comment: true, comment_replies: '', dm_message: '' })] }), api.http)
const hide = api.find('POST', /^\/c2$/)[0]
check('komentar spam disembunyikan (is_hidden)', hide && hide.body.is_hidden === true && logs(out, 'fb_hide')[0]?.status === 'ok', api.calls)
check('komentar tersembunyi tidak dibalas / di-DM', !api.find('POST', /\/comments$/).length && !api.find('POST', /\/messages$/).length, api.calls)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c3', 'harga dong')]), rules: [rule(1, { like_comment: true })] }), api.http)
check('rule like_comment: komentar disukai lalu dibalas', api.find('POST', /^\/c3\/likes$/).length === 1 && logs(out, 'fb_like')[0]?.status === 'ok'
  && api.find('POST', /^\/c3\/comments$/).length === 1, api.calls)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c4', 'harga?', { from: { id: PAGE, name: 'Toko' } })]) }), api.http)
check('komentar Page sendiri dilewati', !api.calls.length && !logs(out, 'comment_in').length, out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c5', 'harga?', { verb: 'edited' }), { field: 'feed', value: { item: 'status', verb: 'add', post_id: 'p' } }]) }), api.http)
check('komentar diedit & post baru diabaikan', !api.calls.length && !logs(out, 'comment_in').length, out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c6', 'harga?')]), rules: [rule(1, { post_ids: PAGE + '_111' })] }), api.http)
check('rule khusus post lain tidak cocok', !api.calls.length && logs(out, 'comment_in').length === 1, out)

console.log('Engine: prioritas automasi khusus post di atas "semua post"')
const POST = PAGE + '_900000000000001'
const replyText = (api, cid) => api.find('POST', new RegExp('^/' + cid + '/comments$'))[0]?.body.message
// Rule "semua post" lebih dulu di tabel (id kecil), rule khusus post dibuat belakangan
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('p1', 'harga berapa?')]), rules: [
  rule(1, { name: 'Semua', comment_replies: 'UMUM' }), rule(2, { name: 'Post A', post_ids: POST, comment_replies: 'KHUSUS' })] }), api.http)
check('keyword sama: automasi khusus post menang', replyText(api, 'p1') === 'KHUSUS' && logs(out, 'comment_reply')[0]?.rule_id === '2', out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('p2', 'mau dong')]), rules: [
  rule(1, { name: 'Semua', match_mode: 'any', comment_replies: 'UMUM' }), rule(2, { name: 'Post A', post_ids: POST, keywords: 'mau', comment_replies: 'KHUSUS' })] }), api.http)
check('"semua komentar" di semua post tidak mengalahkan keyword post A', replyText(api, 'p2') === 'KHUSUS', api.calls)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('p3', 'ongkir ke bandung?')]), rules: [
  rule(1, { name: 'Semua', match_mode: 'any', comment_replies: 'UMUM' }), rule(2, { name: 'Post A', post_ids: POST, keywords: 'harga', comment_replies: 'KHUSUS', ai_fallback: true, ai_context: 'Kaos' })] }), api.http)
check('komentar lain di post A dijawab AI automasi post A, bukan automasi semua post', !replyText(api, 'p3') && out.some((x) => x.kind === 'ai' && x.rule_id === '2'), out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('p4', 'ongkir ke bandung?')]), rules: [
  rule(1, { name: 'Semua', keywords: 'ongkir', comment_replies: 'UMUM' }), rule(2, { name: 'Post A', post_ids: POST, keywords: 'harga', comment_replies: 'KHUSUS' })] }), api.http)
check('keyword post A tidak cocok & tanpa AI -> automasi semua post menjawab', replyText(api, 'p4') === 'UMUM', api.calls)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('p5', 'ongkir ke bandung?')]), billing: [], rules: [
  rule(1, { name: 'Semua', keywords: 'ongkir', comment_replies: 'UMUM' }), rule(2, { name: 'Post A', post_ids: POST, keywords: 'harga', ai_fallback: true })] }), api.http)
check('AI post A tidak tersedia (paket Gratis) -> keyword semua post tetap menjawab', replyText(api, 'p5') === 'UMUM' && !out.some((x) => x.kind === 'ai'), out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('p6', 'harga')]), rules: [
  rule(1, { name: 'Mengandung', post_ids: POST, keywords: 'harga', comment_replies: 'MENGANDUNG' }), rule(2, { name: 'Persis', post_ids: POST, keywords: 'harga', match_mode: 'exact', comment_replies: 'PERSIS' })] }), api.http)
check('satu tingkat: "sama persis" sebelum "mengandung"', replyText(api, 'p6') === 'PERSIS', api.calls)

console.log('Engine: tombol Messenger')
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [{ sender: { id: 'psid-9' }, recipient: { id: PAGE }, timestamp: Date.now(),
  message: { mid: 'mid.9', text: 'Kirim link', quick_reply: { payload: 'RULE:1' } } }]) }), api.http)
const sent = api.find('POST', new RegExp('^/' + PAGE + '/messages$'))[0]
check('tombol RULE: -> konten dikirim ke PSID', sent && sent.body.recipient.id === 'psid-9' && sent.body.message.text === 'https://toko.id/katalog' && sent.body.messaging_type === 'RESPONSE', api.calls)
check('nama pengirim dibaca dengan fields=name', api.calls.some((c) => c.method === 'GET' && c.path === '/psid-9' && c.qs.fields === 'name'), api.calls)
check('kontak dicatat (jendela 24 jam follow-up)', out.some((x) => x.kind === 'contact' && x.account_id === PAGE && x.ig_user_id === 'psid-9' && x.username === 'Budi Santoso'), out)
check('ketukan tombol tidak menjadwalkan follow-up baru', !out.some((x) => x.kind === 'followup'), out)

console.log('Engine: tanda tangan, batas paket, AI, regresi Instagram')
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c7', 'harga')]), secret: 'c'.repeat(32) }), api.http, { sd: {} })
check('tanda tangan salah ditolak', !api.calls.length && logs(out, 'security').length === 1, out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c8', 'harga')], undefined, PAGE2), pages: [page(), page(PAGE2)], billing: [],
  rules: [rule(1, { account_id: PAGE2 })] }), api.http)
check('Gratis: Page kedua (melebihi batas) tidak diproses', !api.calls.length && !logs(out, 'comment_in').length, out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c9', 'bahannya katun?')]),
  rules: [rule(1, { ai_fallback: true, ai_context: 'Kaos katun 50rb', like_comment: true })] }), api.http)
const ai = out.find((x) => x.kind === 'ai')
check('AI fallback: item ber-platform facebook', ai && ai.platform === 'facebook' && ai.account_id === PAGE && ai.comment_id === 'c9', out)
check('AI fallback ikut menyukai komentar', api.find('POST', /^\/c9\/likes$/).length === 1, api.calls)
api = fakeGraph()
const aiOut = await run('engine_ai_send.js', { 'Baca Settings': settings, 'Baca Akun': [], 'Baca Halaman FB': [page()], 'Rute Aksi': [ai] }, api.http, { input: [llm('Iya kak, 100% katun.')] })
check('balasan AI ke graph.facebook.com/{comment}/comments dengan token Page', api.calls[0]?.host === 'fb' && api.calls[0]?.path === '/c9/comments'
  && api.calls[0]?.qs.access_token === 'ptok1' && aiOut[0].status === 'ok', { calls: api.calls, aiOut })

api = fakeGraph()
const igBody = { object: 'instagram', entry: [{ id: IG, changes: [{ field: 'comments', value: { id: 'ic1', text: 'harga', from: { id: 'igu1', username: 'pembeli' }, media: { id: 'm1' } } }] }] }
out = await run('engine_process.js', engineFixture({ body: igBody, secret: IG_SECRET, pages: [],
  ig: [{ id: 1, ig_user_id: IG, owner_id: GID, access_token: 'igtok' }], rules: [rule(1, { account_id: IG })] }), api.http)
const igReply = api.find('POST', /^\/ic1\/replies$/)[0]
const igDm = api.find('POST', new RegExp('^/' + IG + '/messages$'))[0]
check('regresi IG: balas via graph.instagram.com/{comment}/replies dengan @username', igReply && igReply.host === 'ig' && igReply.body.message === 'Sudah kami kirim ke inbox ya @pembeli', api.calls)
check('regresi IG: private reply tanpa messaging_type', igDm && igDm.host === 'ig' && igDm.body.messaging_type === undefined, igDm)

console.log('OAuth callback: tautkan Page')
const U = { id: 1, uid: GID, group_id: GID, email: 'a@x.id', onboarding: '{}' }
const GID_B = 'u_' + 'b'.repeat(24)
const UB = { id: 2, uid: GID_B, group_id: GID_B, email: 'budi@toko.id', onboarding: '{}' }
const oauthGraph = (pages, perms = ['pages_show_list', 'pages_messaging', 'pages_manage_metadata', 'pages_read_engagement', 'pages_manage_engagement'], extra = {}) => fakeGraph({
  'GET /oauth/access_token': (o) => ({ statusCode: 200, body: { access_token: o.qs.grant_type === 'fb_exchange_token' ? 'long' : 'short' } }),
  'GET /me/accounts': { statusCode: 200, body: { data: pages } },
  'GET /me/permissions': { statusCode: 200, body: { data: perms.map((permission) => ({ permission, status: 'granted' })) } },
  ...extra,
})
const gPage = (id, name) => ({ id, name, access_token: 'pt' + id.slice(-1), category: 'Toko', tasks: ['MODERATE', 'MESSAGING', 'MANAGE'], picture: { data: { url: 'https://scontent.fbcdn.net/' + id } } })
function cbFixture({ state = 'st1', cookie = 'st1', session = true, all = [], billing = [], users = [U, UB], query } = {}) {
  return {
    'Webhook FB Callback': { query: query || { code: 'c', state }, headers: { cookie: 'wany_fstate=' + cookie } },
    'Baca Settings FB': settings, 'Cari Sesi FB': session ? { token: 'h', user_id: GID, expires_at: future } : {}, 'Baca User FB': session ? U : {},
    'Baca Semua Halaman FB': all, 'Baca Semua User FB': users, 'Baca Billing FB': billing,
  }
}
api = oauthGraph([gPage(PAGE, 'Toko 1')])
let r = (await run('fb_callback.js', cbFixture(), api.http))[0]
check('Page baru -> milik grup user, webhook berlangganan', r.ok && r.pages.length === 1 && r.pages[0].owner_id === GID && r.pages[0].access_token === 'pt1'
  && api.find('POST', new RegExp('^/' + PAGE + '/subscribed_apps$'))[0]?.qs.subscribed_fields === 'feed,messages,messaging_postbacks,messaging_referrals,message_echoes', { r, calls: api.calls })
check('kembali ke #/facebook?linked=facebook&pages=1', /#\/facebook\?linked=facebook&pages=1$/.test(r.location), r.location)
check('token tukar memakai fb_app_id + fb_app_secret + redirect wany-fb-cb', api.calls[0].qs.client_secret === FB_SECRET
  && api.calls[0].qs.redirect_uri === 'https://wanychat.test/webhook/wany-fb-cb', api.calls[0])

api = oauthGraph([gPage(PAGE, 'Toko 1')], undefined, { 'GET /me': { statusCode: 200, body: { id: PAGE } } })
r = (await run('fb_callback.js', cbFixture({ all: [page(PAGE, { owner_id: GID_B })] }), api.http))[0]
check('Page milik akun Wanychat lain (token masih hidup) -> ditolak', !r.ok && /akun Wanychat lain/.test(decodeURIComponent(r.location)), r)
check('pesan konflik menyebut email pemilik yang disamarkan + cara melepas', /bu\*\*\*@toko\.id/.test(decodeURIComponent(r.location))
  && !/budi@/.test(decodeURIComponent(r.location)) && /menu Pengaturan/.test(decodeURIComponent(r.location)), decodeURIComponent(r.location))
check('token pemilik lama dicek langsung ke Graph API', api.find('GET', /^\/me$/).some((c) => c.qs.access_token === 'ptok1'), api.calls)

// Ambil alih: admin Page baru saja memberi izin, dan koneksi di akun lama sudah mati
async function takeover(name, pg, opts = {}, extra = {}) {
  const a = oauthGraph([gPage(PAGE, 'Toko 1')], undefined, extra)
  const res = (await run('fb_callback.js', cbFixture({ all: [pg], ...opts }), a.http))[0]
  check(name, res.ok && res.pages.length === 1 && res.pages[0].owner_id === GID && res.pages[0].access_token === 'pt1'
    && JSON.stringify(res.takeover) === JSON.stringify([PAGE]) && res.pages[0].ai_persona === '' && res.pages[0].connected_at !== '2026-01-01T00:00:00Z', res)
}
const old = { owner_id: GID_B, connected_at: '2026-01-01T00:00:00Z', ai_persona: 'gaya lama' }
await takeover('token pemilik lama berisi token_error -> diambil alih, data lama tidak terbawa', page(PAGE, { ...old, token_error: 'Izin Facebook tidak berlaku lagi' }))
await takeover('token pemilik lama mati (cek langsung kode 190) -> diambil alih', page(PAGE, old), {},
  { 'GET /me': { statusCode: 400, body: { error: { message: 'Error validating access token: The session has been invalidated because the user changed their password', code: 190 } } } })
await takeover('Page lama tanpa token -> diambil alih', page(PAGE, { ...old, access_token: '' }))
await takeover('akun pemilik lama sudah dihapus -> diambil alih', page(PAGE, old), { users: [U] }, { 'GET /me': { statusCode: 200, body: { id: PAGE } } })

api = oauthGraph([gPage(PAGE, 'Toko 1')], undefined, { 'GET /me': { statusCode: 500, body: { error: { message: 'An unexpected error has occurred', code: 2 } } } })
r = (await run('fb_callback.js', cbFixture({ all: [page(PAGE, { owner_id: GID_B })] }), api.http))[0]
check('galat Graph API sementara saat cek token lama -> tetap ditolak (tidak diambil alih)', !r.ok && /akun Wanychat lain/.test(decodeURIComponent(r.location)), r)
r = (await run('fb_callback.js', cbFixture({ all: [page(PAGE, { owner_id: GID_B })], users: [UB] }), api.http))[0]
check('daftar user tidak lengkap -> pemilik dianggap masih ada (tidak diambil alih)', !r.ok, r)
api = oauthGraph([gPage(PAGE, 'Toko 1')])
r = (await run('fb_callback.js', cbFixture({ all: [page(PAGE, { owner_id: 'unlinked', access_token: '' })] }), api.http))[0]
check('Page yang sudah dilepas (unlinked) -> ditautkan tanpa daftar ambil alih', r.ok && r.pages[0].owner_id === GID && r.takeover.length === 0, r)

api = oauthGraph([gPage(PAGE, 'Toko 1'), gPage(PAGE2, 'Toko 2')])
r = (await run('fb_callback.js', cbFixture(), api.http))[0]
check('Gratis + 2 Page -> 1 ditautkan, sisanya diberi peringatan', r.ok && r.pages.length === 1 && /warn=.*Dilewati/.test(r.location), r)

api = oauthGraph([gPage(PAGE, 'Toko 1'), gPage(PAGE2, 'Toko 2')])
r = (await run('fb_callback.js', cbFixture({ all: [page(PAGE2, { connected_at: '2026-01-01T00:00:00Z', ai_persona: 'ramah' })] }), api.http))[0]
check('hubungkan ulang Page sendiri tidak memakan slot & data lama dipertahankan', r.ok && r.pages.length === 1 && r.pages[0].page_id === PAGE2
  && r.pages[0].connected_at === '2026-01-01T00:00:00Z' && r.pages[0].ai_persona === 'ramah' && r.takeover.length === 0, r)

api = oauthGraph([gPage(PAGE, 'Toko 1')], ['pages_show_list'])
r = (await run('fb_callback.js', cbFixture(), api.http))[0]
check('izin kurang -> ditolak dengan daftar izin', !r.ok && /pages_messaging/.test(decodeURIComponent(r.location)), r)

console.log('OAuth: Izinkan posting (?publish=1)')
const FULL = ['pages_show_list', 'pages_messaging', 'pages_manage_metadata', 'pages_read_engagement', 'pages_manage_engagement', 'pages_manage_posts']
const pub = { state: 'st1-pub', cookie: 'st1-pub' }
r = (await run('fb_callback.js', cbFixture(pub), oauthGraph([gPage(PAGE, 'Toko 1')], FULL).http))[0]
check('izin posting diberikan -> scope tersimpan, kembali ke #/posting', r.ok && r.pages[0].scope.split(',').includes('pages_manage_posts') && /#\/posting\?linked=facebook&pages=1$/.test(r.location), r)
r = (await run('fb_callback.js', cbFixture(pub), oauthGraph([gPage(PAGE, 'Toko 1')]).http))[0]
check('izin posting tidak diberikan -> pesan jelas di #/posting', !r.ok && /#\/posting\?error=/.test(r.location) && /pages_manage_posts/.test(decodeURIComponent(r.location)), r)
r = (await run('fb_callback.js', cbFixture(), oauthGraph([gPage(PAGE, 'Toko 1')]).http))[0]
check('hubungkan biasa tanpa izin posting tetap berhasil', r.ok && !r.pages[0].scope.includes('pages_manage_posts'), r)
r = (await run('fb_callback.js', cbFixture(pub), oauthGraph([{ ...gPage(PAGE, 'Toko 1'), tasks: ['MODERATE', 'MESSAGING'] }], FULL).http))[0]
check('admin tanpa tugas CREATE_CONTENT -> Page tidak ditandai bisa posting + peringatan', r.ok && !r.pages[0].scope.includes('pages_manage_posts') && /membuat konten/.test(decodeURIComponent(r.location)), r)
const startFb = async (query, extra = []) => (await run('fb_start.js', { 'Baca Settings FB Start': settings.concat(extra), 'Webhook FB Start': { query } }, null, { input: [{ state: 'abc' }] }))[0]
r = await startFb({ publish: '1' })
check('mulai izin posting: state -pub + scope pages_manage_posts', /state=abc-pub/.test(r.location) && /pages_manage_posts/.test(r.location) && r.cookie.startsWith('wany_fstate=abc-pub;'), r)
r = await startFb({})
check('mulai hubungkan biasa: tanpa scope posting', /state=abc(&|$)/.test(r.location) && !/pages_manage_posts/.test(r.location), r)
r = await startFb({ publish: '1' }, [{ key: 'fb_config_id', value: '99' }])
check('Login for Business: izin dari konfigurasi (config_id), bukan scope', /config_id=99/.test(r.location) && !/scope=/.test(r.location) && /state=abc-pub/.test(r.location), r)

r = (await run('fb_callback.js', cbFixture({ cookie: 'lain' }), oauthGraph([]).http))[0]
check('state tidak cocok -> ditolak', !r.ok && /kedaluwarsa/.test(decodeURIComponent(r.location)), r)
r = (await run('fb_callback.js', cbFixture({ session: false }), oauthGraph([gPage(PAGE, 'Toko 1')]).http))[0]
check('tanpa login Wanychat -> ditolak', !r.ok && /Masuk dulu/.test(decodeURIComponent(r.location)), r)
r = (await run('fb_callback.js', cbFixture({ query: { error: 'access_denied', error_description: 'Permissions error', state: 'st1' } }), oauthGraph([]).http))[0]
check('izin dibatalkan -> pesan Facebook diteruskan', !r.ok && /Permissions error/.test(decodeURIComponent(r.location)), r)
r = (await run('fb_callback.js', { ...cbFixture({ cookie: 'st1-ob', state: 'st1-ob' }) }, oauthGraph([gPage(PAGE, 'Toko 1')]).http))[0]
check('dari onboarding -> kembali ke onboarding', r.ok && /#\/onboarding\?step=about&connected=facebook/.test(r.location), r.location)
r = (await run('fb_callback.js', cbFixture({ billing: [{ id: 1, account_id: GID, plan: 'free', suspended: true }] }), oauthGraph([gPage(PAGE, 'Toko 1')]).http))[0]
check('akun disuspend -> ditolak', !r.ok && /dinonaktifkan/.test(decodeURIComponent(r.location)), r)

console.log('Scheduler: follow-up Messenger & cek token')
api = fakeGraph()
const fu = { id: 5, account_id: PAGE, ig_user_id: 'psid-1', username: 'Budi', rule_id: '1', due_at: new Date(Date.now() - 60000).toISOString(), message: 'Masih minat?', status: 'pending' }
out = await run('sched_followup.js', { 'Baca Jeda Bot': [], 'Baca Settings': settings, 'Baca Kontak': [{ account_id: PAGE, ig_user_id: 'psid-1', last_user_msg_at: new Date().toISOString() }],
  'Baca Akun': [], 'Baca Halaman FB': [page()], 'Baca Billing': kreator, 'Baca Usage': [], 'Baca Follow Up Pending': [fu] }, api.http)
const fcall = api.calls[0]
check('follow-up dikirim lewat graph.facebook.com/{page}/messages', fcall && fcall.host === 'fb' && fcall.path === '/' + PAGE + '/messages'
  && fcall.body.messaging_type === 'RESPONSE' && fcall.qs.access_token === 'ptok1', api.calls)
check('follow-up ditandai terkirim & dihitung kuota', out.some((x) => x.kind === 'update' && x.status === 'sent') && out.some((x) => x.kind === 'usage' && x.account_id === PAGE && x.dm === 1), out)

api = fakeGraph({ 'GET /me': (o) => o.qs.access_token === 'ptok1' ? { statusCode: 400, body: { error: { message: 'Error validating access token: session has been invalidated', code: 190 } } }
  : { statusCode: 200, body: { id: PAGE2, name: 'Toko Dua Baru' } } })
out = await run('sched_fb_check.js', { 'Baca Settings FB Cek': settings }, api.http, { input: [page(), page(PAGE2), page(PAGE2)] })
check('token dicabut -> token_error terisi', out.some((x) => x.page_id === PAGE && /tidak berlaku/.test(x.token_error)), out)
check('nama Page diperbarui, baris tanpa perubahan tidak ditulis, duplikat dicek sekali', out.length === 2 && out.some((x) => x.page_id === PAGE2 && x.name === 'Toko Dua Baru' && x.token_error === '')
  && api.calls.length === 2, { out, calls: api.calls })

console.log('Phase 2: keyword DM, tombol link, link m.me, profil Messenger, jeda admin')
const dmMsg = (mid, text, extra = {}) => ({ sender: { id: 'psid-7' }, recipient: { id: PAGE }, timestamp: 1700000000000, message: { mid, text, ...extra } })
const sends = (a) => a.find('POST', new RegExp('^/' + PAGE + '/messages$'))
const dmRule = (id, extra = {}) => rule(id, { channel: 'dm', keywords: 'promo', comment_replies: '', dm_message: 'Promo minggu ini {nama}', dm_button_title: '',
  dm_content: '', followup_enabled: true, dm_link_title: 'Lihat promo', dm_link_url: 'https://toko.id/promo', ...extra })

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [dmMsg('mid.p1', 'ada PROMO kak?')]), rules: [rule(1), dmRule(5)] }), api.http)
let s1 = sends(api)[0]
check('keyword DM -> balasan dengan tombol link (button template)', s1 && s1.body.recipient.id === 'psid-7' && s1.body.message.attachment?.payload?.template_type === 'button'
  && s1.body.message.attachment.payload.text === 'Promo minggu ini Budi Santoso' && s1.body.message.attachment.payload.buttons[0].url === 'https://toko.id/promo', api.calls)
check('keyword DM: log dm_in + dm_out ber-rule, follow-up dijadwalkan', logs(out, 'dm_in').length === 1 && logs(out, 'dm_out')[0]?.rule_id === '5'
  && out.some((x) => x.kind === 'followup' && x.ig_user_id === 'psid-7'), out)
check('rule komentar tidak memicu balasan DM', sends(api).length === 1, api.calls)

api = fakeGraph({ [`POST /${PAGE}/messages`]: (o) => o.body.message.attachment ? { statusCode: 400, body: { error: { message: 'template ditolak' } } } : { statusCode: 200, body: { recipient_id: 'psid-7' } } })
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [dmMsg('mid.p2', 'promo')]), rules: [dmRule(5)] }), api.http)
check('tombol link ditolak -> teks + link', sends(api).length === 2 && sends(api)[1].body.message.text === 'Promo minggu ini Budi Santoso\nhttps://toko.id/promo'
  && logs(out, 'dm_out')[0]?.status === 'ok', api.calls)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [dmMsg('mid.p3', 'promo dong', { quick_reply: undefined })]),
  rules: [dmRule(5, { dm_button_title: 'Kirim', dm_content: 'Ini promonya' })] }), api.http)
s1 = sends(api)[0]
check('keyword DM dengan tombol quick reply: tombol link pindah ke pesan konten', s1 && s1.body.message.quick_replies?.[0].payload === 'RULE:5' && !s1.body.message.attachment, api.calls)
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [dmMsg('mid.p4', 'Kirim', { quick_reply: { payload: 'RULE:5' } })]),
  rules: [dmRule(5, { dm_button_title: 'Kirim', dm_content: 'Ini promonya' })] }), api.http)
s1 = sends(api)[0]
check('ketuk tombol -> konten + tombol link, log button_tap ber-rule', s1?.body.message.attachment?.payload.text === 'Ini promonya' && logs(out, 'button_tap')[0]?.rule_id === '5'
  && !out.some((x) => x.kind === 'followup'), { calls: api.calls, out })

const refRule = rule(6, { channel: 'ref', keywords: 'promo-des', match_mode: 'exact', comment_replies: '', dm_message: 'Halo {nama}, ini promo Desember', followup_enabled: false })
const welcomePage = page(PAGE, { messenger: JSON.stringify({ welcome: 'Selamat datang {nama}!', ice: [{ id: 'aaaa1111', q: 'Jam buka?', reply: 'Buka 09.00-21.00' }],
  menu: [{ id: 'bbbb2222', title: 'Alamat', type: 'reply', reply: 'Jl. Mawar 1' }], pause_min: 60 }) })
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [{ sender: { id: 'psid-7' }, recipient: { id: PAGE }, timestamp: 1700000000001,
  referral: { ref: 'Promo-Des', source: 'SHORTLINK', type: 'OPEN_THREAD' } }]), rules: [refRule], pages: [welcomePage] }), api.http)
s1 = sends(api)[0]
check('link m.me (percakapan lama) -> pesan automasi ref', s1?.body.message.text === 'Halo Budi Santoso, ini promo Desember' && s1.body.message.quick_replies?.[0].payload === 'RULE:6'
  && logs(out, 'ref_in')[0]?.text === 'ref=promo-des' && logs(out, 'dm_out')[0]?.rule_id === '6', { calls: api.calls, out })

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [{ sender: { id: 'psid-7' }, recipient: { id: PAGE }, timestamp: 1700000000002,
  postback: { mid: 'mid.gs1', title: 'Mulai', payload: 'WANY:start', referral: { ref: 'promo-des', source: 'SHORTLINK', type: 'OPEN_THREAD' } } }]), rules: [refRule], pages: [welcomePage] }), api.http)
check('Get Started + ref (percakapan baru) -> automasi ref, bukan sambutan', sends(api).length === 1 && sends(api)[0].body.message.text.includes('promo Desember'), api.calls)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [{ sender: { id: 'psid-7' }, recipient: { id: PAGE }, timestamp: 1700000000003,
  postback: { mid: 'mid.gs2', title: 'Mulai', payload: 'WANY:start' } }]), rules: [refRule], pages: [welcomePage] }), api.http)
check('Get Started tanpa ref -> pesan selamat datang', sends(api)[0]?.body.message.text === 'Selamat datang Budi Santoso!' && logs(out, 'menu_tap').length === 1
  && logs(out, 'dm_out')[0]?.rule_name === 'Pesan selamat datang' && !out.some((x) => x.kind === 'followup'), { calls: api.calls, out })

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [
  { sender: { id: 'psid-7' }, recipient: { id: PAGE }, timestamp: 1, postback: { mid: 'mid.ib', title: 'Jam buka?', payload: 'WANY:ib:aaaa1111' } },
  { sender: { id: 'psid-8' }, recipient: { id: PAGE }, timestamp: 2, postback: { mid: 'mid.mn', title: 'Alamat', payload: 'WANY:mn:bbbb2222' } },
  { sender: { id: 'psid-8' }, recipient: { id: PAGE }, timestamp: 3, postback: { mid: 'mid.mx', title: 'Lama', payload: 'WANY:mn:dead0000' } }]), rules: [], pages: [welcomePage] }), api.http)
check('ice breaker & menu -> balasan masing-masing; item terhapus diam', sends(api).length === 2 && sends(api)[0].body.message.text === 'Buka 09.00-21.00'
  && sends(api)[1].body.message.text === 'Jl. Mawar 1' && logs(out, 'dm_out')[1]?.rule_name === 'Menu: Alamat', api.calls)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [{ sender: { id: 'psid-7' }, recipient: { id: PAGE }, timestamp: 1700000000004,
  referral: { ref: 'tidak-ada', source: 'SHORTLINK', type: 'OPEN_THREAD' } }]), rules: [refRule], pages: [welcomePage] }), api.http)
check('ref tak dikenal di percakapan lama -> diam', !sends(api).length && logs(out, 'ref_in').length === 1, api.calls)

const echo = (mid, appId) => ({ sender: { id: PAGE }, recipient: { id: 'psid-7' }, timestamp: Date.now(), message: { mid, is_echo: true, text: 'Halo, saya admin', app_id: appId } })
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [echo('mid.e1', 263902037430900)]) }), api.http)
const pz = out.find((x) => x.kind === 'pause')
check('admin membalas dari Inbox -> kontak dijeda 60 menit', pz && pz.account_id === PAGE && pz.ig_user_id === 'psid-7'
  && Math.abs(Date.parse(pz.paused_until) - Date.now() - 3600000) < 60000 && logs(out, 'admin_reply').length === 1 && !api.calls.length, out)
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [echo('mid.e2', 4227152544202744)]) }), api.http)
check('echo pesan Wanychat sendiri tidak menjeda', !out.some((x) => x.kind === 'pause') && !logs(out, 'admin_reply').length, out)
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [echo('mid.e3', 263902037430900)]), pages: [page(PAGE, { messenger: '{"pause_min":0}' })] }), api.http)
check('jeda dimatikan (pause_min 0) -> echo diabaikan', !out.some((x) => x.kind === 'pause'), out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [dmMsg('mid.p5', 'promo')]), rules: [dmRule(5)],
  paused: [{ account_id: PAGE, ig_user_id: 'psid-7', paused_until: new Date(Date.now() + 600000).toISOString() }] }), api.http)
check('kontak dijeda: DM tidak dibalas, dicatat "paused"', !sends(api).length && logs(out, 'paused')[0]?.status === 'skipped' && out.some((x) => x.kind === 'contact'), out)
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent(undefined, [dmMsg('mid.p6', 'promo'), echo('mid.e4', 263902037430900), dmMsg('mid.p7', 'promo lagi')]), rules: [dmRule(5)] }), api.http)
check('dalam satu webhook: DM dibalas, admin membalas, DM berikutnya dijeda', sends(api).length === 1 && logs(out, 'paused').length === 1, api.calls)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: pageEvent([feed('c20', 'harga?')]), rules: [rule(1, { dm_button_title: '', dm_content: '', dm_link_title: 'Katalog', dm_link_url: 'https://toko.id/k' })] }), api.http)
s1 = sends(api)[0]
check('private reply tanpa tombol quick reply membawa tombol link', s1?.body.recipient.comment_id === 'c20' && s1.body.message.attachment?.payload.buttons[0].title === 'Katalog', api.calls)

api = fakeGraph()
const igDm2 = { object: 'instagram', entry: [{ id: IG, time: 1, messaging: [{ sender: { id: 'igu9' }, recipient: { id: IG }, timestamp: 1, message: { mid: 'igm1', text: 'promo' } },
  { sender: { id: IG }, recipient: { id: 'igu9' }, timestamp: 2, message: { mid: 'igm2', is_echo: true, text: 'admin', app_id: 1 } }] }] }
out = await run('engine_process.js', engineFixture({ body: igDm2, secret: IG_SECRET, pages: [], ig: [{ ig_user_id: IG, access_token: 'igtok', owner_id: GID }],
  rules: [dmRule(9, { account_id: IG })] }), api.http)
const igSend = api.find('POST', /\/messages$/)[0]
check('regresi Instagram: keyword DM teks biasa (tanpa template), echo tidak menjeda', igSend?.host === 'ig' && igSend.body.message.text.startsWith('Promo minggu ini ')
  && !igSend.body.message.attachment && !out.some((x) => x.kind === 'pause'), { calls: api.calls, out })

console.log('AI DM + katalog (Messenger & Instagram)')
const aiDmRule = (id, extra = {}) => rule(id, { channel: 'dm', keywords: '', dm_message: '', dm_button_title: '', dm_content: '', followup_enabled: false,
  ai_fallback: true, ai_context: 'Toko kaos Bandung, kirim via JNE', ...extra })
const prods = [{ id: 1, owner_id: GID, name: 'Kaos Hitam', price: 65000, stock: 4, unit: 'pcs', active: true }, { id: 2, owner_id: 'grup-lain', name: 'Kaos Hitam Premium', price: 1, stock: 99, active: true }]
const meths = [{ id: 1, owner_id: GID, kind: 'bank', label: 'BCA', account_no: '1234567890', account_name: 'Toko Maju', active: true }]
const dmEv = (text, extra = {}) => pageEvent(undefined, [{ sender: { id: 'psid-ai' }, recipient: { id: PAGE }, timestamp: Date.now(), message: { mid: 'mid.ai' + Math.random(), text, ...extra } }])
const hist = [{ id: 10, account_id: PAGE, ig_user_id: 'psid-ai', type: 'dm_in', status: 'ok', text: 'halo kak' }, { id: 11, account_id: PAGE, ig_user_id: 'psid-ai', type: 'dm_out', status: 'ok', text: 'Halo! Ada yang bisa dibantu?' },
  { id: 12, account_id: '999', ig_user_id: 'psid-ai', type: 'dm_in', status: 'ok', text: 'pesan di akun lain' }]
api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: dmEv('kaos hitam masih ready? transfer ke mana?'), rules: [aiDmRule(30)], products: prods, methods: meths, history: hist }), api.http)
let aiDm = out.find((x) => x.kind === 'ai_dm')
check('DM tanpa keyword -> diantrekan ke AI DM (bukan dibalas langsung)', aiDm && aiDm.platform === 'facebook' && aiDm.ig_user_id === 'psid-ai' && !api.find('POST', /\/messages$/).length, { out, calls: api.calls })
check('AI DM: konteks rule + stok/harga katalog grup + rekening (ditanya)', aiDm && aiDm.ai_context.startsWith('Toko kaos Bandung') && /Kaos Hitam: Rp65\.000\/pcs, stok 4 pcs/.test(aiDm.ai_context)
  && /BCA: 1234567890 a\.n\. Toko Maju/.test(aiDm.ai_context) && !/Premium/.test(aiDm.ai_context), aiDm)
check('AI DM: riwayat chat akun ini saja, urut lama -> baru', aiDm && aiDm.history_text === 'Pelanggan: halo kak\nAdmin: Halo! Ada yang bisa dibantu?', aiDm)
check('AI DM: kuota AI terpakai', out.some((x) => x.kind === 'usage' && x.ai === 1), out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: dmEv('kaos hitam ready?'), rules: [aiDmRule(30)], billing: [] }), api.http)
check('AI DM: paket Gratis tanpa kredit -> tidak dipanggil', !out.some((x) => x.kind === 'ai_dm'), out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: dmEv('mau tanya harga'), rules: [aiDmRule(30), rule(31, { channel: 'dm', keywords: 'harga', dm_message: 'Harga mulai 65rb ya', dm_button_title: '', dm_content: '', followup_enabled: false })] }), api.http)
check('AI DM: keyword DM tetap didahulukan', !out.some((x) => x.kind === 'ai_dm') && logs(out, 'dm_out')[0]?.rule_id === '31', out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: dmEv('stok?', { quick_reply: { payload: 'WANY:mn:abc' } }), rules: [aiDmRule(30)] }), api.http)
check('AI DM: ketukan menu/tombol tidak dijawab AI', !out.some((x) => x.kind === 'ai_dm'), out)

api = fakeGraph()
out = await run('engine_process.js', engineFixture({ body: dmEv('stok?'), rules: [aiDmRule(30)],
  paused: [{ account_id: PAGE, ig_user_id: 'psid-ai', paused_until: new Date(Date.now() + 600000).toISOString() }] }), api.http)
check('AI DM: diam saat admin sedang membalas manual', !out.some((x) => x.kind === 'ai_dm') && logs(out, 'paused').length === 1, out)

api = fakeGraph()
aiDm = { kind: 'ai_dm', platform: 'facebook', account_id: PAGE, ig_user_id: 'psid-ai', username: 'Budi', mid: 'mid.x', rule_id: '30', rule_name: 'AI DM', watermark: '' }
let dmOut = await run('engine_ai_dm_send.js', { 'Baca Settings': settings, 'Baca Akun': [], 'Baca Halaman FB': [page()], 'Rute Aksi': [aiDm] }, api.http, { input: [llm('"Ready kak, stok 4 pcs."')] })
const dmCall = api.find('POST', new RegExp('^/' + PAGE + '/messages$'))[0]
check('kirim AI DM Messenger: PSID + RESPONSE + token Page, log dm_out ok', dmCall && dmCall.host === 'fb' && dmCall.body.recipient.id === 'psid-ai' && dmCall.body.message.text === 'Ready kak, stok 4 pcs.'
  && dmCall.body.messaging_type === 'RESPONSE' && dmCall.qs.access_token === 'ptok1' && dmOut[0].type === 'dm_out' && dmOut[0].status === 'ok', { dmCall, dmOut })
api = fakeGraph()
dmOut = await run('engine_ai_dm_send.js', { 'Baca Settings': settings, 'Baca Akun': [], 'Baca Halaman FB': [page()], 'Rute Aksi': [aiDm] }, api.http, { input: [llm('SKIP')] })
check('AI DM SKIP -> tidak mengirim, log ai_dm skipped', !api.calls.length && dmOut[0].type === 'ai_dm' && dmOut[0].status === 'skipped', dmOut)
api = fakeGraph()
dmOut = await run('engine_ai_dm_send.js', { 'Baca Settings': settings, 'Baca Akun': [{ ig_user_id: IG, access_token: 'igtok' }], 'Baca Halaman FB': [],
  'Rute Aksi': [{ ...aiDm, platform: 'instagram', account_id: IG, watermark: 'via Wanychat' }] }, api.http, { input: [llm('Ready kak')] })
const igAi = api.find('POST', /\/messages$/)[0]
check('kirim AI DM Instagram: tanpa messaging_type, watermark paket gratis', igAi?.host === 'ig' && igAi.body.messaging_type === undefined && igAi.body.message.text === 'Ready kak\n\nvia Wanychat', igAi)

console.log('Phase 2: follow-up ditahan saat dijeda')
const fuP = { id: 77, account_id: PAGE, ig_user_id: 'psid-1', status: 'pending', due_at: new Date(Date.now() - 60000).toISOString(), message: 'Masih minat?', rule_id: '1' }
api = fakeGraph()
out = await run('sched_followup.js', { 'Baca Jeda Bot': [], 'Baca Settings': settings, 'Baca Kontak': [{ account_id: PAGE, ig_user_id: 'psid-1', last_user_msg_at: new Date().toISOString(),
  paused_until: new Date(Date.now() + 600000).toISOString() }], 'Baca Akun': [], 'Baca Halaman FB': [page()], 'Baca Billing': kreator, 'Baca Usage': [],
  'Baca Follow Up Pending': [fuP] }, api.http)
check('follow-up tidak dikirim & tetap pending selama jeda', !api.calls.length && !out.some((x) => x.kind === 'update'), { out, calls: api.calls })

console.log(`\n${pass} lolos, ${failN} gagal`)
process.exit(failN ? 1 : 0)
