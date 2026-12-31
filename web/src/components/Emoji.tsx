import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { L } from '../i18n'
import { Icon } from './Icon'
import './emoji.css'

// Panel emoji + tombol emoji yang muncul di dalam setiap kolom teks panel saat kolomnya aktif (EmojiDock, dipasang sekali di App).
// Datanya (nama & kata kunci Indonesia + Inggris) diunduh terpisah saat panel pertama kali dibuka; gambarnya memakai font emoji perangkat.
const RECENT = 'wany_emoji'
const START = ['🙏', '😊', '😍', '😂', '🔥', '❤️', '👍', '🎉', '✨', '🥰', '😁', '💯', '🛒', '📦', '🚚', '✅']
const TABS = ['😀', '👋', '🐻', '🍔', '🚗', '⚽', '💡', '🔣', '🏁']
const tabNames = () => L(['Wajah', 'Orang', 'Hewan dan alam', 'Makanan', 'Perjalanan', 'Aktivitas', 'Benda', 'Simbol', 'Bendera'],
  ['Smileys', 'People', 'Animals and nature', 'Food', 'Travel', 'Activities', 'Objects', 'Symbols', 'Flags'])

type Emo = { c: string; k: string }
let cache: Emo[][] | null = null
const loadEmoji = async () => (cache ||= (await import('../emoji-data')).default.map((g) => g.split('\n').map((l) => { const i = l.indexOf(' '); return { c: l.slice(0, i), k: l.slice(i) } })))
const recent = {
  get: (): string[] => { try { const v = JSON.parse(localStorage.getItem(RECENT) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 16) : [] } catch { return [] } },
  add: (c: string) => { try { localStorage.setItem(RECENT, JSON.stringify([c, ...recent.get().filter((x) => x !== c)].slice(0, 16))) } catch { /* mode privat */ } },
}
// Klik di panel tidak mengambil fokus dari kolom teks
const hold = (e: { preventDefault: () => void }) => e.preventDefault()

export function EmojiPanel({ onPick }: { onPick: (c: string) => void }) {
  const [data, setData] = useState(cache)
  const [err, setErr] = useState(false)
  const [tab, setTab] = useState(-1) // -1 = sering dipakai
  const [q, setQ] = useState('')
  const [rec] = useState(() => [...new Set([...recent.get(), ...START])].slice(0, 32)) // tidak berubah selama panel terbuka supaya tombol tidak bergeser
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => { let on = true; loadEmoji().then((d) => on && setData(d)).catch(() => on && setErr(true)); return () => { on = false } }, [])
  useEffect(() => { grid.current?.scrollTo(0, 0) }, [tab, q])
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const list = useMemo(() => {
    if (!data) return []
    if (words.length) return data.flat().filter((e) => words.every((w) => e.k.includes(' ' + w))).slice(0, 200).map((e) => e.c)
    return tab < 0 ? [] : data[tab].map((e) => e.c)
  }, [data, q, tab]) // eslint-disable-line react-hooks/exhaustive-deps
  const first = !words.length && tab < 0 // halaman awal: yang sering dipakai, disusul semua wajah
  const shown = first ? rec : list
  const names = tabNames()
  const item = (c: string) => <button key={c} type="button" onMouseDown={hold} onClick={() => { recent.add(c); onPick(c) }} aria-label={c}>{c}</button>
  return (
    <div className="emo-panel" role="dialog" aria-label={L('Pilih emoji', 'Pick an emoji')}>
      <label className="emo-search"><Icon name="search" size={15} />
        <input type="search" data-no-emoji value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Cari, mis. senang, api, uang', 'Search, e.g. happy, fire, money')} aria-label={L('Cari emoji', 'Search emoji')} /></label>
      <div className="emo-tabs" role="tablist">
        {[-1, ...TABS.keys()].map((i) => (
          <button key={i} type="button" role="tab" aria-selected={!words.length && tab === i} className={!words.length && tab === i ? 'on' : ''} onMouseDown={hold} onClick={() => { setTab(i); setQ('') }}
            title={i < 0 ? L('Sering dipakai', 'Frequently used') : names[i]} aria-label={i < 0 ? L('Sering dipakai', 'Frequently used') : names[i]}>{i < 0 ? <Icon name="clock" size={17} /> : TABS[i]}</button>
        ))}
      </div>
      <div className="emo-grid" ref={grid}>
        {shown.map(item)}
        {first && data && <><b className="emo-title">{names[0]}</b>{data[0].map((e) => item(e.c))}</>}
        {!shown.length && <p className="small muted">{err ? L('Daftar emoji gagal dimuat. Tutup lalu buka lagi.', 'Emoji list failed to load. Close and open it again.') : data ? L('Tidak ada emoji yang cocok.', 'No matching emoji.') : L('Memuat…', 'Loading…')}</p>}
      </div>
    </div>
  )
}

// ----- Menyisipkan ke kolom -----
type FieldEl = HTMLInputElement | HTMLTextAreaElement | HTMLElement
const isText = (el: FieldEl): el is HTMLInputElement | HTMLTextAreaElement => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
// Kolom yang isinya bukan kalimat (email, sandi, angka, link, pencarian, kode) tidak diberi tombol emoji
function eligible(t: EventTarget | null): FieldEl | null {
  const el = t as HTMLElement | null
  if (!el?.closest?.('.shell') || el.closest('[data-no-emoji]')) return null
  if (el instanceof HTMLTextAreaElement) return el.readOnly || el.disabled ? null : el
  if (el instanceof HTMLInputElement) return ['text', ''].includes(el.type) && !el.inputMode && !el.readOnly && !el.disabled && !el.hasAttribute('list') ? el : null
  return el.isContentEditable && el.getAttribute('role') === 'textbox' ? el : null
}
export function insertText(el: FieldEl, text: string, range?: Range | null): boolean {
  if (!el.isConnected) return false
  if (isText(el)) {
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a
    if (el.maxLength > 0 && el.value.length - (b - a) + text.length > el.maxLength) return false
    el.focus({ preventScroll: true })
    el.setSelectionRange(a, b)
    // execCommand menjaga riwayat Ctrl+Z; setter bawaan = cadangan yang tetap terbaca React
    if (document.execCommand('insertText', false, text)) return true
    const next = el.value.slice(0, a) + text + el.value.slice(b)
    Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(el, next)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.setSelectionRange(a + text.length, a + text.length)
    return true
  }
  el.focus({ preventScroll: true })
  const sel = window.getSelection()
  if (sel && range && el.contains(range.startContainer)) { sel.removeAllRanges(); sel.addRange(range) }
  else if (sel && !(sel.rangeCount && el.contains(sel.anchorNode))) { sel.selectAllChildren(el); sel.collapseToEnd() }
  return document.execCommand('insertText', false, text)
}

// Letak panel: di bawah tombol bila muat, kalau tidak di atasnya; selalu di dalam area yang terlihat (di atas keyboard HP)
const W = 316, H = 330
function place(r: { left: number; right: number; top: number; bottom: number }): CSSProperties {
  const vv = window.visualViewport
  const top = vv?.offsetTop || 0, vh = vv?.height || window.innerHeight, vw = window.innerWidth
  const below = top + vh - r.bottom - 12, above = r.top - top - 12
  const down = below >= H || below >= above
  const h = Math.max(170, Math.min(H, down ? below : above))
  return { left: Math.max(8, Math.min(r.right - W, vw - W - 8)), height: h, width: Math.min(W, vw - 16), top: Math.max(top + 4, Math.min(down ? r.bottom + 6 : r.top - 6 - h, top + vh - h - 4)) }
}

// Tombol emoji di bilah alat sendiri (kolom balas Inbox)
export function EmojiButton({ target, className = 'ib-icon' }: { target: () => HTMLTextAreaElement | null; className?: string }) {
  const btn = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<CSSProperties | null>(null)
  const name = L('Tambah emoji', 'Add emoji')
  return <>
    <button ref={btn} type="button" className={className + (at ? ' on' : '')} onMouseDown={hold} onClick={() => setAt(at ? null : place(btn.current!.getBoundingClientRect()))} aria-label={name} title={name} aria-expanded={!!at}><Icon name="smile" size={20} /></button>
    {at && <Pop style={at} anchor={btn} onClose={() => setAt(null)}><EmojiPanel onPick={(c) => { const el = target(); if (el) insertText(el, c) }} /></Pop>}
  </>
}
function Pop({ style, anchor, onClose, children }: { style: CSSProperties; anchor: React.RefObject<HTMLElement>; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const down = (e: Event) => { const t = e.target as Node; if (!box.current?.contains(t) && !anchor.current?.contains(t)) close.current() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close.current() } }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', esc, true) }
  }, [anchor])
  return createPortal(<div className="emo-pop" ref={box} style={style}>{children}</div>, document.body)
}

export function EmojiDock() {
  const [el, setEl] = useState<FieldEl | null>(null)
  const [pos, setPos] = useState<{ x: number; y: number; on: boolean }>({ x: 0, y: 0, on: false })
  const [pop, setPop] = useState<CSSProperties | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const range = useRef<Range | null>(null)
  const open = useRef(false)
  open.current = !!pop

  useEffect(() => {
    const inDock = (n: EventTarget | null) => !!(n as HTMLElement | null)?.closest?.('.emo-pop, .emo-btn')
    const focus = (e: FocusEvent) => {
      if (inDock(e.target)) return
      const f = eligible(e.target)
      setEl((cur) => { if (f !== cur) setPop(null); return f })
    }
    const blur = (e: FocusEvent) => { if (!open.current && !inDock(e.relatedTarget)) setEl(null) }
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', blur)
    return () => { document.removeEventListener('focusin', focus); document.removeEventListener('focusout', blur) }
  }, [])

  // Kolom contenteditable: posisi kursor terakhir diingat, karena mengetik di pencarian emoji memindahkan seleksi
  useEffect(() => {
    if (!el || isText(el)) return
    const save = () => { const s = window.getSelection(); if (s?.rangeCount && el.contains(s.anchorNode)) range.current = s.getRangeAt(0).cloneRange() }
    range.current = null
    save()
    document.addEventListener('selectionchange', save)
    return () => document.removeEventListener('selectionchange', save)
  }, [el])

  // Selama kolom aktif, tombol menempel di pojok kanan kolom (halaman bisa digulir, tinggi kolom bisa berubah)
  useLayoutEffect(() => {
    if (!el) return
    let id = 0
    const tick = () => {
      if (!el.isConnected || (isText(el) && (el.disabled || el.readOnly))) { setEl(null); setPop(null); return }
      const r = el.getBoundingClientRect()
      const x = Math.round(r.right - 34 - (el.offsetWidth - el.clientWidth > 6 ? el.offsetWidth - el.clientWidth - 2 : 0))
      const y = Math.round(el instanceof HTMLInputElement ? r.top + r.height / 2 - 14 : r.top + 5)
      // Tergulir keluar atau tertutup elemen lain: tombol ikut hilang
      const top = document.elementsFromPoint(x + 14, y + 14).find((n) => !n.closest('.emo-btn, .emo-pop'))
      const on = !!top && (top === el || el.contains(top)) && r.width > 90
      setPos((p) => (p.x === x && p.y === y && p.on === on ? p : { x, y, on }))
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(id)
  }, [el])

  if (!el || (!pos.on && !pop)) return null
  const name = L('Tambah emoji', 'Add emoji')
  return createPortal(<>
    {pos.on && <button ref={btn} type="button" className={'emo-btn' + (pop ? ' on' : '')} style={{ left: pos.x, top: pos.y }} tabIndex={-1} onMouseDown={hold} aria-label={name} title={name} aria-expanded={!!pop}
      onClick={() => setPop(pop ? null : place({ left: pos.x, right: pos.x + 28, top: pos.y, bottom: pos.y + 28 }))}><Icon name="smile" size={18} /></button>}
    {pop && <Pop style={pop} anchor={btn} onClose={() => { setPop(null); if (!el.contains(document.activeElement)) setEl(null) }}><EmojiPanel onPick={(c) => insertText(el, c, range.current)} /></Pop>}
  </>, document.body)
}
