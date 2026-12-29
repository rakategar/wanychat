import { useEffect, useState } from 'react'
import type { Page } from '../App'
import { api, connectUrl, type Billing, type SocialAccount, type TikTokAccount } from '../api'
import { Avatar, timeAgo, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { compact, TT_SCOPES, type TtProfile, type TtVideo } from '../tiktok'
import { TtActivity, TtAutomations } from './TikTokAutomations'
import { ChannelLogo } from '../components/Connect'

export type TtView = 'dashboard' | 'automations' | 'activity'

const HEAD: Record<TtView, [string, string]> = {
  dashboard: ['Dasbor TikTok', 'Ringkasan akun TikTok yang sedang dibuka.'],
  automations: ['Automasi', 'Balas komentar otomatis dan sembunyikan spam di video TikTok.'],
  activity: ['Aktivitas', 'Semua yang dikerjakan automasi di akun TikTok ini.'],
}

// Dasbor kanal TikTok: tiap menu (Dasbor, Automasi, Aktivitas) = satu view halaman ini
export default function TikTokPage({ tiktok, accounts, billing, view, go }: {
  tiktok: TikTokAccount | null; accounts: SocialAccount[]; billing: Billing | null; view: TtView; go: (p: Page) => void
}) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{HEAD[view][0]}</h1>
          <p>{HEAD[view][1]}</p>
        </div>
      </div>
      {tiktok ? <Connected tiktok={tiktok} billing={billing} view={view} go={go} inactive={accounts.some((a) => a.type === 'tiktok' && a.id === tiktok.open_id && !a.active)} />
        : <Connect full={accounts.length > 0} />}
    </>
  )
}

function Connect({ full }: { full: boolean }) {
  return (
    <div className="grid two">
      <section className="card stack tint-yellow">
        <h3 className="card-title">Hubungkan akun TikTok</h3>
        <p style={{ margin: 0 }}>
          Kamu masuk di halaman izin resmi TikTok dan memilih sendiri izin yang diberikan. Wanychat tidak pernah melihat password TikTok kamu,
          dan akses bisa dicabut kapan saja dari menu Akun.
        </p>
        <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
          <li>Tekan tombol di bawah, lalu masuk ke akun TikTok kamu.</li>
          <li>Setujui izin yang diminta.</li>
          <li>Video dan komentarmu langsung tampil di sini.</li>
        </ol>
        <div><a className="btn tt-btn" href={connectUrl('tiktok')}><ChannelLogo type="tiktok" size={20} /> Hubungkan TikTok</a></div>
        {full && <p className="hint" style={{ margin: 0 }}>Batas akun paket dihitung per platform: Instagram dan TikTok masing-masing punya slot sendiri.</p>}
      </section>
      <section className="card stack">
        <h3 className="card-title">Izin yang diminta</h3>
        <ul className="tt-scopes">
          {TT_SCOPES.map((s) => (
            <li key={s.scope}>
              <b>{s.label}</b> <code className="small">{s.scope}</code>
              <div className="small muted">{s.why}</div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function Connected({ tiktok, billing, inactive, view, go }: { tiktok: TikTokAccount; billing: Billing | null; inactive: boolean; view: TtView; go: (p: Page) => void }) {
  const toast = useToast()
  const [profile, setProfile] = useState<TtProfile | null>(null)
  const [profileError, setProfileError] = useState('')
  const [videos, setVideos] = useState<TtVideo[] | null>(null)
  useEffect(() => {
    if (view === 'dashboard') api<{ profile: TtProfile | null; profile_error: string }>('tiktok.status')
      .then((r) => { setProfile(r.profile); setProfileError(r.profile_error) })
      .catch((e) => setProfileError(e.message))
    if (view !== 'automations') return
    api<{ videos: TtVideo[] }>('tiktok.videos')
      .then((r) => setVideos(r.videos))
      .catch((e) => { setVideos([]); toast(e.message, 'error') })
  }, [toast, view])

  return (
    <div className="stack" style={{ gap: 20 }}>
      {view === 'dashboard' && <section className="card tt-profile">
        <div className="row" style={{ flexWrap: 'nowrap', gap: 14 }}>
          <Avatar src={profile?.profile_image || tiktok.avatar} fallback={profile?.profile_image ? tiktok.avatar : undefined} name={tiktok.username || tiktok.display_name} size={64} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }} className="ellipsis">@{profile?.username || tiktok.username}</div>
            <div className="muted small ellipsis">{profile?.display_name || tiktok.display_name}</div>
            {profile && (
              <div className="row small" style={{ gap: 14, marginTop: 4 }}>
                <span><b>{compact(profile.followers_count)}</b> pengikut</span>
                <span><b>{compact(profile.total_likes)}</b> suka</span>
                <span><b>{compact(profile.videos_count)}</b> video</span>
              </div>
            )}
          </div>
        </div>
        <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
          {profileError || tiktok.token_refresh_error
            ? <><span className="badge orange">Perlu dihubungkan ulang</span><a className="btn sm" href={connectUrl('tiktok')}>Hubungkan ulang</a></>
            : <span className="badge green">● Terhubung · diperpanjang otomatis</span>}
          <span className="small muted">Terhubung {timeAgo(tiktok.connected_at)}</span>
        </div>
      </section>}

      {inactive && (
        <div className="callout pink" role="status" style={{ margin: 0 }}>
          Automasi akun TikTok ini berhenti: paket {billing?.plan.name} hanya untuk {billing?.accounts_limit} akun TikTok.
          Naikkan paket atau lepas akun lain. <a href="#/billing">Lihat paket</a>
        </div>
      )}

      {view === 'dashboard' && (
        <div className="grid three">
          {([['automations', 'flow', 'Automasi', 'Balas komentar berdasarkan keyword, sembunyikan spam, atau biarkan AI membalas.'],
            ['posting', 'send', 'Post', 'Buat post, lihat yang sudah terbit, dan balas komentarnya.'],
            ['activity', 'inbox', 'Aktivitas', 'Riwayat komentar yang dibalas atau disembunyikan otomatis.']] as const).map(([id, icon, title, desc]) => (
            <button key={id} className="card stack tt-shortcut" onClick={() => go(id)}>
              <b className="row" style={{ fontSize: 15, fontWeight: 600, gap: 8 }}><Icon name={icon} /> {title}<Icon name="right" size={16} className="push" /></b>
              <span className="small muted">{desc}</span>
            </button>
          ))}
        </div>
      )}
      {view === 'dashboard' && <p className="hint" style={{ margin: 0 }}>Komentar baru dicek tiap 2 menit.</p>}

      {view === 'automations' && <TtAutomations tiktok={tiktok} billing={billing} videos={videos} />}
      {view === 'activity' && <TtActivity />}
    </div>
  )
}
