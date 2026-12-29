#!/usr/bin/env node
// Uji unit menu Post: postingan terbit (lihat, ubah, hapus) + komentar di Instagram, Facebook, TikTok (code/lib_live.js lewat
// post_route.js) dengan API tiruan.   node dev/test_live.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const require = createRequire(import.meta.url)
const src = (f) => fs.readFileSync(path.join(CODE, f), 'utf8').replace(/^\/\/#include (\S+)$/gm, (_, g) => fs.readFileSync(path.join(CODE, g), 'utf8'))
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info)?.slice(0, 900))) }

const GID = 'u_' + 'a'.repeat(24), OTHER = 'u_' + 'b'.repeat(24)
const IG = '17841400000000001', PG = '110000000000001', TT = 'tt-open-1'
const FP = PG + '_501', FV = PG + '_777'
const future = new Date(Date.now() + 30 * 86400000).toISOString()
const SETTINGS = [['public_url', 'https://wanychat.test'], ['fb_app_id', '42'], ['fb_app_secret', 'rahasia'], ['tiktok_app_id', '7'], ['tiktok_secret', 's']].map(([key, value]) => ({ key, value }))
const target = (extra) => ({ id: 9, post_id: 'pst_1', owner_id: GID, platform: 'facebook', account_id: PG, username: 'Toko', status: 'published', kind: 'image', media_id: FP, container_id: '', permalink: 'x', note: '',
  createdAt: new Date().toISOString(), scheduled_at: new Date().toISOString(), ...extra })

// handler(kunci, o) -> badan jawaban, atau { $err: {...}, $status }
async function api(action, payload, handler = () => ({}), st = {}) {
  const calls = []
  const http = async (o) => {
    const p = o.url.replace(/^https:\/\/(graph\.instagram\.com|graph\.facebook\.com)\/v[\d.]+/, '').replace('https://business-api.tiktok.com/open_api/v1.3', '')
    calls.push({ m: o.method, p, q: o.qs || {}, b: o.body || {}, h: o.headers || {}, host: new URL(o.url).host })
    const r = await handler(o.method + ' ' + p, o)
    if (r && r.$err) return { statusCode: 400, headers: {}, body: { error: r.$err } }
    if (o.url.includes('tiktok')) return { statusCode: 200, headers: {}, body: r && r.$tt ? r.$tt : { code: 0, message: 'OK', data: r || {} } }
    return { statusCode: 200, headers: {}, body: r }
  }
  const nodes = {
    'Webhook Posting': [{ body: { action, payload }, headers: { origin: 'https://wanychat.test' } }], 'Baca Settings': SETTINGS,
    'Cari Sesi': [{ token: 'h', user_id: 'u1', expires_at: future }], 'Baca User': [{ id: 1, uid: 'u1', group_id: GID, email: 'a@b.c' }], 'Baca Beta': [],
    'Baca Akun Grup': [{ id: 1, ig_user_id: IG, username: 'toko.ig', access_token: 'igtok', owner_id: GID, connected_at: '2026-01-01' }],
    'Baca TikTok Grup': [{ id: 1, open_id: TT, username: 'toko.tt', access_token: 'tttok', refresh_token: 'rt', token_expires_at: st.ttExpired ? '2020-01-01T00:00:00Z' : future, owner_id: GID }],
    'Baca Halaman FB Grup': [{ id: 1, page_id: PG, name: 'Toko', access_token: 'ptok', owner_id: st.fbOwner || GID, scope: 'pages_manage_posts' }],
    'Baca Billing': [], 'Baca Posting': st.posts || [], 'Baca Target': st.targets || [], 'Baca Media': [],
  }
  const $ = (name) => { const items = (nodes[name] || (() => { throw new Error('node: ' + name) })()).map((json) => ({ json })); return { first: () => items[0] || { json: {} }, all: () => items } }
  const out = (await new AsyncFunction('$', '$input', 'require', src('post_route.js')).call({ helpers: { httpRequest: http } }, $, { all: () => [] }, require)).map((i) => i.json)
  return { main: out[0], res: out[0].response, out, calls }
}
const ig = (x) => ({ type: 'instagram', id: IG, ...x }), fb = (x) => ({ type: 'facebook', id: PG, ...x }), tt = (x) => ({ type: 'tiktok', id: TT, ...x })

console.log('Daftar postingan')
let r = await api('live.list', ig(), () => ({ data: [
  { id: '1801', caption: 'Halo', media_type: 'IMAGE', media_url: 'https://a/x.jpg', permalink: 'https://ig/p', timestamp: '2026-12-01T10:00:00+0000', comments_count: 3, like_count: 9, is_comment_enabled: true },
  { id: '1802', media_type: 'VIDEO', media_url: 'https://a/x.mp4', timestamp: '2026-12-01T10:00:00+0000', comments_count: 0 }], paging: { next: 'x', cursors: { after: 'CUR' } } }))
check('Instagram: bentuk seragam, kursor, status komentar', r.res.ok && r.res.cursor === 'CUR' && r.res.posts[0].comments === 3 && r.res.posts[0].comments_enabled === true && r.res.posts[0].created_at === '2026-12-01T10:00:00.000Z', r.res)
check('Instagram: tidak bisa diubah / dihapus; video tanpa thumbnail tidak memakai file video sebagai gambar', !r.res.posts[0].can_edit && !r.res.posts[0].can_delete && r.res.posts[1].thumb === '' && r.res.posts[1].likes === null, r.res.posts)
check('token tidak ikut ke browser', !JSON.stringify(r.res).includes('igtok'))
r = await api('live.list', ig(), (k, o) => (/is_comment_enabled/.test(o.qs.fields) ? { $err: { code: 100, message: 'nonexisting field' } } : { data: [] }))
check('Instagram: kolom status komentar ditolak -> daftar tetap tampil', r.res.ok && r.calls.length === 2, r.calls)
r = await api('live.list', fb({ cursor: 'C1' }), () => ({ data: [{ id: FP, message: 'Promo', full_picture: 'https://f/x.jpg', created_time: '2026-12-01T10:00:00+0000', comments: { summary: { total_count: 4 } }, reactions: { summary: { total_count: 7 } } }, { id: PG + '_502', message: 'Dari luar' }] }), { targets: [target()] })
check('Facebook: post Wanychat bisa diubah, post luar hanya dihapus', r.res.posts[0].can_edit && r.res.posts[0].via === 'pst_1' && !r.res.posts[1].can_edit && r.res.posts[1].can_delete && r.res.posts[1].kind === 'text', r.res)
check('Facebook: jumlah komentar & reaksi, kursor diteruskan', r.res.posts[0].comments === 4 && r.res.posts[0].likes === 7 && r.res.posts[1].comments === null && r.calls[0].q.after === 'C1', r.res)
r = await api('live.list', fb(), (k, o) => (/reactions/.test(o.qs.fields) ? { $err: { code: 10, message: 'permission' } } : { data: [{ id: FP }] }))
check('Facebook: izin jumlah tidak ada -> daftar tetap tampil', r.res.ok && r.res.posts.length === 1, r.res)
r = await api('live.list', fb(), () => ({ $err: { code: 190, message: 'expired' } }))
check('Facebook: token mati -> hubungkan ulang, tanpa percobaan kedua', !r.res.ok && /Hubungkan ulang/.test(r.res.error) && r.calls.length === 1, r)
r = await api('live.list', tt(), () => ({ videos: [{ item_id: '7001', caption: 'Vid', create_time: 1766000000, likes: 2, comments: 5, video_views: 900, share_url: 'https://t/x' }], has_more: true, cursor: 123 }))
check('TikTok: waktu detik Unix, tayangan, kursor', r.res.ok && r.res.cursor === '123' && r.res.posts[0].views === 900 && r.res.posts[0].created_at.startsWith('2025-12-1') && !r.res.posts[0].can_delete, r.res)
r = await api('live.list', tt(), (k) => (/refresh_token/.test(k) ? { access_token: 'baru', refresh_token: 'r2', expires_in: 86400 } : { videos: [] }), { ttExpired: true })
check('TikTok: token kedaluwarsa diperbarui dan disimpan', r.res.ok && r.out.some((x) => x.route === 'tt_update' && x.tt.access_token === 'baru') && r.calls[1].h['Access-Token'] === 'baru', r.out)
r = await api('live.list', fb(), () => ({}), { fbOwner: OTHER })
check('akun grup lain ditolak tanpa panggilan API', !r.res.ok && r.main.status === 404 && !r.calls.length, r)

console.log('Ubah & hapus')
r = await api('live.edit', fb({ post_id: FP, caption: ' Baru\r\nya ' }), () => ({ success: true }), { targets: [target()] })
check('Facebook: ubah teks post + catatan di riwayat', r.res.ok && r.calls[0].m === 'POST' && r.calls[0].p === '/' + FP && r.calls[0].b.message === 'Baru\nya' && r.main.route === 'targets_update' && /diubah/.test(r.main.updates[0].note) && r.main.updates[0].status === 'published', r)
r = await api('live.edit', fb({ post_id: FV, caption: 'Baru' }), () => ({ success: true }), { targets: [target({ media_id: FV, kind: 'reels', container_id: '888' })] })
check('Facebook: teks Reels lewat deskripsi video', r.res.ok && r.calls.length === 1 && r.calls[0].p === '/888' && r.calls[0].b.description === 'Baru', r.calls)
r = await api('live.edit', fb({ post_id: PG + '_502', caption: 'x' }), () => ({}), { targets: [target()] })
check('Facebook: post luar Wanychat tidak dikirim ke API', !r.res.ok && /dibuat lewat Wanychat/.test(r.res.error) && !r.calls.length, r)
r = await api('live.edit', fb({ post_id: FP, caption: '  ' }), () => ({}), { targets: [target()] })
check('caption kosong ditolak', !r.res.ok && !r.calls.length, r.res)
r = await api('live.edit', fb({ post_id: FP, caption: 'x' }), () => ({ $err: { code: 200, message: '(#200) requires pages_manage_posts permission' } }), { targets: [target()] })
check('Facebook: izin posting belum ada -> need_auth', !r.res.ok && r.res.need_auth === true && /Izinkan posting/.test(r.res.error), r.res)
r = await api('live.delete', fb({ post_id: FP }), () => ({ success: true }), { targets: [target()] })
check('Facebook: hapus post, riwayat ditandai dihapus', r.res.ok && r.calls[0].m === 'DELETE' && r.calls[0].p === '/' + FP && r.main.updates[0].status === 'deleted' && r.main.updates[0].id === 9, r)
r = await api('live.delete', fb({ post_id: PG + '_502' }), () => ({ success: true }))
check('Facebook: post luar Wanychat juga bisa dihapus', r.res.ok && r.main.route === 'direct', r)
r = await api('live.delete', fb({ post_id: FP }), () => ({ $err: { code: 100, error_subcode: 33, message: 'does not exist' } }), { targets: [target()] })
check('Facebook: sudah tidak ada -> riwayat tetap ditandai', !r.res.ok && r.res.gone && r.main.updates[0].status === 'deleted', r)
r = await api('live.delete', fb({ post_id: FP }), () => ({ $err: { code: 1, message: 'x' } }), { targets: [target()] })
check('Facebook: gagal hapus -> riwayat tidak berubah', !r.res.ok && r.main.route === 'direct', r)
r = await api('live.delete', fb({ post_id: '999_501' }), () => ({}))
check('Facebook: ID post Page lain ditolak', !r.res.ok && !r.calls.length, r)
for (const [n, q] of [['Instagram', ig({ post_id: '18012345' })], ['TikTok', tt({ post_id: '7001234' })]]) {
  r = await api('live.delete', q); const e = await api('live.edit', { ...q, caption: 'x' })
  check(n + ': ubah & hapus ditolak dengan penjelasan, tanpa panggilan API', !r.res.ok && !e.res.ok && r.res.error.includes('aplikasi ' + n) && !r.calls.length && !e.calls.length, [r.res, e.res])
}
r = await api('live.comments', ig({ post_id: '18012345', enabled: false }), () => ({ success: true }))
check('Instagram: matikan komentar', r.res.ok && r.res.comments_enabled === false && r.calls[0].q.comment_enabled === 'false', r)
r = await api('post.list', {}, () => ({}), { posts: [{ id: 1, post_id: 'pst_1', owner_id: GID, media: '[]' }], targets: [target({ status: 'deleted' }), target({ id: 10, platform: 'instagram' })] })
check('status posting: satu dihapus, sisanya terbit -> terbit', r.res.posts[0].status === 'published', r.res)
r = await api('post.list', {}, () => ({}), { posts: [{ id: 1, post_id: 'pst_1', owner_id: GID, media: '[]' }], targets: [target({ status: 'deleted' })] })
check('status posting: semua dihapus -> deleted', r.res.posts[0].status === 'deleted', r.res)

console.log('Komentar')
r = await api('comments.list', ig({ post_id: '18012345' }), () => ({ data: [{ id: '1790001', text: 'harga?', username: 'budi', from: { id: '5', username: 'budi' }, timestamp: '2026-12-01T10:00:00+0000', like_count: 1, hidden: true,
  replies: { data: [{ id: '1790003', text: 'b', username: 'budi', timestamp: '2026-12-01T12:00:00+0000' }, { id: '1790002', text: 'a', username: 'toko.ig', timestamp: '2026-12-01T11:00:00+0000' }] } }] }))
let c = r.res.comments[0]
check('Instagram: komentar + balasan urut waktu, milik sendiri dikenali', c.hidden && c.username === 'budi' && !c.own && c.reply_count === 2 && c.replies[0].own && !c.replies[0].can_hide && !c.replies[1].own && r.calls[0].host === 'graph.instagram.com', c)
// Bentuk asli API (dilihat di produksi 29 Des 2026): balasan ada di dalam replies tanpa username DAN di daftar utama dengan username
const dup = (extra) => ({ data: [{ id: '1790010', text: 'cek DM', username: 'toko.ig', from: { id: IG }, timestamp: '2026-12-01T11:00:00+0000', ...extra },
  { id: '1790011', text: 'info', username: 'sari', timestamp: '2026-12-01T10:00:00+0000', replies: { data: [{ id: '1790010', text: 'cek DM', timestamp: '2026-12-01T11:00:00+0000' }] } }] })
const once = (x) => x.length === 1 && x[0].id === '1790011' && x[0].replies.length === 1 && x[0].replies[0].own && x[0].replies[0].username === 'toko.ig'
r = await api('comments.list', ig({ post_id: '18012345' }), () => dup({ parent_id: '1790011' }))
check('Instagram: balasan tidak tampil dua kali, namanya dilengkapi', once(r.res.comments) && r.calls.length === 1, r.res)
r = await api('comments.list', ig({ post_id: '18012345' }), (k, o) => (o.qs.fields.includes('parent_id') ? { $err: { code: 100, message: 'nonexisting field' } } : dup()))
check('Instagram: parent_id ditolak -> dibaca ulang tanpa itu', once(r.res.comments) && r.calls.length === 2, r.res)
r = await api('comments.list', ig({ post_id: '18012345' }), () => ({ data: [{ id: '1790010', text: 'cek DM', username: 'toko.ig', parent_id: '1790011' }] }))
check('Instagram: balasan yang induknya di halaman lain tidak jadi komentar utama', r.res.comments.length === 0, r.res)
r = await api('comments.list', fb({ post_id: FP }), () => ({ data: [{ id: '501_1001', message: 'info', from: { id: '9', name: 'Sari' }, comment_count: 2, is_hidden: false, can_hide: true, can_remove: true }, { id: '501_1002', message: 'x', can_hide: false }] }))
check('Facebook: komentar teratas terbaru dulu, tanpa nama tetap tampil', r.res.comments[0].name === 'Sari' && r.res.comments[0].more_replies && r.res.comments[1].name === '' && !r.res.comments[1].can_hide && r.calls[0].q.order === 'reverse_chronological', r)
r = await api('comments.list', tt({ post_id: '7001234' }), () => ({ comments: [{ comment_id: '71001', text: 'mau', display_name: 'Tika', username: 'tika', replies: 5, status: 'PUBLIC', create_time: '1766000000', owner: false, reply_list: [{ comment_id: '71002', text: 'cek ya', owner: true }] },
  { comment_id: '71002', parent_comment_id: '71001', text: 'cek ya', owner: true }], has_more: false }))
c = r.res.comments
check('TikTok: balasan masuk ke induknya; hanya milik sendiri yang bisa dihapus', c.length === 1 && c[0].reply_count === 5 && c[0].more_replies && c[0].replies[0].own && c[0].replies[0].can_delete && !c[0].can_delete && c[0].can_hide, c)
r = await api('comments.replies', tt({ post_id: '7001234', comment_id: '71001' }), () => ({ comments: [{ comment_id: '71002', text: 'cek' }] }))
check('TikTok: semua balasan', r.res.ok && r.res.replies.length === 1 && r.calls[0].p === '/business/comment/reply/list/' && r.calls[0].q.comment_id === '71001', r)
const act = { instagram: [ig, '18012345', '1790001'], facebook: [fb, FP, '501_1001'], tiktok: [tt, '7001234', '71001'] }
const want = {
  instagram: { reply: 'POST /1790001/replies', hide: 'POST /1790001', delete: 'DELETE /1790001' },
  facebook: { reply: 'POST /501_1001/comments', hide: 'POST /501_1001', delete: 'DELETE /501_1001' },
  tiktok: { reply: 'POST /business/comment/reply/create/', hide: 'POST /business/comment/hide/', delete: 'POST /business/comment/delete/' },
}
for (const [pf, [mk, post_id, comment_id]] of Object.entries(act)) for (const a of ['reply', 'hide', 'delete']) {
  r = await api('comments.' + a, mk({ post_id, comment_id, text: 'Siap kak' }), () => ({ success: true, id: '1' }))
  check(pf + ': ' + a + ' -> ' + want[pf][a], r.res.ok && r.calls.length === 1 && r.calls[0].m + ' ' + r.calls[0].p === want[pf][a], r)
}
r = await api('comments.hide', ig({ post_id: '18012345', comment_id: '1790001', hide: false }), () => ({ success: true }))
check('tampilkan lagi komentar', r.calls[0].q.hide === 'false', r.calls)
r = await api('comments.reply', tt({ post_id: '7001234', comment_id: '71001', text: 'x'.repeat(151) }))
check('balasan TikTok lebih dari 150 karakter ditolak, bukan dipotong', !r.res.ok && /150/.test(r.res.error) && !r.calls.length, r)
r = await api('comments.delete', fb({ post_id: FP, comment_id: '../me' }))
check('ID komentar aneh ditolak', !r.res.ok && !r.calls.length, r)
r = await api('comments.list', ig({ post_id: '18012345' }), () => ({ $err: { code: 10, message: 'permission' } }))
check('Instagram: izin komentar belum ada -> pesan jelas', !r.res.ok && /izin mengelola komentar/.test(r.res.error), r.res)
r = await api('comments.delete', tt({ post_id: '7001234', comment_id: '71001' }), () => ({ $tt: { code: 40002, message: 'cannot delete' } }))
check('TikTok: galat diteruskan', !r.res.ok && /TikTok: cannot delete/.test(r.res.error), r.res)

console.log(`\n${pass} lulus, ${failN} gagal`)
process.exit(failN ? 1 : 0)
