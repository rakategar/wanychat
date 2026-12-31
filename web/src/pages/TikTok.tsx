import { useEffect, useState } from 'react'
import type { Page } from '../App'
import { api, connectUrl, type Billing, type SocialAccount, type TikTokAccount } from '../api'
import { Avatar, timeAgo, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { compact, TT_SCOPES, type TtProfile, type TtVideo } from '../tiktok'
import { TtActivity, TtAutomations } from './TikTokAutomations'
import { ChannelLogo } from '../components/Connect'
import { byLang, L } from '../i18n'
import { planLabel } from '../plans'

export type TtView = 'dashboard' | 'automations' | 'activity'

const HEAD: Record<TtView, [string, string]> = byLang(() => ({
  dashboard: [L('Dasbor TikTok', 'TikTok dashboard'), L('Ringkasan akun TikTok yang sedang dibuka.', 'Overview of the TikTok account currently open.')],
  automations: [L('Automasi', 'Automations'), L('Balas komentar otomatis dan sembunyikan spam di video TikTok.', 'Reply to comments automatically and hide spam on TikTok videos.')],
  activity: [L('Aktivitas', 'Activity'), L('Semua yang dikerjakan automasi di akun TikTok ini.', 'Everything automations did on this TikTok account.')],
}))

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
        <h3 className="card-title">{L('Hubungkan akun TikTok', 'Connect a TikTok account')}</h3>
        <p style={{ margin: 0 }}>
          {L('Kamu masuk di halaman izin resmi TikTok dan memilih sendiri izin yang diberikan. Wanychat tidak pernah melihat password TikTok kamu, dan akses bisa dicabut kapan saja dari menu Akun.', 'You log in on TikTok\'s official permission page and choose which permissions to give. Wanychat never sees your TikTok password, and you can revoke access any time from the Account menu.')}
        </p>
        <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
          <li>{L('Tekan tombol di bawah, lalu masuk ke akun TikTok kamu.', 'Press the button below, then log in to your TikTok account.')}</li>
          <li>{L('Setujui izin yang diminta.', 'Approve the requested permissions.')}</li>
          <li>{L('Video dan komentarmu langsung tampil di sini.', 'Your videos and comments show up here right away.')}</li>
        </ol>
        <div><a className="btn tt-btn" href={connectUrl('tiktok')}><ChannelLogo type="tiktok" size={20} />{L(' Hubungkan TikTok', ' Connect TikTok')}</a></div>
        {full && <p className="hint" style={{ margin: 0 }}>{L('Batas akun paket dihitung per platform: Instagram dan TikTok masing-masing punya slot sendiri.', 'Plan account limits are counted per platform: Instagram and TikTok each have their own slots.')}</p>}
      </section>
      <section className="card stack">
        <h3 className="card-title">{L('Izin yang diminta', 'Requested permissions')}</h3>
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
                <span><b>{compact(profile.followers_count)}</b>{L(' pengikut', ' followers')}</span>
                <span><b>{compact(profile.total_likes)}</b>{L(' suka', ' likes')}</span>
                <span><b>{compact(profile.videos_count)}</b>{L(' video', ' videos')}</span>
              </div>
            )}
          </div>
        </div>
        <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
          {profileError || tiktok.token_refresh_error
            ? <><span className="badge orange">{L('Perlu dihubungkan ulang', 'Needs reconnecting')}</span><a className="btn sm" href={connectUrl('tiktok')}>{L('Hubungkan ulang', 'Reconnect')}</a></>
            : <span className="badge green">{L('● Terhubung · diperpanjang otomatis', '● Connected · renews automatically')}</span>}
          <span className="small muted">{L('Terhubung ', 'Connected ')}{timeAgo(tiktok.connected_at)}</span>
        </div>
      </section>}

      {inactive && (
        <div className="callout pink" role="status" style={{ margin: 0 }}>
          {L('Automasi akun TikTok ini berhenti: paket ', 'Automations for this TikTok account are stopped: the ')}{planLabel(billing?.plan.name)}{L(' hanya untuk ', ' plan only covers ')}{billing?.accounts_limit}{L(' akun TikTok. Naikkan paket atau lepas akun lain. ', ' TikTok account(s). Upgrade or disconnect another account. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a>
        </div>
      )}

      {view === 'dashboard' && (
        <div className="grid three">
          {([['automations', 'flow', L('Automasi', 'Automations'), L('Balas komentar berdasarkan keyword, sembunyikan spam, atau biarkan AI membalas.', 'Reply to comments by keyword, hide spam, or let AI answer.')],
            ['posting', 'send', 'Post', L('Buat post, lihat yang sudah terbit, dan balas komentarnya.', 'Create posts, see what is published, and reply to comments.')],
            ['activity', 'inbox', L('Aktivitas', 'Activity'), L('Riwayat komentar yang dibalas atau disembunyikan otomatis.', 'History of comments replied to or hidden automatically.')]] as const).map(([id, icon, title, desc]) => (
            <button key={id} className="card stack tt-shortcut" onClick={() => go(id)}>
              <b className="row" style={{ fontSize: 15, fontWeight: 600, gap: 8 }}><Icon name={icon} /> {title}<Icon name="right" size={16} className="push" /></b>
              <span className="small muted">{desc}</span>
            </button>
          ))}
        </div>
      )}
      {view === 'dashboard' && <p className="hint" style={{ margin: 0 }}>{L('Komentar baru dicek tiap 2 menit.', 'New comments are checked every 2 minutes.')}</p>}

      {view === 'automations' && <TtAutomations tiktok={tiktok} billing={billing} videos={videos} />}
      {view === 'activity' && <TtActivity />}
    </div>
  )
}
