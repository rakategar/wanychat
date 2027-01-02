import type { Plan } from './plans'
import { byLang, L, loadServerText, S } from './i18n'

// Client for the "Wanychat · Admin API" webhook in n8n (proxied as /api by Vite locally, by vercel.json in production)

export type Channel = 'comment' | 'dm' | 'tiktok' | 'ref'
export type MatchMode = 'contains' | 'exact' | 'any'

export interface Rule {
  id?: number
  name: string
  active: boolean
  channel: Channel
  post_ids: string
  keywords: string
  match_mode: MatchMode
  comment_replies: string
  dm_message: string
  dm_button_title: string
  dm_content: string
  followup_enabled: boolean
  followup_delay_min: number
  followup_message: string
  ai_fallback: boolean
  ai_context: string
  hide_comment?: boolean // rule TikTok / Facebook: sembunyikan komentar yang cocok
  like_comment?: boolean // rule Facebook: Page menyukai komentar yang cocok
  dm_link_title?: string // rule Facebook: tombol link (button template) di pesan berisi konten
  dm_link_url?: string
  ai_reply_all?: boolean // AI membalas semua komentar non-keyword, bukan hanya yang perlu
  ai_orders?: boolean // automasi AI DM boleh mencatat pesanan
  createdAt?: string
  updatedAt?: string
}

export interface EventRow {
  id: number
  type: string
  status: string
  rule_id: string
  rule_name: string
  ig_user_id: string
  username: string
  ref_id: string
  media_id: string
  text: string
  error: string
  createdAt: string
}

export interface Followup {
  id: number
  ig_user_id: string
  username: string
  rule_id: string
  due_at: string
  message: string
  status: 'pending' | 'sent' | 'expired' | 'error'
  sent_at: string | null
  error: string
  createdAt: string
}

export interface Account {
  ig_user_id: string
  username: string
  name: string
  avatar: string
  token_expires_at: string
  token_refresh_error: string
  ai_enabled: boolean
  ai_persona: string
  connected_at: string
  owner_id: string
}

// Akun Wanychat (login email/password atau Google); akun sosial terhubung ke sini
export interface Onboarding {
  step?: 'channel' | 'about' | 'source' | 'plan' | 'done'
  channel?: 'instagram' | 'tiktok' | 'facebook' | 'explore'
  for_whom?: 'employer' | 'myself' | 'client'
  heard_from?: string[]
  done?: boolean
}

export interface User {
  uid: string
  email: string
  name: string
  avatar: string
  email_verified: boolean
  has_password: boolean
  has_google: boolean
  onboarding: Onboarding
  marketing_opt_in: boolean
}

// Akun sosial (Instagram / TikTok / Page Facebook) milik user; kuota paket dipakai bersama
export interface SocialAccount {
  type: 'instagram' | 'tiktok' | 'facebook' | 'whatsapp'
  id: string
  username: string
  name: string
  avatar: string
  current: boolean
  active: boolean
  connected_at: string
  token_refresh_error: string
}

export interface TikTokAccount {
  open_id: string
  username: string
  display_name: string
  avatar: string
  connected_at: string
  token_refresh_error: string
}

// Page Facebook (Messenger) yang sedang dibuka
export interface FacebookPage {
  page_id: string
  name: string
  avatar: string
  category: string
  token_error: string
  connected_at: string
  ai_enabled: boolean
  ai_persona: string
  messenger?: Partial<MessengerCfg>
}

// Profil Messenger Page: sapaan, pesan selamat datang (tombol Mulai), ice breaker, menu tetap, jeda saat admin membalas
export interface MessengerCfg {
  greeting: string
  welcome: string
  ice: { id?: string; q: string; reply: string }[]
  menu: { id?: string; title: string; type: 'reply' | 'url'; reply: string; url: string }[]
  pause_min: number
}

// Link m.me ber-ref: membuka chat Messenger Page dan memicu automasi "Link m.me" dengan kode itu
export const mmeLink = (pageId: string, ref: string) => `https://m.me/${pageId}?ref=${encodeURIComponent(ref)}`

// Nomor WhatsApp Business (Cloud API resmi) yang sedang dibuka
export interface WhatsAppNumber {
  phone_number_id: string
  waba_id: string
  display_phone: string
  verified_name: string
  token_error: string
  connected_at: string
  quality: string
  ai_enabled: boolean
  ai_persona: string
  own_app?: boolean // nomor memakai app Meta milik penjual (webhook diarahkan sendiri ke Wanychat)
  app_id?: string
}

// Mode beta (early access): akun baru ditahan sampai disetujui tim. access=false -> panel menampilkan layar menunggu aktivasi
export type BetaStatus = 'open' | 'allow' | 'legacy' | 'approved' | 'form' | 'pending' | 'rejected'
export interface BetaApp {
  name: string
  platform: string
  social: string
  business: string
  applied_at: string
  decided_at: string
}
export interface BetaInfo {
  mode: boolean
  status: BetaStatus
  access: boolean
  applied: boolean
  app: BetaApp | null
  wa_link: string // link grup WhatsApp peserta beta (hanya untuk yang sudah disetujui)
}

export interface Me {
  beta?: BetaInfo
  user: User
  account: Account | null
  tiktok: TikTokAccount | null
  facebook?: FacebookPage | null
  whatsapp?: WhatsAppNumber | null
  accounts: SocialAccount[]
  billing: Billing
  announcement: string
  orders_pending?: number // bukti bayar yang menunggu dicek penjual
  inbox?: boolean // fitur Inbox dibuka untuk akun ini (setelan superadmin)
}

// ----- Inbox: DM dari akun-akun yang terhubung -----
export interface InboxAccount { channel: 'instagram' | 'facebook'; id: string; name: string; avatar: string; active: boolean; error: string }
export interface InboxConv {
  id: string
  channel: InboxAccount['channel']
  account_id: string
  contact_id: string
  username: string
  name: string
  avatar: string
  last_text: string
  last_type: string
  last_dir: 'in' | 'out' | ''
  last_source: string
  last_at: string
  last_in_at: string // jendela balas Meta: 24 jam sejak pesan terakhir pelanggan
  unread: boolean
  done: boolean
  paused_until: string // bot diam sampai waktu ini
  labels?: string[] // id label (InboxKit kind 'label')
  starred?: boolean
  remind_at?: string // pengingat untuk admin
}
export interface InboxMedia { t: string; url: string; name: string; mime: string; key?: string }
// Balasan yang menunggu jam kirim, dan label / balasan cepat buatan admin
export interface InboxJob { ref: string; text: string; at: string; media: InboxMedia[] }
export interface InboxKit { id: string; kind: 'label' | 'reply'; name: string; color: string; body: string }
export interface InboxMsg {
  id: number
  mid: string
  dir: 'in' | 'out'
  source: 'customer' | 'bot' | 'ai' | 'admin' | 'app' | 'note' // note = catatan internal, tidak pernah dikirim
  type: string
  text: string
  status: 'ok' | 'error' | 'sending'
  error: string
  ref: string // penanda kiriman dari browser, supaya kiriman ulang tidak dobel
  rule: string
  at: string
  media: InboxMedia[]
}
export interface InboxOrder { order_id: string; status: OrderStatus; total: number; items: { name: string; qty: number }[]; created_at: string }
export interface InboxSync { cursor: string; full: boolean; unread: number; conversations: InboxConv[]; messages: InboxMsg[]; accounts?: InboxAccount[] }
export interface InboxThread { conversation: InboxConv; more: boolean; messages: InboxMsg[]; orders: InboxOrder[]; scheduled?: InboxJob[] }

export interface Media {
  id: string
  caption?: string
  media_type: string
  media_product_type?: string
  media_url?: string
  thumbnail_url?: string
  permalink: string
  timestamp: string
  comments_count?: number
  like_count?: number
}

export interface Profile {
  user_id: string
  username: string
  name?: string
  profile_picture_url?: string
  followers_count?: number
  media_count?: number
}

export interface Billing {
  plan: Plan
  subscribed_plan: string
  status: string
  period_end: string
  auto_renew: boolean
  cancel_at_period_end: boolean
  card_hint: string
  source: string
  usage: { dm: number; ai: number }
  month: string
  rules_used: number
  credits: number
  accounts_limit: number
  accounts_used: number
  tt_used: number
  fb_used?: number
  wa_used?: number
  wa_limit?: number // nomor WhatsApp yang boleh aktif; 0 = paket tanpa WhatsApp (bawaan: hanya Bisnis)
  wa_plan?: string // paket termurah yang punya WhatsApp (untuk tombol upgrade)
  group_inactive: boolean
  is_owner: boolean
  owner_username: string
  trial?: TrialInfo
}

// Free trial: offer = boleh menampilkan tombol mulai (kelayakan lengkap dicek server saat trial.start)
export interface TrialInfo {
  active: boolean
  ends_at: string
  used: boolean
  offer: boolean
  days: number
  plan: string
  plan_name: string
  dm: number
  ai: number
  posts: number
  choices?: { id: string; name: string; dm: number; ai: number }[] // paket yang boleh dicoba (Kreator, Pro)
}

// ID perangkat acak (bukan sidik jari): satu sinyal tambahan anti-farming trial
export function deviceId(): string {
  try {
    let d = localStorage.getItem('wany_dev')
    if (!d || !/^[a-f0-9]{32}$/.test(d)) {
      const b = new Uint8Array(16)
      crypto.getRandomValues(b)
      d = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
      localStorage.setItem('wany_dev', d)
    }
    return d
  } catch {
    return ''
  }
}

export interface Analytics {
  days: number
  since: string
  events: number
  truncated: boolean
  totals: {
    comments: number; matched: number; dms: number; taps: number; followups: number; ai: number; dm_in: number
    errors: number; quota: number; leads: number; commenters: number; match_rate: number; tap_rate: number
  }
  funnel: { key: string; label: string; value: number }[]
  series: { date: string; comments: number; leads: number; dms: number; taps: number }[]
  posts: { media_id: string; comments: number; commenters: number; matched: number; dms: number; taps: number; ai: number; leads: number; tap_rate: number }[]
  rules: { rule_id: string; name: string; matched: number; dms: number; taps: number; followups: number; ai: number; tap_rate: number }[]
  hours: number[][]
  words: { word: string; count: number }[]
  leads: { ig_user_id: string; username: string; score: number; comments: number; taps: number; dms_in: number; posts: string[]; first_at: string; last_at: string; last_text: string }[]
}

export interface Payment {
  order_id: string
  plan: string
  amount: number
  status: string
  payment_type: string
  kind: string
  credits?: number
  paid_at: string | null
  createdAt: string
  pay_url?: string
}

// Login akun Wanychat (email/password lewat /auth, atau Google): n8n memasang cookie sesi HttpOnly.
// Instagram & TikTok hanya ditautkan ke akun yang sedang login (halaman izin resmi masing-masing).
export const GOOGLE_URL = '/webhook/wany-google'
export const IG_CONNECT_URL = '/webhook/wany-login'
export const TT_CONNECT_URL = '/webhook/wany-tiktok-start'
export const FB_CONNECT_URL = '/webhook/wany-fb-start'
export const connectUrl = (type: SocialAccount['type'], from?: 'onboarding') =>
  type === 'whatsapp' ? '#/whatsapp' : (type === 'tiktok' ? TT_CONNECT_URL : type === 'facebook' ? FB_CONNECT_URL : IG_CONNECT_URL) + (from ? '?from=' + from : '')

export const BETA_HOLD_EVENT = 'wany-beta-hold'

export class ApiError extends Error {
  data?: Record<string, unknown>
  constructor(message: string, public status: number) { super(message) }
}

export async function api<T = Record<string, unknown>>(action: string, payload?: unknown): Promise<T> {
  return post<T>('/api', {}, action, payload)
}

// Daftar / masuk / OTP / reset password (tanpa sesi)
export async function authApi<T = Record<string, unknown>>(action: string, payload?: unknown): Promise<T> {
  return post<T>('/auth', {}, action, payload)
}

// API superadmin: cookie wany_sa (Path=/sa-api, SameSite=Strict) + header khusus anti-CSRF
export async function saApi<T = Record<string, unknown>>(action: string, payload?: unknown): Promise<T> {
  return post<T>('/sa-api', { 'x-wany-sa': '1' }, action, payload)
}

// Inbox punya webhook sendiri yang ringan karena dipanggil tiap beberapa detik
export async function inboxApi<T = Record<string, unknown>>(action: string, payload?: unknown): Promise<T> {
  return post<T>('/inbox-api', {}, action, payload)
}

async function post<T>(url: string, headers: Record<string, string>, action: string, payload?: unknown): Promise<T> {
  if (import.meta.env.VITE_DEMO && url === '/api') return (await import('./demo')).demo(action) as Promise<T>
  if (import.meta.env.VITE_DEMO && url === '/inbox-api') return (await import('./demo')).demoInbox(action, payload as Record<string, unknown>) as Promise<T>
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      credentials: 'same-origin',
      body: JSON.stringify({ action, payload }),
    })
  } catch {
    throw new ApiError(L('Tidak bisa terhubung ke server. Periksa koneksi internet kamu.', 'Cannot reach the server. Check your internet connection.'), 0)
  }
  let data: { ok?: boolean; error?: string } & Record<string, unknown>
  try {
    data = await res.json()
  } catch {
    throw new ApiError(L(`Server sedang bermasalah (HTTP ${res.status}). Coba lagi sebentar lagi.`, `The server is having problems (HTTP ${res.status}). Try again in a moment.`), res.status)
  }
  // Akun ditahan mode beta (mis. akses dicabut saat panel masih terbuka): App memuat ulang status dan menampilkan layar tunggu
  if (!data.ok && data.beta_hold && url !== '/sa-api') window.dispatchEvent(new Event(BETA_HOLD_EVENT))
  if (!data.ok) await loadServerText()
  if (!data.ok) throw Object.assign(new ApiError(S(data.error) || L('Permintaan gagal', 'Request failed'), res.status), { data })
  return data as T
}

// Kanal dasbor yang sedang dibuka (Instagram / TikTok / Facebook), diingat per browser
const CHAN = 'wany_channel'
export const channelPref = {
  get: (): SocialAccount['type'] | '' => { try { const v = localStorage.getItem(CHAN); return v === 'instagram' || v === 'tiktok' || v === 'facebook' || v === 'whatsapp' ? v : '' } catch { return '' } },
  set: (t: SocialAccount['type']) => { try { localStorage.setItem(CHAN, t) } catch { /* mode privat */ } },
}

// Pindah dasbor ke akun sosial lain milik user (sesi login yang sama)
export async function switchAccount(a: Pick<SocialAccount, 'type' | 'id'>) {
  await api('accounts.switch', { type: a.type, id: a.id })
  channelPref.set(a.type)
  window.location.hash = '#/dashboard'
  window.location.reload()
}

// Rule TikTok: balas komentar publik (maks 150 karakter) atau sembunyikan komentar; tanpa DM/follow-up
export const emptyTtRule = (): Rule => ({
  name: '',
  active: true,
  channel: 'tiktok',
  post_ids: '*',
  keywords: '',
  match_mode: 'contains',
  comment_replies: 'Makasih udah komen {username}! Senang kamu mampir\nHalo kak {username}, makasih udah mampir ya\nSiap kak {username}, info lengkapnya ada di bio',
  dm_message: '',
  dm_button_title: '',
  dm_content: '',
  followup_enabled: false,
  followup_delay_min: 60,
  followup_message: '',
  ai_fallback: false,
  ai_context: '',
  hide_comment: false,
})

// Rule Page Facebook: komentar post -> balasan publik / private reply Messenger / sukai, atau sembunyikan (moderasi)
export const emptyFbRule = (): Rule => ({
  ...emptyRule(),
  comment_replies: 'Sudah kami kirim ke inbox ya {nama}\nCek Messenger ya kak {nama}\nSiap kak, detailnya di inbox',
  dm_message: 'Halo {nama}! Makasih sudah komen. Tekan tombol di bawah ya, nanti aku kirim detailnya.',
  hide_comment: false,
  like_comment: true,
  dm_link_title: '',
  dm_link_url: '',
})

// Nama tampilan akun sosial: Instagram/TikTok pakai @username, Page Facebook pakai nama Page
export const accountLabel = (a: Pick<SocialAccount, 'type' | 'username' | 'id'>) =>
  a.type === 'facebook' || a.type === 'whatsapp' ? a.username || a.id : '@' + (a.username || a.id)

export const emptyRule = (): Rule => ({
  name: '',
  active: true,
  channel: 'comment',
  post_ids: '*',
  keywords: '',
  match_mode: 'contains',
  comment_replies: 'Cek DM ya {username}\nUdah aku kirim ke DM kak!\nSiap kak, cek inbox ya',
  dm_message: 'Halo {nama}! Makasih udah komen. Tekan tombol di bawah ya, nanti aku kirim detailnya.',
  dm_button_title: 'Kirim detailnya',
  dm_content: '',
  followup_enabled: false,
  followup_delay_min: 60,
  followup_message: 'Halo kak, gimana? Ada yang mau ditanyain lagi?',
  ai_fallback: false,
  ai_context: '',
})

// Template automasi siap pakai (Beranda): dipilih di Beranda, dibuka di editor halaman Automasi
export const RULE_TEMPLATES: { id: string; title: string; desc: string; rule: Partial<Rule> }[] = byLang(() => [
  {
    id: 'katalog', title: L('Kirim katalog lewat DM', 'Send the catalog by DM'), desc: L('Orang komentar "katalog" atau "harga", langsung dapat DM berisi tombol ke katalogmu.', 'People comment "catalog" or "price" and get a DM with a button to your catalog.'),
    rule: { name: 'Kirim katalog', keywords: 'katalog, harga, pricelist', dm_message: 'Halo {nama}! Makasih udah komen. Tekan tombol di bawah ya, katalog lengkapnya aku kirim.', dm_button_title: 'Lihat katalog', dm_content: 'Ini katalog + harga lengkapnya kak: (tempel link katalogmu)' },
  },
  {
    id: 'giveaway', title: L('Catat peserta giveaway', 'Track giveaway entries'), desc: L('Setiap komentar "ikut" dibalas publik, lalu peserta dapat DM berisi syarat dan link.', 'Every "join" comment gets a public reply, then the participant gets a DM with the rules and link.'),
    rule: { name: 'Giveaway', keywords: 'ikut, mau, join', comment_replies: 'Sudah tercatat {username}, cek DM ya\nSiap {username}, syaratnya ada di DM', dm_message: 'Makasih sudah ikut giveaway, {nama}! Tekan tombol untuk lihat syarat lengkapnya.', dm_button_title: 'Lihat syarat', dm_content: 'Syarat giveaway: (tulis syaratnya di sini)' },
  },
  {
    id: 'tanya-ai', title: L('Jawab pertanyaan pakai AI', 'Answer questions with AI'), desc: L('Pertanyaan seperti "ready?" atau "bisa COD?" dijawab AI dari info produk yang kamu tulis.', 'Questions like "in stock?" or "cash on delivery?" are answered by AI from your product info.'),
    rule: { name: 'Tanya produk (AI)', keywords: 'ready, cod, ukuran, stok', ai_fallback: true, ai_context: 'Tulis info produkmu di sini: harga, ukuran, stok, ongkir, cara order.' },
  },
])
// Template automasi Page Facebook (dasbor Facebook)
export const FB_TEMPLATES: typeof RULE_TEMPLATES = byLang(() => [
  RULE_TEMPLATES[0],
  {
    id: 'fb-spam', title: L('Sembunyikan spam', 'Hide spam'), desc: L('Komentar berisi judi online, pinjol, atau promosi liar langsung disembunyikan dari publik.', 'Comments with online gambling, loan offers, or unwanted promos are hidden from the public right away.'),
    rule: { name: L('Sembunyikan spam', 'Hide spam'), keywords: 'slot, judi, gacor, togel, pinjol, deposit, maxwin', hide_comment: true, like_comment: false, comment_replies: '', dm_message: '', dm_button_title: '' },
  },
  RULE_TEMPLATES[2],
])
const TPL = 'wany_tpl'
export const pendingTemplate = {
  set: (id: string) => { try { sessionStorage.setItem(TPL, id) } catch { /* mode privat */ } },
  // list: template kanal yang sedang dibuka (Instagram: RULE_TEMPLATES, Facebook: FB_TEMPLATES)
  take: (list = RULE_TEMPLATES) => { try { const v = sessionStorage.getItem(TPL); sessionStorage.removeItem(TPL); return list.find((t) => t.id === v) || null } catch { return null } },
}

// Katalog jualan (satu per akun Wanychat, dipakai AI semua kanal untuk menjawab stok & harga)
export interface Product {
  id: number
  sku: string
  name: string
  aliases: string
  description: string
  price: number
  stock: number
  unit: string
  image: string
  image_url: string
  active: boolean
  low_stock: number
  reserved?: number // sedang ditahan pesanan yang belum lunas
  code?: string // kode untuk pesanan (SKU, atau P<id>)
}
export const emptyProduct = (): Product => ({ id: 0, sku: '', name: '', aliases: '', description: '', price: 0, stock: 0, unit: 'pcs', image: '', image_url: '', active: true, low_stock: 0 })

// Metode pembayaran penjual yang dibagikan AI ke pelanggan
export type PayKind = 'bank' | 'ewallet' | 'qris'
export interface PayMethod {
  id: number
  kind: PayKind
  label: string
  account_no: string
  account_name: string
  note: string
  image: string
  image_url: string
  active: boolean
}
export const emptyPay = (kind: PayKind = 'bank'): PayMethod => ({ id: 0, kind, label: '', account_no: '', account_name: '', note: '', image: '', image_url: '', active: true })

// Pesanan dari chat (DM Instagram, Messenger, WhatsApp) yang dicatat AI; dikonfirmasi manual oleh penjual
export type OrderStatus = 'menunggu_bayar' | 'menunggu_verifikasi' | 'lunas' | 'batal' | 'kedaluwarsa'
export interface OrderItem { product_id: number; code: string; name: string; qty: number; price: number; unit: string }
export interface Order {
  order_id: string
  channel: 'instagram' | 'facebook' | 'whatsapp'
  account_id: string
  account_name: string
  contact_id: string
  contact_name: string
  items: OrderItem[]
  subtotal: number
  unique_code: number
  total: number
  status: OrderStatus
  note: string
  created_at: string
  expires_at: string
  paid_at: string
  proof_at: string
  proof_url: string
  proof_duplicate: boolean
}
export interface OrderAction { ok: true; status: OrderStatus; warning: string; notified: boolean; notify_error: string }

// Cadangan foto profil: Page Facebook punya alamat foto publik yang tidak kedaluwarsa
export const avatarFallback = (a: Pick<SocialAccount, 'type' | 'id'>) =>
  a.type === 'facebook' && /^\d+$/.test(a.id) ? `https://graph.facebook.com/${a.id}/picture?type=square&width=96&height=96` : undefined
