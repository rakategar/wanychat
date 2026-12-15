import { useState } from 'react'
import { api, deviceId, type Billing } from '../api'
import { fmt } from '../plans'
import { Icon } from './Icon'
import { useToast } from './ui'

const date = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long' })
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
          <b>Free trial {t.plan_name} aktif, sisa {left} hari</b>
          <p>Berakhir {date(t.ends_at)}. Setelah itu akunmu kembali ke paket Gratis, automasi tetap tersimpan.</p>
        </div>
        <a className="btn sm" href={"#/billing?plan=" + t.plan}>Berlangganan</a>
      </section>
    )
  }
  if (!t.offer) return null

  const choices = t.choices && t.choices.length ? t.choices : [{ id: t.plan, name: t.plan_name, dm: t.dm, ai: t.ai }]
  const names = choices.map((c) => c.name).join(' atau ')
  const start = async (c: { id: string; name: string }) => {
    setBusy(true); setError('')
    try {
      await api('trial.start', { device: deviceId(), plan: c.id })
      toast(`Free trial ${c.name} ${t.days} hari aktif.`)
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
        <b>Coba paket {names} gratis {t.days} hari</b>
        <p>Pilih satu paket untuk dicoba dengan semua fiturnya: automasi tanpa batas, follow-up DM, balasan AI, dan DM tanpa tanda Wanychat. Kuota selama trial: {choices.map((c) => `${c.name} ${fmt(c.dm)} DM dan ${fmt(c.ai)} balasan AI`).join(', ')}, plus {fmt(t.posts)} posting.
          Tanpa kartu, tidak ditagih otomatis. Satu kali per akun media sosial: akun yang sudah pernah trial tidak bisa trial lagi walau pakai email lain.</p>
        {error && <div className="trial-err"><Icon name="alert" size={14} /> {error}</div>}
      </div>
      {hasAccount
        ? <div className="trial-btns">{choices.map((c, i) => (
            <button key={c.id} className={'btn' + (i ? '' : ' primary')} disabled={busy} onClick={() => start(c)}>{busy ? 'Memproses...' : (choices.length > 1 ? 'Coba ' + c.name : 'Mulai free trial')}</button>
          ))}</div>
        : <a className="btn" href="#/dashboard">Hubungkan akun dulu</a>}
    </section>
  )
}
