import { useCallback, useEffect, useState } from 'react'
import { api, type Account, type EventRow, type Followup } from '../api'
import { NeedInstagram } from '../components/Connect'
import { Confirm, EVENT_META, Empty, Segmented, Loader, Spinner, STATUS_LABEL, timeAgo, useToast } from '../components/ui'
import { Icon } from '../components/Icon'

type Tab = 'events' | 'followups'
const FILTERS: { id: string; label: string; match: (e: EventRow) => boolean }[] = [
  { id: 'all', label: 'Semua', match: () => true },
  { id: 'in', label: 'Masuk', match: (e) => ['comment_in', 'dm_in', 'button_tap', 'ref_in', 'menu_tap'].includes(e.type) },
  { id: 'out', label: 'Terkirim', match: (e) => ['comment_reply', 'private_reply', 'dm_out', 'ai_reply', 'followup', 'fb_hide', 'fb_like'].includes(e.type) },
  { id: 'error', label: 'Error', match: (e) => e.status === 'error' },
]
const FU_COLOR: Record<string, string> = { pending: 'yellow', sent: 'green', expired: '', error: 'red' }
const FU_LABEL: Record<string, string> = { pending: 'terjadwal', sent: 'terkirim', expired: 'kedaluwarsa', error: 'gagal' }

export default function Activity({ account }: { account: Account | null }) {
  if (!account) return <><div className="page-head"><div><h1>Aktivitas</h1><p>Log komentar, DM, dan follow-up.</p></div></div><NeedInstagram what="Log aktivitas" /></>
  return <ActivityLog key={account.ig_user_id} />
}

// type facebook / whatsapp = log Page Facebook / nomor WhatsApp yang sedang dibuka
export function ActivityLog({ type }: { type?: 'facebook' | 'whatsapp' }) {
  const toast = useToast()
  const scope = type ? { type } : {}
  const at = (e: { username: string }) => (type ? e.username : '@' + e.username)
  const [tab, setTab] = useState<Tab>('events')
  const [filter, setFilter] = useState('all')
  const [events, setEvents] = useState<EventRow[] | null>(null)
  const [followups, setFollowups] = useState<Followup[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [clearing, setClearing] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [ev, fu] = await Promise.all([
        api<{ events: EventRow[] }>('events.list', { ...scope, limit: 300 }),
        api<{ followups: Followup[] }>('followups.list', scope),
      ])
      setEvents(ev.events)
      setFollowups(fu.followups)
    } catch (e) {
      toast((e as Error).message, 'error')
      setEvents((x) => x || [])
      setFollowups((x) => x || [])
    } finally {
      setLoading(false)
    }
  }, [toast]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load()
    const t = setInterval(load, 20000)
    return () => clearInterval(t)
  }, [load])

  const shown = (events || []).filter(FILTERS.find((f) => f.id === filter)!.match)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Aktivitas</h1>
          <p>Semua komentar, DM, dan balasan yang diproses. Diperbarui otomatis setiap 20 detik.</p>
        </div>
        <button className="btn sm" onClick={load} disabled={loading} aria-label="Muat ulang">{loading ? <Spinner /> : <><Icon name="refresh" size={15} /> Muat ulang</>}</button>
      </div>

      <div className="row" style={{ marginBottom: 18 }}>
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'events', label: 'Log' }, { value: 'followups', label: 'Follow-up' }]} />
        {tab === 'events' && (
          <div className="row" style={{ gap: 6 }}>
            {FILTERS.map((f) => (
              <button key={f.id} className={'chip' + (filter === f.id ? ' on' : '')} onClick={() => setFilter(f.id)}>{f.label}</button>
            ))}
          </div>
        )}
      </div>

      <section className="card">
        {tab === 'events' ? (
          !events ? <Loader /> : shown.length === 0 ? (
            <Empty art="/lp/il/komentar-ke-dm.svg" title="Belum ada aktivitas">Komentar di post yang punya automasi aktif akan tercatat di sini.</Empty>
          ) : (
            <div className="feed">
              {shown.map((e) => {
                const m = EVENT_META[e.type] || { label: e.type, color: '', icon: 'dots' }
                return (
                  <div className="feed-item" key={e.id}>
                    <div>
                      <span className={'badge ' + m.color}><Icon name={m.icon} size={13} /> {m.label}</span>
                      <div className="meta" style={{ marginTop: 4 }} title={new Date(e.createdAt).toLocaleString('id-ID')}>{timeAgo(e.createdAt)}</div>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="small">
                        {e.username ? <b>{at(e)}</b> : <span className="mono muted">{e.ig_user_id || '-'}</span>}
                        {e.rule_name && <span className="muted"> · {e.rule_name}</span>}
                      </div>
                      {e.text && <div className="text">{e.text}</div>}
                      {e.error && <div className="err">{e.error}</div>}
                    </div>
                    <span className={'badge status-badge ' + (e.status === 'error' ? 'red' : e.status === 'skipped' ? '' : 'green')}>{STATUS_LABEL[e.status] || e.status}</span>
                  </div>
                )
              })}
            </div>
          )
        ) : !followups ? <Loader /> : followups.length === 0 ? (
          <Empty art="/lp/il/follow-up.svg" title="Belum ada follow-up">Follow-up dijadwalkan setelah DM pertama terkirim di automasi yang mengaktifkan follow-up.</Empty>
        ) : (
          <div className="feed">
            {followups.map((f) => (
              <div className="feed-item" key={f.id}>
                <div>
                  <span className={'badge ' + FU_COLOR[f.status]}>{FU_LABEL[f.status] || f.status}</span>
                  <div className="meta" style={{ marginTop: 4 }}>{f.status === 'sent' ? 'terkirim ' + timeAgo(f.sent_at) : 'jadwal ' + timeAgo(f.due_at)}</div>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="small">{f.username ? <b>{at(f)}</b> : <span className="mono">{f.ig_user_id}</span>}</div>
                  <div className="text">{f.message}</div>
                  {f.error && <div className="err">{f.error}</div>}
                </div>
                <span />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Aksi berbahaya dijauhkan dari tombol utama */}
      {tab === 'events' && !!events?.length && (
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="btn sm ghost danger-text" onClick={() => setClearing(true)}>Bersihkan log</button>
        </div>
      )}

      {clearing && (
        <Confirm
          title="Bersihkan semua log?"
          body="Semua log aktivitas dan antrean follow-up akan dihapus permanen, termasuk data analitik. Automasi tidak terpengaruh."
          confirmLabel="Hapus semua"
          onCancel={() => setClearing(false)}
          onConfirm={async () => {
            setClearing(false)
            try { await api('logs.clear', scope); toast('Log dibersihkan'); load() } catch (e) { toast((e as Error).message, 'error') }
          }}
        />
      )}
    </>
  )
}
