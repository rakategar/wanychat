import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { InboxAccount, InboxConv, InboxJob, InboxKit, InboxMedia, InboxOrder, OrderStatus } from '../api'
import { Avatar, Empty, Spinner, Switch } from '../components/ui'
import { Icon } from '../components/Icon'
import { byLang, L, S } from '../i18n'
import type { OutFile } from '../inboxMedia'
import { fmt } from '../plans'
import { Composer } from './InboxCompose'
import { LabelPanel, LabelTag, PopButton, WhenPanel, type DelKit, type SaveKit } from './InboxKit'
import { APP, clock, dayKey, dayLabel, ms, SOURCE, TYPE_LABEL, untilText, who, WINDOW_MS, type Msg } from './inboxShared'

interface ChatProps {
  conv: InboxConv; account?: InboxAccount; msgs: Msg[]; jobs: InboxJob[]; kit: InboxKit[]; ready: boolean; more: boolean; orders: InboxOrder[]; error: string; now: number; drafts: Record<string, string>
  onReload: () => void; onBack: () => void; onOlder: () => Promise<void>; onSend: (t: string, files: OutFile[]) => void; onResend: (m: Msg) => void
  onMark: (p: { done?: boolean; unread?: boolean }) => void; onBot: (on: boolean) => void
  onSchedule: (at: string, body: { text?: string; file?: OutFile }) => Promise<void>; onUnschedule: (j: InboxJob) => Promise<boolean>
  onNote: (t: string) => Promise<void>; onDelNote: (m: Msg) => void
  onLabels: (ids: string[]) => void; onStar: (on: boolean) => void; onRemind: (at: string) => void
  onSaveKit: SaveKit; onDelKit: DelKit
}
export function Chat(p: ChatProps) {
  const { conv, account, msgs, jobs, kit, ready, more, orders, error, now, onResend, onMark } = p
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
  const loadOld = async () => { setBusyOld(true); keep.current = box.current?.scrollHeight || 0; stick.current = false; await p.onOlder(); setBusyOld(false) }
  // Foto & video baru punya tinggi setelah termuat: tetap di pesan terakhir bila memang sedang di bawah
  const onLoad = () => { if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight }

  // Kolom balas meninggi (lampiran, jadwal, teks panjang): daftar pesan tetap menempel di pesan terakhir
  useEffect(() => {
    const el = box.current
    if (!el || !window.ResizeObserver) return
    const o = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight })
    o.observe(el)
    return () => o.disconnect()
  }, [])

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
  const app = APP[conv.channel]
  const appLink = conv.username && conv.channel === 'instagram' ? 'https://ig.me/m/' + encodeURIComponent(conv.username) : conv.channel === 'facebook' ? 'https://business.facebook.com/latest/inbox/messenger' : ''
  const labels = kit.filter((k) => k.kind === 'label'), mine = labels.filter((l) => conv.labels?.includes(l.id))
  const due = !!conv.remind_at && ms(conv.remind_at) <= now

  const closed = account && !account.active ? (
    <div className="ib-closed"><b>{L(`${account.name} tidak aktif di paketmu`, `${account.name} is not active on your plan`)}</b><span>{L('Naikkan paket atau lepas akun lain supaya bisa membalas dari sini.', 'Upgrade your plan or disconnect another account to reply from here.')}</span><a className="btn sm" href="#/billing">{L('Lihat paket', 'See plans')}</a></div>
  ) : !open ? (
    <div className="ib-closed"><b>{L('Batas balas 24 jam sudah lewat', 'The 24-hour reply window has closed')}</b>
      <span>{L(`${app} hanya mengizinkan balasan dari Wanychat dalam 24 jam sejak pesan terakhir pelanggan. Kolom balas terbuka lagi begitu pelanggan mengirim pesan.`, `${app} only allows replies from Wanychat within 24 hours of the customer's last message. The reply box opens again as soon as they write.`)}</span>
      {appLink && <a className="btn sm" href={appLink} target="_blank" rel="noreferrer">{L('Balas di ', 'Reply in ')}{app} <Icon name="external" size={14} /></a>}
    </div>
  ) : null

  return (
    <>
      <section className="ib-chat" ref={root} aria-label={L('Percakapan dengan ', 'Conversation with ') + who(conv)}>
        <header className="ib-chat-head">
          <button className="ib-icon ib-back" onClick={p.onBack} aria-label={L('Kembali ke daftar', 'Back to the list')}><Icon name="back" size={20} /></button>
          <button className="ib-who" onClick={() => setInfo((v) => !v)} aria-expanded={info} title={L('Info pelanggan', 'Customer info')}>
            <Avatar src={conv.avatar} name={conv.name || conv.username} size={36} />
            <span><b className="ellipsis">{who(conv)}</b><span className="small muted ellipsis">{app}{account ? L(' ke ', ' to ') + account.name : ''}</span></span>
          </button>
          <span className="ib-actions">
            <PopButton icon="tag" label="Label" on={mine.length > 0}>{() => <LabelPanel labels={labels} picked={mine.map((l) => l.id)} onPick={p.onLabels} onSave={p.onSaveKit} onDel={p.onDelKit} />}</PopButton>
            <button className={'ib-icon' + (conv.starred ? ' star on' : '')} aria-pressed={!!conv.starred} onClick={() => p.onStar(!conv.starred)} aria-label={L('Favorit', 'Favorite')} title={conv.starred ? L('Hapus dari favorit', 'Remove from favorites') : L('Jadikan favorit', 'Add to favorites')}><Icon name="star" size={18} /></button>
            <PopButton icon="clock" label={L('Pengingat', 'Reminder')} on={!!conv.remind_at}>{(close) => (
              <WhenPanel title={L('Ingatkan saya untuk membalas', 'Remind me to reply')} hint={conv.remind_at ? L('Sekarang dipasang ', 'Currently set for ') + untilText(conv.remind_at) + '.' : L('Percakapan ini ditandai dan dihitung di menu Inbox saat waktunya tiba.', 'This conversation is flagged and counted in the Inbox menu when it is time.')}
                cta={L('Pasang', 'Set')} onPick={(at) => { p.onRemind(at); close() }} onClear={conv.remind_at ? () => { p.onRemind(''); close() } : undefined} />)}</PopButton>
            <button className="ib-icon" onClick={() => onMark({ unread: true })} aria-label={L('Tandai belum dibaca', 'Mark as unread')} title={L('Tandai belum dibaca', 'Mark as unread')}><Icon name="mail" size={18} /></button>
          </span>
          <button className="btn sm ib-done" onClick={() => onMark({ done: !conv.done })} title={conv.done ? L('Buka lagi', 'Reopen') : L('Tandai selesai', 'Mark as done')}><Icon name={conv.done ? 'refresh' : 'check'} size={15} /> <span>{conv.done ? L('Buka lagi', 'Reopen') : L('Selesai', 'Done')}</span></button>
        </header>
        <div className={'ib-bot small' + (paused ? ' off' : '')}>
          <span>{paused ? L(`Bot diam sampai ${untilText(conv.paused_until)}, supaya tidak menyela kamu.`, `The bot stays quiet until ${untilText(conv.paused_until)} so it does not interrupt you.`) : L('Automasi dan AI boleh membalas di sini.', 'Automations and AI may reply here.')}</span>
          <Switch checked={!paused} onChange={p.onBot} label={<span className="ib-bot-label">Bot</span>} />
        </div>
        {due && <div className="ib-due small" role="status"><Icon name="clock" size={15} /><span>{L('Pengingat: waktunya membalas percakapan ini.', 'Reminder: time to reply to this conversation.')}</span>
          <button className="btn sm" onClick={() => p.onRemind(new Date(Date.now() + 3600000).toISOString())}>{L('1 jam lagi', 'In 1 hour')}</button><button className="btn sm" onClick={() => p.onRemind('')}>{L('Selesai', 'Done')}</button></div>}

        <div className="ib-msgs" ref={box} onScroll={onScroll} onLoadCapture={onLoad} role="log" aria-live="polite">
          {error && !ready ? <div className="ib-wait"><Empty icon="alert" title={L('Pesan belum bisa dimuat', 'Messages could not be loaded')} action={<button className="btn" onClick={p.onReload}>{L('Coba lagi', 'Try again')}</button>}>{error}</Empty></div>
            : !ready && !msgs.length ? <div className="ib-wait"><Spinner /></div> : <>
              {more && <button className="btn sm ib-old" onClick={loadOld} disabled={busyOld}>{busyOld ? <Spinner /> : L('Muat pesan sebelumnya', 'Load earlier messages')}</button>}
              {msgs.map((m, i) => {
                const prev = msgs[i - 1], next = msgs[i + 1]
                const newDay = !prev || dayKey(prev.at) !== dayKey(m.at)
                const ends = !next || next.source !== m.source || next.rule !== m.rule || dayKey(next.at) !== dayKey(m.at) || ms(next.at) - ms(m.at) > 5 * 60000 || m.status === 'error'
                return (
                  <Fragment key={m.ref || m.id}>
                    {newDay && <div className="ib-day"><span>{dayLabel(m.at)}</span></div>}
                    {m.source === 'note' ? <Note m={m} onDel={() => p.onDelNote(m)} /> : <Bubble m={m} last={ends} app={app} onResend={open ? onResend : undefined} />}
                  </Fragment>
                )
              })}
            </>}
        </div>
        {below && <button className="btn sm ib-below" onClick={toEnd}><Icon name="down" size={15} /> {L('Pesan baru', 'New message')}</button>}

        <Jobs jobs={jobs} now={now} onCancel={async (j) => { if (await p.onUnschedule(j) && j.text && !p.drafts[conv.id]) window.dispatchEvent(new CustomEvent('ib-draft', { detail: j.text })) }} />
        {/* Galat izin belum tentu berarti token mati (mis. perpanjangan harian gagal sekali), jadi kolom balas tetap dibuka */}
        {account?.error && <div className="ib-warn small">{L(`Izin ${account.name} bermasalah. Kalau balasan gagal terkirim, `, `There is a permission problem with ${account.name}. If a reply fails, `)}<a href="#/settings">{L('hubungkan ulang akunnya', 'reconnect the account')}</a>.</div>}
        <Composer conv={conv} drafts={p.drafts} until={until} now={now} closed={closed} replies={kit.filter((k) => k.kind === 'reply')} onSaveKit={p.onSaveKit} onDelKit={p.onDelKit}
          onSend={(t, f) => { stick.current = true; p.onSend(t, f) }} onSchedule={p.onSchedule} onNote={(t) => { stick.current = true; return p.onNote(t) }} />
      </section>

      <aside className={'ib-info' + (info ? ' open' : '')} aria-label={L('Info pelanggan', 'Customer info')}>
        <button className="ib-icon ib-info-x" onClick={() => setInfo(false)} aria-label={L('Tutup info', 'Close info')}><Icon name="x" size={18} /></button>
        <div className="ib-info-top">
          <Avatar src={conv.avatar} name={conv.name || conv.username} size={64} />
          <h2>{who(conv)}</h2>
          {conv.username && (conv.channel === 'instagram'
            ? <a className="small" href={'https://www.instagram.com/' + encodeURIComponent(conv.username) + '/'} target="_blank" rel="noreferrer">@{conv.username}</a>
            : <span className="small muted">{conv.username}</span>)}
          {mine.length > 0 && <span className="ib-tags">{mine.map((l) => <LabelTag key={l.id} l={l} />)}</span>}
        </div>
        <dl className="ib-facts small">
          <dt>{L('Masuk ke', 'Sent to')}</dt><dd>{app} {account?.name}</dd>
          <dt>{L('Pesan terakhir', 'Last message')}</dt><dd>{dayLabel(conv.last_in_at)}, {clock(conv.last_in_at)}</dd>
          <dt>{L('Bisa dibalas', 'Can reply')}</dt><dd>{open ? L('sampai ', 'until ') + untilText(new Date(until).toISOString()).replace(/^at /, '') : L('sudah lewat 24 jam', '24 hours passed')}</dd>
          {conv.remind_at && <><dt>{L('Pengingat', 'Reminder')}</dt><dd>{due ? L('sekarang', 'now') : untilText(conv.remind_at)}</dd></>}
        </dl>
        <h3>{L('Pesanan', 'Orders')}</h3>
        {orders.length ? orders.map((o) => (
          <a key={o.order_id} className="ib-order small" href="#/orders">
            <span className="row between"><b>#{o.order_id}</b><span className={'badge ' + ORDER[o.status].color}>{ORDER[o.status].label}</span></span>
            <span className="muted">{o.items.map((x) => x.name + ' × ' + x.qty).join(', ')}</span>
            <span>Rp{fmt(o.total)}</span>
          </a>
        )) : <p className="small muted">{L('Belum ada pesanan dari pelanggan ini.', 'No orders from this customer yet.')}</p>}
      </aside>
      {info && <button className="ib-scrim" onClick={() => setInfo(false)} aria-label={L('Tutup info', 'Close info')} tabIndex={-1} />}
    </>
  )
}
const ORDER: Record<OrderStatus, { label: string; color: string }> = byLang(() => ({
  menunggu_verifikasi: { label: L('Perlu dicek', 'To check'), color: 'blue' }, menunggu_bayar: { label: L('Belum bayar', 'Unpaid'), color: 'yellow' }, lunas: { label: L('Lunas', 'Paid'), color: 'green' },
  batal: { label: L('Dibatalkan', 'Cancelled'), color: '' }, kedaluwarsa: { label: L('Kedaluwarsa', 'Expired'), color: '' },
}))

// Warna gelembung membedakan siapa yang menulis: ungu penuh = manusia (dari sini / aplikasi), ungu muda = bot dan AI
function Bubble({ m, last, app, onResend }: { m: Msg; last: boolean; app: string; onResend?: (m: Msg) => void }) {
  const out = m.dir === 'out'
  const auto = m.source === 'bot' || m.source === 'ai'
  const stuck = m.status === 'sending' && !m.local && Date.now() - ms(m.at) > 120000
  const note = m.type === 'text' ? '' : m.type === 'button' ? '' : m.media.length && ['image', 'audio', 'video', 'file'].includes(m.type) ? '' : m.type === 'share' && m.media.length ? '' : TYPE_LABEL[m.type] || ''
  const timed = m.source === 'admin' && m.rule === 'Terjadwal'
  const label = [m.source === 'app' ? L(`Kamu, dari aplikasi ${app}`, `You, from the ${app} app`) : SOURCE[m.source], timed ? L('terjadwal', 'scheduled') : auto && m.rule && !/\bAI\b/.test(m.rule) ? m.rule : ''].filter(Boolean).join(' · ')
  // Teks lampiran yang gagal hanya bisa dikirim ulang selama filenya masih ada (di halaman ini atau di bucket)
  const again = m.source === 'admin' && !!onResend && (m.type === 'text' || !!m.file || !!m.media[0]?.key)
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
        <div className="ib-meta err"><Icon name="alert" size={13} /><span>{L('Tidak terkirim. ', 'Not sent. ')}{S(m.error)}</span>{again && <button className="btn link" onClick={() => onResend!(m)}>{L('Kirim ulang', 'Send again')}</button>}</div>
      ) : stuck ? <div className="ib-meta err">{L(`Status kiriman belum pasti. Cek di aplikasi ${app}.`, `Delivery is uncertain. Check in the ${app} app.`)}</div>
        : m.status === 'sending' ? <div className="ib-meta">{m.type !== 'text' && m.local ? L('Mengunggah dan mengirim', 'Uploading and sending') : L('Mengirim', 'Sending')}</div>
        : last && <div className="ib-meta">{label && label + ' · '}{clock(m.at)}</div>}
    </div>
  )
}

// Catatan internal: hanya terlihat di Inbox, tidak pernah dikirim ke pelanggan
function Note({ m, onDel }: { m: Msg; onDel: () => void }) {
  return (
    <div className="ib-msg out last ib-memo">
      <div className="ib-bubble"><Icon name="note" size={14} />{m.text}</div>
      <div className="ib-meta">{L('Catatan internal, tidak terkirim ke pelanggan', 'Internal note, not sent to the customer')} · {clock(m.at)} <button className="btn link" onClick={onDel}>{L('Hapus', 'Delete')}</button></div>
    </div>
  )
}

// Balasan terjadwal: satu baris di atas kolom balas, dibuka untuk melihat isi atau membatalkan
function Jobs({ jobs, now, onCancel }: { jobs: InboxJob[]; now: number; onCancel: (j: InboxJob) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState('')
  if (!jobs.length) return null
  const late = (j: InboxJob) => ms(j.at) <= now
  const when = (j: InboxJob) => (late(j) ? L('sebentar lagi dikirim', 'about to be sent') : untilText(j.at))
  return (
    <div className={'ib-jobs' + (open ? ' open' : '')}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="calendar" size={15} /><span className="ellipsis">{jobs.length > 1 ? L(`${jobs.length} balasan terjadwal, terdekat `, `${jobs.length} scheduled replies, next `) : L('Balasan terjadwal ', 'Reply scheduled ')}{when(jobs[0])}</span><Icon name="down" size={15} /></button>
      {open && <ul>{jobs.map((j) => { const m = j.media[0]; return (
        <li key={j.ref}>
          {m?.t === 'image' ? <img src={m.url} alt="" /> : m?.t === 'video' ? <video src={m.url} muted preload="metadata" /> : null}
          <span><b className="ellipsis">{j.text || (m?.t === 'file' && m.name) || TYPE_LABEL[m?.t || 'file']}</b><span className="small muted">{when(j)}</span></span>
          {!late(j) && <button type="button" className="btn link" disabled={busy === j.ref} onClick={async () => { setBusy(j.ref); await onCancel(j); setBusy('') }}>{L('Batalkan', 'Cancel')}</button>}
        </li>) })}</ul>}
    </div>
  )
}

function Media({ m }: { m: InboxMedia }) {
  const [bad, setBad] = useState(false)
  useEffect(() => { setBad(false) }, [m.url])
  if (bad) return <div className="ib-file muted"><Icon name="image" size={16} /> {L('Lampiran sudah tidak tersedia', 'Attachment is no longer available')}</div>
  if (m.t === 'image') return <a href={m.url} target="_blank" rel="noreferrer" className="ib-img"><img src={m.url} alt={L('Foto dari chat', 'Photo from the chat')} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /></a>
  if (m.t === 'video') return <video src={m.url} controls preload="metadata" playsInline onError={() => setBad(true)} />
  if (m.t === 'audio') return <audio src={m.url} controls preload="metadata" onError={() => setBad(true)} />
  return <a className="ib-file" href={m.url} target="_blank" rel="noreferrer"><Icon name={m.t === 'file' ? 'download' : 'external'} size={16} /> <span className="ellipsis">{m.name || (m.t === 'story' ? L('Lihat story', 'View story') : m.t === 'file' ? L('Unduh file', 'Download file') : L('Lihat postingan', 'View post'))}</span></a>
}
