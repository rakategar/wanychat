import { useEffect, useState } from 'react'
import type { Page } from '../App'
import { api, avatarFallback, FB_TEMPLATES, pendingTemplate, type Billing, type FacebookPage, type SocialAccount } from '../api'
import { Avatar, Spinner, timeAgo, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { ChannelLogo, FbConnect } from '../components/Connect'
import { AutomationList } from './Automations'
import { ActivityLog } from './Activity'
import { AnalyticsView } from './Analytics'
import MessengerSettings from './Messenger'
import { fmt, planLabel } from '../plans'
import { L, S } from '../i18n'

export type FbView = 'dashboard' | 'automations' | 'activity' | 'analytics' | 'messenger'

interface Status {
  page: FacebookPage
  profile: { name?: string; category?: string; followers_count?: number; link?: string } | null
  error: string
  subscribed: boolean | null
  active: boolean
  rules_used: number
}

// Kanal Page Facebook (Messenger): dasbor, automasi komentar, aktivitas, analitik
export default function FacebookPage({ page, accounts, billing, view, go }: {
  page: FacebookPage; accounts: SocialAccount[]; billing: Billing | null; view: FbView; go: (p: Page) => void
}) {
  const inactive = accounts.some((a) => a.type === 'facebook' && a.id === page.page_id && !a.active)
  const banner = inactive && (
    <div className="callout pink announce" role="status">
      {L('Automasi Page ini berhenti: paket ', 'Automations for this Page are stopped: the ')}{planLabel(billing?.plan.name)}{L(' hanya untuk ', ' plan only covers ')}{billing?.accounts_limit}{L(' Page Facebook. Naikkan paket atau lepas Page lain. ', ' Facebook Page(s). Upgrade or disconnect another Page. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a>
    </div>
  )
  if (view === 'automations') return <>{banner}<AutomationList key={page.page_id} owner={page.name} avatar={page.avatar} billing={billing} platform="facebook" pageId={page.page_id} /></>
  if (view === 'activity') return <>{banner}<ActivityLog key={page.page_id} type="facebook" /></>
  if (view === 'messenger') return <>{banner}<MessengerSettings key={page.page_id} page={page} /></>
  if (view === 'analytics') return <>{banner}<AnalyticsView key={page.page_id} billing={billing} go={go} type="facebook" /></>
  return <>{banner}<Dashboard page={page} go={go} /></>
}

function Dashboard({ page, go }: { page: FacebookPage; go: (p: Page) => void }) {
  const toast = useToast()
  const [st, setSt] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<Status>('fb.status').then(setSt).catch((e) => toast(e.message, 'error'))
  }, [toast])

  const subscribe = async () => {
    setBusy(true)
    try { await api('fb.subscribe'); toast(L('Webhook Page aktif.', 'Page webhook is active.')); setSt((s) => s && { ...s, subscribed: true }) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const p = st?.page || page
  const broken = !!(st?.error || p.token_error)
  const useTemplate = (id: string) => { pendingTemplate.set(id); go('automations') }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{L('Dasbor Facebook', 'Facebook dashboard')}</h1>
          <p>{L('Komentar di post Page jadi balasan, DM Messenger, dan moderasi otomatis.', 'Turn Page post comments into replies, Messenger DMs, and automatic moderation.')}</p>
        </div>
      </div>
      <div className="stack" style={{ gap: 20 }}>
        <section className="card tt-profile">
          <div className="row" style={{ flexWrap: 'nowrap', gap: 14 }}>
            <Avatar src={p.avatar} fallback={avatarFallback({ type: 'facebook', id: p.page_id })} name={p.name} size={64} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }} className="ellipsis">{p.name}</div>
              <div className="muted small row" style={{ gap: 6 }}><ChannelLogo type="facebook" size={14} /> {p.category || L('Page Facebook', 'Facebook Page')}</div>
              {st?.profile?.followers_count !== undefined && (
                <div className="row small" style={{ gap: 14, marginTop: 4 }}><span><b>{fmt(st.profile.followers_count)}</b>{L(' pengikut', ' followers')}</span></div>
              )}
            </div>
          </div>
          <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
            {!st ? <Spinner />
              : broken ? <><span className="badge orange">{L('Perlu dihubungkan ulang', 'Needs reconnecting')}</span><FbConnect className="btn sm fb-btn">{L('Hubungkan ulang', 'Reconnect')}</FbConnect></>
              : st.subscribed === false ? <><span className="badge orange">{L('Webhook belum aktif', 'Webhook not active yet')}</span><button className="btn sm" onClick={subscribe} disabled={busy}>{busy ? <Spinner /> : L('Aktifkan', 'Activate')}</button></>
              : <span className="badge green">{L('● Terhubung', '● Connected')}</span>}
            {p.connected_at && <span className="small muted">{L('Terhubung ', 'Connected ')}{timeAgo(p.connected_at)}</span>}
          </div>
        </section>
        {broken && <div className="callout pink" role="alert" style={{ margin: 0 }}>{S(st?.error || p.token_error)}</div>}

        <div className="grid three">
          {([['automations', 'flow', L('Automasi', 'Automations'), L(`Keyword komentar → balasan, DM Messenger, tombol, follow-up, AI, dan sembunyikan spam.${st ? L(` ${st.rules_used} automasi.`, ` ${st.rules_used} automation${st.rules_used === 1 ? '' : 's'}.`) : ''}`, `Comment keyword → reply, Messenger DM, buttons, follow-ups, AI, and spam hiding.${st ? L(` ${st.rules_used} automasi.`, ` ${st.rules_used} automation${st.rules_used === 1 ? '' : 's'}.`) : ''}`)],
            ['messenger', 'chat', 'Messenger', L('Pesan selamat datang, ice breaker, menu, dan jeda saat admin membalas.', 'Welcome message, ice breakers, menu, and a pause when an admin replies.')],
            ['activity', 'inbox', L('Aktivitas', 'Activity'), L('Komentar masuk, balasan, DM, dan komentar yang disembunyikan.', 'Incoming comments, replies, DMs, and hidden comments.')],
            ['analytics', 'chart', L('Analitik', 'Analytics'), L('Post dan automasi yang paling banyak menghasilkan lead.', 'The posts and automations that bring the most leads.')]] as const).map(([id, icon, title, desc]) => (
            <button key={id} className="card stack tt-shortcut" onClick={() => go(id)}>
              <b className="row" style={{ fontSize: 15, fontWeight: 600, gap: 8 }}><Icon name={icon} /> {title}<Icon name="right" size={16} className="push" /></b>
              <span className="small muted">{desc}</span>
            </button>
          ))}
        </div>

        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>{L('Mulai cepat', 'Quick start')}</h2>
          <div className="grid three">
            {FB_TEMPLATES.map((t) => (
              <button key={t.id} className="card stack tt-shortcut" onClick={() => useTemplate(t.id)}>
                <b style={{ fontSize: 15, fontWeight: 600 }}>{t.title}</b>
                <span className="small muted">{t.desc}</span>
              </button>
            ))}
          </div>
          <p className="hint" style={{ margin: 0 }}>
            {L('Messenger hanya mengizinkan satu pesan otomatis ke orang yang komentar (maksimal 7 hari setelah komentar). Setelah dia menekan tombol atau membalas, percakapan terbuka 24 jam untuk link dan follow-up.', 'Messenger allows only one automated message to someone who commented (up to 7 days after the comment). Once they tap the button or reply, the chat is open for 24 hours for links and follow-ups.')}
          </p>
        </section>
      </div>
    </>
  )
}
