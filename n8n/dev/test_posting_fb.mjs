#!/usr/bin/env node
// Uji unit posting ke Page Facebook: code/post_route.js (API) + code/post_worker.js (antrean) dengan Graph API tiruan
// yang menyimpan keadaan post, foto, dan video.   node dev/test_posting_fb.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const require = createRequire(import.meta.url)
const src = (f) => fs.readFileSync(path.join(CODE, f), 'utf8').replace(/^\/\/#include (\S+)$/gm, (_, g) => fs.readFileSync(path.join(CODE, g), 'utf8'))
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 900))) }

const GID = 'u_' + 'a'.repeat(24), OTHER = 'u_' + 'b'.repeat(24)
const P1 = '110000000000001', P2 = '110000000000002'
const future = new Date(Date.now() + 30 * 86400000).toISOString()
const SETTINGS = [['public_url', 'https://wanychat.test'], ['fb_app_id', '42'], ['fb_app_secret', 'rahasia'], ['s3_endpoint', 'https://acc.r2.cloudflarestorage.com'], ['s3_region', 'auto'],
  ['s3_bucket', 'wany-media'], ['s3_access_key', 'AKIAEXAMPLEKEY12345'], ['s3_secret_key', 'secretsecretsecretsecret'], ['media_public_base', 'https://media.remot.in']].map(([key, value]) => ({ key, value }))
const SCOPE = 'pages_show_list,pages_messaging,pages_read_engagement'
const page = (id = P1, extra = {}) => ({ id: Number(id.slice(-1)), page_id: id, name: 'Toko ' + id.slice(-1), owner_id: GID, access_token: 'ptok' + id.slice(-1), token_error: '',
  scope: SCOPE + ',pages_manage_posts', connected_at: '2026-11-0' + id.slice(-1) + 'T00:00:00Z', ...extra })

function fake() {
  const f = { calls: [], posts: [], videos: {}, next: 500, fail: {}, hang: {}, scopes: [SCOPE, 'pages_manage_posts'].join(',').split(','), granular: null, valid: true, debugDown: false, uploadDone: true }
  f.http = async (o) => {
    const json = (statusCode, body) => ({ statusCode, body, headers: {} })
    const q = o.qs || {}, b = o.body || {}
    if (o.url.startsWith('https://rupload.facebook.com/video-upload/')) {
      const id = o.url.split('/').pop()
      f.calls.push({ m: 'POST', p: 'rupload/' + id, headers: o.headers })
      if (f.fail.upload) return json(400, f.fail.upload)
      if (f.uploadDone) f.videos[id].uploading = 'complete'
      if (f.hang.upload) { f.hang.upload = false; throw new Error('timeout of 25000ms exceeded') }
      return json(200, { success: true })
    }
    const p = o.url.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, '')
    if (p === o.url) return json(404, { error: { message: 'host lain ' + o.url } })
    f.calls.push({ m: o.method, p, q, b })
    if (p === '/debug_token') return f.debugDown ? json(500, { error: { message: 'down', code: 2 } })
      : json(200, { data: { is_valid: f.valid, scopes: f.scopes, ...(f.granular ? { granular_scopes: f.granular } : {}) } })
    if (!String(q.access_token).startsWith('ptok')) return json(400, { error: { message: 'token salah', code: 190 } })
    const edge = o.method + ' ' + p.replace(/^\/\d+(_\d+)?/, '')
    if (f.fail[edge]) return json(400, { error: f.fail[edge] })
    const pid = p.split('/')[1]
    const addPost = (message) => { const id = pid + '_' + f.next++; f.posts.push({ id, message, created_time: new Date().toISOString() }); return id }
    const lost = () => { if (f.hang[edge]) { f.hang[edge] = false; throw new Error('timeout of 25000ms exceeded') } }
    if (edge === 'POST /photos') {
      const id = String(f.next++)
      if (b.published === false) return json(200, { id })
      const post_id = addPost(b.caption); lost()
      return json(200, { id, post_id })
    }
    if (edge === 'POST /feed') { const id = addPost(b.message); lost(); return json(200, { id }) }
    if (edge === 'POST /videos') {
      const id = String(f.next++)
      f.videos[id] = { id, page: pid, description: b.description, created_time: new Date().toISOString(), uploading: 'complete', processing: 'in_progress', publishing: 'not_started', video_status: 'processing' }
      lost(); return json(200, { id })
    }
    if (edge === 'POST /video_reels' && q.upload_phase === 'start') {
      const id = String(f.next++)
      f.videos[id] = { id, page: pid, reel: true, created_time: new Date().toISOString(), uploading: 'not_started', processing: 'not_started', publishing: 'not_started', video_status: 'processing', finished: 0 }
      return json(200, { video_id: id, upload_url: 'https://rupload.facebook.com/video-upload/v23.0/' + id })
    }
    if (edge === 'POST /video_reels') {
      const v = f.videos[q.video_id]
      if (v.uploading !== 'complete') return json(400, { error: { message: 'video belum diunggah', code: 100 } })
      v.finished++; v.description = q.description; v.state = q.video_state; v.publishing = 'in_progress'; lost()
      return json(200, { success: true })
    }
    if (edge === 'GET /posts') return json(200, { data: f.posts.slice().reverse() })
    if (edge === 'GET /videos') return json(200, { data: Object.values(f.videos).reverse() })
    const v = f.videos[pid]
    if (v) return json(200, { id: v.id, permalink_url: '/reel/' + v.id + '/', ...(v.post_id ? { post_id: v.post_id } : {}), status: { video_status: v.video_status,
      uploading_phase: { status: v.uploading }, processing_phase: { status: v.processing, ...(v.error ? { error: { message: v.error } } : {}) }, publishing_phase: { status: v.publishing } } })
    if (f.posts.some((x) => x.id === pid)) return json(200, { permalink_url: 'https://www.facebook.com/' + pid + '/lihat' })
    return json(404, { error: { message: 'unknown ' + o.method + ' ' + p, code: 100 } })
  }
  f.count = (m, re) => f.calls.filter((c) => c.m === m && re.test(c.p)).length
  f.ready = (id) => Object.assign(f.videos[id], { processing: 'complete', publishing: 'complete', video_status: 'ready', post_id: '77' + id })
  return f
}
async function run(file, nodes, http) {
  const $ = (name) => {
    if (!(name in nodes)) throw new Error('node tidak ada di fixture: ' + name)
    const items = nodes[name].map((json) => ({ json }))
    return { first: () => items[0] || { json: {} }, all: () => items }
  }
  const fn = new AsyncFunction('$', '$input', 'require', src(file))
  return (await fn.call({ helpers: { httpRequest: http } }, $, { all: () => [], first: () => ({ json: {} }) }, require)).map((i) => i.json)
}
const media = (id, extra = {}) => ({ id: 1, media_id: id, owner_id: GID, kind: 'image', mime: 'image/jpeg', obj_key: 'p/' + id + '.jpg', size: 500000, width: 1080, height: 1350, duration: 0, fps: 0,
  status: 'ready', post_id: '', expires_at: future, createdAt: new Date().toISOString(), ...extra })
const vid = (id, extra = {}) => media(id, { kind: 'video', mime: 'video/mp4', obj_key: 'p/' + id + '.mp4', size: 20000000, width: 1080, height: 1920, duration: 30, fps: 30, video_codec: 'avc1', audio_codec: 'mp4a', ...extra })
const api = async (action, payload, st = {}, f = fake()) => {
  const out = await run('post_route.js', {
    'Webhook Posting': [{ body: { action, payload }, headers: { origin: 'https://wanychat.test' } }], 'Baca Settings': SETTINGS.filter((s) => !(st.without || []).includes(s.key)),
    'Cari Sesi': [{ token: 'h', user_id: 'u1', expires_at: future }], 'Baca User': [{ id: 1, uid: 'u1', group_id: GID, email: 'a@b.c' }], 'Baca Beta': [], 'Baca Akun Grup': [], 'Baca TikTok Grup': [],
    'Baca Halaman FB Grup': st.fb ?? [page()], 'Baca Billing': st.billing ?? [{ id: 1, account_id: GID, plan: 'pro', period_end: future }],
    'Baca Posting': st.posts || [], 'Baca Target': st.targets || [], 'Baca Media': st.media || [],
  }, f.http)
  return { main: out[0], res: out[0].response, f }
}

console.log('API: Page sebagai tujuan')
let r = await api('post.config', {})
let d = r.res.accounts[0]
check('Page dengan izin pages_manage_posts bisa dipilih (nama Page, tanpa kuota harian)', d.type === 'facebook' && d.id === P1 && d.username === 'Toko 1' && d.can_publish && d.quota === null, r.res.accounts)
check('token Page diperiksa dengan token app, tidak ikut terkirim ke browser', r.f.calls[0].p === '/debug_token' && r.f.calls[0].q.access_token === '42|rahasia' && r.f.calls[0].q.input_token === 'ptok1' && !JSON.stringify(r.res).includes('ptok1'), r.f.calls)
let f = fake(); f.scopes = SCOPE.split(',')
r = await api('post.config', {}, {}, f); d = r.res.accounts[0]
check('izin posting belum ada -> need_auth + alasan', !d.can_publish && d.need_auth && /Izinkan posting/.test(d.reason), d)
f = fake(); f.granular = [{ scope: 'pages_manage_posts', target_ids: [P2] }]
r = await api('post.config', {}, {}, f)
check('izin posting hanya untuk Page lain -> need_auth', !r.res.accounts[0].can_publish && r.res.accounts[0].need_auth, r.res.accounts)
f = fake(); f.valid = false
r = await api('post.config', {}, {}, f)
check('token mati -> hubungkan ulang', !r.res.accounts[0].can_publish && r.res.accounts[0].need_auth && /terputus/.test(r.res.accounts[0].reason), r.res.accounts)
f = fake(); f.debugDown = true
r = await api('post.config', {}, { fb: [page(), page(P2, { scope: SCOPE })] }, f)
check('Graph API tidak menjawab -> pakai izin yang tersimpan', r.res.accounts[0].can_publish && !r.res.accounts[1].can_publish, r.res.accounts)
r = await api('post.config', {}, { fb: [page(), page(P2)], billing: [] })
check('paket Gratis: Page ke-2 tidak aktif', r.res.accounts[0].can_publish && !r.res.accounts[1].can_publish && /tidak aktif/.test(r.res.accounts[1].reason), r.res.accounts)
r = await api('post.config', {}, { fb: [page(P1, { owner_id: OTHER })] })
check('Page milik grup lain tidak terlihat', r.res.accounts.length === 0, r.res.accounts)

console.log('API: post.create')
const T = [{ type: 'facebook', id: P1 }]
const make = async (m, extra = {}, st = {}, fk) => api('post.create', { media_ids: m.map((x) => x.media_id), caption: 'Halo', targets: T, ...extra }, { media: m, ...st }, fk)
const kindOf = async (m) => { const x = await make(m); return x.main.route === 'post_create' ? x.main.targets[0].kind : x.res.error }
check('foto -> image', await kindOf([media('a')]) === 'image')
check('foto 9:16 (ditolak Instagram) diterima Facebook', await kindOf([media('a', { width: 1080, height: 1920 })]) === 'image')
check('2 foto -> carousel (album)', await kindOf([media('a'), media('b')]) === 'carousel')
check('video 9:16 30 detik -> reels', await kindOf([vid('v')]) === 'reels')
check('video 9:16 lebih dari 90 detik -> video biasa', await kindOf([vid('v', { duration: 120 })]) === 'video')
check('video lanskap -> video biasa', await kindOf([vid('v', { width: 1920, height: 1080 })]) === 'video')
check('video 9:16 di bawah 540 px -> video biasa', await kindOf([vid('v', { width: 480, height: 854 })]) === 'video')
r = await make([media('a'), vid('v')])
check('album berisi video ditolak dengan nama Page', !r.res.ok && /Facebook Toko 1 · Facebook tidak menerima album berisi video/.test(r.res.error), r.res)
r = await make(Array.from({ length: 11 }, (_, i) => media('a' + i)))
check('11 foto ditolak', !r.res.ok && /maksimal 10 foto/.test(r.res.error), r.res)
r = await make([vid('v', { duration: 1300 })])
check('video lebih dari 20 menit ditolak', !r.res.ok && /20 menit/.test(r.res.error), r.res)
f = fake(); f.scopes = SCOPE.split(',')
r = await make([media('a')], {}, {}, f)
check('tanpa izin posting ditolak server', !r.res.ok && /izin posting/.test(r.res.error), r.res)
r = await make([media('a')], { targets: [{ type: 'facebook', id: P2 }] })
check('Page yang tidak terhubung ditolak', !r.res.ok && /Facebook · akun tidak ditemukan/.test(r.res.error), r.res)
const reels30 = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, post_id: 'p' + i, owner_id: GID, platform: 'facebook', kind: 'reels', account_id: P1, status: 'published', scheduled_at: new Date().toISOString(), createdAt: new Date().toISOString() }))
r = await make([vid('v')], {}, { targets: reels30 })
check('batas 30 Reels per 24 jam', !r.res.ok && /30 Reels per 24 jam/.test(r.res.error), r.res)
r = await make([media('a')], {}, { targets: reels30 })
check('batas Reels tidak menahan foto', r.main.route === 'post_create', r.res)

console.log('Worker')
const target = (kind, extra = {}, list) => ({ id: 1, post_id: 'pst1', owner_id: GID, platform: 'facebook', account_id: P1, username: 'Toko 1', kind, caption: 'Promo hari ini',
  media: JSON.stringify(list || [{ media_id: 'm', kind: ['image', 'carousel'].includes(kind) ? 'image' : 'video', url: 'https://media.remot.in/p/m' }]), options: '{}', status: 'queued', container_id: '', children: '',
  publish_id: '', media_id: '', permalink: '', note: '', tries: 0, scheduled_at: new Date(Date.now() - 1000).toISOString(), next_at: new Date(Date.now() - 1000).toISOString(), createdAt: new Date().toISOString(), ...extra })
const work = async (t, f, fb = [page()]) => {
  const out = await run('post_worker.js', { 'Baca Settings': SETTINGS, 'Baca Target Aktif': [t], 'Baca Akun IG': [], 'Baca Akun TikTok': [], 'Baca Halaman FB': fb, 'Baca Produk Gambar': [], 'Baca Metode Gambar': [], 'Baca Media Kedaluwarsa': [] }, f.http)
  const { kind, ...u } = out.filter((x) => x.kind === 'target').pop() || {}
  return Object.assign({}, t, u, { next_at: new Date(Date.now() - 1000).toISOString(), out })
}
const done = (t) => t.status === 'published'
const ago = (min) => new Date(Date.now() - min * 60000).toISOString()

f = fake(); let t = await work(target('image'), f)
let c = f.calls.find((x) => x.p === '/' + P1 + '/photos')
check('foto: /photos dengan url + caption, langsung terbit', done(t) && c.b.url === 'https://media.remot.in/p/m' && c.b.caption === 'Promo hari ini' && c.b.published === true, { t, c })
check('foto: ID post "<page>_<post>" + permalink + log aktivitas Page', t.media_id === f.posts[0].id && t.permalink.endsWith('/lihat') && t.out.some((x) => x.kind === 'log' && x.type === 'post_published' && x.account_id === P1 && x.media_id === t.media_id), t)
f = fake(); f.hang['POST /photos'] = true; t = await work(target('image'), f)
check('foto: jawaban hilang tapi post sudah terbit -> ditemukan, tidak dobel', done(t) && t.media_id === f.posts[0].id && f.posts.length === 1, t)
f = fake(); const h0 = f.http; f.http = async (o) => { if (/\/photos$/.test(o.url)) throw new Error('timeout'); return h0(o) }
f.posts.push({ id: P1 + '_1', message: 'Promo hari ini', created_time: ago(600) }, { id: P1 + '_2', message: 'Post lain', created_time: new Date().toISOString() })
t = await work(target('image'), f)
check('foto: jawaban hilang & post tidak ada -> gagal dengan peringatan cek Page (post lama tidak keliru dipakai)', t.status === 'failed' && t.retryable && /Cek Page dulu/.test(t.error), t)
f = fake(); f.fail['POST /photos'] = { message: '(#200) requires pages_manage_posts permission', code: 200 }; t = await work(target('image'), f)
check('izin dicabut -> pesan Izinkan posting', t.status === 'failed' && !t.retryable && /Izinkan posting/.test(t.error) && t.out.some((x) => x.type === 'post_failed'), t)
f = fake(); f.fail['POST /photos'] = { message: 'Duplicate status message', code: 506 }; t = await work(target('image'), f)
check('isi sama persis -> pesan ubah caption', t.status === 'failed' && /Ubah caption/.test(t.error), t)
t = await work(target('image'), fake(), [page(P1, { owner_id: OTHER })])
check('Page sudah pindah akun -> gagal', t.status === 'failed' && /dilepas/.test(t.error), t)

const three = [1, 2, 3].map((i) => ({ media_id: 'm' + i, kind: 'image', url: 'https://media.remot.in/p/m' + i }))
f = fake(); t = await work(target('carousel', {}, three), f)
c = f.calls.find((x) => x.p === '/' + P1 + '/feed')
check('album: 3 foto belum terbit lalu satu post /feed, urutan terjaga', done(t) && f.posts.length === 1 && f.calls.filter((x) => x.p === '/' + P1 + '/photos').every((x) => x.b.published === false)
  && c.b.message === 'Promo hari ini' && JSON.stringify(c.b.attached_media.map((x) => x.media_fbid)) === JSON.stringify(['500', '501', '502']), { t, c })
f = fake(); t = await work(target('carousel', { status: 'processing', started_at: ago(1), children: '["9","8"]' }, three), f)
check('album: lanjutan putaran tidak mengunggah foto lagi', done(t) && f.count('POST', /photos/) === 0 && f.count('POST', /feed/) === 1, f.calls)
f = fake(); f.hang['POST /feed'] = true; t = await work(target('carousel', {}, three), f)
check('album: jawaban hilang -> ditemukan, tidak dobel', done(t) && f.posts.length === 1, t)

f = fake(); t = await work(target('reels'), f)
const vId = t.container_id
c = f.calls.find((x) => x.p.startsWith('rupload/'))
check('Reels: mulai, unggah dari URL dengan token di header, minta terbit', t.status === 'processing' && t.publish_id === vId && c.headers.file_url === 'https://media.remot.in/p/m' && c.headers.Authorization === 'OAuth ptok1'
  && f.videos[vId].state === 'PUBLISHED' && f.videos[vId].description === 'Promo hari ini', { t, c })
t = await work(t, f)
check('Reels: masih diproses -> menunggu, tidak diterbitkan ulang', t.status === 'processing' && f.videos[vId].finished === 1, t)
f.ready(vId); t = await work(t, f)
check('Reels: selesai -> ID post lengkap + tautan Facebook', done(t) && t.media_id === P1 + '_77' + vId && t.permalink === 'https://www.facebook.com/reel/' + vId + '/', t)
f = fake(); f.hang['POST /video_reels'] = true
const h1 = f.http; let started = false
f.http = async (o) => { if (/video_reels$/.test(o.url) && !started) { started = true; f.hang['POST /video_reels'] = false; const x = await h1(o); f.hang['POST /video_reels'] = true; return x } return h1(o) }
t = await work(target('reels'), f)
check('Reels: jawaban terbit hilang -> publish_id kosong', t.status === 'processing' && t.container_id && !t.publish_id, t)
t = await work(t, f)
check('Reels: putaran berikutnya melihat sudah terbit -> tidak minta terbit lagi', f.videos[t.container_id].finished === 1 && t.status === 'processing', f.videos)
f = fake(); f.uploadDone = false; f.hang.upload = true; t = await work(target('reels'), f)
check('Reels: unggahan terputus -> dicoba lagi pada video yang sama', t.status === 'processing' && !t.publish_id && f.videos[t.container_id].finished === 0, t)
f.uploadDone = true; t = await work(t, f)
check('Reels: unggah ulang berhasil -> diterbitkan sekali', t.publish_id === t.container_id && Object.keys(f.videos).length === 1 && f.videos[t.container_id].finished === 1, { t, v: f.videos })
f = fake(); f.fail.upload = { debug_info: { retriable: false, type: 'ProcessingFailedError', message: 'Request processing failed' } }; t = await work(target('reels'), f)
check('Reels: file ditolak saat unggah -> gagal', t.status === 'failed' && /processing failed/.test(t.error), t)
f = fake(); t = await work(target('reels'), f); f.videos[t.container_id].error = 'Resolution too low'; t = await work(t, f)
check('Reels: gagal diproses Facebook -> alasan tampil', t.status === 'failed' && /Resolution too low/.test(t.error), t)

f = fake(); t = await work(target('video'), f)
c = f.calls.find((x) => x.p === '/' + P1 + '/videos')
check('video biasa: /videos dengan file_url + description', t.status === 'processing' && c.b.file_url === 'https://media.remot.in/p/m' && c.b.description === 'Promo hari ini', { t, c })
Object.assign(f.videos[t.container_id], { video_status: 'ready', processing: 'complete', publishing: 'complete' }); t = await work(t, f)
check('video: terbit tapi post_id belum ada -> ditunggu', t.status === 'processing' && /^complete:/.test(t.note), t)
let t2 = await work({ ...t, note: 'complete:' + ago(6) }, f)
check('video: 5 menit tanpa post_id -> terbit dengan catatan', done(t2) && !t2.media_id && /belum diberikan/.test(t2.note) && t2.permalink.includes('/reel/'), t2)
f.videos[t.container_id].post_id = P1 + '_4242'; t = await work(t, f)
check('video: post_id yang sudah lengkap tidak digandakan', done(t) && t.media_id === P1 + '_4242', t)
f = fake(); f.hang['POST /videos'] = true; t = await work(target('video'), f)
check('video: jawaban hilang -> menunggu tanpa ID', t.status === 'processing' && !t.container_id, t)
t = await work(t, f)
check('video: ditemukan di Page, tidak diunggah dua kali', t.container_id === Object.keys(f.videos)[0] && f.count('POST', /\/videos$/) === 1, { t, calls: f.calls })
f = fake(); t = await work(target('video', { status: 'processing', started_at: ago(11) }), f)
check('video: 10 menit tidak ditemukan -> gagal dengan peringatan', t.status === 'failed' && /Cek Page dulu/.test(t.error), t)
f = fake(); t = await work(target('video', { status: 'processing', started_at: ago(31), container_id: '5', publish_id: '5' }), f)
check('video: lebih dari 30 menit -> gagal', t.status === 'failed' && /30 menit/.test(t.error), t)

console.log(`\n${pass} lulus, ${failN} gagal`)
process.exit(failN ? 1 : 0)
