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

function engineFixture({ body, secret = FB_SECRET, rules = [rule(1)], pages = [page()], ig = [], billing = kreator, usage = [], credits = [], extraSettings = [] }) {
  const raw = JSON.stringify(body)
  const signature = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex')
  return {
    'Webhook IG Event': { body }, 'Ambil Body Mentah': { raw, signature }, 'Cek Tanda Tangan': { key: 'k1' },
    'Baca Settings': settings.concat(extraSettings), 'Baca Akun': ig, 'Baca Akun TikTok': [], 'Baca Halaman FB': pages, 'Baca Rules': rules,
    'Baca Billing': billing, 'Baca Usage': usage, 'Baca Kredit': credits,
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
const aiOut = await run('engine_ai_send.js', { 'Baca Settings': settings, 'Baca Akun': [], 'Baca Halaman FB': [page()], 'Rute Aksi': [ai] }, api.http, { input: [{ text: 'Iya kak, 100% katun.' }] })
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
const oauthGraph = (pages, perms = ['pages_show_list', 'pages_messaging', 'pages_manage_metadata', 'pages_read_engagement', 'pages_manage_engagement'], extra = {}) => fakeGraph({
  'GET /oauth/access_token': (o) => ({ statusCode: 200, body: { access_token: o.qs.grant_type === 'fb_exchange_token' ? 'long' : 'short' } }),
  'GET /me/accounts': { statusCode: 200, body: { data: pages } },
  'GET /me/permissions': { statusCode: 200, body: { data: perms.map((permission) => ({ permission, status: 'granted' })) } },
  ...extra,
})
const gPage = (id, name) => ({ id, name, access_token: 'pt' + id.slice(-1), category: 'Toko', tasks: ['MODERATE', 'MESSAGING', 'MANAGE'], picture: { data: { url: 'https://scontent.fbcdn.net/' + id } } })
function cbFixture({ state = 'st1', cookie = 'st1', session = true, all = [], billing = [], query } = {}) {
  return {
    'Webhook FB Callback': { query: query || { code: 'c', state }, headers: { cookie: 'wany_fstate=' + cookie } },
    'Baca Settings FB': settings, 'Cari Sesi FB': session ? { token: 'h', user_id: GID, expires_at: future } : {}, 'Baca User FB': session ? U : {},
    'Baca Semua Halaman FB': all, 'Baca Billing FB': billing,
  }
}
api = oauthGraph([gPage(PAGE, 'Toko 1')])
let r = (await run('fb_callback.js', cbFixture(), api.http))[0]
check('Page baru -> milik grup user, webhook berlangganan', r.ok && r.pages.length === 1 && r.pages[0].owner_id === GID && r.pages[0].access_token === 'pt1'
  && api.find('POST', new RegExp('^/' + PAGE + '/subscribed_apps$'))[0]?.qs.subscribed_fields === 'feed,messages,messaging_postbacks', { r, calls: api.calls })
check('kembali ke #/facebook?linked=facebook&pages=1', /#\/facebook\?linked=facebook&pages=1$/.test(r.location), r.location)
check('token tukar memakai fb_app_id + fb_app_secret + redirect wany-fb-cb', api.calls[0].qs.client_secret === FB_SECRET
  && api.calls[0].qs.redirect_uri === 'https://wanychat.test/webhook/wany-fb-cb', api.calls[0])

api = oauthGraph([gPage(PAGE, 'Toko 1')])
r = (await run('fb_callback.js', cbFixture({ all: [page(PAGE, { owner_id: 'u_' + 'b'.repeat(24) })] }), api.http))[0]
check('Page milik akun Wanychat lain -> ditolak', !r.ok && /akun Wanychat lain/.test(decodeURIComponent(r.location)), r)

api = oauthGraph([gPage(PAGE, 'Toko 1'), gPage(PAGE2, 'Toko 2')])
r = (await run('fb_callback.js', cbFixture(), api.http))[0]
check('Gratis + 2 Page -> 1 ditautkan, sisanya diberi peringatan', r.ok && r.pages.length === 1 && /warn=.*Dilewati/.test(r.location), r)

api = oauthGraph([gPage(PAGE, 'Toko 1'), gPage(PAGE2, 'Toko 2')])
r = (await run('fb_callback.js', cbFixture({ all: [page(PAGE2, { connected_at: '2026-01-01T00:00:00Z', ai_persona: 'ramah' })] }), api.http))[0]
check('hubungkan ulang Page sendiri tidak memakan slot & data lama dipertahankan', r.ok && r.pages.length === 1 && r.pages[0].page_id === PAGE2
  && r.pages[0].connected_at === '2026-01-01T00:00:00Z' && r.pages[0].ai_persona === 'ramah', r)

api = oauthGraph([gPage(PAGE, 'Toko 1')], ['pages_show_list'])
r = (await run('fb_callback.js', cbFixture(), api.http))[0]
check('izin kurang -> ditolak dengan daftar izin', !r.ok && /pages_messaging/.test(decodeURIComponent(r.location)), r)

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
out = await run('sched_followup.js', { 'Baca Settings': settings, 'Baca Kontak': [{ account_id: PAGE, ig_user_id: 'psid-1', last_user_msg_at: new Date().toISOString() }],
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

console.log(`\n${pass} lolos, ${failN} gagal`)
process.exit(failN ? 1 : 0)
