import type { Plan } from '../plans'

export interface MonthRow {
  month: string
  revenue: number
  fees: number
  ai_tokens: number
  ai_cost: number
  fixed_cost: number
  profit: number
  payments: number
  new_users: number
}

export interface AuditRow {
  id: number
  actor: string
  action: string
  target: string
  detail: string
  ip: string
  createdAt: string
}

export interface Overview {
  month: string
  usd_idr: number
  totals: {
    users: number; paid_users: number; suspended: number; active_7d: number; new_this_month: number
    mrr: number; auto_renew: number; canceled: number; past_due: number; rules: number
    beta_pending?: number // pendaftar early access yang menunggu review
  }
  plans: { id: string; name: string; price: number; users: number }[]
  months: MonthRow[]
  usage: { dm: number; ai: number; ai_tokens: number; comments: number; top_ai: { username: string; ai: number; ai_tokens: number; limit: number }[] }
  health: {
    engine_enabled: boolean; signup_open: boolean; ai_enabled: boolean; doku: string; midtrans: string; gateway: 'doku' | 'midtrans'; meta_app: boolean; facebook?: boolean; google: boolean; tiktok: boolean
    errors_24h: Record<string, number>; token_errors: string[]; token_expiring: string[]; last_event_at: string; over_quota: string[]
  }
  audit: AuditRow[]
}

export interface UserRow {
  // satu baris = satu grup langganan (akun Wanychat); ig_user_id = group_id (kunci billing/kredit)
  ig_user_id: string
  group_id: string
  uid: string
  email: string
  email_verified: boolean
  google: boolean
  legacy: boolean
  instagram: { ig_user_id: string; username: string; active: boolean; token_refresh_error: string }[]
  tiktok: { open_id: string; username: string; token_refresh_error: string }[]
  last_login_at: string
  username: string
  name: string
  avatar: string
  created_at: string
  connected_at: string
  token_expires_at: string
  token_refresh_error: string
  plan: string
  subscribed_plan: string
  status: string
  period_end: string
  auto_renew: boolean
  subscription_id: string
  source: string
  card_hint: string
  suspended: boolean
  note: string
  usage: { dm: number; ai: number; ai_tokens: number; comments: number }
  limits: { dm: number; ai: number; rules: number }
  rules: number
  last_event_at: string
  owner_id: string
  owner_username: string
  group_size: number
  active: boolean
  credits: number
  credits_granted: number
  credits_used: number
  beta?: string // status early access: open | allow | legacy | approved | form | pending | rejected
}

export interface PaymentRow {
  id: number
  order_id: string
  account_id: string
  username: string
  plan: string
  amount: number
  status: string
  payment_type: string
  kind: string
  transaction_id: string
  paid_at: string | null
  fee: number
  note: string
  credits?: number
  createdAt: string
}

export interface SettingsView {
  values: Record<string, string | { set: boolean; hint?: string }>
  plans: Plan[]
  webhooks: { meta: string; whatsapp?: string; oauth_redirect: string; google_redirect: string; tiktok_redirect: string; doku: string; midtrans: string }
  totp: boolean
}

// Early access (mode beta), aksi sa.beta
export type BetaStatusSA = 'open' | 'allow' | 'legacy' | 'approved' | 'form' | 'pending' | 'rejected'
export interface BetaRow {
  uid: string
  group_id: string
  email: string
  name: string
  avatar: string
  email_verified: boolean
  google: boolean
  created_at: string
  last_login_at: string
  status: BetaStatusSA // dihitung seolah mode beta menyala
  access_now: boolean // bisa membuka dasbor dengan pengaturan sekarang
  platform: string
  social: string
  business: string
  applied_at: string
  decided_at: string
  plan: string // paket hadiah yang diberikan saat disetujui ('' = tanpa paket)
  note: string
  billing: { plan: string; status: string; period_end: string; source: string } | null
}
export interface BetaView {
  mode: boolean
  since: string
  wa_link: string
  plan: string // paket hadiah bawaan ('none' = tanpa paket)
  days: number
  allow: string
  always: string[]
  meta_app_id?: string // App ID Meta, untuk link "Peran aplikasi" tempat menambah akun penguji
  counts: { pending: number; form: number; approved: number; rejected: number }
  list: BetaRow[]
}
