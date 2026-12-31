import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accountLabel, api, channelPref, emptyFbRule, emptyRule, emptyTtRule, type Me, type MatchMode, type Rule } from '../api'
import { ChannelLogo, CHANNEL, FbConnect } from '../components/Connect'
import { Avatar, Confirm, Empty, Field, scrollTop, Segmented, Loader, Spinner, Switch, timeAgo, useToast } from '../components/ui'
import { TemplateInput, VARS } from '../components/TemplateInput'
import { Icon } from '../components/Icon'
import PostLive from './PostLive'
import { byLang, getLang, L, locale, S } from '../i18n'
import { planLabel } from '../plans'
import {
  captionStats, checkTarget, faststart, fmtMb, inspectMp4, isFbReel, planImage, postApi, publishAuthUrl, sniffFile, toJpeg, uploadPut,
  POST_LABEL, TARGET_LABEL, type CheckItem, type Destination, type Mp4Info, type Platform, type PostConfig, type PostTarget, type PostView, type TtOptions,
} from '../posting'

// Posting multi-platform: satu konten -> beberapa akun Instagram, TikTok & Page Facebook sekaligus.
// Menu "Post". #/posting = buat post; ?tab=terbit = postingan yang sudah terbit + komentar (PostLive); ?tab=riwayat = yang dibuat
// lewat Wanychat, termasuk terjadwal; ?post=<id> = status per akun, lalu langsung diarahkan ke automasi postingan itu.
export default function PostingPage({ me, params, reload }: { me: Me; params: URLSearchParams; reload: () => Promise<unknown> }) {
  const postId = params.get('post') || ''
  return postId ? <PostStatusView key={postId} postId={postId} me={me} reload={reload} /> : <PostTabs me={me} params={params} />
}

type Tab = 'buat' | 'terbit' | 'riwayat'
const TAB_INFO: Record<Tab, string> = byLang(() => ({
  buat: L('Satu konten ke beberapa akun Instagram, Facebook & TikTok sekaligus.', 'One piece of content to several Instagram, Facebook & TikTok accounts at once.'),
  terbit: L('Lihat, ubah, dan hapus postingan, lalu balas komentarnya.', 'View, edit, and delete posts, and reply to their comments.'),
  riwayat: L('Postingan terjadwal dan yang pernah dibuat lewat Wanychat.', 'Scheduled posts and posts made through Wanychat.'),
}))
function PostTabs({ me, params }: { me: Me; params: URLSearchParams }) {
  const want = params.get('tab')
  const tab: Tab = want === 'terbit' || want === 'riwayat' ? want : 'buat'
  // Formulir yang sudah dibuka tetap terpasang (disembunyikan), supaya isinya tidak hilang saat melihat tab lain
  const [composer, setComposer] = useState(tab === 'buat')
  useEffect(() => { if (tab === 'buat') setComposer(true) }, [tab])
  return (
    <>
      <div className="page-head"><div><h1>Post</h1><p>{TAB_INFO[tab]}</p></div></div>
      <div style={{ marginBottom: 20 }}>
        <Segmented<Tab> value={tab} onChange={(t) => { window.location.hash = '/posting' + (t === 'buat' ? '' : '?tab=' + t); scrollTop() }}
          options={[{ value: 'buat', label: L('Buat post', 'Create post') }, { value: 'terbit', label: L('Post terbit', 'Published posts') }, { value: 'riwayat', label: L('Riwayat', 'History') }]} />
      </div>
      {composer && <div hidden={tab !== 'buat'}><Composer /></div>}
      {tab === 'terbit' && <PostLive me={me} params={params} />}
      {tab === 'riwayat' && <RecentPosts />}
    </>
  )
}

const key = (d: { type: Platform; id: string }) => d.type + ':' + d.id
const targetName = (t: Pick<PostTarget, 'platform' | 'account_id' | 'username'>) => accountLabel({ type: t.platform, id: t.account_id, username: t.username })
const openPost = (id: string) => { window.location.hash = '/posting?post=' + encodeURIComponent(id); scrollTop() }

// ---------------------------------------------------------------- tulis posting
interface Item {
  uid: string
  file: File
  preview: string
  kind: 'image' | 'video'
  mime: string
  width: number
  height: number
  duration: number
  fps: number
  video_codec: string
  audio_codec: string
  mp4?: Mp4Info
  error: string
  uploaded?: { media_id: string; fitIg: boolean }
}

const DEFAULT_TT: TtOptions = { privacy: 'PUBLIC_TO_EVERYONE', disable_comment: false, disable_duet: false, disable_stitch: false, brand_organic: false, branded: false, ai_generated: false, auto_music: false, title: '' }
const PRIVACY_LABEL: Record<string, string> = byLang(() => ({ PUBLIC_TO_EVERYONE: L('Publik', 'Public'), MUTUAL_FOLLOW_FRIENDS: L('Teman', 'Friends'), FOLLOWER_OF_CREATOR: L('Pengikut', 'Followers'), SELF_ONLY: L('Hanya saya', 'Only me') }))
const newRef = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2))
const pad = (n: number) => String(n).padStart(2, '0')
const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

async function readItem(file: File): Promise<Item> {
  const base: Item = { uid: newRef(), file, preview: URL.createObjectURL(file), kind: 'image', mime: '', width: 0, height: 0, duration: 0, fps: 0, video_codec: '', audio_codec: '', error: '' }
  const sn = await sniffFile(file)
  if (!sn) return { ...base, error: L('Bukan foto atau video yang dikenali.', 'Not a recognized photo or video.') }
  if (sn.kind === 'video') {
    if (sn.mime === 'video/webm') return { ...base, kind: 'video', mime: sn.mime, error: L('WebM tidak diterima Instagram. Ekspor ulang sebagai MP4 (H.264).', 'Instagram does not accept WebM. Export it again as MP4 (H.264).') }
    const info = await inspectMp4(file).catch(() => null)
    if (!info || !info.moov) return { ...base, kind: 'video', mime: sn.mime, error: L('Video tidak bisa dibaca (file rusak atau belum selesai diekspor).', 'The video cannot be read (the file is damaged or was not fully exported).') }
    return { ...base, kind: 'video', mime: sn.mime, mp4: info, width: info.width, height: info.height, duration: info.duration, fps: info.fps, video_codec: info.video_codec, audio_codec: info.audio_codec }
  }
  if (sn.mime === 'image/gif') return { ...base, mime: sn.mime, error: L('GIF tidak didukung. Pakai JPEG/PNG, atau ubah GIF menjadi video MP4.', 'GIFs are not supported. Use JPEG/PNG, or turn the GIF into an MP4 video.') }
  const img = new Image()
  img.src = base.preview
  try { await img.decode() } catch { return { ...base, mime: sn.mime, error: sn.mime === 'image/heic' ? L('Foto HEIC tidak bisa dibuka di browser ini. Ubah ke JPEG dulu.', 'HEIC photos cannot be opened in this browser. Convert to JPEG first.') : L('Foto tidak bisa dibuka.', 'The photo cannot be opened.') } }
  return { ...base, mime: sn.mime, width: img.naturalWidth, height: img.naturalHeight }
}

function Composer() {
  const toast = useToast()
  const [cfg, setCfg] = useState<PostConfig | null>(null)
  const [cfgErr, setCfgErr] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [caption, setCaption] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [perAccount, setPerAccount] = useState(false)
  const [tt, setTt] = useState<TtOptions>(DEFAULT_TT)
  const [shareFeed, setShareFeed] = useState(true)
  const [when, setWhen] = useState<'now' | 'later'>('now')
  const [at, setAt] = useState(() => localInput(new Date(Date.now() + 3600000)))
  const [busy, setBusy] = useState<{ step: string; frac: number } | null>(null)
  const [serverErr, setServerErr] = useState('')
  const [drag, setDrag] = useState(false)
  const refRef = useRef(newRef())
  const fileInput = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    setCfgErr('')
    postApi<PostConfig>('post.config').then(setCfg).catch((e) => setCfgErr(e.message))
  }, [])
  useEffect(load, [load])
  useEffect(() => () => items.forEach((i) => URL.revokeObjectURL(i.preview)), []) // eslint-disable-line react-hooks/exhaustive-deps

  const dests = cfg?.accounts || []
  const chosen = dests.filter((d) => selected.includes(key(d)))
  const igOn = chosen.some((d) => d.type === 'instagram')
  const ttOn = chosen.some((d) => d.type === 'tiktok')
  const fbOn = chosen.some((d) => d.type === 'facebook')
  const photoOnly = items.length > 0 && items.every((i) => i.kind === 'image')

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).slice(0, 20)
    if (!list.length) return
    const read = await Promise.all(list.map(readItem))
    setItems((cur) => [...cur, ...read].slice(0, 35))
    setServerErr('')
  }
  const remove = (uid: string) => setItems((cur) => { const it = cur.find((i) => i.uid === uid); if (it) URL.revokeObjectURL(it.preview); return cur.filter((i) => i.uid !== uid) })
  const move = (uid: string, dir: -1 | 1) => setItems((cur) => {
    const i = cur.findIndex((x) => x.uid === uid), j = i + dir
    if (i < 0 || j < 0 || j >= cur.length) return cur
    const next = cur.slice(); [next[i], next[j]] = [next[j], next[i]]; return next
  })
  const toggle = (d: Destination) => setSelected((s) => (s.includes(key(d)) ? s.filter((x) => x !== key(d)) : [...s, key(d)]))

  // Item seperti yang akan diterima server: foto sudah dikonversi JPEG (dipotong bila ada tujuan Instagram)
  const planned: CheckItem[] = items.filter((i) => !i.error).map((i) => {
    if (i.kind === 'video') return { kind: 'video', mime: i.mime, size: i.file.size, width: i.width, height: i.height, duration: i.duration, fps: i.fps, video_codec: i.video_codec, audio_codec: i.audio_codec }
    const p = planImage(i.width, i.height, igOn)
    return { kind: 'image', mime: 'image/jpeg', size: 0, width: p.w, height: p.h, duration: 0, fps: 0, video_codec: '', audio_codec: '' }
  })
  const croppedCount = igOn ? items.filter((i) => i.kind === 'image' && !i.error && planImage(i.width, i.height, true).cropped).length : 0

  const problems = useMemo(() => {
    if (!cfg) return []
    const out: string[] = []
    if (!items.length) out.push(L('Tambahkan foto atau video.', 'Add a photo or video.'))
    if (items.some((i) => i.error)) out.push(L('Hapus file yang ditandai merah.', 'Remove the files marked in red.'))
    if (items.length > 1 && items.length < cfg.rules.carousel_min) out.push(L('Carousel minimal 2 media.', 'A carousel needs at least 2 media.'))
    if (!chosen.length) out.push(L('Pilih minimal satu akun tujuan.', 'Pick at least one account to post to.'))
    for (const d of chosen) {
      const cap = (perAccount && overrides[key(d)]?.trim()) || caption.trim()
      const who = `${CHANNEL[d.type].label} ${accountLabel(d)}`
      if (d.quota && d.quota.used >= d.quota.total) out.push(L(`${who}: batas ${d.quota.total} posting per 24 jam sudah tercapai.`, `${who}: the limit of ${d.quota.total} posts per 24 hours has been reached.`))
      if (planned.length) checkTarget(d.type, planned, cap, tt, d.limits, cfg.rules).forEach((e) => out.push(`${who}: ${e}`))
    }
    if (cfg.plan.posts > 0 && cfg.plan.used + chosen.length > cfg.plan.posts) out.push(L(`Kuota posting paket ${planLabel(cfg.plan.name)} tinggal ${Math.max(0, cfg.plan.posts - cfg.plan.used)} (dihitung per akun tujuan).`, `Your ${planLabel(cfg.plan.name)} plan has ${Math.max(0, cfg.plan.posts - cfg.plan.used)} posts left (counted per account posted to).`))
    if (when === 'later') {
      const t = new Date(at).getTime()
      if (!(t > Date.now() + 60000)) out.push(L('Waktu jadwal harus di masa depan.', 'The scheduled time must be in the future.'))
      else if (t > Date.now() + 30 * 86400000) out.push(L('Jadwal maksimal 30 hari dari sekarang.', 'You can schedule up to 30 days ahead.'))
    }
    return out
  }, [cfg, items, chosen, caption, overrides, perAccount, tt, when, at, planned, getLang()]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!cfg || problems.length || busy) return
    setServerErr('')
    const total = items.reduce((s, i) => s + i.file.size, 0) || 1
    let done = 0
    try {
      const ids: string[] = []
      for (const [n, it] of items.entries()) {
        const label = `Media ${n + 1}/${items.length}`
        if (it.uploaded && (it.kind === 'video' || it.uploaded.fitIg === igOn)) { ids.push(it.uploaded.media_id); done += it.file.size; continue }
        setBusy({ step: label + L(': menyiapkan…', ': preparing…'), frac: done / total })
        let blob: Blob, mime: string, meta: Partial<CheckItem>
        if (it.kind === 'image') {
          const j = await toJpeg(it.file, { fitInstagram: igOn, maxBytes: cfg.rules.ig_image.max_bytes })
          blob = j.blob; mime = 'image/jpeg'; meta = { width: j.width, height: j.height }
        } else {
          blob = it.mp4 ? await faststart(it.file, it.mp4) : it.file
          mime = it.mime; meta = { width: it.width, height: it.height, duration: it.duration, fps: it.fps, video_codec: it.video_codec, audio_codec: it.audio_codec }
        }
        const start = await postApi<{ media_id: string; upload_url: string }>('media.start', { ...meta, mime, size: blob.size, name: it.file.name })
        await uploadPut(start.upload_url, blob, mime, (f) => setBusy({ step: label + L(': mengunggah…', ': uploading…'), frac: (done + f * it.file.size) / total }))
        setBusy({ step: label + L(': memeriksa file…', ': checking the file…'), frac: (done + it.file.size) / total })
        await postApi('media.finish', { media_id: start.media_id })
        done += it.file.size
        ids.push(start.media_id)
        const fitIg = igOn
        setItems((cur) => cur.map((x) => (x.uid === it.uid ? { ...x, uploaded: { media_id: start.media_id, fitIg } } : x)))
      }
      setBusy({ step: L('Mengirim ke antrean…', 'Adding to the queue…'), frac: 1 })
      const r = await postApi<{ post: PostView }>('post.create', {
        media_ids: ids, caption: caption.trim(), client_ref: refRef.current,
        targets: chosen.map((d) => ({ type: d.type, id: d.id, ...(perAccount && overrides[key(d)]?.trim() ? { caption: overrides[key(d)].trim() } : {}) })),
        tiktok: tt, instagram: { share_to_feed: shareFeed },
        ...(when === 'later' ? { schedule_at: new Date(at).toISOString() } : {}),
      })
      refRef.current = newRef()
      toast(when === 'later' ? L('Posting dijadwalkan.', 'Post scheduled.') : L('Posting masuk antrean.', 'Post added to the queue.'))
      openPost(r.post.post_id)
    } catch (e) {
      setServerErr((e as Error).message)
      load() // kuota & izin terbaru
    } finally {
      setBusy(null)
    }
  }

  if (cfgErr) return <div className="callout pink">{cfgErr} <button className="linklike" onClick={load}>{L('Coba lagi', 'Try again')}</button></div>
  if (!cfg) return <Loader />

  const groups = (['instagram', 'facebook', 'tiktok'] as const).map((t) => ({ t, list: dests.filter((d) => d.type === t) }))
  const stats = captionStats(caption)
  const capMax = chosen.length && chosen.every((d) => d.type === 'facebook') ? cfg.rules.fb_caption_max : cfg.rules.caption_max
  return (
    <>
      {!cfg.ready && <div className="callout pink" style={{ marginBottom: 16 }}>{L('Penyimpanan media belum disiapkan admin Wanychat, jadi posting belum bisa dikirim.', 'The Wanychat admin has not set up media storage yet, so posts cannot be sent.')}</div>}
      {!dests.length && (
        <section className="card" style={{ marginBottom: 20 }}>
          <Empty art="/lp/ic/banyak-akun.svg" title={L('Belum ada akun', 'No account yet')}>{L('Hubungkan akun Instagram, TikTok, atau Page Facebook di menu ', 'Connect an Instagram, TikTok, or Facebook Page account in the ')}<a href="#/settings">{L('Akun', 'Account')}</a>{L(' dulu.', ' menu first.')}</Empty>
        </section>
      )}

      <div className="editor">
        <div className="stack" style={{ gap: 22 }}>
          <section className="card stack">
            <h3 className="card-title">{L('1. Foto / video', '1. Photo / video')}</h3>
            <div className={'dropzone' + (drag ? ' on' : '')} onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files) }}>
              <p style={{ margin: 0 }}><b>{L('Tarik file ke sini', 'Drag files here')}</b>{L(' atau', ' or')}</p>
              <button type="button" className="btn sm" onClick={() => fileInput.current?.click()} disabled={!!busy}>{L('Pilih file', 'Choose files')}</button>
              <input ref={fileInput} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
              <p className="hint">{L('1 video (Reels/TikTok), 1 foto, atau 2–10 media untuk carousel. Album Facebook hanya foto. Foto otomatis diubah ke JPEG.', '1 video (Reels/TikTok), 1 photo, or 2–10 media for a carousel. Facebook albums are photos only. Photos are converted to JPEG automatically.')}</p>
            </div>
            {items.length > 0 && (
              <div className="media-list">
                {items.map((it, i) => (
                  <div key={it.uid} className={'media-item' + (it.error ? ' bad' : '')}>
                    {it.kind === 'video' ? <video src={it.preview} muted playsInline preload="metadata" /> : <img src={it.preview} alt="" />}
                    <div className="media-meta">
                      <b>{items.length > 1 ? `#${i + 1} ` : ''}{it.kind === 'video' ? 'Video' : L('Foto', 'Photo')}</b>
                      <span className="small muted">
                        {it.width ? `${it.width}×${it.height}` : ''}{it.duration ? L(` · ${Math.round(it.duration * 10) / 10} dtk`, ` · ${Math.round(it.duration * 10) / 10} s`) : ''}{it.fps ? ` · ${Math.round(it.fps)} fps` : ''} · {fmtMb(it.file.size)}
                      </span>
                      {it.error && <span className="small err">{it.error}</span>}
                      {!it.error && it.kind === 'video' && it.mp4 && !it.mp4.faststart && <span className="small muted">{L('Disiapkan otomatis untuk streaming (moov di depan).', 'Prepared for streaming automatically (moov at the front).')}</span>}
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      {items.length > 1 && <>
                        <button className="btn sm ghost" aria-label={L('Geser ke kiri', 'Move left')} disabled={i === 0 || !!busy} onClick={() => move(it.uid, -1)}>◀</button>
                        <button className="btn sm ghost" aria-label={L('Geser ke kanan', 'Move right')} disabled={i === items.length - 1 || !!busy} onClick={() => move(it.uid, 1)}>▶</button>
                      </>}
                      <button className="btn sm ghost" aria-label={L('Hapus', 'Delete')} disabled={!!busy} onClick={() => remove(it.uid)}><Icon name="x" size={16} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {croppedCount > 0 && <p className="hint">{croppedCount}{L(' foto di luar rasio Instagram (4:5–1.91:1) akan dipotong tengah otomatis.', ' photo(s) outside Instagram\'s ratio (4:5–1.91:1) will be center-cropped automatically.')}</p>}
          </section>

          <section className="card stack">
            <h3 className="card-title">2. Caption</h3>
            <Field label="Caption" hint={<>{stats.chars}/{capMax}{L(' karakter · ', ' characters · ')}{stats.hashtags}{L(' hashtag (maks 30 di Instagram) · ', ' hashtags (max 30 on Instagram) · ')}{stats.mentions}{L(' mention', ' mentions')}</>}>
              <textarea className="input" rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={L('Tulis caption… #hashtag @mention', 'Write a caption… #hashtag @mention')} />
            </Field>
            {chosen.length > 1 && <Switch checked={perAccount} onChange={setPerAccount} label={L('Caption berbeda per akun', 'Different caption per account')} />}
            {perAccount && chosen.map((d) => (
              <Field key={key(d)} label={`${CHANNEL[d.type].label} ${accountLabel(d)}`} hint={L('Kosong = pakai caption utama.', 'Empty = use the main caption.')}>
                <textarea className="input" rows={3} value={overrides[key(d)] || ''} onChange={(e) => setOverrides((o) => ({ ...o, [key(d)]: e.target.value }))} />
              </Field>
            ))}
          </section>

          {(ttOn || igOn) && (
            <section className="card stack">
              <h3 className="card-title">{L('3. Opsi platform', '3. Platform options')}</h3>
              {igOn && items.length === 1 && items[0].kind === 'video' && <Switch checked={shareFeed} onChange={setShareFeed} label={L('Instagram: tampilkan Reels juga di feed profil', 'Instagram: also show the Reel on the profile feed')} />}
              {ttOn && <>
                {photoOnly && (
                  <>
                    <Field label={L('TikTok: judul foto (opsional)', 'TikTok: photo title (optional)')} hint={L(`${tt.title.length}/90 karakter`, `${tt.title.length}/90 characters`)}>
                      <input className="input" maxLength={90} value={tt.title} onChange={(e) => setTt({ ...tt, title: e.target.value })} />
                    </Field>
                    <Field label={L('TikTok: siapa yang bisa melihat', 'TikTok: who can view')}>
                      <select className="input" value={tt.privacy} onChange={(e) => setTt({ ...tt, privacy: e.target.value })}>
                        {Object.entries(PRIVACY_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </Field>
                    <Switch checked={tt.auto_music} onChange={(v) => setTt({ ...tt, auto_music: v })} label={L('TikTok: tambahkan musik rekomendasi otomatis', 'TikTok: add recommended music automatically')} />
                  </>
                )}
                <Switch checked={!tt.disable_comment} onChange={(v) => setTt({ ...tt, disable_comment: !v })} label={L('TikTok: izinkan komentar', 'TikTok: allow comments')} />
                {!photoOnly && <>
                  <Switch checked={!tt.disable_duet} onChange={(v) => setTt({ ...tt, disable_duet: !v })} label={L('TikTok: izinkan Duet', 'TikTok: allow Duet')} />
                  <Switch checked={!tt.disable_stitch} onChange={(v) => setTt({ ...tt, disable_stitch: !v })} label={L('TikTok: izinkan Stitch', 'TikTok: allow Stitch')} />
                </>}
                <Switch checked={tt.brand_organic} onChange={(v) => setTt({ ...tt, brand_organic: v })} label={L('TikTok: promosi brand/bisnis sendiri (label "Konten promosi")', 'TikTok: promotes your own brand/business ("Promotional content" label)')} />
                <Switch checked={tt.branded} onChange={(v) => setTt({ ...tt, branded: v })} label={L('TikTok: kerja sama berbayar (label "Kemitraan berbayar")', 'TikTok: paid partnership ("Paid partnership" label)')} />
                <Switch checked={tt.ai_generated} onChange={(v) => setTt({ ...tt, ai_generated: v })} label={L('TikTok: konten dibuat AI (label permanen)', 'TikTok: AI-generated content (permanent label)')} />
                {tt.disable_comment && <p className="hint">{L('Komentar dimatikan: automasi komentar tidak akan berjalan untuk video ini.', 'Comments are off: comment automations will not run for this video.')}</p>}
              </>}
            </section>
          )}
        </div>

        <div className="preview-col stack">
          <section className="card stack">
            <h3 className="card-title">{L('Posting ke', 'Post to')}</h3>
            {groups.map((g) => g.list.length > 0 && (
              <div key={g.t} className="stack" style={{ gap: 8 }}>
                <div className="label row" style={{ gap: 6 }}><ChannelLogo type={g.t} size={16} /> {CHANNEL[g.t].label}</div>
                {g.list.map((d) => {
                  const on = selected.includes(key(d))
                  return (
                    <div key={d.id} className={'dest' + (on ? ' on' : '') + (d.can_publish ? '' : ' off')}>
                      <label className="row" style={{ flexWrap: 'nowrap', cursor: d.can_publish ? 'pointer' : 'default', flex: 1, minWidth: 0 }}>
                        <input type="checkbox" checked={on} disabled={!d.can_publish || !!busy} onChange={() => toggle(d)} />
                        <Avatar src={d.avatar} name={d.username || d.id} />
                        <span style={{ minWidth: 0 }}>
                          <b className="ellipsis" style={{ display: 'block' }}>{accountLabel(d)}</b>
                          <span className="small muted">{d.quota ? L(`${d.quota.used}/${d.quota.total} posting 24 jam`, `${d.quota.used}/${d.quota.total} posts in 24 hours`) : ''}</span>
                        </span>
                      </label>
                      {!d.can_publish && (
                        <div className="small" style={{ marginTop: 6 }}>
                          {d.reason}
                          {d.need_auth && (
                            <div style={{ marginTop: 8 }}>
                              {d.type === 'facebook'
                                ? <FbConnect className="btn sm" publish>{L('Izinkan posting', 'Allow posting')}</FbConnect>
                                : <a className="btn sm" href={publishAuthUrl(d.type)}>{L('Izinkan posting', 'Allow posting')}</a>}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
            {fbOn && planned.length === 1 && planned[0].kind === 'video' && (
              <p className="hint">{L('Di Facebook, video ini terbit sebagai ', 'On Facebook, this video is published as a ')}{isFbReel(planned[0], cfg.rules.fb_reel) ? 'Reels' : L('video biasa (Reels Facebook: tegak 9:16, maksimal 90 detik)', 'regular video (Facebook Reels: vertical 9:16, up to 90 seconds)')}.</p>
            )}
            {dests.some((d) => d.need_auth) && <p className="hint">{L('"Izinkan posting" membuka halaman izin resmi Instagram/TikTok/Facebook, sekali saja per akun. Masuk dengan akun yang sama.', '"Allow posting" opens the official Instagram/TikTok/Facebook permission page, once per account. Log in with the same account.')}</p>}
          </section>

          <section className="card stack">
            <h3 className="card-title">{L('Waktu', 'Time')}</h3>
            <Segmented value={when} onChange={setWhen} options={[{ value: 'now', label: L('Sekarang', 'Now') }, { value: 'later', label: L('Jadwalkan', 'Schedule') }]} />
            {when === 'later' && <input className="input" type="datetime-local" value={at} min={localInput(new Date())} onChange={(e) => setAt(e.target.value)} aria-label={L('Waktu posting', 'Post time')} />}
          </section>

          {(problems.length > 0 && (items.length > 0 || chosen.length > 0)) && (
            <div className="callout yellow small" role="status">
              <b>{L('Belum bisa dikirim:', 'Not ready to send:')}</b>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{problems.slice(0, 10).map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          {serverErr && <div className="callout pink small" role="alert" style={{ whiteSpace: 'pre-wrap' }}>{serverErr}</div>}
          {busy && (
            <div className="meter" aria-live="polite">
              <span className="small"><b>{busy.step}</b> {Math.round(busy.frac * 100)}%</span>
              <div className="meter-bar"><span className="green" style={{ width: Math.round(busy.frac * 100) + '%' }} /></div>
            </div>
          )}
          <button className="btn primary" disabled={!cfg.ready || problems.length > 0 || !!busy} onClick={submit}>
            {busy ? <Spinner /> : !chosen.length ? (when === 'later' ? L('Jadwalkan', 'Schedule') : L('Posting', 'Post')) : L(`${when === 'later' ? L('Jadwalkan', 'Schedule') : L('Posting', 'Post')} ke ${chosen.length} akun`, `${when === 'later' ? L('Jadwalkan', 'Schedule') : L('Posting', 'Post')} to ${chosen.length} account${chosen.length === 1 ? '' : 's'}`)}
          </button>
          {cfg.plan.posts > 0 && <p className="hint"><b>{cfg.plan.used}/{cfg.plan.posts}</b>{L(' post bulan ini, dihitung per akun tujuan.', ' posts this month, counted per account posted to.')}</p>}
          <p className="hint">{L('Setelah terbit, kamu langsung diarahkan membuat automasi komentar & DM untuk postingan ini.', 'Once published, you go straight to creating comment & DM automations for this post.')}</p>
        </div>
      </div>
    </>
  )
}

function RecentPosts() {
  const [posts, setPosts] = useState<PostView[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { postApi<{ posts: PostView[] }>('post.list', { limit: 50 }).then((r) => setPosts(r.posts)).catch((e) => { setPosts([]); setError(e.message) }) }, [])
  if (!posts) return <Loader />
  if (error) return <div className="callout pink" role="alert">{error}</div>
  if (!posts.length) return <section className="card"><Empty art="/lp/ic/postingan.svg" title={L('Belum ada riwayat', 'No history yet')} action={<a className="btn primary" href="#/posting">{L('Buat post', 'Create post')}</a>}>{L('Post yang kamu buat atau jadwalkan lewat Wanychat tercatat di sini.', 'Posts you create or schedule through Wanychat are listed here.')}</Empty></section>
  return (
    <>
      <div className="stack">
        {posts.map((p) => (
          <button key={p.post_id} className="card post-row" onClick={() => openPost(p.post_id)}>
            <Thumb m={p.media[0]} />
            <span style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
              <span className="row" style={{ gap: 6 }}>
                <span className={'badge ' + POST_LABEL[p.status].color}>{POST_LABEL[p.status].label}</span>
                <span className="small muted">{p.status === 'scheduled' ? L('dijadwalkan ', 'scheduled for ') + new Date(p.scheduled_at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : timeAgo(p.created_at)}</span>
              </span>
              <span className="ellipsis" style={{ display: 'block', marginTop: 4 }}>{p.caption || L('(tanpa caption)', '(no caption)')}</span>
              <span className="row small" style={{ gap: 6, marginTop: 4 }}>
                {p.targets.map((t) => <span key={t.platform + t.account_id} className="row" style={{ gap: 3 }}><ChannelLogo type={t.platform} size={14} />{targetName(t)}{t.status === 'published' ? <Icon name="check" size={13} className="ok-ico" /> : t.status === 'failed' ? <Icon name="x" size={13} className="bad-ico" /> : t.status === 'deleted' ? <Icon name="trash" size={13} /> : null}</span>)}
              </span>
            </span>
          </button>
        ))}
      </div>
    </>
  )
}

function Thumb({ m }: { m?: PostView['media'][number] }) {
  if (!m || !m.url) return <span className="post-thumb"><Icon name="image" /></span>
  return m.kind === 'video' ? <video className="post-thumb" src={m.url} muted playsInline preload="metadata" /> : <img className="post-thumb" src={m.url} alt="" loading="lazy" />
}

// ---------------------------------------------------------------- status posting + automasi
function PostStatusView({ postId, me, reload }: { postId: string; me: Me; reload: () => Promise<unknown> }) {
  const toast = useToast()
  const [post, setPost] = useState<PostView | null>(null)
  const [err, setErr] = useState('')
  const [fails, setFails] = useState(0)
  const [canceling, setCanceling] = useState(false)
  const started = useRef(Date.now())
  const autoRef = useRef<HTMLDivElement>(null)
  const wasActive = useRef(false)

  const load = useCallback(() => postApi<{ post: PostView }>('post.get', { post_id: postId }).then((r) => { setPost(r.post); setErr('') }).catch((e) => { setErr(e.message); setFails((n) => n + 1) }), [postId])
  useEffect(() => { load() }, [load])
  const active = !!post && post.targets.some((t) => t.status === 'queued' || t.status === 'processing')
  // Polling selama masih ada akun yang diproses: 5 detik, lalu 15 detik setelah 3 menit (worker jalan tiap menit).
  // fails ikut dependensi supaya polling tetap jalan walau permintaan gagal
  useEffect(() => {
    if (!active) return
    wasActive.current = true
    const ms = Date.now() - started.current > 180000 ? 15000 : 5000
    const t = setTimeout(load, post?.status === 'scheduled' ? 60000 : ms)
    return () => clearTimeout(t)
  }, [active, post, fails, load])

  const published = post ? post.targets.filter((t) => t.status === 'published') : []
  const finished = !!post && !active
  // Begitu semua akun selesai & ada yang terbit: langsung arahkan ke langkah automasi
  useEffect(() => {
    if (finished && published.length && wasActive.current) autoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [finished, published.length])

  const retry = async (t?: PostTarget) => {
    try { await postApi('post.retry', { post_id: postId, ...(t ? { target_ids: [t.id] } : {}) }); toast(L('Dicoba lagi', 'Retrying')); started.current = Date.now(); load() }
    catch (e) { toast((e as Error).message, 'error') }
  }
  const cancel = async () => {
    setCanceling(false)
    try { const r = await postApi<{ canceled: number }>('post.cancel', { post_id: postId }); toast(r.canceled + L(' akun dibatalkan', ' account(s) cancelled')); load() }
    catch (e) { toast((e as Error).message, 'error') }
  }

  if (err && !post) return <><BackHead /><div className="callout pink">{err}</div></>
  if (!post) return <><BackHead /><Loader /></>
  const queued = post.targets.filter((t) => t.status === 'queued').length
  const retryable = post.targets.filter((t) => t.status === 'failed' && t.retryable).length

  return (
    <>
      <BackHead />
      <section className="card stack" style={{ marginBottom: 20 }}>
        <div className="row between">
          <span className={'badge ' + POST_LABEL[post.status].color}>{POST_LABEL[post.status].label}</span>
          <span className="small muted">{post.status === 'scheduled' ? L('Terbit ', 'Publishes ') + new Date(post.scheduled_at).toLocaleString(locale(), { dateStyle: 'full', timeStyle: 'short' }) : L('Dibuat ', 'Created ') + timeAgo(post.created_at)}</span>
        </div>
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <div className="thumbs">{post.media.slice(0, 5).map((m) => <Thumb key={m.media_id} m={m} />)}{post.media.length > 5 && <span className="more">+{post.media.length - 5}</span>}</div>
          <p className="small" style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 120, overflow: 'auto' }}>{post.caption || <span className="muted">{L('(tanpa caption)', '(no caption)')}</span>}</p>
        </div>
        <div className="stack" style={{ gap: 0 }}>
          {post.targets.map((t) => (
            <div key={t.platform + t.account_id} className="target-row">
              <ChannelLogo type={t.platform} size={22} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="row" style={{ gap: 8 }}>
                  <b>{targetName(t)}</b>
                  <span className={'badge ' + TARGET_LABEL[t.status].color}>{t.status === 'queued' && post.status === 'scheduled' ? L('Terjadwal', 'Scheduled') : TARGET_LABEL[t.status].label}</span>
                  {(t.status === 'queued' || t.status === 'processing') && <Spinner />}
                </div>
                {t.status === 'processing' && <div className="small muted">{t.platform === 'tiktok' ? L('TikTok sedang mengunduh & memoderasi…', 'TikTok is downloading & moderating…') : CHANNEL[t.platform].label + L(' sedang memproses media…', ' is processing the media…')}</div>}
                {t.status === 'queued' && post.status !== 'scheduled' && <div className="small muted">{L('Menunggu giliran (maks ±1 menit).', 'Waiting its turn (about 1 minute at most).')}</div>}
                {t.error && t.status !== 'canceled' && <div className="small err">{S(t.error)}</div>}
                {t.note && (t.status === 'published' || t.status === 'deleted') && <div className="small muted">{S(t.note)}</div>}
              </div>
              {t.status === 'published' && t.media_id && <a className="btn sm" href={'#/posting?tab=terbit&acc=' + encodeURIComponent(key({ type: t.platform, id: t.account_id })) + '&p=' + encodeURIComponent(t.media_id)}><Icon name="chat" size={14} />{L(' Komentar', ' Comments')}</a>}
              {t.permalink && <a className="btn sm" href={t.permalink} target="_blank" rel="noreferrer">{L('Lihat ', 'View ')}<Icon name="external" size={13} /></a>}
              {t.status === 'failed' && t.retryable && <button className="btn sm" onClick={() => retry(t)}>{L('Coba lagi', 'Try again')}</button>}
            </div>
          ))}
        </div>
        <div className="row">
          {queued > 0 && <button className="btn sm danger" onClick={() => setCanceling(true)}>{L('Batalkan ', 'Cancel ')}{queued}{L(' akun yang belum diproses', ' account(s) not processed yet')}</button>}
          {retryable > 1 && <button className="btn sm" onClick={() => retry()}>{L('Coba lagi semua yang gagal', 'Retry everything that failed')}</button>}
          <span className="spacer" />
          <a className="btn sm" href="#/posting">{L('+ Post baru', '+ New post')}</a>
        </div>
      </section>

      <div ref={autoRef}>
        {active && post.status !== 'scheduled' && (
          <div className="callout small"><b>{L('Langkah berikutnya: automasi.', 'Next step: automation.')}</b>{L(' Setelah semua akun selesai, kamu langsung bisa membuat balasan komentar & DM otomatis khusus untuk postingan ini.', ' Once every account is done, you can create automatic comment replies & DMs just for this post.')}</div>
        )}
        {finished && published.length > 0 && <PostAutomation post={post} me={me} reload={reload} />}
        {finished && !published.length && post.status !== 'deleted' && <div className="callout pink small">{L('Tidak ada akun yang berhasil terbit, jadi automasi belum bisa dibuat. Perbaiki penyebabnya lalu coba lagi.', 'No account was published, so an automation cannot be created yet. Fix the cause and try again.')}</div>}
      </div>

      {canceling && <Confirm title={L('Batalkan posting?', 'Cancel this post?')} body={<>{queued}{L(' akun yang belum diproses tidak akan diposting. Akun yang sudah terbit tidak terpengaruh.', ' account(s) not processed yet will not be posted to. Accounts already published are not affected.')}</>} confirmLabel={L('Batalkan', 'Cancel')} onConfirm={cancel} onCancel={() => setCanceling(false)} />}
    </>
  )
}

function BackHead() {
  return (
    <div className="page-head">
      <div>
        <a className="btn sm ghost" href="#/posting" style={{ marginLeft: -10, marginBottom: 6 }}><Icon name="back" size={15} /> Post</a>
        <h1>{L('Status post', 'Post status')}</h1>
      </div>
    </div>
  )
}

// Satu formulir -> satu automasi per akun yang berhasil terbit, khusus postingan baru itu (post_ids = ID postingan).
// Pakai API automasi yang sudah ada (rules.save) per akun: sesi dipindah ke akun itu, lalu dikembalikan ke akun semula.
function PostAutomation({ post, me, reload }: { post: PostView; me: Me; reload: () => Promise<unknown> }) {
  const toast = useToast()
  const plan = me.billing?.plan
  const canAi = !plan || plan.ai > 0 || (me.billing?.credits || 0) > 0
  const pub = post.targets.filter((t) => t.status === 'published')
  const ready = pub.filter((t) => t.media_id)
  const noId = pub.filter((t) => !t.media_id)
  // Instagram & Facebook: balasan komentar + DM (Messenger) dengan isian yang sama; TikTok hanya balasan komentar
  const dmT = ready.filter((t) => t.platform !== 'tiktok')
  const hasIg = dmT.some((t) => t.platform === 'instagram')
  const ttT = ready.filter((t) => t.platform === 'tiktok')
  const dm0 = hasIg ? emptyRule() : emptyFbRule(), tt0 = emptyTtRule()
  const [name, setName] = useState(() => 'Posting: ' + (post.caption.split('\n')[0].slice(0, 40) || new Date(post.created_at).toLocaleDateString(locale())))
  const [match, setMatch] = useState<MatchMode>('contains')
  const [keywords, setKeywords] = useState('info, harga, mau')
  const [dmReplies, setDmReplies] = useState(dm0.comment_replies)
  const [dm, setDm] = useState(dm0.dm_message)
  const [btn, setBtn] = useState(dm0.dm_button_title)
  const [content, setContent] = useState('')
  const [ttReplies, setTtReplies] = useState(tt0.comment_replies)
  const [ai, setAi] = useState(false)
  const [aiCtx, setAiCtx] = useState(post.caption.slice(0, 1000))
  const [pick, setPick] = useState<string[]>(() => ready.map((t) => t.platform + ':' + t.account_id))
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<{ t: PostTarget; ok: boolean; error?: string }[] | null>(null)
  const [error, setError] = useState('')

  const ttLong = ttReplies.split('\n').map((s) => s.trim()).filter(Boolean).filter((s) => s.length > 150).length
  const chosen = ready.filter((t) => pick.includes(t.platform + ':' + t.account_id))
  const dmChosen = chosen.filter((t) => t.platform !== 'tiktok')

  const save = async () => {
    setError('')
    if (!name.trim()) return setError(L('Nama automasi wajib diisi.', 'The automation needs a name.'))
    if (match !== 'any' && !keywords.trim()) return setError(L('Isi minimal satu keyword, atau pilih "Semua komentar".', 'Enter at least one keyword, or choose "All comments".'))
    if (btn && !content.trim() && chosen.some((t) => t.platform !== 'tiktok')) return setError(L('Isi pesan setelah tombol ditekan, atau kosongkan judul tombol.', 'Fill in the message after the button is tapped, or clear the button title.'))
    if (ttLong) return setError(L('Balasan TikTok maksimal 150 karakter per baris.', 'TikTok replies are limited to 150 characters per line.'))
    if (!chosen.length) return setError(L('Pilih minimal satu akun.', 'Pick at least one account.'))
    setBusy(true)
    const out: { t: PostTarget; ok: boolean; error?: string }[] = []
    const origIg = me.account?.ig_user_id, origTt = me.tiktok?.open_id, origFb = me.facebook?.page_id
    try {
      for (const t of chosen) {
        try {
          await api('accounts.switch', { type: t.platform, id: t.account_id })
          const base = t.platform === 'tiktok' ? emptyTtRule() : t.platform === 'facebook' ? emptyFbRule() : emptyRule()
          const rule: Rule = {
            ...base, name: name.trim().slice(0, 120), active: true, post_ids: t.media_id, keywords: match === 'any' ? '' : keywords, match_mode: match,
            ai_fallback: ai && canAi, ai_context: ai ? aiCtx : '',
            ...(t.platform === 'tiktok'
              ? { comment_replies: ttReplies }
              : { channel: 'comment', comment_replies: dmReplies, dm_message: dm, dm_button_title: btn, dm_content: btn ? content : '' }),
          }
          await api('rules.save', t.platform === 'instagram' ? { rule } : { type: t.platform, rule })
          out.push({ t, ok: true })
        } catch (e) {
          out.push({ t, ok: false, error: (e as Error).message })
        }
      }
    } finally {
      // Kembalikan dasbor ke akun yang sedang dibuka sebelumnya
      try {
        if (origIg) await api('accounts.switch', { type: 'instagram', id: origIg })
        if (origTt) await api('accounts.switch', { type: 'tiktok', id: origTt })
        if (origFb) await api('accounts.switch', { type: 'facebook', id: origFb })
      } catch { /* sesi tetap valid; akun aktif bisa dipilih ulang */ }
      await reload().catch(() => {})
      setBusy(false)
    }
    setResults(out)
    const good = out.filter((x) => x.ok).length
    if (good) toast(L(`Automasi aktif di ${good} akun.`, `Automation is on for ${good} account${good === 1 ? '' : 's'}.`))
  }

  const openAutomations = async (t: PostTarget) => {
    try {
      await api('accounts.switch', { type: t.platform, id: t.account_id })
      channelPref.set(t.platform)
      window.location.hash = '#/automations'
      window.location.reload()
    } catch (e) { toast((e as Error).message, 'error') }
  }

  if (results) {
    return (
      <section className="card tint-green stack">
        <h3 className="card-title">{L('Automasi postingan ini', 'Automation for this post')}</h3>
        {results.map((r) => (
          <div key={r.t.platform + r.t.account_id} className="row">
            <ChannelLogo type={r.t.platform} size={18} /> <b>{targetName(r.t)}</b>
            {r.ok ? <span className="badge green">{L('Aktif', 'Active')}</span> : <span className="badge red">{L('Gagal', 'Failed')}</span>}
            {r.error && <span className="small">{r.error}</span>}
            <span className="spacer" />
            {r.ok && <button className="btn sm" onClick={() => openAutomations(r.t)}>{L('Buka automasi', 'Open automation')}</button>}
          </div>
        ))}
        {results.some((r) => !r.ok) && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setResults(null)}>{L('Ubah & coba lagi', 'Edit & try again')}</button>}
      </section>
    )
  }

  return (
    <section className="card stack automation-step">
      <div>
        <span className="badge yellow">{L('Langkah berikutnya', 'Next step')}</span>
        <h3 className="card-title" style={{ marginTop: 8 }}>{L('Buat automasi untuk postingan ini', 'Create an automation for this post')}</h3>
        <p className="card-sub" style={{ margin: 0 }}>{L('Orang yang komentar keyword di postingan baru ini langsung dibalas', 'People who comment a keyword on this new post get a reply right away')}{dmT.length ? L(` dan dapat DM (${[...new Set(dmT.map((t) => CHANNEL[t.platform].label))].join(', ')})`, ` and a DM (${[...new Set(dmT.map((t) => CHANNEL[t.platform].label))].join(', ')})`) : ''}{L('. Dibuat sekaligus di semua akun yang terbit.', '. Created at once on every published account.')}</p>
      </div>
      {noId.length > 0 && <div className="callout small">{L('ID postingan ', 'The post ID has not been provided by ')}{noId.map(targetName).join(', ')}{L(' belum diberikan ', '  ')}{noId.some((t) => t.platform === 'tiktok') ? L('TikTok (masih moderasi / bukan publik)', 'TikTok (still in moderation / not public)') : 'platform'}{L(', jadi automasinya dibuat nanti dari menu Automasi akun itu.', 'yet, so create that automation later from the account\'s Automations menu.')}</div>}
      {!ready.length ? null : <>
        <Field label={L('Akun', 'Account')}>
          <div className="row">
            {ready.map((t) => {
              const k = t.platform + ':' + t.account_id
              return <button key={k} type="button" className={'chip' + (pick.includes(k) ? ' on' : '')} onClick={() => setPick((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))}>
                <ChannelLogo type={t.platform} size={14} /> {targetName(t)}
              </button>
            })}
          </div>
        </Field>
        <Field label={L('Nama automasi', 'Automation name')}><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={L('Dipicu komentar yang', 'Triggered by comments that')}>
          <Segmented<MatchMode> value={match} onChange={setMatch} options={[{ value: 'contains', label: L('Mengandung keyword', 'Contains a keyword') }, { value: 'exact', label: L('Sama persis', 'Exact match') }, { value: 'any', label: L('Semua komentar', 'All comments') }]} />
        </Field>
        {match !== 'any' && <Field label="Keyword" hint={L('Pisahkan dengan koma.', 'Separate with commas.')}><input className="input" value={keywords} onChange={(e) => setKeywords(e.target.value)} /></Field>}
        {dmChosen.length > 0 && (
          <div className="stack sub-block">
            <div className="label row" style={{ gap: 6 }}>
              {[...new Set(dmChosen.map((t) => t.platform))].map((pf) => <span key={pf} className="row" style={{ gap: 6 }}><ChannelLogo type={pf} size={16} /> {CHANNEL[pf].label}</span>)}
            </div>
            <Field label={L('Balasan komentar (satu per baris, dipilih acak)', 'Comment replies (one per line, picked at random)')}><TemplateInput label={L('Balasan komentar', 'Comment reply')} value={dmReplies} vars={hasIg ? VARS.igComment : VARS.fb} onChange={setDmReplies} /></Field>
            <Field label={hasIg ? L('DM pertama', 'First DM') : L('Pesan Messenger pertama', 'First Messenger message')}><TemplateInput label={L('DM pertama', 'First DM')} value={dm} vars={hasIg ? VARS.igDm : VARS.fb} onChange={setDm} /></Field>
            <Field label={L('Judul tombol (opsional)', 'Button title (optional)')} hint={`${btn.length}/20`}><input className="input" maxLength={20} value={btn} onChange={(e) => setBtn(e.target.value)} /></Field>
            {btn && <Field label={L('Pesan setelah tombol ditekan', 'Message after the button is tapped')} hint={L('Biasanya link produk / katalog.', 'Usually a product / catalog link.')}><TemplateInput label={L('Pesan setelah tombol ditekan', 'Message after the button is tapped')} rows={2} value={content} vars={hasIg ? VARS.igDm : VARS.fb} onChange={setContent} placeholder={L('Ini linknya kak: https://…', 'Here is the link: https://…')} /></Field>}
            {hasIg && dmChosen.some((t) => t.platform === 'facebook') && <p className="hint">{L('Di Facebook, DM dikirim lewat Messenger dan username diganti nama profil.', 'On Facebook, DMs go through Messenger and the username is replaced with the profile name.')}</p>}
          </div>
        )}
        {ttT.length > 0 && chosen.some((t) => t.platform === 'tiktok') && (
          <div className="stack sub-block">
            <div className="label row" style={{ gap: 6 }}><ChannelLogo type="tiktok" size={16} /> TikTok</div>
            <Field label={L('Balasan komentar (satu per baris, maks 150 karakter)', 'Comment replies (one per line, 150 characters max)')} hint={ttLong ? L(`${ttLong} baris lebih dari 150 karakter.`, `${ttLong} line${ttLong === 1 ? '' : 's'} over 150 characters.`) : L('TikTok tidak punya DM otomatis; balasan muncul di kolom komentar.', 'TikTok has no automated DMs; replies appear in the comments.')}>
              <TemplateInput label={L('Balasan komentar TikTok', 'TikTok comment replies')} value={ttReplies} vars={VARS.tiktok} onChange={setTtReplies} />
            </Field>
          </div>
        )}
        <Switch checked={ai && canAi} disabled={!canAi} onChange={setAi} label={L('Balas pertanyaan lain dengan AI', 'Answer other questions with AI')} />
        {!canAi && <p className="hint"><span className="badge orange">{L('Kreator+', 'Creator+')}</span>{L(' Balasan AI butuh paket Kreator atau kredit AI. ', ' AI replies need the Creator plan or AI credits. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a></p>}
        {ai && canAi && <Field label={L('Konteks untuk AI', 'Context for the AI')} hint={L('Info produk/harga yang boleh disebut AI.', 'Product/price info the AI may mention.')}><textarea className="input" rows={3} value={aiCtx} onChange={(e) => setAiCtx(e.target.value)} /></Field>}
        {error && <div className="callout pink small" role="alert">{error}</div>}
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? <Spinner /> : L(`Aktifkan automasi di ${chosen.length} akun`, `Turn on for ${chosen.length} account${chosen.length === 1 ? '' : 's'}`)}</button>
          <a className="btn ghost" href="#/posting">{L('Lewati', 'Skip')}</a>
        </div>
      </>}
    </section>
  )
}
