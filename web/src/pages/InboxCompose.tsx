import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { InboxConv, InboxKit } from '../api'
import { EmojiButton, insertText } from '../components/Emoji'
import { Icon } from '../components/Icon'
import { Spinner, useToast } from '../components/ui'
import { L } from '../i18n'
import { canRecord, FILE_ACCEPT, MAX_FILES, MEDIA_ACCEPT, prepareFile, REC_MAX, startRecording, type OutFile, type Recording } from '../inboxMedia'
import { fmt } from '../plans'
import { PopButton, ReplyPanel, WhenPanel, type DelKit, type SaveKit } from './InboxKit'
import { byteLen, TEXT_MAX, untilText } from './inboxShared'

// Kolom balas Inbox: balasan (teks, emoji, foto/video/file, pesan suara, balasan cepat, jadwal) atau catatan internal
interface Props {
  conv: InboxConv; drafts: Record<string, string>; until: number; now: number; closed: ReactNode; replies: InboxKit[]; onSaveKit: SaveKit; onDelKit: DelKit
  onSend: (t: string, files: OutFile[]) => void; onSchedule: (at: string, body: { text?: string; file?: OutFile }) => Promise<void>; onNote: (t: string) => Promise<void>
}
export function Composer({ conv, drafts, until, now, closed, replies, onSaveKit, onDelKit, onSend, onSchedule, onNote }: Props) {
  const toast = useToast()
  const [mode, setMode] = useState<'reply' | 'note'>('reply')
  const key = conv.id + (mode === 'note' ? '#note' : '')
  const [text, setText] = useState(drafts[key] || '')
  const [files, setFiles] = useState<OutFile[]>([])
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false) // jadwal / catatan sedang disimpan: teks dikunci supaya ketikan baru tidak ikut terhapus saat selesai
  const [rec, setRec] = useState<{ r: Recording; at: number } | null>(null)
  const [, tick] = useState(0)
  const [pick, setPick] = useState(0)
  const [hush, setHush] = useState(false) // saran "/" ditutup dengan Esc
  const ta = useRef<HTMLTextAreaElement>(null)
  const media = useRef<HTMLInputElement>(null)
  const doc = useRef<HTMLInputElement>(null)
  const touch = useMemo(() => window.matchMedia('(pointer: coarse)').matches, [])
  const note = mode === 'note'
  const size = byteLen(text.trim()), over = !note && size > TEXT_MAX
  const left = until - now
  const nama = conv.name || conv.username || 'kak'
  const fill = (s: string) => s.replace(/\{nama\}/gi, nama)

  useEffect(() => { if (!touch) ta.current?.focus() }, [touch, mode])
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(140, el.scrollHeight + 2) + 'px' } }, [text, mode])
  const set = (t: string) => { setText(t); drafts[key] = t }
  const swap = (m: typeof mode) => { setMode(m); setText(drafts[conv.id + (m === 'note' ? '#note' : '')] || '') }
  // Jadwal yang dibatalkan: teksnya kembali ke kolom balas
  useEffect(() => {
    const f = (e: Event) => { const t = (e as CustomEvent<string>).detail; drafts[conv.id] = t; setMode('reply'); setText(t) }
    window.addEventListener('ib-draft', f)
    return () => window.removeEventListener('ib-draft', f)
  }, [conv.id, drafts])
  // Rekaman berjalan: jam berdetak, berhenti sendiri di batas waktu, mikrofon dilepas saat pindah percakapan
  const recRef = useRef(rec)
  recRef.current = rec
  useEffect(() => () => recRef.current?.r.cancel(), [])
  const secs = rec ? Math.floor((Date.now() - rec.at) / 1000) : 0
  useEffect(() => {
    if (!rec) return
    const id = window.setInterval(() => { tick((n) => n + 1); if (Date.now() - rec.at > REC_MAX * 1000) { window.clearInterval(id); stopRec() } }, 500)
    return () => window.clearInterval(id)
  }, [rec]) // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (list: File[]) => {
    if (!list.length) return
    const room = MAX_FILES - files.length
    if (list.length > room) toast(L(`Maksimal ${MAX_FILES} lampiran sekali kirim.`, `Up to ${MAX_FILES} attachments at a time.`), 'error')
    setBusy(true)
    for (const f of list.slice(0, Math.max(0, room))) {
      try { const o = await prepareFile(f); setFiles((l) => [...l, o]) } catch (e) { toast((e as Error).message, 'error') }
    }
    setBusy(false)
    if (!touch) ta.current?.focus()
  }
  const drop = (f: OutFile) => { URL.revokeObjectURL(f.url); setFiles((l) => l.filter((x) => x.id !== f.id)) }
  const record = async () => { try { const r = await startRecording(); setRec({ r, at: Date.now() }) } catch (e) { toast((e as Error).message, 'error') } }
  const stopRec = async () => {
    const cur = recRef.current
    if (!cur) return
    setRec(null)
    setBusy(true)
    try { const f = await cur.r.stop(); setFiles((l) => [...l, f]) } catch (e) { toast((e as Error).message, 'error') }
    setBusy(false)
  }

  const can = note ? !!text.trim() && text.trim().length <= 2000 && !busy : (!!text.trim() || files.length > 0) && !over && !busy && !rec
  const go = async () => {
    if (!can) return
    const t = text.trim()
    if (note) {
      setBusy(true); setSaving(true)
      try { await onNote(t); set('') } catch (e) { toast((e as Error).message, 'error') }
      setBusy(false); setSaving(false)
      return
    }
    const f = files
    set(''); setFiles([])
    onSend(t, f)
    ta.current?.focus()
  }
  const later = async (at: string) => {
    const t = text.trim()
    setBusy(true); setSaving(true)
    try {
      for (const f of files) { await onSchedule(at, { file: f }); setFiles((l) => l.filter((x) => x.id !== f.id)) }
      if (t) { await onSchedule(at, { text: t }); set('') }
    } catch (e) { toast((e as Error).message, 'error') }
    setBusy(false); setSaving(false)
  }

  // "/kata" di awal kolom = cari balasan cepat
  const slash = !note && !hush ? /^\/([^\n]{0,40})$/.exec(text) : null
  const hits = slash ? replies.filter((r) => (r.name + ' ' + r.body).toLowerCase().includes(slash[1].trim().toLowerCase())).slice(0, 6) : []
  const at = Math.min(pick, Math.max(0, hits.length - 1))
  const use = (body: string) => {
    const el = ta.current
    if (/^\/[^\n]{0,40}$/.test(text) || !text.trim() || !el || !insertText(el, fill(body))) set(/^\/[^\n]{0,40}$/.test(text) || !text.trim() ? fill(body) : text + fill(body))
    setPick(0)
    window.setTimeout(() => { ta.current?.focus(); ta.current?.setSelectionRange(99999, 99999) })
  }

  const tabs = (
    <div className="ib-modes" role="tablist">
      <button type="button" role="tab" aria-selected={!note} disabled={saving} className={note ? '' : 'on'} onClick={() => swap('reply')}>{L('Balas', 'Reply')}</button>
      <button type="button" role="tab" aria-selected={note} disabled={saving} className={note ? 'on' : ''} onClick={() => swap('note')}>{L('Catatan', 'Note')}</button>
      {!note && !closed && <span className="ib-bar-info">{over ? <span className="err">{L('Terlalu panjang, pecah jadi beberapa pesan', 'Too long, split it into several messages')}</span> : size > TEXT_MAX * 0.8 ? <span className="muted">{fmt(size)}/{fmt(TEXT_MAX)}</span> : <span className={left < 3 * 3600000 ? 'ib-late' : 'muted'}>{L('Bisa dibalas sampai ', 'You can reply until ')}{untilText(new Date(until).toISOString()).replace(/^at /, '')}</span>}</span>}
    </div>
  )
  if (closed && !note) return <div className="ib-foot">{tabs}{closed}</div>

  return (
    <form className={'ib-compose ib-foot' + (note ? ' memo' : '')} onSubmit={(e) => { e.preventDefault(); go() }}
      onDragOver={(e) => { if (!note && e.dataTransfer.types.includes('Files')) e.preventDefault() }} onDrop={(e) => { if (!note && e.dataTransfer.files.length) { e.preventDefault(); add([...e.dataTransfer.files]) } }}>
      {tabs}
      {!note && files.length > 0 && <ul className="ib-pending">{files.map((f) => (
        <li key={f.id}>
          {f.t === 'image' ? <img src={f.url} alt="" /> : f.t === 'video' ? <video src={f.url} muted playsInline /> : f.t === 'audio' ? <audio src={f.url} controls /> : <span className="ib-file"><Icon name="note" size={16} /> <span className="ellipsis">{f.name}</span></span>}
          <button type="button" onClick={() => drop(f)} aria-label={L('Buang lampiran ', 'Remove attachment ') + f.name}><Icon name="x" size={13} stroke={2.5} /></button>
        </li>))}</ul>}
      {hits.length > 0 && <ul className="ib-slash" role="listbox" aria-label={L('Balasan cepat', 'Quick replies')}>{hits.map((r, i) => (
        <li key={r.id}><button type="button" role="option" aria-selected={i === at} className={i === at ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => use(r.body)}><b className="ellipsis">{r.name}</b><span className="ellipsis small muted">{r.body}</span></button></li>))}</ul>}
      {rec ? (
        <div className="ib-rec" role="status"><span className="ib-rec-dot" /><b>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</b><span className="small muted">{L('Merekam pesan suara', 'Recording a voice message')}</span>
          <button type="button" className="btn sm" onClick={() => { rec.r.cancel(); setRec(null) }}>{L('Batal', 'Cancel')}</button><button type="button" className="btn sm primary" onClick={stopRec}>{L('Selesai', 'Done')}</button></div>
      ) : (
        <textarea ref={ta} className="input" rows={1} value={text} readOnly={saving} data-no-emoji maxLength={note ? 2000 : undefined} placeholder={note ? L('Tulis catatan untuk timmu, pelanggan tidak melihatnya', 'Write a note for your team, the customer never sees it') : L('Tulis balasan', 'Write a reply')}
          aria-label={note ? L('Tulis catatan', 'Write a note') : L('Tulis balasan', 'Write a reply')} onChange={(e) => { set(e.target.value); setHush(false) }}
          onPaste={(e) => { const f = [...e.clipboardData.files]; if (!note && f.length) { e.preventDefault(); add(f) } }}
          onKeyDown={(e) => {
            if (hits.length) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPick((at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length); return }
              if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) { e.preventDefault(); use(hits[at].body); return }
              if (e.key === 'Escape') { setHush(true); return }
            }
            if (e.key === 'Enter' && !e.shiftKey && !touch && !e.nativeEvent.isComposing) { e.preventDefault(); go() }
          }} />
      )}
      <div className="ib-bar">
        <EmojiButton target={() => ta.current} />
        {!note && <>
          <button type="button" className="ib-icon" disabled={busy || !!rec} onClick={() => media.current?.click()} aria-label={L('Kirim foto atau video', 'Send a photo or video')} title={L('Kirim foto atau video', 'Send a photo or video')}><Icon name="image" size={19} /></button>
          <button type="button" className="ib-icon" disabled={busy || !!rec} onClick={() => doc.current?.click()} aria-label={L('Lampirkan PDF atau audio', 'Attach a PDF or audio')} title={L('Lampirkan PDF atau audio', 'Attach a PDF or audio')}><Icon name="clip" size={19} /></button>
          {canRecord() && <button type="button" className="ib-icon" disabled={busy || !!rec || files.length >= MAX_FILES} onClick={record} aria-label={L('Rekam pesan suara', 'Record a voice message')} title={L('Rekam pesan suara', 'Record a voice message')}><Icon name="mic" size={19} /></button>}
          <PopButton icon="bolt" up label={L('Balasan cepat', 'Quick replies')}>{(close) => <ReplyPanel replies={replies} seed={text.trim().startsWith('/') ? '' : text.trim()} onSave={onSaveKit} onDel={onDelKit} onUse={(b) => { close(); use(b) }} />}</PopButton>
          <input ref={media} type="file" hidden multiple accept={MEDIA_ACCEPT} onChange={(e) => { add([...(e.target.files || [])]); e.target.value = '' }} />
          <input ref={doc} type="file" hidden multiple accept={FILE_ACCEPT} onChange={(e) => { add([...(e.target.files || [])]); e.target.value = '' }} />
        </>}
        <span className="ib-bar-gap" />
        {!note && <PopButton icon="calendar" up className="ib-icon ib-later" disabled={!can} label={L('Jadwalkan kiriman', 'Schedule message')}>{(close) => (
          <WhenPanel title={L('Kirim nanti', 'Send later')} hint={L('Paling lambat ', 'No later than ') + untilText(new Date(until - 5 * 60000).toISOString()).replace(/^at /, '') + L(', sesuai batas balas 24 jam dari Meta.', ', because of the 24-hour reply limit set by Meta.')}
            max={until - 5 * 60000} cta={L('Jadwalkan', 'Schedule')} onPick={async (t) => { await later(t); close() }} />)}</PopButton>}
        <button className="btn primary ib-send" disabled={!can} aria-label={note ? L('Simpan catatan', 'Save note') : L('Kirim', 'Send')}>{busy ? <Spinner /> : note ? L('Simpan', 'Save') : <><Icon name="send" size={17} /> <span>{L('Kirim', 'Send')}</span></>}</button>
      </div>
    </form>
  )
}
