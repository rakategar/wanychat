// Mode demo khusus pengembangan (VITE_DEMO=1): data palsu agar tampilan dasbor bisa dicek tanpa login.
// Tidak ikut ke build produksi: api.ts hanya mengimpor file ini di cabang import.meta.env.VITE_DEMO.
import { DEFAULT_PLANS } from './plans'
import type { LiveComment, LivePost, PostConfig, PostView } from './posting'
import type { BetaInfo, BetaStatus, Billing, EventRow, InboxConv, InboxJob, InboxKit, InboxMsg, InboxOrder, Me, Rule } from './api'

const now = Date.now()
const ago = (min: number) => new Date(now - min * 60000).toISOString()
const plan = DEFAULT_PLANS[0]
const billing: Billing = {
  plan, subscribed_plan: 'free', status: 'active', period_end: '', auto_renew: false, cancel_at_period_end: false, card_hint: '', source: '',
  usage: { dm: 62, ai: 0 }, month: '2026-12', rules_used: 2, credits: 0, accounts_limit: 1, accounts_used: 1, group_inactive: false, is_owner: true, owner_username: '', tt_used: 0,
  trial: { active: false, ends_at: '', used: false, offer: true, days: 14, plan: 'kreator', plan_name: 'Kreator', dm: 1000, ai: 50, posts: 30 },
}
// Simulasi paket: localStorage.wany_demo_plan = kreator | pro | bisnis | trial | habis (Bisnis, 3 hari lagi); kosong = Gratis
const demoPlan = (() => { try { return localStorage.getItem('wany_demo_plan') || '' } catch { return '' } })()
if (demoPlan) {
  const id = demoPlan === 'trial' ? 'kreator' : demoPlan === 'habis' ? 'bisnis' : demoPlan
  const p = DEFAULT_PLANS.find((x) => x.id === id) || plan
  const end = new Date(now + (demoPlan === 'trial' ? 9 : demoPlan === 'habis' ? 3 : 24) * 86400000).toISOString()
  Object.assign(billing, { plan: p, subscribed_plan: p.id, period_end: end, usage: { dm: Math.round(p.dm * 0.38), ai: Math.round(p.ai * 0.22) }, accounts_limit: p.accounts })
  Object.assign(billing.trial!, { offer: false, used: true, active: demoPlan === 'trial', ends_at: demoPlan === 'trial' ? end : '' })
}
const me: Me = {
  user: { uid: 'demo', email: 'demo@wanychat.test', name: 'Rina Demo', avatar: '', email_verified: true, has_password: true, has_google: false, onboarding: { step: 'done', done: true }, marketing_opt_in: false },
  account: { ig_user_id: '1784', username: 'warungsenja', name: 'Warung Senja', avatar: '/lp/av/5.webp', token_expires_at: '', token_refresh_error: '', ai_enabled: false, ai_persona: '', connected_at: ago(9000), owner_id: 'demo' },
  tiktok: { open_id: 'tt-demo', username: 'warungsenja', display_name: 'Warung Senja', avatar: '/lp/av/5.webp', connected_at: ago(2000), token_refresh_error: '' },
  facebook: { page_id: '1029', name: 'Warung Senja Official', avatar: '/lp/av/5.webp', category: 'Restoran', token_error: '', connected_at: ago(3000), ai_enabled: false, ai_persona: '' },
  whatsapp: { phone_number_id: '1060', waba_id: '2000', display_phone: '+62 811-2233-4455', verified_name: 'Warung Senja', token_error: '', connected_at: ago(1500), quality: 'GREEN', ai_enabled: true, ai_persona: '' },
  accounts: [{ type: 'instagram', id: '1784', username: 'warungsenja', name: 'Warung Senja', avatar: '/lp/av/5.webp', current: true, active: true, connected_at: ago(9000), token_refresh_error: '' },
    { type: 'tiktok', id: 'tt-demo', username: 'warungsenja', name: 'Warung Senja', avatar: '/lp/av/5.webp', current: true, active: true, connected_at: ago(2000), token_refresh_error: '' },
    { type: 'facebook', id: '1029', username: 'Warung Senja Official', name: 'Warung Senja Official', avatar: '/lp/av/5.webp', current: true, active: true, connected_at: ago(3000), token_refresh_error: '' },
    { type: 'whatsapp', id: '1060', username: '+62 811-2233-4455', name: 'Warung Senja', avatar: '/brand/whatsapp.png', current: true, active: true, connected_at: ago(1500), token_refresh_error: '' }],
  billing, announcement: '', orders_pending: 1, inbox: true,
}
const ev = (id: number, type: string, username: string, text: string, min: number, status = 'ok'): EventRow =>
  ({ id, type, status, rule_id: 'r1', rule_name: 'Kirim katalog', ig_user_id: 'u' + id, username, ref_id: '', media_id: 'm1', text, error: '', createdAt: ago(min) }) as EventRow
const events = [
  ev(1, 'comment_in', 'nadia.r', 'harga kak?', 2), ev(2, 'comment_reply', 'nadia.r', 'Cek DM ya kak', 2), ev(3, 'private_reply', 'nadia.r', 'Halo Nadia! Makasih udah komen.', 2),
  ev(4, 'button_tap', 'nadia.r', 'Kirim daftar harga', 1), ev(5, 'comment_in', 'dimas.k', 'menu hari ini apa?', 14), ev(6, 'private_reply', 'dimas.k', 'Halo Dimas!', 14),
  ev(7, 'comment_in', 'tika.w', 'bisa antar?', 40, 'error'),
]
const rules: Rule[] = [
  { id: 1, name: 'Kirim katalog', active: true, channel: 'comment', post_ids: '*', keywords: 'harga, katalog', match_mode: 'contains', comment_replies: 'Cek DM ya {username}', dm_message: 'Halo {nama}!', dm_button_title: 'Kirim daftar harga', dm_content: 'warungsenja.id/menu', followup_enabled: false, followup_delay_min: 60, followup_message: '', ai_fallback: false, ai_context: '' } as Rule,
  { id: 2, name: 'Jam buka', active: false, channel: 'comment', post_ids: '*', keywords: 'buka, jam', match_mode: 'contains', comment_replies: 'Buka jam 10 pagi kak', dm_message: '', dm_button_title: '', dm_content: '', followup_enabled: false, followup_delay_min: 60, followup_message: '', ai_fallback: false, ai_context: '' } as Rule,
]

// Simulasi early access: localStorage.wany_demo_beta = form | pending | rejected | approved (kosong = mode beta mati)
const demoBeta = (): string => { try { return localStorage.getItem('wany_demo_beta') || '' } catch { return '' } }
function betaInfo(): BetaInfo {
  const st = demoBeta()
  if (!['form', 'pending', 'rejected', 'approved'].includes(st)) return { mode: false, status: 'open', access: true, applied: false, app: null, wa_link: '' }
  const app = st === 'form' ? null : { name: 'Rina Demo', platform: 'instagram', social: 'warungsenja', business: 'Warung makan rumahan, ingin balas DM pesanan otomatis.', applied_at: ago(90), decided_at: st === 'pending' ? '' : ago(10) }
  return { mode: true, status: st as BetaStatus, access: st === 'approved', applied: !!app, app, wa_link: st === 'approved' ? 'https://chat.whatsapp.com/DemoBetaGroup01' : '' }
}

export async function demo(action: string): Promise<Record<string, unknown>> {
  await new Promise((r) => setTimeout(r, 150))
  const base = { ok: true }
  switch (action) {
    case 'auth.me': return { ...base, ...me, beta: betaInfo() }
    case 'beta.apply': try { localStorage.setItem('wany_demo_beta', 'pending') } catch { /* mode privat */ } return { ...base, beta: betaInfo() }
    case 'events.list': return { ...base, events }
    case 'analytics.get': case 'fb.analytics': return { ...base,
      days: 30, since: '', events: 1, truncated: false,
      totals: { comments: 184, matched: 96, dms: 90, taps: 58, followups: 12, ai: 31, dm_in: 47, errors: 0, quota: 0, leads: 102, commenters: 140, match_rate: 52.2, tap_rate: 64.4 },
      funnel: [{ key: 'comments', label: 'Komentar masuk', value: 184 }, { key: 'matched', label: 'Cocok automasi', value: 96 }, { key: 'dms', label: 'DM terkirim', value: 90 }, { key: 'taps', label: 'Tombol ditekan', value: 58 }],
      series: Array.from({ length: 30 }, (_, i) => ({ date: new Date(now - (29 - i) * 864e5).toISOString().slice(0, 10), comments: 3 + ((i * 37) % 9), leads: 1 + ((i * 23) % 6), dms: 0, taps: 0 })),
      posts: [], rules: [{ rule_id: 'r1', name: 'Kirim katalog', matched: 96, dms: 90, taps: 58, followups: 12, ai: 0, tap_rate: 64.4 }],
      hours: Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => (h >= 19 && h <= 22 ? 8 + d : 1))), words: [{ word: 'harga', count: 41 }], leads: [],
    }
    case 'followups.list': return { ...base, followups: [] }
    case 'rules.list': return { ...base, rules }
    case 'ig.media': return { ...base, media: [] }
    case 'ig.test': return { ...base, profile: { user_id: '1784', username: 'warungsenja', name: 'Warung Senja', followers_count: 1820, media_count: 64 }, subscriptions: [{ subscribed_fields: ['comments', 'messages', 'messaging_postbacks'] }] }
    case 'fb.status': return { ...base, connected: true, ready: true, page: me.facebook, profile: { name: 'Warung Senja Official', category: 'Restoran', followers_count: 5230 }, error: '', subscribed: true, active: true, rules_used: 2 }
    case 'fb.posts': return { ...base, media: [{ id: '1029_55', caption: 'Promo nasi goreng Jumat!', media_type: 'IMAGE', media_url: '/lp/av/5.webp', thumbnail_url: '/lp/av/5.webp', permalink: '', timestamp: ago(600) }] }
    case 'billing.get': return { ...base, billing, plans: DEFAULT_PLANS, topups: [], payments_enabled: false, methods: [] }
    case 'billing.payments': return { ...base, payments: [] }
    case 'products.list': return { ...base, limit: 10, plan: 'Gratis', products: [
      { id: 1, sku: 'NG-01', name: 'Nasi Goreng Senja', aliases: 'nasgor', description: 'Pedas level 1-5', price: 25000, stock: 18, unit: 'porsi', image: 'x', image_url: '/lp/kuliner.webp', active: true, low_stock: 5, reserved: 2, code: 'NG-01' },
      { id: 2, sku: 'ES-02', name: 'Es Kopi Susu Aren', aliases: '', description: '', price: 18000, stock: 3, unit: 'gelas', image: '', image_url: '', active: true, low_stock: 5 },
      { id: 3, sku: '', name: 'Paket Hampers Lebaran', aliases: '', description: '', price: 150000, stock: 0, unit: 'paket', image: '', image_url: '', active: true, low_stock: 0 },
    ] }
    case 'pay.list': return { ...base, methods: [
      { id: 1, kind: 'bank', label: 'BCA', account_no: '1234567890', account_name: 'Warung Senja', note: 'Kirim bukti transfer ke chat ini ya', image: '', image_url: '', active: true },
      { id: 2, kind: 'ewallet', label: 'DANA', account_no: '081234567890', account_name: 'Rina', note: '', image: '', image_url: '', active: true },
      { id: 3, kind: 'qris', label: 'QRIS Warung Senja', account_no: '', account_name: '', note: '', image: 'q', image_url: '/brand/maskot.webp', active: true },
    ] }
    case 'wa.status': return { ...base, connected: true, ready: true, whatsapp: me.whatsapp, profile: { display_phone_number: '+62 811-2233-4455', verified_name: 'Warung Senja', quality_rating: 'GREEN', messaging_limit_tier: 'TIER_1K' }, error: '', subscribed: true, active: true, rules_used: 1, webhook_url: '' }
    case 'orders.list': return { ...base, storage: true, orders: [
      { order_id: 'W261211-K7QD', channel: 'whatsapp', account_id: '1060', account_name: '+62 811-2233-4455', contact_id: '6281', contact_name: 'Budi Santoso',
        items: [{ product_id: 1, code: 'NG-01', name: 'Nasi Goreng Senja', qty: 2, price: 25000, unit: 'porsi' }, { product_id: 2, code: 'ES-02', name: 'Es Kopi Susu Aren', qty: 1, price: 18000, unit: 'gelas' }],
        subtotal: 68000, unique_code: 217, total: 68217, status: 'menunggu_verifikasi', note: '', created_at: ago(95), expires_at: '', paid_at: '', proof_at: ago(20),
        proof_url: '/lp/kuliner.webp', proof_duplicate: false },
      { order_id: 'W261211-3HZP', channel: 'instagram', account_id: '1784', account_name: '@warungsenja', contact_id: 'i1', contact_name: 'sinta.k',
        items: [{ product_id: 3, code: 'P3', name: 'Paket Hampers Lebaran', qty: 1, price: 150000, unit: 'paket' }],
        subtotal: 150000, unique_code: 48, total: 150048, status: 'menunggu_bayar', note: '', created_at: ago(40), expires_at: new Date(Date.now() + 20 * 3600000).toISOString(), paid_at: '', proof_at: '',
        proof_url: '', proof_duplicate: false },
      { order_id: 'W261210-9MAT', channel: 'facebook', account_id: '1029', account_name: 'Warung Senja Official', contact_id: 'f1', contact_name: 'Rina Wulandari',
        items: [{ product_id: 1, code: 'NG-01', name: 'Nasi Goreng Senja', qty: 4, price: 25000, unit: 'porsi' }],
        subtotal: 100000, unique_code: 731, total: 100731, status: 'lunas', note: '', created_at: ago(1600), expires_at: '', paid_at: ago(1500), proof_at: ago(1550),
        proof_url: '/lp/kuliner.webp', proof_duplicate: false },
    ] }
    case 'orders.confirm': case 'orders.reject': case 'orders.cancel': return { ...base, status: 'lunas', warning: '', notified: true, notify_error: '' }
    case 'tiktok.status': return { ...base, profile: null, profile_error: '' }
    case 'tiktok.videos': return { ...base, has_more: false, cursor: '', videos: [
      { item_id: '7001', caption: 'Nasi goreng level 5 🔥', thumbnail_url: '/lp/kuliner.webp', comments: 12, likes: 230, video_views: 5400, create_time: Math.floor(now / 1000) - 7200 },
      { item_id: '7002', caption: 'Es kopi susu aren', thumbnail_url: '/lp/av/5.webp', comments: 3, likes: 41, video_views: 900, create_time: Math.floor(now / 1000) - 86400 },
    ] }
    case 'wa.setup': return { ...base, ready: true, webhook_url: 'https://wanychat.remot.in/webhook/wany-wa', verify_token: 'wany-wa-3f9a1c0d7b2e4a6f8c1d0e9b', wanychat_app_id: '4227152544202744',
      signup: { app_id: '4227152544202744', config_id: '1799710137993650', version: 'v23.0', open: false } }
    case 'wa.profile': return { ...base, profile: { about: 'Masakan rumahan, buka tiap hari 10.00-21.00', address: 'Jl. Melati No. 8, Bandung', description: 'Warung Senja menyajikan nasi goreng, es kopi susu, dan paket hampers.', email: 'halo@warungsenja.id', websites: ['https://warungsenja.id'], vertical: 'RESTAURANT', photo_url: '/lp/kuliner.webp' },
      name: { current: 'Warung Senja', status: 'APPROVED', requested: '', requested_status: '', can_apply: false } }
    case 'wa.profile.save': return { ...base, profile: null, not_cleared: [] }
    case 'wa.name.save': return { ...base, name: { current: 'Warung Senja', status: 'APPROVED', requested: 'Warung Senja Resmi', requested_status: 'PENDING_REVIEW', can_apply: false } }
    case 'trial.start': throw new Error('Akun Instagram/TikTok yang terhubung sudah pernah memakai free trial.')
    default: return base
  }
}

// ----- Inbox demo: percakapan palsu di memori, balasan yang dikirim ikut tersimpan sampai halaman dimuat ulang -----
const cv = (n: number, name: string, username: string, min: number, extra: Partial<InboxConv> = {}): InboxConv => ({
  id: 'instagram:1784:' + n, channel: 'instagram', account_id: '1784', contact_id: String(n), username, name, avatar: n % 2 ? `/lp/av/${(n % 6) + 1}.webp` : '',
  last_text: '', last_type: 'text', last_dir: 'in', last_source: 'customer', last_at: ago(min), last_in_at: ago(min), unread: false, done: false, paused_until: '', ...extra })
let seq = 100
const mg = (source: InboxMsg['source'], text: string, min: number, extra: Partial<InboxMsg> = {}): InboxMsg => ({
  id: ++seq, mid: 'm' + seq, dir: source === 'customer' ? 'in' : 'out', source, type: 'text', text, status: 'ok', error: '', ref: '', rule: '', at: ago(min), media: [], ...extra })
const boxConvs: InboxConv[] = [
  cv(1, 'Nadia Rahma', 'nadia.r', 3, { unread: true, last_text: 'Kalau ambil 3 box bisa dikirim sore ini kak?' }),
  cv(2, 'Dimas Kurnia', 'dimas.k', 18, { last_dir: 'out', last_source: 'ai', last_text: 'Hari ini buka sampai jam 9 malam ya kak.' }),
  cv(3, 'Tika Wulandari', 'tika.w', 46, { unread: true, last_type: 'image' }),
  cv(4, 'Bagas', 'bagas.jpg', 1330, { last_text: 'min masih ada slot katering sabtu?' }),
  cv(6, 'Toko Melati', '', 95, { id: 'facebook:1029:6', channel: 'facebook', account_id: '1029', last_dir: 'out', last_source: 'admin', last_text: 'Siap kak, saya catat dulu.', paused_until: new Date(now + 25 * 60000).toISOString() }),
  cv(5, 'Sinta Dewi', 'sintadewi', 2900, { last_text: 'Oke makasih kak!' }),
  cv(8, 'Rudi', 'rudi.hartono', 4400, { done: true, last_text: 'Sudah sampai, enak!' }),
]
const boxMsgs: Record<string, InboxMsg[]> = {
  [boxConvs[0].id]: [
    mg('customer', 'Kak, sambal goreng ati masih ada?', 1500), mg('bot', 'Halo Nadia! Masih ada kak. Ini daftar harga lengkapnya: warungsenja.id/menu', 1500, { rule: 'Kirim katalog' }),
    mg('customer', 'Harga box isi 4 berapa ya', 42), mg('ai', 'Box isi 4 harganya Rp85.000 kak, sudah termasuk nasi dan kerupuk.', 41, { rule: 'Balasan AI' }),
    mg('customer', '', 9, { type: 'image', media: [{ t: 'image', url: '/lp/kuliner.webp', name: '', mime: 'image/webp' }] }), mg('customer', 'Yang ini kan?', 9),
    mg('app', 'Betul kak, yang itu.', 7), mg('customer', 'Kalau ambil 3 box bisa dikirim sore ini kak?', 3)],
  [boxConvs[2].id]: [mg('customer', 'kak ini bukti transfernya', 47), mg('customer', '', 46, { type: 'image', media: [{ t: 'image', url: '/lp/kuliner.webp', name: '', mime: 'image/webp' }] })],
}
const kitRows: InboxKit[] = [
  { id: 'aaaaaaaaaaa1', kind: 'label', name: 'Calon pembeli', color: 'green', body: '' }, { id: 'aaaaaaaaaaa2', kind: 'label', name: 'Katering', color: 'orange', body: '' }, { id: 'aaaaaaaaaaa3', kind: 'label', name: 'Komplain', color: 'pink', body: '' },
  { id: 'aaaaaaaaaaa4', kind: 'reply', name: 'ongkir', color: '', body: 'Halo {nama}, ongkir dalam kota Rp10.000 ya, gratis untuk belanja di atas Rp150.000.' },
  { id: 'aaaaaaaaaaa5', kind: 'reply', name: 'rekening', color: '', body: 'Pembayaran bisa ke BCA 1234567890 a.n. Warung Senja ya {nama}. Kirim bukti transfernya di sini 🙏' },
]
const boxJobs: Record<string, InboxJob[]> = {}
Object.assign(boxConvs[0], { labels: ['aaaaaaaaaaa1'], starred: true }); Object.assign(boxConvs[3], { labels: ['aaaaaaaaaaa2'] }); Object.assign(boxConvs[1], { remind_at: new Date(now + 3 * 3600000).toISOString() })
const boxOrders: InboxOrder[] = [{ order_id: 'WS1042', status: 'menunggu_bayar', total: 255123, items: [{ name: 'Box sambal goreng isi 4', qty: 3 }], created_at: ago(2) }]
export async function demoInbox(action: string, p: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  await new Promise((r) => setTimeout(r, 200))
  const c = boxConvs.find((x) => x.id === p.conv)
  const unread = () => boxConvs.filter((x) => x.unread && !x.done).length
  switch (action) {
    case 'inbox.count': return { ok: true, unread: unread() }
    case 'inbox.sync':
      if (c && p.seen) c.unread = false
      return { ok: true, cursor: new Date().toISOString(), full: !p.after, unread: unread(), conversations: boxConvs.map((x) => ({ ...x })), messages: [], accounts: p.after ? undefined : [
        { channel: 'instagram', id: '1784', name: '@warungsenja', avatar: '', active: true, error: '' }, { channel: 'facebook', id: '1029', name: 'Warung Senja Official', avatar: '', active: true, error: '' }] }
    case 'inbox.thread':
      c!.unread = false
      return { ok: true, conversation: { ...c }, more: false, scheduled: boxJobs[c!.id] || [], orders: c === boxConvs[0] ? boxOrders : [], messages: boxMsgs[c!.id] || [mg(c!.last_source as 'customer', c!.last_text, (Date.now() - +new Date(c!.last_at)) / 60000)] }
    case 'inbox.send': {
      const bad = /gagal/.test(String(p.text))
      const file = p.media as { key: string; name: string } | undefined
      const m = mg('admin', String(p.text), 0, { ...(file ? { type: file.key } : {}), ref: String(p.ref), at: new Date().toISOString(), ...(bad ? { status: 'error', error: 'Ditolak Meta: contoh pesan gagal.' } : {}) })
      ;(boxMsgs[c!.id] = boxMsgs[c!.id] || []).push(m)
      if (!bad) Object.assign(c!, { last_text: m.text, last_type: m.type, last_dir: 'out', last_source: 'admin', last_at: m.at, paused_until: new Date(Date.now() + 3600000).toISOString() })
      return { ok: true, message: m, paused_until: bad ? '' : c!.paused_until }
    }
    case 'inbox.mark': Object.assign(c!, p.unread ? { unread: true, done: false } : { done: !!p.done, unread: false }); return { ok: true }
    case 'inbox.upload': return { ok: true, key: String(p.mime) === 'application/pdf' ? 'file' : String(p.mime).split('/')[0], url: '', headers: {} }
    case 'inbox.schedule': { const j = { ref: String(p.ref), text: String(p.text || ''), at: String(p.at), media: [] }; (boxJobs[c!.id] ||= []).push(j); return { ok: true, scheduled: j } }
    case 'inbox.unschedule': boxJobs[c!.id] = (boxJobs[c!.id] || []).filter((j) => j.ref !== p.ref); return { ok: true }
    case 'inbox.note': { const m = mg('note', String(p.text), 0, { type: 'note', ref: String(p.ref), at: new Date().toISOString() }); (boxMsgs[c!.id] ||= []).push(m); return { ok: true, message: m } }
    case 'inbox.note_del': boxMsgs[c!.id] = (boxMsgs[c!.id] || []).filter((m) => m.ref !== p.ref); return { ok: true }
    case 'inbox.label': c!.labels = p.labels as string[]; return { ok: true }
    case 'inbox.star': c!.starred = !!p.on; return { ok: true }
    case 'inbox.remind': c!.remind_at = String(p.at || ''); return { ok: true }
    case 'inbox.kit': return { ok: true, items: kitRows.map((k) => ({ ...k })) }
    case 'inbox.kit_save': {
      const old = kitRows.find((k) => k.id === p.id)
      const item = { id: old?.id || Math.random().toString(16).slice(2, 14).padEnd(12, '0'), kind: p.kind as 'label', name: String(p.name), color: String(p.color || ''), body: String(p.body || '') }
      if (old) Object.assign(old, item); else kitRows.push(item)
      return { ok: true, item }
    }
    case 'inbox.kit_del': kitRows.splice(kitRows.findIndex((k) => k.id === p.id), 1); return { ok: true }
    case 'inbox.pause': c!.paused_until = Number(p.minutes) ? new Date(Date.now() + Number(p.minutes) * 60000).toISOString() : ''; return { ok: true, paused_until: c!.paused_until }
    default: return { ok: true }
  }
}

// ----- Menu Post demo: postingan & komentar palsu di memori (dimuat ulang = kembali semula) -----
const lp = (platform: LivePost['platform'], account_id: string, id: string, caption: string, thumb: string, min: number, x: Partial<LivePost> = {}): LivePost => ({
  id, platform, account_id, caption, kind: 'image', thumb, permalink: 'https://example.com/' + id, created_at: ago(min), likes: 24, comments: 3, views: null, comments_enabled: platform === 'instagram' ? true : null, via: '',
  can_edit: false, can_delete: platform === 'facebook', ...x })
const liveRows: LivePost[] = [
  lp('instagram', '1784', '18001', 'Nasi goreng level 5 sudah balik lagi! Komen HARGA buat daftar menu lengkapnya ya 🔥', '/lp/kuliner.webp', 130, { likes: 412, comments: 38, via: 'pst_demo1' }),
  lp('instagram', '1784', '18002', 'Behind the scene dapur Warung Senja tiap subuh.', '/lp/av/3.webp', 1500, { kind: 'video', likes: 188, comments: 12 }),
  lp('instagram', '1784', '18003', 'Paket hampers sudah dibuka. Geser untuk lihat isinya.', '/lp/av/5.webp', 4300, { kind: 'carousel', likes: 96, comments: 0, comments_enabled: false }),
  lp('facebook', '1029', '1029_501', 'Nasi goreng level 5 sudah balik lagi!\nPesan lewat Messenger, diantar sampai rumah.', '/lp/kuliner.webp', 130, { likes: 57, comments: 6, via: 'pst_demo1', can_edit: true }),
  lp('facebook', '1029', '1029_502', 'Besok kami libur ya kak, buka lagi hari Senin.', '', 2900, { kind: 'text', likes: 12, comments: 2 }),
  lp('tiktok', 'tt-demo', '7001', 'Nasi goreng level 5, sanggup? 🔥', '/lp/kuliner.webp', 130, { kind: 'video', likes: 2300, comments: 84, views: 54000, via: 'pst_demo1' }),
  lp('tiktok', 'tt-demo', '7002', 'Es kopi susu aren', '/lp/av/5.webp', 1440, { kind: 'video', likes: 410, comments: 9, views: 9100 }),
]
let cseq = 0
const lc = (name: string, text: string, min: number, x: Partial<LiveComment> = {}): LiveComment => ({ id: 'c' + ++cseq, text, name, username: name.toLowerCase().replace(/\W+/g, '.'), avatar: '', image: '', created_at: ago(min), likes: 0,
  hidden: false, own: false, can_hide: true, can_delete: true, reply_count: x.replies?.length || 0, replies: [], ...x })
const liveC: Record<string, LiveComment[]> = {}
const commentsOf = (id: string, tt: boolean) => (liveC[id] ||= [
  lc('Nadia Rahma', 'harga kak? bisa antar ke Cibiru?', 8, { can_delete: !tt, likes: 2 }),
  lc('Dimas Kurnia', 'Level 5 beneran pedas gak nih 😂', 42, { can_delete: !tt, likes: 5, reply_count: 2, replies: [lc('Warung Senja', 'Beneran kak, siapin es teh ya 😄', 40, { own: true, can_hide: false }), lc('Dimas Kurnia', 'gas besok ke sana', 31, { can_delete: !tt })] }),
  lc('promo.murah99', 'follower murah cek bio kami', 77, { can_delete: !tt, hidden: true }),
])
const demoPosts: PostView[] = [{ post_id: 'pst_demo1', caption: 'Nasi goreng level 5 sudah balik lagi!', kind: 'image', media: [{ media_id: 'm1', kind: 'image', mime: 'image/jpeg', url: '/lp/kuliner.webp', width: 1080, height: 1350, duration: 0 }],
  scheduled_at: ago(131), created_at: ago(131), status: 'published', targets: (['instagram', 'facebook', 'tiktok'] as const).map((platform, i) => ({ id: i + 1, platform, account_id: ['1784', '1029', 'tt-demo'][i], username: platform === 'facebook' ? 'Warung Senja Official' : 'warungsenja',
    status: 'published', media_id: ['18001', '1029_501', '7001'][i], permalink: 'https://example.com/', error: '', retryable: false, scheduled_at: ago(131), done_at: ago(130), note: '' })) }]
const MB = 1024 * 1024
const demoConfig: PostConfig = {
  ready: true, plan: { name: 'Gratis', posts: 10, used: 3 }, max_video_bytes: 250 * MB,
  accounts: (['instagram', 'facebook', 'tiktok'] as const).map((type, i) => ({ type, id: ['1784', '1029', 'tt-demo'][i], username: type === 'facebook' ? 'Warung Senja Official' : 'warungsenja', avatar: '/lp/av/5.webp', active: true, can_publish: true, reason: '',
    quota: type === 'facebook' ? null : { used: 1, total: type === 'tiktok' ? 15 : 50 } })),
  rules: { caption_max: 2200, tt_photo_caption_max: 4000, tt_title_max: 90, ig_hashtags_max: 30, ig_mentions_max: 20, tt_mentions_max: 30, carousel_min: 2, ig_carousel_max: 10, tt_photo_max: 35,
    ig_image: { mimes: ['image/jpeg'], max_bytes: 8 * MB, min_ratio: 0.8, max_ratio: 1.91, min_width: 320 }, tt_image: { mimes: ['image/jpeg'], max_bytes: 20 * MB, max_long: 1920, max_short: 1080, min_side: 360 },
    ig_video: { min_sec: 3, max_sec: 900, max_bytes: 300 * MB, fps: [23, 60], max_width: 1920, codecs: ['avc1', 'hvc1'], audio: ['mp4a', ''], max_mbps: 25 }, ig_carousel_video: { min_sec: 3, max_sec: 60 },
    tt_video: { min_sec: 3, max_sec: 600, max_bytes: 1024 * MB, fps: [23, 60], min_side: 360, max_side: 4096, codecs: ['avc1', 'hvc1'] }, tt_daily: 15, fb_caption_max: 63206, fb_album_max: 10,
    fb_image: { mimes: ['image/jpeg'], max_bytes: 10 * MB }, fb_video: { min_sec: 3, max_sec: 1200, max_bytes: 1024 * MB }, fb_reel: { min_sec: 3, max_sec: 90, min_width: 540, ratio: 9 / 16, fps: [24, 60] } },
}
export async function demoPost(action: string, p: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  await new Promise((r) => setTimeout(r, 250))
  const row = liveRows.find((x) => x.id === p.post_id)
  const list = row ? commentsOf(row.id, row.platform === 'tiktok') : []
  const own = (id: unknown) => list.find((c) => c.id === id) || list.flatMap((c) => c.replies).find((c) => c.id === id)
  switch (action) {
    case 'post.config': return { ok: true, ...demoConfig }
    case 'post.list': return { ok: true, posts: demoPosts, plan: demoConfig.plan }
    case 'post.get': return { ok: true, post: demoPosts[0] }
    case 'live.list': return { ok: true, cursor: '', posts: liveRows.filter((x) => x.platform === p.type && x.account_id === p.id).map((x) => ({ ...x })) }
    case 'live.edit': row!.caption = String(p.caption); return { ok: true, caption: row!.caption }
    case 'live.comments': row!.comments_enabled = !!p.enabled; return { ok: true, comments_enabled: !!p.enabled }
    case 'live.delete': liveRows.splice(liveRows.indexOf(row!), 1); return { ok: true }
    case 'comments.list': return { ok: true, cursor: '', comments: row?.comments ? structuredClone(list) : [] }
    case 'comments.reply': return { ok: true, id: 'c' + ++cseq }
    case 'comments.hide': { const c = own(p.comment_id); if (c) c.hidden = !!p.hide; return { ok: true } }
    case 'comments.delete': liveC[row!.id] = list.filter((c) => c.id !== p.comment_id).map((c) => ({ ...c, replies: c.replies.filter((x) => x.id !== p.comment_id) })); return { ok: true }
    default: throw new Error('Mode demo: aksi ini tidak tersedia.')
  }
}
