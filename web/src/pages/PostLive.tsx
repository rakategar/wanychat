import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { accountLabel, avatarFallback, channelPref, type ApiError, type Me, type SocialAccount } from '../api'
import { CHANNEL, ChannelLogo, ConnectButtons, FbConnect } from '../components/Connect'
import { Avatar, Confirm, Empty, Loader, Spinner, Switch, timeAgo, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { postApi, type LiveComment, type LivePost, type Platform } from '../posting'
import { compact } from '../tiktok'
import { L, locale } from '../i18n'

// Menu Post, tab "Post terbit": semua postingan di satu akun (juga yang dibuat di luar Wanychat), ubah / hapus bila platformnya
// mengizinkan, dan komentarnya. Alamat: #/posting?tab=terbit&acc=<tipe>:<id>&p=<id post>
type PostAccount = SocialAccount & { type: Platform }
const REPLY_MAX: Record<Platform, number> = { instagram: 1000, facebook: 2000, tiktok: 150 }
const accKey = (a: Pick<SocialAccount, 'type' | 'id'>) => a.type + ':' + a.id
const address = (acc: string, post = '') => '/posting?tab=terbit&acc=' + encodeURIComponent(acc) + (post ? '&p=' + encodeURIComponent(post) : '')
const fullDate = (iso: string) => (iso ? new Date(iso).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '')

export default function PostLive({ me, params }: { me: Me; params: URLSearchParams }) {
  const accounts = me.accounts.filter((a): a is PostAccount => a.type !== 'whatsapp')
  const pref = channelPref.get()
  const acc = accounts.find((a) => accKey(a) === params.get('acc'))
    || accounts.find((a) => a.type === pref && a.current) || accounts.find((a) => a.current) || accounts[0]
  if (!acc) return <section className="card"><Empty art="/lp/ic/banyak-akun.svg" title={L('Belum ada akun', 'No account yet')} action={<ConnectButtons />}>{L('Hubungkan Instagram, Facebook, atau TikTok untuk melihat postingan dan komentarnya di sini.', 'Connect Instagram, Facebook, or TikTok to see posts and comments here.')}</Empty></section>
  return (
    <>
      <div className="pl-accounts" role="group" aria-label={L('Pilih akun', 'Choose account')}>
        {accounts.map((a) => {
          const on = accKey(a) === accKey(acc)
          return (
            <button key={accKey(a)} className={'pl-acc' + (on ? ' on' : '')} aria-pressed={on} onClick={() => { window.location.hash = address(accKey(a)) }}>
              <span className="ws-avatar"><Avatar src={a.avatar} fallback={avatarFallback(a)} name={accountLabel(a)} /><span className="ws-badge"><ChannelLogo type={a.type} size={15} /></span></span>
              <span className="ellipsis">{accountLabel(a)}</span>
            </button>
          )
        })}
      </div>
      <AccountPosts key={accKey(acc)} acc={acc} openId={params.get('p') || ''} />
    </>
  )
}

function AccountPosts({ acc, openId }: { acc: PostAccount; openId: string }) {
  const toast = useToast()
  const [posts, setPosts] = useState<LivePost[] | null>(null)
  const [cursor, setCursor] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const label = CHANNEL[acc.type].label

  const load = useCallback(async (next = '') => {
    setBusy(true)
    try {
      const r = await postApi<{ posts: LivePost[]; cursor: string }>('live.list', { type: acc.type, id: acc.id, cursor: next })
      setPosts((cur) => (next ? [...(cur || []), ...r.posts.filter((p) => !(cur || []).some((x) => x.id === p.id))] : r.posts))
      setCursor(r.cursor); setError('')
    } catch (e) {
      if (next) toast((e as Error).message, 'error')
      else { setError((e as Error).message); setPosts((cur) => cur || []) }
    } finally { setBusy(false) }
  }, [acc.type, acc.id, toast])
  useEffect(() => { load() }, [load])

  const open = posts?.find((p) => p.id === openId) || null
  const show = (id: string) => { window.location.hash = address(accKey(acc), id) }
  const patch = (id: string, fields: Partial<LivePost>) => setPosts((cur) => cur && cur.map((p) => (p.id === id ? { ...p, ...fields } : p)))
  const removed = (id: string) => { setPosts((cur) => cur && cur.filter((p) => p.id !== id)); window.history.replaceState(null, '', '#' + address(accKey(acc))); window.dispatchEvent(new Event('hashchange')) }

  if (!posts) return <Loader label={L('Mengambil postingan…', 'Loading posts…')} />
  return (
    <div className={'pl-layout' + (open ? ' has-open' : '')}>
      <section className="card stack pl-list" aria-label={L('Postingan ', 'Posts on ') + accountLabel(acc)}>
        <div className="row between">
          <h2 className="card-title" style={{ margin: 0 }}>{L('Postingan ', 'Posts on ')}{label}</h2>
          <button className="btn sm" disabled={busy} onClick={() => load()}>{busy ? <Spinner /> : <><Icon name="refresh" size={15} />{L(' Muat ulang', ' Refresh')}</>}</button>
        </div>
        {error && <div className="callout pink small" role="alert">{error} <a href="#/settings">{L('Buka menu Akun', 'Open the Account menu')}</a></div>}
        {!posts.length ? (!error && <Empty icon="image" title={L('Belum ada postingan', 'No posts yet')}>{L('Postingan ', 'Posts on ')}{accountLabel(acc)}{L(' yang sudah terbit tampil di sini, termasuk yang dibuat langsung dari aplikasi ', ' posts that are published show up here, including ones made directly in the ')}{label}.</Empty>) : (
          <div className="pl-grid">
            {posts.map((p) => (
              <button key={p.id} className={'pl-tile' + (p.id === openId ? ' on' : '')} aria-pressed={p.id === openId} onClick={() => show(p.id)}>
                <Cover post={p} />
                <span className="pl-cap">{p.caption || L('Tanpa caption', 'No caption')}</span>
                <Stats post={p} />
              </button>
            ))}
          </div>
        )}
        {cursor && <button className="btn sm" style={{ alignSelf: 'center' }} disabled={busy} onClick={() => load(cursor)}>{busy ? <Spinner /> : L('Muat lebih banyak', 'Load more')}</button>}
      </section>
      <div className="pl-detail">
        {open ? <Detail key={open.id} acc={acc} post={open} onBack={() => show('')} onPatch={(f) => patch(open.id, f)} onRemoved={() => removed(open.id)} />
          : <section className="card"><Empty icon="chat" title={L('Pilih postingan', 'Pick a post')}>{L('Isi lengkap dan komentarnya tampil di sini.', 'Its full content and comments show up here.')}</Empty></section>}
      </div>
    </div>
  )
}

// URL gambar dari platform bisa kedaluwarsa: jatuh ke ikon, bukan gambar rusak
function Cover({ post, className = 'pl-cover' }: { post: LivePost; className?: string }) {
  const [bad, setBad] = useState(false)
  const icon = post.kind === 'video' ? 'play' : post.kind === 'carousel' ? 'list' : ''
  return (
    <span className={className}>
      {post.thumb && !bad ? <img src={post.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /> : <Icon name={post.kind === 'video' ? 'video' : post.kind === 'text' ? 'edit' : 'image'} size={28} />}
      {icon && post.thumb && !bad && <span className="pl-kind"><Icon name={icon} size={13} /></span>}
    </span>
  )
}

function Stats({ post }: { post: LivePost }) {
  return (
    <span className="pl-stats">
      {post.likes !== null && <span title={L('Suka', 'Likes')}><Icon name="heart" size={13} /> {compact(post.likes)}</span>}
      {post.comments !== null && <span title={L('Komentar', 'The comment by')}><Icon name="chat" size={13} /> {compact(post.comments)}</span>}
      {post.views !== null && <span title={L('Tayangan', 'Views')}><Icon name="play" size={12} /> {compact(post.views)}</span>}
      <span className="pl-when">{post.created_at ? new Date(post.created_at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : ''}</span>
    </span>
  )
}

function Detail({ acc, post, onBack, onPatch, onRemoved }: { acc: PostAccount; post: LivePost; onBack: () => void; onPatch: (f: Partial<LivePost>) => void; onRemoved: () => void }) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(post.caption)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState<'' | 'edit' | 'delete' | 'comments'>('')
  const [error, setError] = useState<{ text: string; auth: boolean } | null>(null)
  const label = CHANNEL[acc.type].label
  const base = { type: acc.type, id: acc.id, post_id: post.id }

  const run = async (kind: 'edit' | 'delete' | 'comments', fn: () => Promise<void>) => {
    setBusy(kind); setError(null)
    try { await fn() } catch (e) {
      const data = (e as ApiError).data
      // Sudah dihapus dari tempat lain: keluarkan dari daftar juga
      if (kind === 'delete' && data?.gone) { toast(L('Postingan ini sudah tidak ada di ', 'This post no longer exists on ') + label + '.'); onRemoved(); return }
      setError({ text: (e as Error).message, auth: !!data?.need_auth })
    } finally { setBusy('') }
  }
  const save = () => run('edit', async () => {
    const r = await postApi<{ caption: string }>('live.edit', { ...base, caption: text })
    onPatch({ caption: r.caption }); setEditing(false); toast(L('Caption diubah di ', 'Caption updated on ') + label + '.')
  })
  const remove = () => { setAsking(false); run('delete', async () => { await postApi('live.delete', base); toast(L('Postingan dihapus dari ', 'Post deleted from ') + label + '.'); onRemoved() }) }
  const toggleComments = (on: boolean) => run('comments', async () => {
    await postApi('live.comments', { ...base, enabled: on })
    onPatch({ comments_enabled: on }); toast(on ? L('Komentar dinyalakan.', 'Comments turned on.') : L('Komentar dimatikan.', 'Comments turned off.'))
  })

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="card stack">
        <button className="btn sm ghost pl-back" onClick={onBack}><Icon name="back" size={15} />{L(' Semua postingan', ' All posts')}</button>
        <div className="pl-head">
          <Cover post={post} className="pl-cover big" />
          <div className="stack" style={{ gap: 6, minWidth: 0, flex: 1 }}>
            <div className="row" style={{ gap: 6 }}>
              <ChannelLogo type={acc.type} size={16} /><b className="ellipsis">{accountLabel(acc)}</b>
              {post.via && <span className="badge purple">{L('Lewat Wanychat', 'Via Wanychat')}</span>}
            </div>
            <span className="small muted">{fullDate(post.created_at)}</span>
            {!editing && <p className="pl-text">{post.caption || <span className="muted">{L('Tanpa caption', 'No caption')}</span>}</p>}
            <Stats post={post} />
          </div>
        </div>
        {editing && (
          <div className="stack" style={{ gap: 8 }}>
            <textarea className="input" rows={6} autoFocus aria-label="Caption" value={text} onChange={(e) => setText(e.target.value)} />
            <div className="row">
              <button className="btn sm primary" disabled={!!busy || !text.trim() || text.trim() === post.caption} onClick={save}>{busy === 'edit' ? <Spinner /> : L('Simpan caption', 'Save caption')}</button>
              <button className="btn sm" disabled={!!busy} onClick={() => { setEditing(false); setText(post.caption); setError(null) }}>{L('Batal', 'Cancel')}</button>
            </div>
          </div>
        )}
        {!editing && (
          <div className="row">
            {post.can_edit && <button className="btn sm" disabled={!!busy} onClick={() => { setText(post.caption); setEditing(true) }}><Icon name="edit" size={15} />{L(' Ubah caption', ' Edit caption')}</button>}
            {post.can_delete && <button className="btn sm danger" disabled={!!busy} onClick={() => setAsking(true)}>{busy === 'delete' ? <Spinner /> : <><Icon name="trash" size={15} />{L(' Hapus', ' Delete')}</>}</button>}
            {post.permalink && <a className="btn sm" href={post.permalink} target="_blank" rel="noreferrer">{L('Buka di ', 'Open on ')}{label} <Icon name="external" size={13} /></a>}
          </div>
        )}
        {acc.type === 'instagram' && post.comments_enabled !== null && <Switch checked={post.comments_enabled} disabled={!!busy} onChange={toggleComments} label={L('Izinkan komentar di postingan ini', 'Allow comments on this post')} />}
        {error && <div className="callout pink small" role="alert">{error.text}{error.auth && <div style={{ marginTop: 8 }}><FbConnect className="btn sm" publish>{L('Izinkan posting', 'Allow posting')}</FbConnect></div>}</div>}
        {!post.can_delete ? <p className="hint">{acc.type === 'instagram' ? L('Instagram tidak mengizinkan caption diubah dari aplikasi lain, dan penghapusan belum tersedia untuk akun yang masuk lewat Instagram.', 'Instagram does not let other apps edit captions, and deleting is not available yet for accounts connected through Instagram.') : L(`${label} tidak mengizinkan aplikasi lain mengubah caption atau menghapus postingan.`, `${label} does not let other apps edit captions or delete posts.`)}{L(' Lakukan itu di aplikasi ', ' Do that in the app: ')}{label}.</p>
          : !post.can_edit && <p className="hint">{label}{L(' hanya mengizinkan caption diubah dari sini untuk postingan yang dibuat lewat Wanychat. Yang ini bisa diubah langsung di ', ' only lets captions be edited here for posts made through Wanychat. You can edit this one directly on ')}{label}.</p>}
      </section>
      <Comments acc={acc} post={post} onCount={(d) => post.comments !== null && onPatch({ comments: Math.max(0, post.comments + d) })} />
      {asking && <Confirm title={L('Hapus dari ', 'Delete from ') + label + '?'} confirmLabel={L('Hapus permanen', 'Delete permanently')} onConfirm={remove} onCancel={() => setAsking(false)}
        body={<>{L('Postingan ini beserta komentar dan reaksinya hilang dari ', 'This post, its comments, and its reactions disappear from ')}{accountLabel(acc)}{L(' dan tidak bisa dikembalikan.', ' and cannot be restored.')}{post.via && L(' Versi di akun lain tidak ikut terhapus.', ' Versions on other accounts are not deleted.')}</>} />}
    </div>
  )
}

const authorOf = (c: LiveComment, type: Platform) => c.name || (c.username && '@' + c.username) || L('Pengguna ', 'User of ') + CHANNEL[type].label

function Comments({ acc, post, onCount }: { acc: PostAccount; post: LivePost; onCount: (delta: number) => void }) {
  const toast = useToast()
  const [list, setList] = useState<LiveComment[] | null>(null)
  const [cursor, setCursor] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [reply, setReply] = useState<{ to: string; at: string; text: string } | null>(null) // to = komentar induk, at = komentar yang dibalas
  const [asking, setAsking] = useState<{ c: LiveComment; parent: string; what: 'hide' | 'delete' } | null>(null)
  const base = { type: acc.type, id: acc.id, post_id: post.id }
  const label = CHANNEL[acc.type].label

  const load = useCallback(async (next = '') => {
    setLoading(true)
    try {
      const r = await postApi<{ comments: LiveComment[]; cursor: string }>('comments.list', { type: acc.type, id: acc.id, post_id: post.id, cursor: next })
      setList((cur) => (next ? [...(cur || []), ...r.comments.filter((c) => !(cur || []).some((x) => x.id === c.id))] : r.comments))
      setCursor(r.cursor); setError('')
    } catch (e) {
      if (next) toast((e as Error).message, 'error')
      else { setError((e as Error).message); setList((cur) => cur || []) }
    } finally { setLoading(false) }
  }, [acc.type, acc.id, post.id, toast])
  useEffect(() => { load() }, [load])

  // Ubah satu komentar, di tingkat atas atau di dalam balasan induknya. fn mengembalikan null = hapus
  const update = (id: string, parent: string, fn: (c: LiveComment) => LiveComment | null) => setList((cur) => cur && cur.flatMap((c) => {
    if (!parent) { if (c.id !== id) return [c]; const n = fn(c); return n ? [n] : [] }
    if (c.id !== parent) return [c]
    const replies = c.replies.flatMap((x) => { if (x.id !== id) return [x]; const n = fn(x); return n ? [n] : [] })
    return [{ ...c, replies, reply_count: Math.max(0, c.reply_count + replies.length - c.replies.length) }]
  }))
  const act = async (id: string, fn: () => Promise<void>) => {
    setBusy(id)
    try { await fn() } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
  }
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!reply || !reply.text.trim()) return
    const { to, text } = reply
    act(to, async () => {
      const r = await postApi<{ id: string }>('comments.reply', { ...base, comment_id: to, text })
      const mine: LiveComment = { id: r.id || 'baru-' + Date.now(), text: text.trim(), name: acc.type === 'facebook' ? acc.username : acc.name || acc.username, username: acc.type === 'facebook' ? '' : acc.username, avatar: acc.avatar, image: '',
        created_at: new Date().toISOString(), likes: 0, hidden: false, own: true, can_hide: false, can_delete: !!r.id, reply_count: 0, replies: [] }
      update(to, '', (c) => ({ ...c, replies: [...c.replies, mine], reply_count: c.reply_count + 1 }))
      setReply(null); onCount(1); toast(L('Balasan terkirim', 'Reply sent'))
    })
  }
  const setHidden = (c: LiveComment, parent: string, hide: boolean) => act(c.id, async () => {
    await postApi('comments.hide', { ...base, comment_id: c.id, hide })
    update(c.id, parent, (x) => ({ ...x, hidden: hide })); toast(hide ? L('Komentar disembunyikan', 'Comment hidden') : L('Komentar ditampilkan lagi', 'Comment visible again'))
  })
  const remove = (c: LiveComment, parent: string) => act(c.id, async () => {
    await postApi('comments.delete', { ...base, comment_id: c.id })
    update(c.id, parent, () => null); onCount(-1 - (parent ? 0 : c.reply_count)); toast(L('Komentar dihapus', 'Comment deleted'))
  })
  const allReplies = (c: LiveComment) => act('r' + c.id, async () => {
    let next = '', all: LiveComment[] = []
    // Paling banyak 5 halaman sekali tekan
    for (let i = 0; i < 5; i++) {
      const r = await postApi<{ replies: LiveComment[]; cursor: string }>('comments.replies', { ...base, comment_id: c.id, cursor: next })
      all = [...all, ...r.replies.filter((x) => !all.some((y) => y.id === x.id))]; next = r.cursor
      if (!next) break
    }
    update(c.id, '', (x) => ({ ...x, replies: all.length ? all : x.replies, more_replies: false }))
  })

  const item = (c: LiveComment, parent: string) => {
    const who = authorOf(c, acc.type)
    const root = parent || c.id
    return (
      <article key={c.id} className={'pc' + (c.hidden ? ' is-hidden' : '')}>
        <Avatar src={c.avatar || (c.own ? acc.avatar : '')} name={who} size={parent ? 26 : 34} />
        <div className="pc-body">
          <div className="small"><b>{who}</b>{c.own && <span className="badge purple">{L('kamu', 'you')}</span>}{c.hidden && <span className="badge orange">{L('disembunyikan', 'hidden')}</span>}
            <span className="muted" title={fullDate(c.created_at)}>{timeAgo(c.created_at)}</span></div>
          {c.text && <p>{c.text}</p>}
          {c.image && <a href={c.image} target="_blank" rel="noreferrer"><img className="pc-img" src={c.image} alt={L('Gambar di komentar', 'Image in the comment')} loading="lazy" referrerPolicy="no-referrer" /></a>}
          <div className="pc-acts">
            {c.likes > 0 && <span className="muted"><Icon name="heart" size={12} /> {compact(c.likes)}</span>}
            {!c.hidden && <button disabled={!!busy} onClick={() => setReply(reply?.at === c.id ? null : { to: root, at: c.id, text: parent && !c.own && c.username ? '@' + c.username + ' ' : '' })}>{L('Balas', 'Reply')}</button>}
            {c.can_hide && <button disabled={!!busy} onClick={() => (c.hidden ? setHidden(c, parent, false) : setAsking({ c, parent, what: 'hide' }))}>{c.hidden ? L('Tampilkan', 'Unhide') : L('Sembunyikan', 'Hide')}</button>}
            {c.can_delete && <button className="bad" disabled={!!busy} onClick={() => setAsking({ c, parent, what: 'delete' })}>{L('Hapus', 'Delete')}</button>}
            {busy === c.id && <Spinner />}
          </div>
          {reply?.at === c.id && (
            <form className="pc-form" onSubmit={send}>
              <textarea className="input" rows={2} autoFocus maxLength={REPLY_MAX[acc.type]} aria-label={L('Balas ', 'Reply ') + who} placeholder={L('Balas ', 'Reply ') + who + '…'} value={reply.text} onChange={(e) => setReply({ ...reply, text: e.target.value })} />
              <div className="row">
                <button className="btn sm primary" disabled={!reply.text.trim() || !!busy}>{busy === root ? <Spinner /> : L('Kirim', 'Send')}</button>
                <button type="button" className="btn sm" onClick={() => setReply(null)}>{L('Batal', 'Cancel')}</button>
                {acc.type === 'tiktok' && <span className="small muted">{reply.text.length}/150</span>}
              </div>
            </form>
          )}
          {!parent && c.replies.length > 0 && <div className="pc-replies">{c.replies.map((x) => item(x, c.id))}</div>}
          {!parent && c.more_replies && !c.hidden && <button className="linklike small" disabled={!!busy} onClick={() => allReplies(c)}>{busy === 'r' + c.id ? <Spinner /> : c.replies.length ? L('Lihat semua balasan', 'See all replies') : L(`Lihat ${c.reply_count} balasan`, `See ${c.reply_count} replies`)}</button>}
        </div>
      </article>
    )
  }

  return (
    <section className="card stack">
      <div className="row between">
        <h2 className="card-title" style={{ margin: 0 }}>{L('Komentar', 'The comment by')}</h2>
        <button className="btn sm" disabled={loading} onClick={() => load()}>{loading ? <Spinner /> : <><Icon name="refresh" size={15} />{L(' Muat ulang', ' Refresh')}</>}</button>
      </div>
      {error && <div className="callout pink small" role="alert">{error}</div>}
      {!list ? <Loader label={L('Mengambil komentar…', 'Loading comments…')} /> : !list.length ? (!error && (
        <p className="muted" style={{ margin: 0 }}>{post.comments ? L(`${label} mencatat ${post.comments} komentar, tetapi tidak mengirimkannya ke Wanychat. Buka postingannya di ${label} untuk melihatnya.`, `${label} counts ${post.comments} comments but does not send them to Wanychat. Open the post on ${label} to see them.`) : L('Belum ada komentar di postingan ini.', 'No comments on this post yet.')}</p>
      )) : <div className="pc-list">{list.map((c) => item(c, ''))}</div>}
      {cursor && <button className="btn sm" style={{ alignSelf: 'center' }} disabled={loading} onClick={() => load(cursor)}>{loading ? <Spinner /> : L('Muat lebih banyak', 'Load more')}</button>}
      {asking && (asking.what === 'hide'
        ? <Confirm title={L('Sembunyikan komentar?', 'Hide this comment?')} tone="primary" confirmLabel={L('Sembunyikan', 'Hide')} onCancel={() => setAsking(null)} onConfirm={() => { const a = asking; setAsking(null); setHidden(a.c, a.parent, true) }}
            body={L(`Orang lain tidak bisa melihat komentar ini di ${label}. Bisa ditampilkan lagi kapan saja.`, `Other people cannot see this comment on ${label}. You can unhide it any time.`)} />
        : <Confirm title={L('Hapus komentar?', 'Delete this comment?')} confirmLabel={L('Hapus permanen', 'Delete permanently')} onCancel={() => setAsking(null)} onConfirm={() => { const a = asking; setAsking(null); remove(a.c, a.parent) }}
            body={<>{L('Komentar ', 'The comment by ')}{authorOf(asking.c, acc.type)}{L(' hilang dari ', ' disappears from ')}{label}{L(' dan tidak bisa dikembalikan.', ' and cannot be restored.')}{!asking.parent && asking.c.reply_count > 0 && L(' Balasannya ikut terhapus.', ' Its replies are deleted too.')}</>} />)}
    </section>
  )
}
