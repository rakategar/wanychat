import { useEffect, useMemo, useState } from 'react'
import { accountLabel, avatarFallback, api, pendingTemplate, RULE_TEMPLATES, switchAccount, type Account, type Billing, type EventRow, type Me, type Profile, type Rule } from '../api'
import { CHANNEL, ChannelLogo, ConnectButtons, IgCreatorGuide } from '../components/Connect'
import type { Page } from '../App'
import { Avatar, EVENT_META, Loader, timeAgo } from '../components/ui'
import { TrialCard } from '../components/Trial'
import { Icon, type IconName } from '../components/Icon'
import { Meter } from './Billing'
import { L, locale, pl } from '../i18n'
import { planLabel } from '../plans'

type Sub = { subscribed_fields: string[] }

export default function Dashboard({ me, go, reload }: { me: Me; go: (p: Page) => void; reload: () => unknown }) {
  if (me.account) return <IgDashboard key={me.account.ig_user_id} account={me.account} billing={me.billing} go={go} reload={reload} />
  return <StartDashboard me={me} go={go} reload={reload} />
}

// Belum ada akun Instagram: ajak menghubungkan akun (TikTok-only diarahkan ke halaman TikTok)
function StartDashboard({ me, go, reload }: { me: Me; go: (p: Page) => void; reload: () => unknown }) {
  const { user, billing, accounts } = me
  return (
    <>
      <div className="page-head"><div><h1>{L('Beranda', 'Home')}</h1></div></div>
      <div className="page-wrap">
        <h2 className="hello">{L('Halo, ', 'Hello, ')}{(user.name || user.email).split(' ')[0]}</h2>
        <div className="hello-sub">{accounts.length ? L(`${accounts.length} akun terhubung`, `${accounts.length} account${accounts.length === 1 ? '' : 's'} connected`) : L('Belum ada akun yang terhubung', 'No account connected yet')}</div>
        <div style={{ marginTop: 20 }}><TrialCard billing={billing} hasAccount={accounts.length > 0 || !!me.tiktok || !!me.facebook} onStarted={reload} /></div>

        <div className="section-head"><h2>{L('Hubungkan akun pertamamu', 'Connect your first account')}</h2></div>
        <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="connect-hero">
            <div className="stack" style={{ gap: 12 }}>
              <h3 className="card-title" style={{ fontSize: 18, margin: 0 }}>{L('Instagram, Facebook, TikTok, dan WhatsApp, dari satu dasbor', 'Instagram, Facebook, TikTok, and WhatsApp in one dashboard')}</h3>
              <p className="muted" style={{ margin: 0 }}>{L('Instagram: komentar jadi DM otomatis, tombol, dan balasan AI. TikTok: balas dan sembunyikan komentar video. Page Facebook: komentar post jadi DM Messenger dan moderasi spam otomatis. Kamu masuk lewat halaman izin resmi masing-masing; Wanychat tidak pernah melihat password-nya.', 'Instagram: turn comments into automated DMs, buttons, and AI replies. TikTok: reply to and hide video comments. Facebook Page: turn post comments into Messenger DMs, with automatic spam moderation. You log in on each platform\'s official permission page; Wanychat never sees your password.')}</p>
              <ConnectButtons />
              <p className="hint">{L('Instagram harus akun Kreator, bukan akun pribadi. Paket langganan ', 'Instagram must be a Creator account, not a personal one. Your plan covers ')}{planLabel(billing.plan.name)}: {billing.accounts_limit} Instagram + {billing.accounts_limit} TikTok + {billing.accounts_limit}{L(' Page Facebook', ' Facebook Page')}{(billing.wa_limit ?? 0) > 0 ? <> + {billing.wa_limit}{L(' nomor WhatsApp', ' WhatsApp number')}</> : <>{L('. WhatsApp Business khusus paket Bisnis', '. WhatsApp Business is for the Business plan')}</>}.</p>
              <IgCreatorGuide />
            </div>
            <div className="connect-art" aria-hidden>
              {['komentar', 'tombol-dm', 'balasan-ai', 'izin'].map((n) => <img key={n} src={`/lp/ic/${n}.svg`} alt="" />)}
            </div>
          </div>
        </section>

        {accounts.length > 0 && <>
          <div className="section-head"><h2>{L('Akun terhubung', 'Connected accounts')}</h2></div>
          <section className="card">
            {accounts.map((a) => (
              <div key={a.type + a.id} className="member-row">
                <Avatar src={a.avatar} fallback={avatarFallback(a)} name={accountLabel(a)} />
                <div><div className="ellipsis" style={{ fontWeight: 600 }}>{accountLabel(a)}</div><div className="small muted row" style={{ gap: 4 }}><ChannelLogo type={a.type} size={14} /> {CHANNEL[a.type].label}</div></div>
                <button className="btn sm" onClick={() => { if (a.type === 'facebook') window.location.hash = '/facebook'; else if (a.type === 'whatsapp') switchAccount(a).catch(() => {}); else go(a.type === 'tiktok' ? 'tiktok' : 'dashboard') }}>{L('Buka', 'Open')}</button>
              </div>
            ))}
          </section>
        </>}
        <Discover />
      </div>
    </>
  )
}

function IgDashboard({ account, billing, go, reload }: { account: Account; billing: Billing | null; go: (p: Page) => void; reload: () => unknown }) {
  const [events, setEvents] = useState<EventRow[] | null>(null)
  const [rules, setRules] = useState<Rule[]>([])
  const [profile, setProfile] = useState<Profile | null>(null)
  const [subs, setSubs] = useState<string[] | null>(null)
  const [igError, setIgError] = useState('')

  useEffect(() => {
    api<{ events: EventRow[] }>('events.list', { limit: 500 }).then((r) => setEvents(r.events)).catch(() => setEvents([]))
    api<{ rules: Rule[] }>('rules.list').then((r) => setRules(r.rules)).catch(() => {})
    api<{ profile: Profile; subscriptions: Sub[] | null }>('ig.test')
      .then((r) => {
        setProfile(r.profile)
        setSubs(r.subscriptions ? r.subscriptions.flatMap((s) => s.subscribed_fields) : null)
      })
      .catch((e) => setIgError(e.message))
  }, [])

  const stats = useMemo(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const today = (events || []).filter((e) => new Date(e.createdAt) >= start)
    const n = (fn: (e: EventRow) => boolean) => today.filter(fn).length
    return {
      comments: n((e) => e.type === 'comment_in'),
      dms: n((e) => (e.type === 'private_reply' || e.type === 'dm_out' || e.type === 'followup') && e.status === 'ok'),
      taps: n((e) => e.type === 'button_tap'),
      ai: n((e) => e.type === 'ai_reply' && e.status === 'ok'),
      errors: n((e) => e.status === 'error'),
    }
  }, [events])

  const activeRules = rules.filter((r) => r.active).length
  const expires = account.token_expires_at ? new Date(account.token_expires_at) : null
  const daysLeft = expires ? Math.round((expires.getTime() - Date.now()) / 86400000) : null
  const hasComments = subs?.includes('comments')

  const checks: { ok: 'ok' | 'bad' | 'warn'; title: string; desc: string; action?: Page }[] = [
    !igError
      ? { ok: 'ok', title: L('Instagram terhubung', 'Instagram connected'), desc: `@${account.username}` }
      : { ok: 'bad', title: L('Koneksi Instagram bermasalah', 'Instagram connection problem'), desc: igError, action: 'settings' },
    subs === null
      ? { ok: 'warn', title: L('Memeriksa koneksi…', 'Checking the connection…'), desc: L('Sebentar ya.', 'One moment.') }
      : hasComments
        ? { ok: 'ok', title: L('Menerima komentar & DM', 'Receiving comments & DMs'), desc: L('Komentar baru langsung diproses.', 'New comments are processed right away.') }
        : { ok: 'bad', title: L('Belum menerima komentar', 'Not receiving comments yet'), desc: L('Buka halaman Akun lalu tekan "Perbaiki".', 'Open the Account page, then press "Fix".'), action: 'settings' },
    activeRules
      ? { ok: 'ok', title: L(`${activeRules} automasi aktif`, `${activeRules} automation${activeRules === 1 ? '' : 's'} active`), desc: L(`${rules.length} total automasi`, `${rules.length} automation${rules.length === 1 ? '' : 's'} in total`) }
      : { ok: 'warn', title: L('Belum ada automasi aktif', 'No active automations yet'), desc: L('Buat automasi pertama kamu.', 'Create your first automation.'), action: 'automations' },
    daysLeft === null
      ? { ok: 'ok', title: L('Koneksi diperpanjang otomatis', 'Connection renews automatically'), desc: L('Tidak perlu login ulang.', 'No need to log in again.') }
      : daysLeft > 3 && !account.token_refresh_error
        ? { ok: 'ok', title: L('Koneksi diperpanjang otomatis', 'Connection renews automatically'), desc: L(`Aman ${daysLeft} hari ke depan, lalu diperpanjang sendiri.`, `Good for the next ${daysLeft} day${daysLeft === 1 ? '' : 's'}, then renews by itself.`) }
        : { ok: 'bad', title: L('Koneksi hampir habis', 'Connection about to expire'), desc: L('Masuk ulang dengan Instagram di halaman Akun.', 'Log in with Instagram again on the Account page.'), action: 'settings' },
  ]

  const allOk = checks.every((c) => c.ok === 'ok')
  const name = profile?.name ? profile.name.split(/[|·-]/)[0].trim() : account.username
  const useTemplate = (id: string) => { pendingTemplate.set(id); go('automations') }

  return (
    <>
      <div className="page-head">
        <div><h1>{L('Beranda', 'Home')}</h1></div>
        <button className="btn primary" onClick={() => go('automations')}><Icon name="plus" size={16} />{L(' Automasi baru', ' New automation')}</button>
      </div>

      <div className="page-wrap">
        <h2 className="hello">{L('Halo, ', 'Hello, ')}{name}</h2>
        <div className="hello-sub">
          <ChannelLogo type="instagram" size={14} /> @{account.username}
          <span aria-hidden>·</span> {activeRules}{L(' automasi aktif', ` active ${pl(activeRules, 'automation')}`)}
          {billing?.plan.analytics && <><span aria-hidden>·</span><button className="linklike" onClick={() => go('analytics')}>{L('Lihat analitik', 'See analytics')}</button></>}
        </div>

        <div style={{ marginTop: 20 }}><TrialCard billing={billing} hasAccount onStarted={reload} /></div>

        {stats.errors > 0 && (
          <button className="callout pink err-callout" style={{ marginTop: 24, marginBottom: 0 }} onClick={() => go('activity')}>
            <b>{stats.errors}{L(' balasan gagal hari ini', ` failed ${pl(stats.errors, 'reply', 'replies')} today`)}</b><span className="row" style={{ gap: 4 }}>{L('Lihat log ', 'See the log ')}<Icon name="right" size={15} /></span>
          </button>
        )}

        <div className="section-head"><h2>{L('Hari ini', 'Today')}</h2><button className="linklike" onClick={() => go('activity')}>{L('Lihat aktivitas', 'See activity')}</button></div>
        <div className="grid stats dash-stats">
          <Stat n={stats.comments} label={L('Komentar masuk', 'Comments in')} loading={!events} />
          <Stat n={stats.dms} label={L('DM terkirim', 'DMs sent')} loading={!events} />
          <Stat n={stats.taps} label={L('Tombol ditekan', 'Button taps')} loading={!events} />
          <Stat n={stats.ai} label={L('Balasan AI', 'AI replies')} loading={!events} />
        </div>

        <div className="section-head"><h2>{L('Mulai otomatisasi', 'Start automating')}</h2></div>
        <div className="action-cards">
          <ActionCard icon="chat" title={L('Komentar jadi DM', 'Comments to DMs')} desc={L('Balas komentar keyword, lalu kirim DM berisi tombol.', 'Reply to keyword comments, then send a DM with a button.')} onClick={() => go('automations')} />
          <ActionCard icon="inbox" title={L('Balas DM masuk', 'Answer incoming DMs')} desc={L('Jawab DM dengan keyword yang sama setiap hari.', 'Answer the DMs that ask the same thing every day.')} onClick={() => go('automations')} />
          <ActionCard icon="send" title={L('Post ke banyak akun', 'Post to many accounts')} desc={L('Terbitkan sekaligus, lalu kelola postingan dan komentarnya.', 'Publish everywhere at once, then manage the posts and their comments.')} onClick={() => go('posting')} />
        </div>

        <div className="section-head"><h2>{L('Atau pakai template siap jalan', 'Or use a ready-made template')}</h2><button className="linklike" onClick={() => go('automations')}>{L('Lihat semua automasi', 'See all automations')}</button></div>
        <div className="tpl-cards">
          {RULE_TEMPLATES.map((t) => (
            <button key={t.id} className="tpl-card" onClick={() => useTemplate(t.id)}>
              <span className="t">{t.title}</span>
              <span className="d">{t.desc}</span>
              <span className="foot"><Icon name="flow" size={14} />{L(' Automasi komentar', ' Comment automations')}</span>
            </button>
          ))}
        </div>

        <div className="grid two" style={{ marginTop: 40 }}>
          {billing && (
            <section className="card quota-card">
              <div className="row between">
                <h2 className="card-title" style={{ margin: 0 }}>{L('Kuota paket ', '')}{planLabel(billing.plan.name)}{L('', ' plan quota')}</h2>
                <button className="btn sm" onClick={() => go('billing')}>{billing.plan.id === 'free' ? 'Upgrade' : L('Kelola', 'Manage')}</button>
              </div>
              <Meter label={L('DM bulan ini', 'DMs this month')} used={billing.usage.dm} limit={billing.plan.dm} />
              <Meter label={L('Balasan AI', 'AI replies')} used={billing.usage.ai} limit={billing.plan.ai} none={billing.credits > 0 ? L(`${billing.credits.toLocaleString(locale())} kredit top-up`, `${billing.credits.toLocaleString(locale())} top-up credits`) : L('Mulai paket Kreator atau top-up', 'From the Creator plan, or top up')} />
            </section>
          )}

          <details className="card status-card" open={!allOk}>
            <summary>
              <h2 className="card-title">{L('Status sistem', 'System status')}</h2>
              {allOk ? <span className="badge green">{L('Semua normal', 'All normal')}</span> : <span className="badge red">{L('Perlu dicek', 'Needs attention')}</span>}
            </summary>
            {checks.map((c) => (
              <div className="check" key={c.title}>
                <span className={'dot ' + c.ok} aria-hidden><Icon name={c.ok === 'ok' ? 'check' : c.ok === 'bad' ? 'x' : 'dots'} size={13} stroke={2.5} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: 'var(--n900)' }}>{c.title}</div>
                  <div className="small muted" style={{ wordBreak: 'break-word' }}>{c.desc}</div>
                </div>
                {c.action && c.ok !== 'ok' && <button className="btn sm" onClick={() => go(c.action!)}>{L('Perbaiki', 'Fix')}</button>}
              </div>
            ))}
          </details>

          <section className="card" style={{ gridColumn: '1 / -1' }}>
            <div className="row between">
              <h2 className="card-title">{L('Aktivitas terbaru', 'Recent activity')}</h2>
              <button className="linklike" onClick={() => go('activity')}>{L('Lihat semua', 'See all')}</button>
            </div>
            {!events ? <Loader /> : events.length === 0 ? (
              <p className="muted" style={{ margin: '8px 0 0' }}>{L('Belum ada aktivitas. Komentar dan DM yang masuk akan muncul di sini.', 'No activity yet. Incoming comments and DMs will show up here.')}</p>
            ) : (
              <div className="feed">
                {events.slice(0, 7).map((e) => {
                  const m = EVENT_META[e.type] || { label: e.type, color: '', icon: 'dots' }
                  return (
                    <div key={e.id} className="row mini-feed" style={{ flexWrap: 'nowrap' }}>
                      <Icon name={m.icon} size={16} />
                      <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span style={{ fontWeight: 600, color: 'var(--n900)' }}>{e.username ? '@' + e.username : m.label}</span> <span className="muted">{e.text}</span>
                      </div>
                      {e.status === 'error' && <span className="badge red">{L('gagal', 'failed')}</span>}
                      <span className="small muted" style={{ whiteSpace: 'nowrap' }}>{timeAgo(e.createdAt)}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>

        <Discover />
      </div>
    </>
  )
}

function ActionCard({ icon, title, desc, onClick }: { icon: IconName; title: string; desc: string; onClick: () => void }) {
  return (
    <button className="action-card" onClick={onClick}>
      <span>
        <span className="row" style={{ gap: 8 }}><Icon name={icon} size={16} /><span className="t">{title}</span></span>
        <span className="d" style={{ display: 'block' }}>{desc}</span>
      </span>
      <span className="go"><Icon name="right" size={16} /></span>
    </button>
  )
}

// "Pelajari lebih lanjut": kartu edukasi dengan ikon kaca pastel yang sama dengan landing
function Discover() {
  const items = [
    { k: L('Yang perlu diketahui', 'Good to know'), t: L('Cara komentar berubah jadi DM', 'How a comment turns into a DM'), art: '/lp/ic/komentar.svg', href: '/#cara-kerja' },
    { k: L('Mulai dari sini', 'Start here'), t: L('Balasan AI dari info produkmu', 'AI replies from your product info'), art: '/lp/ic/balasan-ai.svg', href: '/#fitur' },
    { k: L('Praktik terbaik', 'Best practices'), t: L('Follow-up yang tidak terasa spam', 'Follow-ups that do not feel like spam'), art: '/lp/ic/follow-up.svg', href: '/#faq' },
    { k: L('Analitik', 'Analytics'), t: L('Lihat post mana yang paling banyak lead', 'See which post brings the most leads'), art: '/lp/ic/analitik.svg', href: '#/analytics' },
  ]
  return (
    <>
      <div className="section-head"><h2>{L('Pelajari lebih lanjut', 'Learn more')}</h2></div>
      <div className="disc-cards">
        {items.map((d) => (
          <a key={d.t} className="disc-card" href={d.href}>
            <span className="art"><img src={d.art} alt="" width={44} height={44} loading="lazy" /></span>
            <span className="h"><span className="k">{d.k}</span><span className="t">{d.t}</span></span>
            <span className="go" aria-hidden><Icon name="right" size={16} /></span>
          </a>
        ))}
      </div>
    </>
  )
}

function Stat({ n, label, loading }: { n: number; label: string; loading: boolean }) {
  return (
    <div className="card stat">
      <div className="lbl">{label}</div>
      <div className="num">{loading ? '-' : n}</div>
    </div>
  )
}
