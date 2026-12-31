import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { InboxKit } from '../api'
import { Confirm, Spinner, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { L } from '../i18n'
import { byteLen, localInput, TEXT_MAX, untilText } from './inboxShared'

// Panel kecil di Inbox: label, balasan cepat, dan pemilih waktu (jadwal kirim & pengingat)
export type SaveKit = (item: Partial<InboxKit> & { kind: InboxKit['kind'] }) => Promise<InboxKit>
export type DelKit = (item: InboxKit) => Promise<void>

// Tombol ikon + panel; menutup saat klik di luar, Esc, atau dipanggil close()
export function PopButton({ icon, label, on, className = '', up, disabled, children, text }: { icon: string; label: string; on?: boolean; className?: string; up?: boolean; disabled?: boolean; text?: ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    // Panel emoji dan dialog konfirmasi berada di luar panel ini, tapi masih bagian dari pekerjaan di dalamnya
    const down = (e: Event) => { const t = e.target as HTMLElement; if (!box.current?.contains(t) && !t.closest?.('.emo-pop, .emo-btn, .overlay')) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <span className={'ib-popwrap' + (up ? ' up' : '')} ref={box}>
      <button type="button" className={(className || 'ib-icon') + (on || open ? ' on' : '')} disabled={disabled} onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" aria-label={label} title={label}><Icon name={icon} size={18} />{text}</button>
      {open && <div className="ib-pop" role="dialog" aria-label={label}>{children(() => setOpen(false))}</div>}
    </span>
  )
}

const COLORS = ['violet', 'pink', 'orange', 'yellow', 'green', 'blue', 'gray']
export const LabelTag = ({ l }: { l: InboxKit }) => <span className={'ib-tag c-' + (l.color || 'violet')}>{l.name}</span>

export function LabelPanel({ labels, picked, onPick, onSave, onDel }: { labels: InboxKit[]; picked: string[]; onPick: (ids: string[]) => void; onSave: SaveKit; onDel: DelKit }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[labels.length % COLORS.length])
  const [busy, setBusy] = useState(false)
  const [drop, setDrop] = useState<InboxKit | null>(null)
  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    try { const it = await onSave({ kind: 'label', name: name.trim(), color }); onPick([...picked, it.id]); setName(''); setColor(COLORS[(labels.length + 1) % COLORS.length]) } catch (err) { toast((err as Error).message, 'error') }
    setBusy(false)
  }
  return <>
    <b className="ib-pop-title">{L('Label percakapan', 'Conversation labels')}</b>
    {labels.length > 0 && <ul className="ib-kit">{labels.map((l) => (
      <li key={l.id}>
        <label><input type="checkbox" checked={picked.includes(l.id)} onChange={(e) => onPick(e.target.checked ? [...picked, l.id] : picked.filter((x) => x !== l.id))} /> <LabelTag l={l} /></label>
        <button type="button" className="ib-icon sm" onClick={() => setDrop(l)} aria-label={L('Hapus label ', 'Delete label ') + l.name}><Icon name="trash" size={14} /></button>
      </li>))}</ul>}
    <form className="ib-kit-new" onSubmit={add}>
      <input className="input" type="text" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} placeholder={L('Label baru, mis. Calon pembeli', 'New label, e.g. Lead')} aria-label={L('Nama label baru', 'New label name')} />
      <div className="row between">
        <span className="ib-dots" role="radiogroup" aria-label={L('Warna label', 'Label color')}>{COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} className={'ib-swatch c-' + c + (color === c ? ' on' : '')} onClick={() => setColor(c)} />)}</span>
        <button className="btn sm primary" disabled={!name.trim() || busy}>{busy ? <Spinner /> : L('Tambah', 'Add')}</button>
      </div>
    </form>
    {drop && <Confirm title={L(`Hapus label "${drop.name}"?`, `Delete the label "${drop.name}"?`)} body={L('Label ini hilang dari semua percakapan. Percakapannya tetap ada.', 'It is removed from every conversation. The conversations stay.')} confirmLabel={L('Hapus', 'Delete')}
      onCancel={() => setDrop(null)} onConfirm={async () => { const l = drop; setDrop(null); try { await onDel(l) } catch (e) { toast((e as Error).message, 'error') } }} />}
  </>
}

export function ReplyPanel({ replies, onUse, onSave, onDel, seed }: { replies: InboxKit[]; onUse: (body: string) => void; onSave: SaveKit; onDel: DelKit; seed: string }) {
  const toast = useToast()
  const [edit, setEdit] = useState<{ id: string; name: string; body: string } | null>(replies.length ? null : { id: '', name: '', body: seed })
  const [busy, setBusy] = useState(false)
  const [drop, setDrop] = useState<InboxKit | null>(null)
  if (edit) {
    const over = byteLen(edit.body.trim()) > TEXT_MAX
    const save = async (e: FormEvent) => {
      e.preventDefault()
      if (busy || over) return
      setBusy(true)
      try { await onSave({ kind: 'reply', ...edit }); setEdit(null) } catch (err) { toast((err as Error).message, 'error') }
      setBusy(false)
    }
    return (
      <form className="ib-kit-new" onSubmit={save}>
        <b className="ib-pop-title">{edit.id ? L('Ubah balasan cepat', 'Edit quick reply') : L('Balasan cepat baru', 'New quick reply')}</b>
        <p className="small muted">{L('Simpan jawaban yang sering kamu ketik. Tulis {nama} untuk nama pelanggan.', 'Save answers you type often. Write {nama} for the customer name.')}</p>
        <input className="input" type="text" maxLength={60} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder={L('Judul, mis. ongkir', 'Title, e.g. shipping')} aria-label={L('Judul', 'Title')} />
        <textarea className="input" rows={4} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} placeholder={L('Halo {nama}, ongkir ke kotamu…', 'Hi {nama}, shipping to your city…')} aria-label={L('Isi balasan', 'Reply text')} />
        {over && <p className="small err">{L('Terlalu panjang untuk satu pesan.', 'Too long for one message.')}</p>}
        <div className="row modal-actions">
          {replies.length > 0 && <button type="button" className="btn sm" onClick={() => setEdit(null)}>{L('Batal', 'Cancel')}</button>}
          <button className="btn sm primary" disabled={!edit.name.trim() || !edit.body.trim() || over || busy}>{busy ? <Spinner /> : L('Simpan', 'Save')}</button>
        </div>
      </form>
    )
  }
  return <>
    <b className="ib-pop-title">{L('Balasan cepat', 'Quick replies')}</b>
    <p className="small muted">{L('Ketuk untuk memakai, atau ketik / di kolom balas.', 'Tap to use, or type / in the reply box.')}</p>
    <ul className="ib-kit replies">{replies.map((r) => (
      <li key={r.id}>
        <button type="button" className="ib-kit-use" onClick={() => onUse(r.body)}><b className="ellipsis">{r.name}</b><span className="ellipsis small muted">{r.body}</span></button>
        <button type="button" className="ib-icon sm" onClick={() => setEdit({ id: r.id, name: r.name, body: r.body })} aria-label={L('Ubah ', 'Edit ') + r.name}><Icon name="edit" size={14} /></button>
        <button type="button" className="ib-icon sm" onClick={() => setDrop(r)} aria-label={L('Hapus ', 'Delete ') + r.name}><Icon name="trash" size={14} /></button>
      </li>))}</ul>
    <button type="button" className="btn sm" onClick={() => setEdit({ id: '', name: '', body: seed })}><Icon name="plus" size={14} /> {L('Balasan baru', 'New reply')}</button>
    {drop && <Confirm title={L(`Hapus "${drop.name}"?`, `Delete "${drop.name}"?`)} body={L('Balasan cepat ini tidak bisa dikembalikan.', 'This quick reply cannot be restored.')} confirmLabel={L('Hapus', 'Delete')}
      onCancel={() => setDrop(null)} onConfirm={async () => { const r = drop; setDrop(null); try { await onDel(r) } catch (e) { toast((e as Error).message, 'error') } }} />}
  </>
}

// Pilih waktu: beberapa pilihan cepat + jam sendiri. max = batas balas Meta (jadwal kirim)
export function WhenPanel({ title, hint, max, cta, onPick, onClear }: { title: string; hint?: string; max?: number; cta: string; onPick: (iso: string) => void | Promise<void>; onClear?: () => void }) {
  const [t0] = useState(Date.now)
  const at = (day: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + day); d.setHours(h, 0, 0, 0); return d.getTime() }
  const min = t0 + 60000
  const ok = (t: number) => t >= min && (!max || t <= max)
  const quick = [
    { t: t0 + 3600000, n: L('1 jam lagi', 'In 1 hour') }, { t: t0 + 3 * 3600000, n: L('3 jam lagi', 'In 3 hours') },
    { t: at(0, 17), n: L('Sore ini', 'This evening') }, { t: at(1, 8), n: L('Besok pagi', 'Tomorrow morning') }, ...(max ? [] : [{ t: at(3, 9), n: L('3 hari lagi', 'In 3 days') }]),
  ].filter((x) => ok(x.t))
  const [val, setVal] = useState(() => localInput(quick[0]?.t || Math.min(min + 600000, max || Infinity)))
  const [busy, setBusy] = useState(false)
  const own = val ? new Date(val).getTime() : 0
  const go = async (t: number) => { setBusy(true); try { await onPick(new Date(t).toISOString()) } finally { setBusy(false) } }
  return <>
    <b className="ib-pop-title">{title}</b>
    {hint && <p className="small muted">{hint}</p>}
    <div className="ib-when">{quick.map((x) => <button key={x.n} type="button" className="btn sm" disabled={busy} onClick={() => go(x.t)}>{x.n}<small>{untilText(new Date(x.t).toISOString())}</small></button>)}</div>
    <label className="small muted" htmlFor="ib-when">{L('Atau pilih waktu sendiri', 'Or pick your own time')}</label>
    <div className="row ib-when-own">
      <input id="ib-when" className="input" type="datetime-local" value={val} min={localInput(min)} max={max ? localInput(max) : undefined} onChange={(e) => setVal(e.target.value)} />
      <button type="button" className="btn sm primary" disabled={busy || !ok(own)} onClick={() => go(own)}>{busy ? <Spinner /> : cta}</button>
    </div>
    {!!own && !ok(own) && <p className="small err">{own < min ? L('Waktu ini sudah lewat.', 'That time has passed.') : L('Melewati batas balas 24 jam dari Meta.', 'Past the 24-hour reply limit set by Meta.')}</p>}
    {onClear && <button type="button" className="btn link sm" onClick={onClear}>{L('Hapus pengingat', 'Remove reminder')}</button>}
  </>
}
