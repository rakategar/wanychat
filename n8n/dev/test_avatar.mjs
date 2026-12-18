#!/usr/bin/env node
// Uji unit pembaruan foto profil harian: sched_refresh.js (Instagram), sched_tt_refresh.js (TikTok),
// sched_fb_check.js (Page Facebook) dengan API tiruan (tanpa n8n).
//   node dev/test_avatar.mjs
import fs from 'node:fs'
import path from 'node:path'

const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const src = (f) => fs.readFileSync(path.join(CODE, f), 'utf8').replace(/^\/\/#include (\S+)$/gm, (_, g) => fs.readFileSync(path.join(CODE, g), 'utf8'))
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
async function run(file, nodes, http, input = []) {
  const $ = (name) => { const items = (nodes[name] || []).map((json) => ({ json })); return { first: () => items[0] || { json: {} }, all: () => items } }
  const inp = input.map((json) => ({ json }))
  const fn = new AsyncFunction('$', '$input', src(file))
  return (await fn.call({ helpers: { httpRequest: http } }, $, { all: () => inp, first: () => inp[0] || { json: {} } })).map((i) => i.json)
}
let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 600))) }
const hex = (ms) => Math.floor(ms / 1000).toString(16).toUpperCase()
const igUrl = (ms) => `https://scontent-sin6-2.cdninstagram.com/v/t51.2885-19/1_n.jpg?stp=dst-jpg&_nc_ht=x&oh=00_AYA&oe=${hex(ms)}`
const ttUrl = (ms) => `https://p16-sign-sg.tiktokcdn.com/tos-alisg-avt-0068/abc~tplv-tiktokx-cropcenter:100:100.jpeg?dr=14579&x-expires=${Math.floor(ms / 1000)}&x-signature=abc%3D`
const DAY = 86400000
const now = Date.now()

console.log('lib_avatar')
const lib = new Function(src('lib_avatar.js') + '; return { avatarExpiresAt, avatarStale }')()
check('oe= hex dibaca sebagai waktu kedaluwarsa', Math.abs(lib.avatarExpiresAt(igUrl(now + 5 * DAY)) - (now + 5 * DAY)) < 1000)
check('x-expires= TikTok dibaca', Math.abs(lib.avatarExpiresAt(ttUrl(now + DAY)) - (now + DAY)) < 1000)
check('kosong = perlu diambil', lib.avatarStale('') === true)
check('URL tanpa tanda kedaluwarsa tidak diambil ulang', lib.avatarStale('https://media.remot.in/a.jpg') === false)
check('kedaluwarsa < 48 jam = perlu diambil', lib.avatarStale(igUrl(now + DAY), 48) === true && lib.avatarStale(igUrl(now - DAY), 48) === true)
check('masih > 48 jam = dibiarkan', lib.avatarStale(igUrl(now + 4 * DAY), 48) === false)

console.log('Instagram (sched_refresh.js)')
const calls = []
const igHttp = async (o) => {
  calls.push(o)
  if (/refresh_access_token/.test(o.url)) return { statusCode: 200, body: { access_token: 'NEW-' + o.qs.access_token, expires_in: 5184000 } }
  if (/graph\.instagram\.com\/me$/.test(o.url)) return o.qs.access_token === 'dead' ? { statusCode: 400, body: { error: { message: 'x' } } }
    : { statusCode: 200, body: { profile_picture_url: igUrl(now + 6 * DAY) + '&tok=' + o.qs.access_token } }
  throw new Error('tak terduga ' + o.url)
}
const far = new Date(now + 40 * DAY).toISOString(), soon = new Date(now + 3 * DAY).toISOString()
const igRows = [
  { ig_user_id: '1', access_token: 'a1', token_expires_at: far, avatar: igUrl(now + 5 * DAY) }, // tidak ada yang berubah
  { ig_user_id: '2', access_token: 'a2', token_expires_at: far, avatar: igUrl(now + 10 * 3600000) }, // foto hampir habis
  { ig_user_id: '3', access_token: 'a3', token_expires_at: soon, avatar: igUrl(now - DAY) }, // token + foto
  { ig_user_id: '4', access_token: '', avatar: '' }, // dilepas
  { ig_user_id: '5', access_token: 'dead', token_expires_at: far, avatar: igUrl(now - DAY), token_refresh_error: '' }, // API gagal
]
let out = await run('sched_refresh.js', { 'Baca Akun Token': igRows }, igHttp)
check('hanya baris berubah yang ditulis', out.map((r) => r.ig_user_id).join(',') === '2,3', out)
const r2 = out.find((r) => r.ig_user_id === '2'), r3 = out.find((r) => r.ig_user_id === '3')
check('foto diperbarui, token lama tetap', r2 && /tok=a2/.test(r2.avatar) && r2.access_token === 'a2' && r2.token_expires_at === far, r2)
check('token diperpanjang lalu foto diambil dengan token baru', r3 && r3.access_token === 'NEW-a3' && /tok=NEW-a3/.test(r3.avatar) && r3.token_refresh_error === '', r3)
check('akun tanpa token tidak dipanggil', !calls.some((c) => c.qs && c.qs.access_token === ''), calls.map((c) => c.qs))

console.log('TikTok (sched_tt_refresh.js)')
const ttSettings = [{ key: 'tiktok_app_id', value: 'app' }, { key: 'tiktok_secret', value: 'sec' }]
const ttHttp = async (o) => {
  if (/refresh_token/.test(o.url)) return { statusCode: 200, body: { code: 0, data: { access_token: 'TT-' + o.body.refresh_token, refresh_token: o.body.refresh_token, expires_in: 86400 } } }
  if (/business\/get/.test(o.url)) return { statusCode: 200, body: { code: 0, data: { profile_image: ttUrl(now + 3 * DAY) + '&who=' + o.qs.business_id } } }
  throw new Error('tak terduga ' + o.url)
}
const tt = (id, avatar) => ({ open_id: id, username: 'u' + id, display_name: 'U' + id, avatar, access_token: 'old', refresh_token: 'r' + id, owner_id: 'g1', connected_at: '2026-12-01T00:00:00Z', scope: '' })
out = await run('sched_tt_refresh.js', { 'Baca Settings TikTok Token': ttSettings }, ttHttp, [tt('a', ttUrl(now + 5 * DAY)), tt('b', ttUrl(now + 3600000)), tt('c', '')])
check('foto TikTok segar tidak diubah', out.find((r) => r.open_id === 'a').avatar === ttUrl(now + 5 * DAY), out)
check('foto TikTok hampir habis / kosong diambil ulang', /who=b/.test(out.find((r) => r.open_id === 'b').avatar) && /who=c/.test(out.find((r) => r.open_id === 'c').avatar), out)
check('token tetap diperpanjang', out.every((r) => r.access_token === 'TT-r' + r.open_id), out)

console.log('Facebook (sched_fb_check.js)')
const fbHttp = async (o) => ({ statusCode: 200, body: { id: 'p', name: 'Toko', picture: { data: { url: igUrl(now + 7 * DAY).replace('cdninstagram', 'fbcdn') + '&t=' + o.qs.access_token } } } })
const pg = (id, avatar) => ({ page_id: id, name: 'Toko', access_token: 'pt' + id, token_error: '', avatar })
out = await run('sched_fb_check.js', { 'Baca Settings FB Cek': [{ key: 'graph_version', value: 'v21.0' }] }, fbHttp, [pg('1', igUrl(now + 5 * DAY)), pg('2', igUrl(now - DAY))])
check('Page dengan foto segar tidak ditulis, foto kedaluwarsa diperbarui', out.length === 1 && out[0].page_id === '2' && /t=pt2/.test(out[0].avatar) && out[0].name === 'Toko', out)

console.log(`\n${pass} lolos, ${failN} gagal`)
process.exit(failN ? 1 : 0)
