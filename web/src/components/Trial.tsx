import { useState } from 'react'
import { api, deviceId, type Billing } from '../api'
import { fmt, planLabel } from '../plans'
import { Icon } from './Icon'
import { useToast } from './ui'
import { L, locale, pl } from '../i18n'

const date = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })
const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000))

// Kartu free trial: tawaran (belum pernah trial), status berjalan, atau tidak tampil sama sekali.
// hasAccount = grup sudah punya akun IG/TikTok (syarat trial, karena trial dikunci ke akun sosial).
export function TrialCard({ billing, hasAccount, onStarted, compact }: {
  billing: Billing | null; hasAccount: boolean; onStarted: () => unknown; compact?: boolean
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const t = billing?.trial
  if (!t) return null

  if (t.active) {
    const left = daysLeft(t.ends_at)
    return (
      <section className="card trial-card on">
        <div className="trial-ico"><Icon name="clock" size={20} /></div>
        <div className="trial-txt">
          <b>{L(`Free trial ${planLabel(t.plan_name)} aktif, sisa ${left} hari`, `${planLabel(t.plan_name)} free trial active, ${left} ${pl(left, 'day')} left`)}</b>
          <p>{L('Berakhir ', 'Ends ')}{date(t.ends_at)}{L('. Setelah itu akunmu kembali ke paket Gratis, automasi tetap tersimpan.', '. After that your account returns to the Free plan, and your automations stay saved.')}</p>
        </div>
        <a className="btn sm" href={"#/billing?plan=" + t.plan}>{L('Berlangganan', 'Subscribe')}</a>
      </section>
    )
  }
  if (!t.offer) return null

  const choices = t.choices && t.choices.length ? t.choices : [{ id: t.plan, name: planLabel(t.plan_name), dm: t.dm, ai: t.ai }]
  const names = choices.map((c) => planLabel(c.name)).join(L(' atau ', ' or '))
  const start = async (c: { id: string; name: string }) => {
    setBusy(true); setError('')
    try {
      await api('trial.start', { device: deviceId(), plan: c.id })
      toast(L(`Free trial ${planLabel(c.name)} ${t.days} hari aktif.`, `Your ${t.days}-day ${planLabel(c.name)} free trial is active.`))
      await onStarted()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={'card trial-card' + (compact ? ' compact' : '')}>
      <div className="trial-ico"><Icon name="spark" size={20} /></div>
      <div className="trial-txt">
        <b>{L('Coba paket ', 'Try the ')}{names}{L(' gratis ', ' plan free for ')}{t.days}{L(' hari', ' days')}</b>
        <p>{L('Pilih satu paket untuk dicoba dengan semua fiturnya: automasi tanpa batas, follow-up DM, balasan AI, dan DM tanpa tanda Wanychat. Kuota selama trial: ', 'Pick one plan and try all its features: unlimited automations, follow-up DMs, AI replies, and DMs without the Wanychat tag. Trial quota: ')}{choices.map((c) => L(`${c.name} ${fmt(c.dm)} DM dan ${fmt(c.ai)} balasan AI`, `${c.name} ${fmt(c.dm)} DMs and ${fmt(c.ai)} AI replies`)).join(', ')}{L(', plus ', ', plus ')}{fmt(t.posts)}{L(' posting. Tanpa kartu, tidak ditagih otomatis. Satu kali per akun media sosial: akun yang sudah pernah trial tidak bisa trial lagi walau pakai email lain.', ' posts. No card, no automatic charge. Once per social media account: an account that already had a trial cannot have another, even with a different email.')}</p>
        {error && <div className="trial-err"><Icon name="alert" size={14} /> {error}</div>}
      </div>
      {hasAccount
        ? <div className="trial-btns">{choices.map((c, i) => (
            <button key={c.id} className={'btn' + (i ? '' : ' primary')} disabled={busy} onClick={() => start(c)}>{busy ? L('Memproses...', 'Processing...') : (choices.length > 1 ? L('Coba ', 'Try ') + planLabel(c.name) : L('Mulai free trial', 'Start free trial'))}</button>
          ))}</div>
        : <a className="btn" href="#/dashboard">{L('Hubungkan akun dulu', 'Connect an account first')}</a>}
    </section>
  )
}
