import type { Billing } from '../api'
import { fmt, planLabel } from '../plans'
import { Icon } from './Icon'
import { L, locale } from '../i18n'

const DAY = 86400000
const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / DAY))
const date = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })

// Warna kartu paket: tiap paket punya warna sendiri supaya langsung kelihatan sedang di paket mana.
// Paket baru buatan superadmin (id lain) memakai warna Pro.
export type PlanTone = 'free' | 'trial' | 'kreator' | 'pro' | 'bisnis'
export function planTone(b: Billing | null): PlanTone {
  if (!b || b.plan.id === 'free') return 'free'
  if (b.trial?.active) return 'trial'
  return b.plan.id === 'kreator' || b.plan.id === 'bisnis' ? b.plan.id : 'pro'
}
export const PLAN_ICON: Record<PlanTone, string> = { free: 'spark', trial: 'clock', kreator: 'user', pro: 'bolt', bisnis: 'store' }

// Kartu paket di dasar sidebar: nama paket, masa aktif, dan pemakaian DM bulan ini. Seluruh kartu membuka halaman Langganan.
export function PlanCard({ billing }: { billing: Billing }) {
  const tone = planTone(billing)
  const { plan, usage, trial, period_end } = billing
  const left = tone === 'trial' ? daysLeft(trial!.ends_at) : period_end ? daysLeft(period_end) : null
  const soon = tone !== 'free' && tone !== 'trial' && left !== null && left <= 5
  const late = billing.status === 'past_due'
  const note = late ? L('Tagihan gagal, perbarui pembayaran', 'Payment failed, please update it')
    : tone === 'free' ? L('Tanpa biaya bulanan', 'No monthly fee')
    : tone === 'trial' ? (left ? L(`Free trial, sisa ${left} hari`, `Free trial, ${left} day${left === 1 ? '' : 's'} left`) : L('Free trial berakhir hari ini', 'Free trial ends today'))
    : soon ? (left ? L(`Habis ${left} hari lagi`, `Ends in ${left} day${left === 1 ? '' : 's'}`) : L('Habis hari ini', 'Ends today'))
    : period_end ? L('Sampai ', 'Until ') + date(period_end) : L('Paket aktif', 'Plan active')
  const cta = tone === 'free' ? L('Upgrade paket', 'Upgrade plan') : tone === 'trial' ? L('Berlangganan', 'Subscribe') : soon || late ? L('Perpanjang', 'Renew') : ''
  const pct = plan.dm > 0 ? Math.min(100, (usage.dm / plan.dm) * 100) : 0
  return (
    <a className={'plan-card tone-' + tone} href={tone === 'trial' ? '#/billing?plan=' + trial!.plan : '#/billing'}>
      <span className="pc-top"><span className="pc-ico"><Icon name={PLAN_ICON[tone]} size={16} stroke={2.2} /></span>{tone === 'trial' ? 'Free trial' : L('Paket kamu', 'Your plan')}</span>
      <b className="pc-name">{planLabel(plan.name)}</b>
      <span className="pc-note">{note}</span>
      <span className="pc-dm"><span>{L('DM otomatis', 'DMs sent')}</span><b>{fmt(usage.dm)}/{plan.dm > 0 ? fmt(plan.dm) : '∞'}</b></span>
      {plan.dm > 0 && <span className={'pc-bar' + (pct >= 100 ? ' full' : '')} aria-hidden><i style={{ width: pct + '%' }} /></span>}
      {cta && <span className="pc-cta">{cta}</span>}
    </a>
  )
}
