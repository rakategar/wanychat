import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ApiError, inboxApi, type InboxAccount, type InboxConv, type InboxMedia, type InboxMsg, type InboxOrder, type InboxSync, type InboxThread, type OrderStatus } from '../api'
import { Avatar, Empty, Loader, Segmented, Spinner, Switch, useToast } from '../components/ui'
import { ChannelLogo } from '../components/Connect'
import { Icon } from '../components/Icon'
import { fmt } from '../plans'
import './inbox.css'

// Inbox: semua DM dari akun yang terhubung dalam satu daftar. Browser menanyakan perubahan tiap beberapa detik (inbox.sync dengan
// kursor waktu), jadi yang diunduh hanya percakapan yang berubah dan pesan baru di percakapan yang sedang dibuka.
const WINDOW_MS = 24 * 3600000 // aturan Meta: balasan hanya boleh dikirim dalam 24 jam sejak pesan terakhir pelanggan
const TEXT_MAX = 1000 // byte UTF-8 per pesan (batas Instagram)
const POLL = 5000, POLL_IDLE = 20000, IDLE_AFTER = 5 * 60000
const APP: Record<InboxAccount['channel'], string> = { instagram: 'Instagram', facebook: 'Messenger' }

type Filter = 'all' | 'unread' | 'done'
type Msg = InboxMsg & { local?: boolean; retry?: 'same' | 'new' }

const ms = (iso: string) => (iso ? new Date(iso).getTime() : 0)
const clock = (iso: string) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
const dayKey = (iso: string) => new Date(iso).toDateString()
const dayLabel = (iso: string) => {
  const k = dayKey(iso)
  if (k === new Date().toDateString()) return 'Hari ini'
  if (k === new Date(Date.now() - 86400000).toDateString()) return 'Kemarin'
  return new Date(iso).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })
}
const shortWhen = (iso: string) => {
  if (!iso) return ''
  const k = dayKey(iso)
  if (k === new Date().toDateString()) return clock(iso)
  if (k === new Date(Date.now() - 86400000).toDateString()) return 'Kemarin'
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}
const untilText = (iso: string) => (dayKey(iso) === new Date().toDateString() ? 'pukul ' + clock(iso) : dayLabelSoon(iso) + ' pukul ' + clock(iso))
const dayLabelSoon = (iso: string) => (dayKey(iso) === new Date(Date.now() + 86400000).toDateString() ? 'besok' : new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }))
const who = (c: InboxConv) => c.name || (c.username ? '@' + c.username : 'Pelanggan ' + APP[c.channel])
const TYPE_LABEL: Record<string, string> = {
  image: 'Foto', audio: 'Pesan suara', video: 'Video', file: 'File', share: 'Postingan dibagikan', story_mention: 'Menyebut kamu di story', story_reply: 'Membalas story kamu',
  template: 'Pesan bertombol', button: 'Tombol ditekan', unsupported: 'Pesan yang tidak bisa ditampilkan di sini', unsent: 'Pesan ditarik',
}
const SOURCE: Record<InboxMsg['source'], string> = { customer: '', bot: 'Bot', ai: 'AI', admin: 'Kamu', app: 'Kamu, dari aplikasi' }
const preview = (c: InboxConv) => (c.last_dir === 'out' ? (c.last_source === 'bot' ? 'Bot: ' : c.last_source === 'ai' ? 'AI: ' : 'Kamu: ') : '') + (c.last_text || TYPE_LABEL[c.last_type] || '')
const newRef = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12))
const byteLen = (s: string) => new TextEncoder().encode(s).length
const convHash = (id: string) => '/inbox' + (id ? '?c=' + encodeURIComponent(id) : '')

// Gabungkan pesan dari server ke daftar yang tampil: kiriman dari browser ini dicocokkan lewat ref, sisanya lewat id
function mergeMsgs(cur: Msg[], add: InboxMsg[]): Msg[] {
  if (!add.length) return cur
  const refs = new Set(add.map((m) => m.ref).filter(Boolean)), ids = new Set(add.map((m) => m.id))
  return [...cur.filter((m) => !ids.has(m.id) && !(m.ref && refs.has(m.ref))), ...add].sort((a, b) => ms(a.at) - ms(b.at) || a.id - b.id)
}

export default function InboxPage({ conv: openId, onUnread }: { conv: string; onUnread: (n: number) => void }) {
  const toast = useToast()
  const [convs, setConvs] = useState<Record<string, InboxConv> | null>(null)
  const [accounts, setAccounts] = useState<InboxAccount[]>([])
  const [loadErr, setLoadErr] = useState('')
  const [offline, setOffline] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [acc, setAcc] = useState('')
  const [q, setQ] = useState('')
  const [now, setNow] = useState(Date.now)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [thread, setThread] = useState<{ id: string; more: boolean; orders: InboxOrder[] } | null>(null)
  const [threadErr, setThreadErr] = useState('')
  const cursor = useRef('')
  const openRef = useRef(openId)
  openRef.current = openId
  const drafts = useRef<Record<string, string>>({})
  const fromList = useRef(false) // percakapan dibuka dari daftar: tombol kembali memakai riwayat browser

  const patchConv = useCallback((c: InboxConv) => setConvs((m) => ({ ...(m || {}), [c.id]: c })), [])
  const edit = useCallback((id: string, p: Partial<InboxConv>) => setConvs((m) => (m && m[id] ? { ...m, [id]: { ...m[id], ...p } } : m)), [])

  const sync = useCallback(async () => {
    const conv = openRef.current
    const r = await inboxApi<InboxSync>('inbox.sync', { after: cursor.current, conv: conv || undefined, seen: !!conv && !document.hidden })
    cursor.current = r.cursor
    if (r.accounts) setAccounts(r.accounts)
    setConvs((m) => (r.full || !m ? Object.fromEntries(r.conversations.map((c) => [c.id, c])) : { ...m, ...Object.fromEntries(r.conversations.map((c) => [c.id, c])) }))
    if (conv && conv === openRef.current && r.messages.length) setMsgs((cur) => mergeMsgs(cur, r.messages))
    setOffline(false)
    setLoadErr('')
  }, [])

  // Satu putaran polling: tidak pernah dua permintaan bersamaan, berhenti saat tab disembunyikan, melambat saat ditinggal
  useEffect(() => {
    let timer = 0, dead = false, running = false, last = Date.now(), fails = 0
    const loop = async () => {
      window.clearTimeout(timer)
      if (dead || running || document.hidden) return
      running = true
      try { await sync(); fails = 0 } catch (e) {
        fails++
        if (e instanceof ApiError && e.status === 401) { dead = true; toast(e.message, 'error'); window.location.hash = '/login'; return }
        // Percakapan di alamat sudah tidak ada (akun dilepas): kembali ke daftar
        if (e instanceof ApiError && e.status === 404 && openRef.current) window.location.replace('#' + convHash(''))
        else if (!cursor.current) setLoadErr((e as Error).message)
        else if (fails > 1) setOffline(true)
      } finally { running = false }
      setNow(Date.now())
      if (!dead) timer = window.setTimeout(loop, fails ? Math.min(60000, POLL * 2 ** fails) : Date.now() - last > IDLE_AFTER ? POLL_IDLE : POLL)
    }
    const active = () => { const idle = Date.now() - last > IDLE_AFTER; last = Date.now(); if (idle) loop() }
    const vis = () => { if (!document.hidden) { last = Date.now(); loop() } }
    loop()
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('pointerdown', active)
    window.addEventListener('keydown', active)
    return () => {
      dead = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', vis)
      window.removeEventListener('pointerdown', active)
      window.removeEventListener('keydown', active)
    }
  }, [sync, toast])

  const loadThread = useCallback(async (id: string) => {
    setThread(null); setMsgs([]); setThreadErr('')
    try {
      const r = await inboxApi<InboxThread>('inbox.thread', { conv: id })
      if (openRef.current !== id) return
      setMsgs((cur) => mergeMsgs(cur, r.messages))
      setThread({ id, more: r.more, orders: r.orders })
      patchConv(r.conversation)
    } catch (e) { if (openRef.current === id) setThreadErr((e as Error).message) }
  }, [patchConv])
  useEffect(() => { if (openId) loadThread(openId) }, [openId, loadThread])

  const older = async () => {
    if (!thread || !msgs.length) return
    try {
      const r = await inboxApi<InboxThread>('inbox.thread', { conv: thread.id, before: msgs[0].at })
      if (openRef.current !== thread.id) return
      setMsgs((cur) => mergeMsgs(cur, r.messages))
      setThread({ ...thread, more: r.more })
    } catch (e) { toast((e as Error).message, 'error') }
  }

  const open = (id: string) => { fromList.current = true; window.location.hash = convHash(id) }
  const close = () => { if (fromList.current) { fromList.current = false; window.history.back() } else window.location.replace('#' + convHash('')) }

  const send = async (id: string, text: string, ref = newRef()) => {
    const draft: Msg = { id: -Date.now(), mid: '', dir: 'out', source: 'admin', type: 'text', text, status: 'sending', error: '', ref, rule: '', at: new Date().toISOString(), media: [], local: true }
    const put = (m: Msg) => { if (openRef.current === id) setMsgs((cur) => mergeMsgs(cur, [m])) }
    put(draft)
    try {
      const r = await inboxApi<{ message: InboxMsg; paused_until: string }>('inbox.send', { conv: id, text, ref })
      put({ ...r.message, retry: r.message.status === 'error' ? 'new' : undefined } as Msg)
      if (r.message.status === 'ok') edit(id, { last_text: text, last_type: 'text', last_dir: 'out', last_source: 'admin', last_at: r.message.at, ...(r.paused_until ? { paused_until: r.paused_until } : {}) })
    } catch (e) {
      const err = e as ApiError
      // Koneksi putus / server sibuk: kirim ulang dengan ref yang sama, server tidak akan mengirim dua kali
      put({ ...draft, status: 'error', error: err.message, retry: !err.status || err.status >= 500 ? 'same' : 'new' })
    }
  }
  const resend = (id: string, m: Msg) => { setMsgs((cur) => cur.filter((x) => x.id !== m.id)); send(id, m.text, m.retry === 'same' ? m.ref : undefined) }

  const mark = async (c: InboxConv, p: { done?: boolean; unread?: boolean }) => {
    edit(c.id, p.unread ? { unread: true, done: false } : { done: !!p.done, unread: false })
    if (p.unread || p.done) close()
    try { await inboxApi('inbox.mark', { conv: c.id, ...p }) } catch (e) { patchConv(c); toast((e as Error).message, 'error') }
  }
  const setBot = async (c: InboxConv, on: boolean) => {
    const until = on ? '' : new Date(Date.now() + WINDOW_MS).toISOString()
    edit(c.id, { paused_until: until })
    try { const r = await inboxApi<{ paused_until: string }>('inbox.pause', { conv: c.id, minutes: on ? 0 : 1440 }); edit(c.id, { paused_until: r.paused_until }) }
    catch (e) { patchConv(c); toast((e as Error).message, 'error') }
  }

  const list = useMemo(() => Object.values(convs || {}).sort((a, b) => ms(b.last_at) - ms(a.last_at)), [convs])
  const totalUnread = list.filter((c) => c.unread).length
  useEffect(() => { if (convs) onUnread(totalUnread) }, [convs, totalUnread, onUnread])
  const inAcc = list.filter((c) => !acc || c.account_id === acc)
  const nUnread = inAcc.filter((c) => c.unread).length
  const needle = q.trim().toLowerCase().replace(/^@/, '')
  const shown = inAcc.filter((c) => (filter === 'done' ? c.done : filter === 'unread' ? c.unread : !c.done || !!needle)
    && (!needle || (c.name + ' ' + c.username + ' ' + c.last_text).toLowerCase().includes(needle)))
  const cur = openId && convs ? convs[openId] : undefined
  const accOf = (c: InboxConv) => accounts.find((a) => a.channel === c.channel && a.id === c.account_id)

  if (!convs) {
    return loadErr
      ? <div className="ib-solo"><Empty icon="alert" title="Inbox belum bisa dibuka" action={<button className="btn" onClick={() => window.location.reload()}>Coba lagi</button>}>{loadErr}</Empty></div>
      : <Loader />
  }
  if (!list.length) {
    return (
      <div className="ib-solo">
        {accounts.length
          ? <Empty icon="inbox" title="Belum ada percakapan">DM baru ke {accounts.map((a) => a.name).join(', ')} akan muncul di sini dan bisa langsung kamu balas. DM sebelum fitur ini dibuka tidak ikut ditarik.</Empty>
          : <Empty icon="inbox" title="Hubungkan akun dulu" action={<a className="btn primary" href="#/settings">Hubungkan akun</a>}>Inbox mengumpulkan DM dari Instagram dan Page Facebook yang terhubung ke Wanychat.</Empty>}
      </div>
    )
  }

  return (
    <div className={'ib' + (openId ? ' has-open' : '')}>
      <section className="ib-list" aria-label="Daftar percakapan">
        <div className="ib-list-head">
          <h1>Inbox</h1>
          {accounts.length > 1 && (
            <select className="input ib-acc" value={acc} onChange={(e) => setAcc(e.target.value)} aria-label="Akun">
              <option value="">Semua akun</option>
              {accounts.map((a) => <option key={a.channel + a.id} value={a.id}>{APP[a.channel]} {a.name}</option>)}
            </select>
          )}
          <label className="ib-search"><Icon name="search" size={16} /><input type="search" placeholder="Cari nama atau pesan" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari percakapan" /></label>
          <Segmented<Filter> value={filter} onChange={setFilter} options={[
            { value: 'all', label: 'Semua' }, { value: 'unread', label: 'Belum dibaca' + (nUnread ? ` (${nUnread})` : '') }, { value: 'done', label: 'Selesai' }]} />
          {offline && <div className="ib-offline small" role="status">Koneksi terputus. Mencoba menyambung lagi.</div>}
        </div>
        <ul className="ib-rows">
          {shown.map((c) => {
            const left = ms(c.last_in_at) + WINDOW_MS - now
            return (
              <li key={c.id}>
                <button className={'ib-row' + (c.id === openId ? ' on' : '') + (c.unread ? ' unread' : '')} onClick={() => (c.id === openId ? undefined : open(c.id))} aria-current={c.id === openId ? 'true' : undefined}>
                  <span className="ib-face"><Avatar src={c.avatar} name={c.name || c.username} size={44} /><ChannelLogo type={c.channel} size={16} /></span>
                  <span className="ib-row-text">
                    <span className="ib-row-top"><b className="ellipsis">{who(c)}</b><time>{shortWhen(c.last_at)}</time></span>
                    <span className="ib-row-sub"><span className="ellipsis">{preview(c)}</span>{c.unread && <span className="ib-dot" aria-label="belum dibaca" />}</span>
                    {!c.done && c.last_dir === 'in' && left > 0 && left < 3 * 3600000 && <span className="ib-late">Batas balas {untilText(new Date(ms(c.last_in_at) + WINDOW_MS).toISOString())}</span>}
                  </span>
                </button>
              </li>
            )
          })}
          {!shown.length && <li className="ib-none muted small">{needle ? 'Tidak ada percakapan yang cocok.' : filter === 'unread' ? 'Semua pesan sudah dibaca.' : filter === 'done' ? 'Percakapan yang kamu tandai selesai masuk ke sini.' : 'Tidak ada percakapan aktif.'}</li>}
        </ul>
      </section>

      {!openId ? (
        <section className="ib-blank"><Icon name="chat" size={36} stroke={1.5} /><p>Pilih percakapan untuk membaca dan membalas.</p></section>
      ) : cur ? (
        <Chat key={openId} conv={cur} account={accOf(cur)} msgs={msgs} ready={thread?.id === openId} more={!!thread?.more} orders={thread?.id === openId ? thread.orders : []} error={threadErr} now={now}
          draft={drafts.current[openId] || ''} onDraft={(t) => { drafts.current[openId] = t }} onReload={() => loadThread(openId)}
          onBack={close} onOlder={older} onSend={(t) => send(openId, t)} onResend={(m) => resend(openId, m)} onMark={(p) => mark(cur, p)} onBot={(on) => setBot(cur, on)} />
      ) : (
        <section className="ib-chat"><div className="ib-wait">{threadErr ? <Empty icon="alert" title="Percakapan tidak bisa dibuka" action={<button className="btn" onClick={close}>Kembali ke Inbox</button>}>{threadErr}</Empty> : <Spinner />}</div></section>
      )}
    </div>
  )
}

interface ChatProps {
  conv: InboxConv; account?: InboxAccount; msgs: Msg[]; ready: boolean; more: boolean; orders: InboxOrder[]; error: string; now: number; draft: string
  onDraft: (t: string) => void; onReload: () => void; onBack: () => void; onOlder: () => Promise<void>; onSend: (t: string) => void; onResend: (m: Msg) => void
  onMark: (p: { done?: boolean; unread?: boolean }) => void; onBot: (on: boolean) => void
}
function Chat({ conv, account, msgs, ready, more, orders, error, now, draft, onDraft, onReload, onBack, onOlder, onSend, onResend, onMark, onBot }: ChatProps) {
  const [info, setInfo] = useState(false)
  const [busyOld, setBusyOld] = useState(false)
  const [below, setBelow] = useState(false) // ada pesan baru di bawah layar
  const box = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLElement>(null)
  const stick = useRef(true)
  const keep = useRef(0) // tinggi isi sebelum pesan lama dimuat, supaya posisi baca tidak melompat
  const lastId = msgs.length ? msgs[msgs.length - 1].ref || msgs[msgs.length - 1].id : 0

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    if (keep.current) { el.scrollTop += el.scrollHeight - keep.current; keep.current = 0 }
    else if (stick.current) el.scrollTop = el.scrollHeight
  }, [msgs, ready])
  const seenLast = useRef(lastId)
  useEffect(() => { if (seenLast.current !== lastId) { seenLast.current = lastId; if (!stick.current) setBelow(true) } }, [lastId])
  const toEnd = () => { stick.current = true; setBelow(false); const el = box.current; if (el) el.scrollTop = el.scrollHeight }
  const onScroll = () => {
    const el = box.current!
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    if (stick.current) setBelow(false)
  }
  const loadOld = async () => { setBusyOld(true); keep.current = box.current?.scrollHeight || 0; stick.current = false; await onOlder(); setBusyOld(false) }

  // HP: layar chat mengikuti tinggi area yang terlihat, jadi kolom balas tetap di atas keyboard
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const fit = () => {
      root.current?.style.setProperty('--vvh', vv.height + 'px')
      root.current?.style.setProperty('--vvt', vv.offsetTop + 'px')
      if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit) }
  }, [])

  const until = ms(conv.last_in_at) + WINDOW_MS
  const open = until > now
  const paused = ms(conv.paused_until) > now
  const appLink = conv.username && conv.channel === 'instagram' ? 'https://ig.me/m/' + encodeURIComponent(conv.username) : conv.channel === 'facebook' ? 'https://business.facebook.com/latest/inbox/messenger' : ''

  return (
    <>
      <section className="ib-chat" ref={root} aria-label={'Percakapan dengan ' + who(conv)}>
        <header className="ib-chat-head">
          <button className="ib-icon ib-back" onClick={onBack} aria-label="Kembali ke daftar"><Icon name="back" size={20} /></button>
          <button className="ib-who" onClick={() => setInfo((v) => !v)} aria-expanded={info} title="Info pelanggan">
            <Avatar src={conv.avatar} name={conv.name || conv.username} size={36} />
            <span><b className="ellipsis">{who(conv)}</b><span className="small muted ellipsis">{APP[conv.channel]}{account ? ' ke ' + account.name : ''}</span></span>
          </button>
          <span className="ib-actions">
            <button className="btn sm" onClick={() => onMark({ done: !conv.done })} title={conv.done ? 'Buka lagi' : 'Tandai selesai'}><Icon name={conv.done ? 'refresh' : 'check'} size={15} /> <span>{conv.done ? 'Buka lagi' : 'Selesai'}</span></button>
            <button className="ib-icon" onClick={() => onMark({ unread: true })} aria-label="Tandai belum dibaca" title="Tandai belum dibaca"><Icon name="mail" size={18} /></button>
          </span>
        </header>
        <div className={'ib-bot small' + (paused ? ' off' : '')}>
          <span>{paused ? <>Bot diam sampai {untilText(conv.paused_until)}, supaya tidak menyela kamu.</> : 'Automasi dan AI boleh membalas di sini.'}</span>
          <Switch checked={!paused} onChange={onBot} label={<span className="ib-bot-label">Bot</span>} />
        </div>

        <div className="ib-msgs" ref={box} onScroll={onScroll} role="log" aria-live="polite">
          {error && !ready ? <div className="ib-wait"><Empty icon="alert" title="Pesan belum bisa dimuat" action={<button className="btn" onClick={onReload}>Coba lagi</button>}>{error}</Empty></div>
            : !ready && !msgs.length ? <div className="ib-wait"><Spinner /></div> : <>
              {more && <button className="btn sm ib-old" onClick={loadOld} disabled={busyOld}>{busyOld ? <Spinner /> : 'Muat pesan sebelumnya'}</button>}
              {msgs.map((m, i) => {
                const prev = msgs[i - 1], next = msgs[i + 1]
                const newDay = !prev || dayKey(prev.at) !== dayKey(m.at)
                const ends = !next || next.source !== m.source || next.rule !== m.rule || dayKey(next.at) !== dayKey(m.at) || ms(next.at) - ms(m.at) > 5 * 60000 || m.status === 'error'
                return (
                  <Fragment key={m.ref || m.id}>
                    {newDay && <div className="ib-day"><span>{dayLabel(m.at)}</span></div>}
                    <Bubble m={m} last={ends} app={APP[conv.channel]} onResend={open ? onResend : undefined} />
                  </Fragment>
                )
              })}
            </>}
        </div>
        {below && <button className="btn sm ib-below" onClick={toEnd}><Icon name="down" size={15} /> Pesan baru</button>}

        {/* Galat izin belum tentu berarti token mati (mis. perpanjangan harian gagal sekali), jadi kolom balas tetap dibuka */}
        {account?.error && <div className="ib-warn small">Izin {account.name} bermasalah. Kalau balasan gagal terkirim, <a href="#/settings">hubungkan ulang akunnya</a>.</div>}
        {account && !account.active ? (
          <div className="ib-closed"><b>{account.name} tidak aktif di paketmu</b><span>Naikkan paket atau lepas akun lain supaya bisa membalas dari sini.</span><a className="btn sm" href="#/billing">Lihat paket</a></div>
        ) : open ? (
          <Composer draft={draft} until={until} now={now} onDraft={onDraft} onSend={(t) => { stick.current = true; onSend(t) }} />
        ) : (
          <div className="ib-closed"><b>Batas balas 24 jam sudah lewat</b>
            <span>{APP[conv.channel]} hanya mengizinkan balasan dari Wanychat dalam 24 jam sejak pesan terakhir pelanggan. Kolom balas terbuka lagi begitu pelanggan mengirim pesan.</span>
            {appLink && <a className="btn sm" href={appLink} target="_blank" rel="noreferrer">Balas di {APP[conv.channel]} <Icon name="external" size={14} /></a>}
          </div>
        )}
      </section>

      <aside className={'ib-info' + (info ? ' open' : '')} aria-label="Info pelanggan">
        <button className="ib-icon ib-info-x" onClick={() => setInfo(false)} aria-label="Tutup info"><Icon name="x" size={18} /></button>
        <div className="ib-info-top">
          <Avatar src={conv.avatar} name={conv.name || conv.username} size={64} />
          <h2>{who(conv)}</h2>
          {conv.username && (conv.channel === 'instagram'
            ? <a className="small" href={'https://www.instagram.com/' + encodeURIComponent(conv.username) + '/'} target="_blank" rel="noreferrer">@{conv.username}</a>
            : <span className="small muted">{conv.username}</span>)}
        </div>
        <dl className="ib-facts small">
          <dt>Masuk ke</dt><dd>{APP[conv.channel]} {account?.name}</dd>
          <dt>Pesan terakhir</dt><dd>{dayLabel(conv.last_in_at)}, {clock(conv.last_in_at)}</dd>
          <dt>Bisa dibalas</dt><dd>{open ? 'sampai ' + untilText(new Date(until).toISOString()) : 'sudah lewat 24 jam'}</dd>
        </dl>
        <h3>Pesanan</h3>
        {orders.length ? orders.map((o) => (
          <a key={o.order_id} className="ib-order small" href="#/orders">
            <span className="row between"><b>#{o.order_id}</b><span className={'badge ' + ORDER[o.status].color}>{ORDER[o.status].label}</span></span>
            <span className="muted">{o.items.map((x) => x.name + ' × ' + x.qty).join(', ')}</span>
            <span>Rp{fmt(o.total)}</span>
          </a>
        )) : <p className="small muted">Belum ada pesanan dari pelanggan ini.</p>}
      </aside>
      {info && <button className="ib-scrim" onClick={() => setInfo(false)} aria-label="Tutup info" tabIndex={-1} />}
    </>
  )
}
const ORDER: Record<OrderStatus, { label: string; color: string }> = {
  menunggu_verifikasi: { label: 'Perlu dicek', color: 'blue' }, menunggu_bayar: { label: 'Belum bayar', color: 'yellow' }, lunas: { label: 'Lunas', color: 'green' },
  batal: { label: 'Dibatalkan', color: '' }, kedaluwarsa: { label: 'Kedaluwarsa', color: '' },
}

// Warna gelembung membedakan siapa yang menulis: ungu penuh = manusia (dari sini / aplikasi), ungu muda = bot dan AI
function Bubble({ m, last, app, onResend }: { m: Msg; last: boolean; app: string; onResend?: (m: Msg) => void }) {
  const out = m.dir === 'out'
  const auto = m.source === 'bot' || m.source === 'ai'
  const stuck = m.status === 'sending' && !m.local && Date.now() - ms(m.at) > 120000
  const note = m.type === 'text' ? '' : m.type === 'button' ? '' : m.media.length && ['image', 'audio', 'video', 'file'].includes(m.type) ? '' : m.type === 'share' && m.media.length ? '' : TYPE_LABEL[m.type] || ''
  const label = [m.source === 'app' ? SOURCE.app + ' ' + app : SOURCE[m.source], auto && m.rule && !/\bAI\b/.test(m.rule) ? m.rule : ''].filter(Boolean).join(' · ')
  return (
    <div className={'ib-msg' + (out ? ' out' : '') + (auto ? ' auto' : '') + (last ? ' last' : '') + (m.status === 'error' ? ' failed' : '')}>
      {m.media.length > 0 && <div className="ib-media">{m.media.map((x, i) => <Media key={i} m={x} />)}</div>}
      {(m.text || note) && (
        <div className={'ib-bubble' + (m.type === 'unsent' || (!m.text && note) ? ' note' : '')}>
          {note && <span className="ib-note">{note}</span>}
          {m.type === 'button' && <Icon name="tap" size={14} />}
          {m.type !== 'unsent' && m.text}
        </div>
      )}
      {m.status === 'error' ? (
        <div className="ib-meta err"><Icon name="alert" size={13} /><span>Tidak terkirim. {m.error}</span>{m.source === 'admin' && onResend && <button className="btn link" onClick={() => onResend(m)}>Kirim ulang</button>}</div>
      ) : stuck ? <div className="ib-meta err">Status kiriman belum pasti. Cek di aplikasi {app}.</div>
        : m.status === 'sending' ? <div className="ib-meta">Mengirim</div>
        : last && <div className="ib-meta">{label && label + ' · '}{clock(m.at)}</div>}
    </div>
  )
}

function Media({ m }: { m: InboxMedia }) {
  const [bad, setBad] = useState(false)
  if (bad) return <div className="ib-file muted"><Icon name="image" size={16} /> Lampiran sudah tidak tersedia</div>
  if (m.t === 'image') return <a href={m.url} target="_blank" rel="noreferrer" className="ib-img"><img src={m.url} alt="Foto dari chat" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /></a>
  if (m.t === 'video') return <video src={m.url} controls preload="metadata" playsInline onError={() => setBad(true)} />
  if (m.t === 'audio') return <audio src={m.url} controls preload="metadata" onError={() => setBad(true)} />
  return <a className="ib-file" href={m.url} target="_blank" rel="noreferrer"><Icon name={m.t === 'file' ? 'download' : 'external'} size={16} /> <span className="ellipsis">{m.name || (m.t === 'story' ? 'Lihat story' : m.t === 'file' ? 'Unduh file' : 'Lihat postingan')}</span></a>
}

function Composer({ draft, until, now, onDraft, onSend }: { draft: string; until: number; now: number; onDraft: (t: string) => void; onSend: (t: string) => void }) {
  const [text, setText] = useState(draft)
  const ta = useRef<HTMLTextAreaElement>(null)
  const touch = useMemo(() => window.matchMedia('(pointer: coarse)').matches, [])
  const size = byteLen(text.trim()), over = size > TEXT_MAX
  const left = until - now
  useEffect(() => { if (!touch) ta.current?.focus() }, [touch])
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(140, el.scrollHeight + 2) + 'px' } }, [text])
  const set = (t: string) => { setText(t); onDraft(t) }
  const go = () => { const t = text.trim(); if (!t || over) return; set(''); onSend(t); ta.current?.focus() }
  return (
    <form className="ib-compose" onSubmit={(e) => { e.preventDefault(); go() }}>
      <div className="ib-compose-row">
        <textarea ref={ta} className="input" rows={1} value={text} placeholder="Tulis balasan" aria-label="Tulis balasan" onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !touch && !e.nativeEvent.isComposing) { e.preventDefault(); go() } }} />
        <button className="btn primary ib-send" disabled={!text.trim() || over} aria-label="Kirim"><Icon name="send" size={18} /></button>
      </div>
      <div className="ib-compose-foot small">
        <span className={left < 3 * 3600000 ? 'ib-late' : 'muted'}>Bisa dibalas sampai {untilText(new Date(until).toISOString())}</span>
        {size > TEXT_MAX * 0.8 && <span className={over ? 'err' : 'muted'}>{over ? 'Terlalu panjang, pecah jadi beberapa pesan' : `${fmt(size)}/${fmt(TEXT_MAX)}`}</span>}
      </div>
    </form>
  )
}
