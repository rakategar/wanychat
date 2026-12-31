import { useEffect, useMemo, useState } from 'react'
import { api, type Account, type Analytics, type Billing, type Media } from '../api'
import { NeedInstagram } from '../components/Connect'
import type { Page } from '../App'
import { Empty, Segmented, Loader, timeAgo, useToast } from '../components/ui'
import { fmt } from '../plans'
import { byLang, getLang, L, locale } from '../i18n'

type Range = '7' | '30' | '90'
const DAYS = byLang(() => [L('Min', 'Sun'), L('Sen', 'Mon'), L('Sel', 'Tue'), L('Rab', 'Wed'), L('Kam', 'Thu'), L('Jum', 'Fri'), L('Sab', 'Sat')])

export default function AnalyticsPage({ account, billing, go }: { account: Account | null; billing: Billing | null; go: (p: Page) => void }) {
  if (!account) return <><div className="page-head"><div><h1>{L('Analitik', 'Analytics')}</h1><p>{L('Lead, postingan terbaik, dan jam komentar teramai.', 'Leads, best posts, and the busiest comment hours.')}</p></div></div><NeedInstagram what={L('Analitik lead', 'Lead analytics')} /></>
  return <AnalyticsView key={account.ig_user_id} billing={billing} go={go} />
}

// type facebook = analitik Page Facebook yang sedang dibuka (post dari fb.posts)
export function AnalyticsView({ billing, go, type }: { billing: Billing | null; go: (p: Page) => void; type?: 'facebook' }) {
  const toast = useToast()
  const allowed = !!billing?.plan.analytics
  const [range, setRange] = useState<Range>('30')
  const [data, setData] = useState<Analytics | null>(null)
  const [media, setMedia] = useState<Record<string, Media>>({})
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!allowed) return
    setLoading(true)
    api<Analytics & { ok: boolean }>('analytics.get', { type, days: Number(range) })
      .then(setData)
      .catch((e) => toast(e.message, 'error'))
      .finally(() => setLoading(false))
  }, [allowed, range, toast, type])

  // Thumbnail & caption postingan dari Instagram (sekali saja)
  useEffect(() => {
    if (!allowed) return
    api<{ media: Media[] }>(type === 'facebook' ? 'fb.posts' : 'ig.media', { limit: 50 })
      .then((r) => setMedia(Object.fromEntries(r.media.map((m) => [m.id, m]))))
      .catch(() => {})
  }, [allowed, type])

  const head = (
    <div className="page-head">
      <div>
        <h1>{L('Analitik', 'Analytics')}</h1>
        <p>{L('Dari mana lead datang: postingan, automasi, dan jam paling ramai.', 'Where your leads come from: posts, automations, and the busiest hours.')}</p>
      </div>
      {allowed && <Segmented value={range} onChange={setRange} options={[{ value: '7', label: L('7 hari', '7 days') }, { value: '30', label: L('30 hari', '30 days') }, { value: '90', label: L('90 hari', '90 days') }]} />}
    </div>
  )

  if (!allowed) {
    return (
      <>
        {head}
        <div className="locked">
          <div className="locked-overlay">
            <div className="card stack">
              <img src="/lp/ic/analitik.svg" alt="" width={72} height={72} style={{ alignSelf: 'center' }} />
              <h2 className="card-title" style={{ margin: 0 }}>{L('Analitik lead ada di paket Pro dan Bisnis', 'Lead analytics is on the Pro and Business plans')}</h2>
              <p className="muted" style={{ margin: 0 }}>{L('Lihat postingan mana yang paling banyak menghasilkan lead, automasi yang paling sering ditekan, jam komentar paling ramai, dan daftar lead terpanas yang bisa diunduh.', 'See which posts bring the most leads, which automations get the most taps, the busiest comment hours, and a downloadable list of your hottest leads.')}</p>
              <button className="btn dark" onClick={() => go('billing')}>{L('Lihat paket Pro', 'See the Pro plan')}</button>
            </div>
          </div>
          <div className="locked-preview" aria-hidden><Report data={SAMPLE} media={{}} /></div>
        </div>
      </>
    )
  }

  return (
    <>
      {head}
      {!data || loading ? <Loader /> : data.events === 0
        ? <Empty art="/lp/ic/analitik.svg" title={L('Belum ada data', 'No data yet')}>{L('Analitik muncul setelah ada komentar atau DM yang diproses dalam ', 'Analytics appears once a comment or DM has been processed in the last ')}{data.days}{L(' hari terakhir.', ' days.')}</Empty>
        : <Report data={data} media={media} type={type} />}
    </>
  )
}

function Report({ data, media, type }: { data: Analytics; media: Record<string, Media>; type?: 'facebook' }) {
  const t = data.totals
  const max = Math.max(1, ...data.funnel.map((f) => f.value))
  return (
    <>
      <div className="kpis">
        <Kpi label="Lead" value={t.leads} sub={L(`${fmt(t.commenters)} orang berkomentar`, `${fmt(t.commenters)} people commented`)} tint="tint-yellow" />
        <Kpi label={L('Komentar', 'Comments')} value={t.comments} sub={L(`${t.match_rate}% cocok automasi`, `${t.match_rate}% matched an automation`)} />
        <Kpi label={L('DM terkirim', 'DMs sent')} value={t.dms} sub={L(`${fmt(t.followups)} follow-up`, `${fmt(t.followups)} follow-ups`)} />
        <Kpi label={L('Tombol ditekan', 'Button taps')} value={t.taps} sub={L(`${t.tap_rate}% dari DM`, `${t.tap_rate}% of DMs`)} tint="tint-green" />
        <Kpi label={L('DM masuk', 'DMs in')} value={t.dm_in} sub={L(`${fmt(t.ai)} balasan AI`, `${fmt(t.ai)} AI replies`)} />
      </div>

      <div className="grid two">
        <section className="card stack">
          <h2 className="card-title">{L('Corong lead', 'Lead funnel')}</h2>
          <div className="funnel">
            {data.funnel.map((f) => (
              <div key={f.key} className="funnel-row">
                <span>{FUNNEL[f.key] || f.label}</span>
                <div className="funnel-bar"><span style={{ width: `${(f.value / max) * 100}%` }} /></div>
                <b>{fmt(f.value)}</b>
              </div>
            ))}
          </div>
          {t.quota > 0 && <p className="hint" style={{ margin: 0 }}>{fmt(t.quota)}{L(' pesan tidak terkirim karena kuota habis.', ' messages were not sent because the quota ran out.')}</p>}
        </section>
        <Trend data={data} />
      </div>

      <section className="card" style={{ marginTop: 20 }}>
        <h2 className="card-title">{L('Postingan penghasil lead', 'Posts that bring leads')}</h2>
        {data.posts.length === 0 ? <p className="muted">{L('Belum ada komentar di postingan.', 'No comments on posts yet.')}</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{L('Postingan', 'Posts')}</th><th>{L('Komentar', 'Comments')}</th><th>Lead</th><th>DM</th><th>{L('Tombol', 'Button')}</th><th>{L('Rasio tombol', 'Tap rate')}</th></tr></thead>
              <tbody>
                {data.posts.map((p) => {
                  const m = media[p.media_id]
                  const thumb = m?.thumbnail_url || m?.media_url
                  return (
                    <tr key={p.media_id}>
                      <td>
                        <a className="post-cell" href={m?.permalink || undefined} target="_blank" rel="noreferrer">
                          {thumb ? <img src={thumb} alt="" loading="lazy" /> : <span className="ph" />}
                          <div className="ellipsis">{m?.caption?.slice(0, 80) || <span className="mono">{p.media_id}</span>}</div>
                        </a>
                      </td>
                      <td>{fmt(p.comments)}</td>
                      <td><b>{fmt(p.leads)}</b></td>
                      <td>{fmt(p.dms)}</td>
                      <td>{fmt(p.taps)}</td>
                      <td>{p.dms ? p.tap_rate + '%' : '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid two" style={{ marginTop: 20 }}>
        <section className="card">
          <h2 className="card-title">{L('Automasi', 'Automations')}</h2>
          {data.rules.length === 0 ? <p className="muted">{L('Belum ada automasi yang terpicu.', 'No automation has been triggered yet.')}</p> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>{L('Automasi', 'Automations')}</th><th>{L('Terpicu', 'Triggered')}</th><th>DM</th><th>{L('Tombol', 'Button')}</th><th>Follow-up</th></tr></thead>
                <tbody>
                  {data.rules.map((r) => (
                    <tr key={r.rule_id}><td>{r.name || '#' + r.rule_id}</td><td>{fmt(r.matched)}</td><td>{fmt(r.dms)}</td>
                      <td>{fmt(r.taps)}{r.dms ? <span className="muted small"> ({r.tap_rate}%)</span> : null}</td><td>{fmt(r.followups)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card stack">
          <h2 className="card-title">{L('Jam komentar paling ramai (WIB)', 'Busiest comment hours (WIB)')}</h2>
          <Heat hours={data.hours} />
          {data.words.length > 0 && (
            <>
              <h3 style={{ margin: '8px 0 0', fontSize: 15 }}>{L('Kata yang sering muncul', 'Frequent words')}</h3>
              <div className="words">{data.words.map((w) => <span key={w.word} className="badge">{w.word} · {w.count}</span>)}</div>
            </>
          )}
        </section>
      </div>

      <Leads data={data} media={media} type={type} />
      {data.truncated && <p className="hint">{L('Hanya 20.000 aktivitas terbaru yang dihitung.', 'Only the latest 20,000 activities are counted.')}</p>}
      <p className="hint">{L('Data dari log aktivitas. Menghapus log di menu Aktivitas juga menghapus data analitik.', 'Data comes from the activity log. Clearing the log in the Activity menu also deletes analytics data.')}</p>
    </>
  )
}

function Kpi({ label, value, sub, tint = '' }: { label: string; value: number; sub: string; tint?: string }) {
  return (
    <div className={'card kpi ' + tint}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{fmt(value)}</div>
      <div className="kpi-sub">{sub}</div>
    </div>
  )
}

function Trend({ data }: { data: Analytics }) {
  const max = Math.max(1, ...data.series.map((d) => Math.max(d.comments, d.leads)))
  const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
  return (
    <section className="card stack">
      <h2 className="card-title">{L('Tren harian', 'Daily trend')}</h2>
      <div className="legend"><span><i style={{ background: 'var(--blue)' }} />{L('Komentar', 'Comments')}</span><span><i style={{ background: 'var(--yellow)' }} />Lead</span></div>
      <div className="trend" role="img" aria-label={L('Grafik komentar dan lead per hari', 'Chart of comments and leads per day')}>
        {data.series.map((d) => (
          <div key={d.date} className="trend-col" title={L(`${short(d.date)}: ${d.comments} komentar, ${d.leads} lead`, `${short(d.date)}: ${d.comments} comments, ${d.leads} leads`)}>
            <span className="lead" style={{ height: `${(d.leads / max) * 100}%` }} />
            <span style={{ height: `${(Math.max(0, d.comments - d.leads) / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="trend-axis"><span>{short(data.series[0]?.date || '')}</span><span>{short(data.series[data.series.length - 1]?.date || '')}</span></div>
    </section>
  )
}

function Heat({ hours }: { hours: number[][] }) {
  const max = Math.max(1, ...hours.flat())
  return (
    <div className="heat" role="img" aria-label={L('Sebaran komentar per hari dan jam', 'Comments by day and hour')}>
      <span className="lbl" />
      {Array.from({ length: 24 }, (_, h) => <span key={h} className="lbl" style={{ justifyContent: 'center' }}>{h % 6 === 0 ? h : ''}</span>)}
      {hours.map((row, d) => [
        <span key={'l' + d} className="lbl">{DAYS[d]}</span>,
        ...row.map((v, h) => (
          <div key={d + '-' + h} title={L(`${DAYS[d]} ${h}.00: ${v} komentar`, `${DAYS[d]} ${h}:00: ${v} comments`)}
            style={{ background: v ? `rgba(255, 143, 171, ${0.2 + (v / max) * 0.8})` : 'rgba(17,17,17,.06)' }} />
        )),
      ])}
    </div>
  )
}

function Leads({ data, media, type }: { data: Analytics; media: Record<string, Media>; type?: 'facebook' }) {
  const [all, setAll] = useState(false)
  const rows = all ? data.leads : data.leads.slice(0, 15)
  const csv = useMemo(() => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
    const lines = [L('username,skor,komentar,tombol,dm_masuk,postingan,pertama,terakhir,pesan_terakhir', 'username,score,comments,taps,dms_in,posts,first,last,last_message')]
    for (const l of data.leads) {
      lines.push([l.username, l.score, l.comments, l.taps, l.dms_in, l.posts.map((p) => media[p]?.permalink || p).join(' '), l.first_at, l.last_at, l.last_text].map(esc).join(','))
    }
    return lines.join('\n')
  }, [data, media, getLang()]) // eslint-disable-line react-hooks/exhaustive-deps
  const download = () => {
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = L(`lead-wanychat-${data.days}hari.csv`, `lead-wanychat-${data.days}days.csv`)
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <section className="card" style={{ marginTop: 20 }}>
      <div className="row between">
        <h2 className="card-title" style={{ margin: 0 }}>{L('Lead terpanas', 'Hottest leads')}</h2>
        {data.leads.length > 0 && <button className="btn sm" onClick={download}>{L('Unduh CSV', 'Download CSV')}</button>}
      </div>
      <p className="card-sub">{L('Skor: komentar 1, DM masuk 2, cocok automasi 2, tekan tombol 3. Hubungi yang skornya tinggi duluan.', 'Score: comment 1, incoming DM 2, automation match 2, button tap 3. Contact the highest scores first.')}</p>
      {data.leads.length === 0 ? <p className="muted">{L('Belum ada lead.', 'No leads yet.')}</p> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{L('Akun', 'Account')}</th><th>{L('Skor', 'Score')}</th><th>{L('Interaksi', 'Interactions')}</th><th>{L('Pesan terakhir', 'Last message')}</th><th>{L('Terakhir aktif', 'Last active')}</th></tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.ig_user_id}>
                  <td>{l.username ? (type === 'facebook' ? <b>{l.username}</b> : <a href={`https://instagram.com/${l.username}`} target="_blank" rel="noreferrer">@{l.username}</a>) : <span className="mono">{l.ig_user_id}</span>}</td>
                  <td><span className={'badge ' + (l.score >= 6 ? 'pink' : l.score >= 3 ? 'yellow' : '')}>{l.score}</span></td>
                  <td className="small">{l.comments}{L(' komentar · ', ' comments · ')}{l.taps}{L(' tombol · ', ' taps · ')}{l.dms_in} DM</td>
                  <td className="small" style={{ maxWidth: 280 }}>{l.last_text || '-'}</td>
                  <td className="small">{timeAgo(l.last_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.leads.length > 15 && <button className="btn sm ghost" style={{ marginTop: 10 }} onClick={() => setAll(!all)}>{all ? L('Tampilkan lebih sedikit', 'Show less') : L(`Tampilkan semua (${data.leads.length})`, `Show all (${data.leads.length})`)}</button>}
    </section>
  )
}

// Label corong dikirim server dalam Bahasa Indonesia; di sini mengikuti bahasa tampilan
const FUNNEL: Record<string, string> = byLang(() => ({ comments: L('Komentar masuk', 'Comments in'), matched: L('Cocok automasi', 'Matched an automation'), dms: L('DM terkirim', 'DMs sent'), taps: L('Tombol ditekan', 'Button taps'), followups: L('Follow-up terkirim', 'Follow-ups sent') }) as Record<string, string>)

// Contoh data untuk pratinjau terkunci (paket selain Bisnis)
const SAMPLE: Analytics = byLang(() => ({
  days: 30, since: '', events: 1, truncated: false,
  totals: { comments: 1240, matched: 610, dms: 598, taps: 377, followups: 140, ai: 210, dm_in: 260, errors: 0, quota: 0, leads: 702, commenters: 980, match_rate: 49.2, tap_rate: 63 },
  funnel: [
    { key: 'comments', label: L('Komentar masuk', 'Comments in'), value: 1240 }, { key: 'matched', label: L('Cocok automasi', 'Matched an automation'), value: 610 },
    { key: 'dms', label: L('DM terkirim', 'DMs sent'), value: 598 }, { key: 'taps', label: L('Tombol ditekan', 'Button taps'), value: 377 }, { key: 'followups', label: L('Follow-up terkirim', 'Follow-ups sent'), value: 140 },
  ],
  series: Array.from({ length: 30 }, (_, i) => ({ date: new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10), comments: 20 + ((i * 37) % 40), leads: 10 + ((i * 23) % 25), dms: 0, taps: 0 })),
  posts: [
    { media_id: 'a', comments: 520, commenters: 410, matched: 300, dms: 296, taps: 201, ai: 40, leads: 330, tap_rate: 68 },
    { media_id: 'b', comments: 310, commenters: 260, matched: 150, dms: 148, taps: 80, ai: 30, leads: 170, tap_rate: 54 },
  ],
  rules: [{ rule_id: '1', name: 'Info harga', matched: 400, dms: 390, taps: 260, followups: 90, ai: 0, tap_rate: 67 }],
  hours: Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => (h >= 19 && h <= 22 ? 8 + d : h >= 11 && h <= 13 ? 4 : 1))),
  words: [{ word: 'harga', count: 210 }, { word: 'info', count: 180 }, { word: 'ready', count: 75 }],
  leads: [{ ig_user_id: '1', username: 'pelanggan_setia', score: 9, comments: 2, taps: 1, dms_in: 1, posts: [], first_at: '', last_at: new Date().toISOString(), last_text: 'kak mau order 2' }],
}))
