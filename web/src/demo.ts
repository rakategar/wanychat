// Mode demo khusus pengembangan (VITE_DEMO=1): data palsu agar tampilan dasbor bisa dicek tanpa login.
// Tidak ikut ke build produksi: api.ts hanya mengimpor file ini di cabang import.meta.env.VITE_DEMO.
import { DEFAULT_PLANS } from './plans'
import type { BetaInfo, BetaStatus, Billing, EventRow, Me, Rule } from './api'

const now = Date.now()
const ago = (min: number) => new Date(now - min * 60000).toISOString()
const plan = DEFAULT_PLANS[0]
const billing: Billing = {
  plan, subscribed_plan: 'free', status: 'active', period_end: '', auto_renew: false, cancel_at_period_end: false, card_hint: '', source: '',
  usage: { dm: 62, ai: 0 }, month: '2026-12', rules_used: 2, credits: 0, accounts_limit: 1, accounts_used: 1, group_inactive: false, is_owner: true, owner_username: '', tt_used: 0,
  trial: { active: false, ends_at: '', used: false, offer: true, days: 14, plan: 'kreator', plan_name: 'Kreator', dm: 1000, ai: 50, posts: 30 },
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
  billing, announcement: '', orders_pending: 1,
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
    case 'wa.setup': return { ...base, ready: true, webhook_url: 'https://wanychat.remot.in/webhook/wany-wa', verify_token: 'wany-wa-3f9a1c0d7b2e4a6f8c1d0e9b', wanychat_app_id: '4227152544202744' }
    case 'trial.start': throw new Error('Akun Instagram/TikTok yang terhubung sudah pernah memakai free trial.')
    default: return base
  }
}
