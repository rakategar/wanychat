import { getLang, L, locale } from './i18n'
// Paket langganan. Nilai bawaan sama dengan n8n/code/lib_plans.js; versi terbaru dibaca dari /plans.json (diatur superadmin).
export interface Plan {
  id: string
  name: string
  price: number
  dm: number
  ai: number
  rules: number
  followup: boolean
  persona: boolean
  accounts: number
  analytics: boolean
  watermark: boolean
  posts?: number // posting multi-platform per bulan (per akun tujuan), 0 = tanpa batas
  wa?: number // nomor WhatsApp Business; 0 = WhatsApp tidak tersedia (bawaan: hanya Bisnis)
}

export interface Topup {
  id: string
  credits: number
  price: number
}

export const DEFAULT_PLANS: Plan[] = [
  { id: 'free', name: 'Gratis', price: 0, dm: 100, ai: 0, rules: 3, followup: false, persona: false, accounts: 1, analytics: false, watermark: true, posts: 10, wa: 0 },
  { id: 'kreator', name: 'Kreator', price: 49000, dm: 1000, ai: 50, rules: 0, followup: true, persona: false, accounts: 1, analytics: false, watermark: false, posts: 60, wa: 0 },
  { id: 'pro', name: 'Pro', price: 99000, dm: 5000, ai: 1000, rules: 0, followup: true, persona: true, accounts: 2, analytics: true, watermark: false, posts: 300, wa: 0 },
  { id: 'bisnis', name: 'Bisnis', price: 249000, dm: 20000, ai: 5000, rules: 0, followup: true, persona: true, accounts: 5, analytics: true, watermark: false, posts: 0, wa: 5 },
]

export const DEFAULT_TOPUPS: Topup[] = [
  { id: 'ai100', credits: 100, price: 10000 },
  { id: 'ai500', credits: 500, price: 39000 },
  { id: 'ai2000', credits: 2000, price: 129000 },
]

export const rupiah = (n: number) => (n < 0 ? '−Rp ' : 'Rp ') + Math.abs(Math.round(n)).toLocaleString(locale())
export const rupiahShort = (n: number, en = false) => (n === 0 ? 'Rp 0' : n % 1000 === 0 && n < 1_000_000 ? `Rp ${n / 1000}${en || getLang() === 'en' ? 'k' : 'rb'}` : rupiah(n))
// Nama paket untuk landing berbahasa Inggris (nama di katalog tetap Bahasa Indonesia)
const PLAN_EN: Record<string, string> = { gratis: 'Free', free: 'Free', kreator: 'Creator', creator: 'Creator', pro: 'Pro', bisnis: 'Business', business: 'Business' }
export const planName = (p: Plan, en = false) => (en && PLAN_EN[p.name.toLowerCase()]) || p.name
// Nama paket di panel, mengikuti bahasa yang dipilih
export const planLabel = (name?: string) => (name ? L(name, PLAN_EN[name.toLowerCase()] || name) : '')
export const fmt = (n: number) => Math.round(n).toLocaleString(locale())
export const fmtEn = (n: number) => Math.round(n).toLocaleString('en-US')

export function planFeatures(p: Plan, en = getLang() === 'en'): string[] {
  const accounts = p.accounts || 1
  const wa = p.wa || 0
  if (en) return [
    `${accounts} Instagram + ${accounts} Facebook Page${accounts > 1 ? "s" : ""} + ${accounts} TikTok`,
    ...(wa ? [`${wa} WhatsApp Business number${wa > 1 ? 's' : ''} (chats, AI, orders)`] : []),
    p.rules ? `${p.rules} automations` : 'Unlimited automations',
    `${fmtEn(p.dm)} automated DMs / month`,
    'Comment replies + DMs + buttons',
    ...(p.followup ? ['DM follow-ups'] : []),
    p.ai ? `${fmtEn(p.ai)} AI replies / month` : 'AI replies via credit top-ups',
    ...(p.persona ? ['AI persona that matches your brand'] : []),
    ...(p.analytics ? ['Analytics & posting dashboard'] : []),
    ...(wa ? ['Product catalog & store payment methods'] : []),
    ...(p.watermark ? ['DMs carry a "via Wanychat" tag'] : ['DMs without the Wanychat tag']),
  ]
  return [
    `${accounts} Instagram + ${accounts} Page Facebook + ${accounts} TikTok`,
    ...(wa ? [`${wa} nomor WhatsApp Business (chat, AI, pesanan)`] : []),
    p.rules ? `${p.rules} automasi` : 'Automasi tanpa batas',
    `${fmt(p.dm)} DM otomatis / bulan`,
    'Balas komentar + DM + tombol',
    ...(p.followup ? ['Follow-up DM'] : []),
    p.ai ? `${fmt(p.ai)} balasan AI / bulan` : 'Balasan AI lewat top-up kredit',
    ...(p.persona ? ['Persona AI sesuai brand'] : []),
    ...(p.analytics ? ['Dasbor analitik & postingan'] : []),
    ...(wa ? ['Katalog produk & metode pembayaran toko'] : []),
    ...(p.watermark ? ['DM berisi tanda "via Wanychat"'] : ['DM tanpa tanda Wanychat']),
  ]
}

export type PublicTrial = { days: number; plan: string; plan_name: string; plans?: string[]; dm: number; ai: number }
// beta: mode early access aktif (akun baru menunggu persetujuan tim); undefined = server lama / gagal dimuat
type PublicPlans = { plans: Plan[]; topups: Topup[]; trial: PublicTrial | null; beta?: boolean }
let cached: Promise<PublicPlans> | null = null
// Di-cache CDN (s-maxage), jadi jarang memicu eksekusi n8n
export function loadPublicCatalog(): Promise<PublicPlans> {
  const fallback: PublicPlans = { plans: DEFAULT_PLANS, topups: DEFAULT_TOPUPS, trial: { days: 14, plan: 'kreator', plan_name: 'Kreator', plans: ['kreator', 'pro'], dm: 1000, ai: 50 } }
  cached ??= fetch('/plans.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d && Array.isArray(d.plans) && d.plans.length
      // Server lama (sebelum field wa): jumlah nomor WhatsApp diambil dari paket bawaan dengan ID sama
      ? { plans: (d.plans as Plan[]).map((p) => (p.wa === undefined ? { ...p, wa: DEFAULT_PLANS.find((x) => x.id === p.id)?.wa ?? 0 } : p)), topups: Array.isArray(d.topups) && d.topups.length ? (d.topups as Topup[]) : DEFAULT_TOPUPS, trial: (d.trial as PublicTrial) || null, beta: typeof d.beta === 'boolean' ? d.beta : undefined }
      : fallback))
    .catch(() => fallback)
  return cached
}
