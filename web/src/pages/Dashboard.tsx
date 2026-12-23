import { useEffect, useMemo, useState } from 'react'
import { accountLabel, avatarFallback, api, pendingTemplate, RULE_TEMPLATES, switchAccount, type Account, type Billing, type EventRow, type Me, type Profile, type Rule } from '../api'
import { CHANNEL, ChannelLogo, ConnectButtons, IgCreatorSteps } from '../components/Connect'
import type { Page } from '../App'
import { Avatar, EVENT_META, Loader, timeAgo } from '../components/ui'
import { TrialCard } from '../components/Trial'
import { Icon, type IconName } from '../components/Icon'
import { Meter } from './Billing'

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
      <div className="page-head"><div><h1>Beranda</h1></div></div>
      <div className="page-wrap">
        <h2 className="hello">Halo, {(user.name || user.email).split(' ')[0]}</h2>
        <div className="hello-sub">{accounts.length ? `${accounts.length} akun terhubung` : 'Belum ada akun yang terhubung'}</div>
        <div style={{ marginTop: 20 }}><TrialCard billing={billing} hasAccount={accounts.length > 0 || !!me.tiktok || !!me.facebook} onStarted={reload} /></div>

        <div className="section-head"><h2>Hubungkan akun pertamamu</h2></div>
        <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="connect-hero">
            <div className="stack" style={{ gap: 12 }}>
              <h3 className="card-title" style={{ fontSize: 18, margin: 0 }}>Instagram, Facebook, TikTok, dan WhatsApp, dari satu dasbor</h3>
              <p className="muted" style={{ margin: 0 }}>Instagram: komentar jadi DM otomatis, tombol, dan balasan AI. TikTok: balas dan sembunyikan komentar video.
                Page Facebook: komentar post jadi DM Messenger dan moderasi spam otomatis.
                Kamu masuk lewat halaman izin resmi masing-masing; Wanychat tidak pernah melihat password-nya.</p>
              <ConnectButtons />
              <p className="hint">Masih pakai akun Instagram pribadi? Ubah dulu ke akun Kreator. <IgCreatorSteps /> Akun Bisnis juga bisa.</p>
              <p className="hint">Paket {billing.plan.name}: {billing.accounts_limit} Instagram + {billing.accounts_limit} TikTok + {billing.accounts_limit} Page Facebook{(billing.wa_limit ?? 0) > 0 ? <> + {billing.wa_limit} nomor WhatsApp</> : <>. WhatsApp Business khusus paket Bisnis</>}.</p>
            </div>
            <div className="connect-art" aria-hidden>
              {['komentar', 'tombol-dm', 'balasan-ai', 'izin'].map((n) => <img key={n} src={`/lp/ic/${n}.svg`} alt="" />)}
            </div>
          </div>
        </section>

        {accounts.length > 0 && <>
          <div className="section-head"><h2>Akun terhubung</h2></div>
          <section className="card">
            {accounts.map((a) => (
              <div key={a.type + a.id} className="member-row">
                <Avatar src={a.avatar} fallback={avatarFallback(a)} name={accountLabel(a)} />
                <div><div className="ellipsis" style={{ fontWeight: 500 }}>{accountLabel(a)}</div><div className="small muted row" style={{ gap: 4 }}><ChannelLogo type={a.type} size={14} /> {CHANNEL[a.type].label}</div></div>
                <button className="btn sm" onClick={() => { if (a.type === 'facebook') window.location.hash = '/facebook'; else if (a.type === 'whatsapp') switchAccount(a).catch(() => {}); else go(a.type === 'tiktok' ? 'tiktok' : 'dashboard') }}>Buka</button>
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
      ? { ok: 'ok', title: 'Instagram terhubung', desc: `@${account.username}` }
      : { ok: 'bad', title: 'Koneksi Instagram bermasalah', desc: igError, action: 'settings' },
    subs === null
      ? { ok: 'warn', title: 'Memeriksa koneksi…', desc: 'Sebentar ya.' }
      : hasComments
        ? { ok: 'ok', title: 'Menerima komentar & DM', desc: 'Komentar baru langsung diproses.' }
        : { ok: 'bad', title: 'Belum menerima komentar', desc: 'Buka halaman Akun lalu tekan "Perbaiki".', action: 'settings' },
    activeRules
      ? { ok: 'ok', title: `${activeRules} automasi aktif`, desc: `${rules.length} total automasi` }
      : { ok: 'warn', title: 'Belum ada automasi aktif', desc: 'Buat automasi pertama kamu.', action: 'automations' },
    daysLeft === null
      ? { ok: 'ok', title: 'Koneksi diperpanjang otomatis', desc: 'Tidak perlu login ulang.' }
      : daysLeft > 3 && !account.token_refresh_error
        ? { ok: 'ok', title: 'Koneksi diperpanjang otomatis', desc: `Aman ${daysLeft} hari ke depan, lalu diperpanjang sendiri.` }
        : { ok: 'bad', title: 'Koneksi hampir habis', desc: 'Masuk ulang dengan Instagram di halaman Akun.', action: 'settings' },
  ]

  const allOk = checks.every((c) => c.ok === 'ok')
  const name = profile?.name ? profile.name.split(/[|·-]/)[0].trim() : account.username
  const useTemplate = (id: string) => { pendingTemplate.set(id); go('automations') }

  return (
    <>
      <div className="page-head">
        <div><h1>Beranda</h1></div>
        <button className="btn primary" onClick={() => go('automations')}><Icon name="plus" size={16} /> Automasi baru</button>
      </div>

      <div className="page-wrap">
        <h2 className="hello">Halo, {name}</h2>
        <div className="hello-sub">
          <ChannelLogo type="instagram" size={14} /> @{account.username}
          <span aria-hidden>·</span> {activeRules} automasi aktif
          {billing?.plan.analytics && <><span aria-hidden>·</span><button className="linklike" onClick={() => go('analytics')}>Lihat analitik</button></>}
        </div>

        <div style={{ marginTop: 20 }}><TrialCard billing={billing} hasAccount onStarted={reload} /></div>

        {stats.errors > 0 && (
          <button className="callout pink err-callout" style={{ marginTop: 24, marginBottom: 0 }} onClick={() => go('activity')}>
            <b>{stats.errors} balasan gagal hari ini</b><span className="row" style={{ gap: 4 }}>Lihat log <Icon name="right" size={15} /></span>
          </button>
        )}

        <div className="section-head"><h2>Hari ini</h2><button className="linklike" onClick={() => go('activity')}>Lihat aktivitas</button></div>
        <div className="grid stats dash-stats">
          <Stat n={stats.comments} label="Komentar masuk" loading={!events} />
          <Stat n={stats.dms} label="DM terkirim" loading={!events} />
          <Stat n={stats.taps} label="Tombol ditekan" loading={!events} />
          <Stat n={stats.ai} label="Balasan AI" loading={!events} />
        </div>

        <div className="section-head"><h2>Mulai otomatisasi</h2></div>
        <div className="action-cards">
          <ActionCard icon="chat" title="Komentar jadi DM" desc="Balas komentar keyword, lalu kirim DM berisi tombol." onClick={() => go('automations')} />
          <ActionCard icon="inbox" title="Balas DM masuk" desc="Jawab DM dengan keyword yang sama setiap hari." onClick={() => go('automations')} />
          <ActionCard icon="send" title="Posting ke banyak akun" desc="Satu konten ke Instagram dan TikTok sekaligus." onClick={() => go('posting')} />
        </div>

        <div className="section-head"><h2>Atau pakai template siap jalan</h2><button className="linklike" onClick={() => go('automations')}>Lihat semua automasi</button></div>
        <div className="tpl-cards">
          {RULE_TEMPLATES.map((t) => (
            <button key={t.id} className="tpl-card" onClick={() => useTemplate(t.id)}>
              <span className="t">{t.title}</span>
              <span className="d">{t.desc}</span>
              <span className="foot"><Icon name="flow" size={14} /> Automasi komentar</span>
            </button>
          ))}
        </div>

        <div className="grid two" style={{ marginTop: 40 }}>
          {billing && (
            <section className="card quota-card">
              <div className="row between">
                <h2 className="card-title" style={{ margin: 0 }}>Kuota paket {billing.plan.name}</h2>
                <button className="btn sm" onClick={() => go('billing')}>{billing.plan.id === 'free' ? 'Upgrade' : 'Kelola'}</button>
              </div>
              <Meter label="DM bulan ini" used={billing.usage.dm} limit={billing.plan.dm} />
              <Meter label="Balasan AI" used={billing.usage.ai} limit={billing.plan.ai} none={billing.credits > 0 ? `${billing.credits.toLocaleString('id-ID')} kredit top-up` : 'Mulai paket Kreator atau top-up'} />
            </section>
          )}

          <details className="card status-card" open={!allOk}>
            <summary>
              <h2 className="card-title">Status sistem</h2>
              {allOk ? <span className="badge green">Semua normal</span> : <span className="badge red">Perlu dicek</span>}
            </summary>
            {checks.map((c) => (
              <div className="check" key={c.title}>
                <span className={'dot ' + c.ok} aria-hidden><Icon name={c.ok === 'ok' ? 'check' : c.ok === 'bad' ? 'x' : 'dots'} size={13} stroke={2.5} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500, color: 'var(--n900)' }}>{c.title}</div>
                  <div className="small muted" style={{ wordBreak: 'break-word' }}>{c.desc}</div>
                </div>
                {c.action && c.ok !== 'ok' && <button className="btn sm" onClick={() => go(c.action!)}>Perbaiki</button>}
              </div>
            ))}
          </details>

          <section className="card" style={{ gridColumn: '1 / -1' }}>
            <div className="row between">
              <h2 className="card-title">Aktivitas terbaru</h2>
              <button className="linklike" onClick={() => go('activity')}>Lihat semua</button>
            </div>
            {!events ? <Loader /> : events.length === 0 ? (
              <p className="muted" style={{ margin: '8px 0 0' }}>Belum ada aktivitas. Komentar dan DM yang masuk akan muncul di sini.</p>
            ) : (
              <div className="feed">
                {events.slice(0, 7).map((e) => {
                  const m = EVENT_META[e.type] || { label: e.type, color: '', icon: 'dots' }
                  return (
                    <div key={e.id} className="row mini-feed" style={{ flexWrap: 'nowrap' }}>
                      <Icon name={m.icon} size={16} />
                      <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span style={{ fontWeight: 500, color: 'var(--n900)' }}>{e.username ? '@' + e.username : m.label}</span> <span className="muted">{e.text}</span>
                      </div>
                      {e.status === 'error' && <span className="badge red">gagal</span>}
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
    { k: 'Yang perlu diketahui', t: 'Cara komentar berubah jadi DM', art: '/lp/ic/komentar.svg', href: '/#cara-kerja' },
    { k: 'Mulai dari sini', t: 'Balasan AI dari info produkmu', art: '/lp/ic/balasan-ai.svg', href: '/#fitur' },
    { k: 'Praktik terbaik', t: 'Follow-up yang tidak terasa spam', art: '/lp/ic/follow-up.svg', href: '/#faq' },
    { k: 'Analitik', t: 'Lihat post mana yang paling banyak lead', art: '/lp/ic/analitik.svg', href: '#/analytics' },
  ]
  return (
    <>
      <div className="section-head"><h2>Pelajari lebih lanjut</h2></div>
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
