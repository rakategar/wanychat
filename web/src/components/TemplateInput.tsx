import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react'
import { byLang, L } from '../i18n'

// Kolom pesan dengan variabel ({username}, {nama}) sebagai chip yang tidak bisa diketik atau diubah isinya.
// Chip diambil dari baris di bawah kolom: seret ke posisi yang diinginkan, atau klik untuk menyisipkan di posisi kursor.
// Nilai yang disimpan tetap teks biasa dengan token {username}/{nama}, diisi n8n saat mengirim
// (fill() di engine_process.js, tt_auto.js, wa_process.js).
export type VarKey = 'username' | 'nama'
export interface TplVar { key: VarKey; label: string; desc: string; hidden?: boolean }

// Arti token per kanal mengikuti fill() di n8n: Instagram & TikTok punya @handle; Facebook & WhatsApp hanya nama profil
// (di sana {username} dan {nama} sama-sama nama profil, jadi {username} hanya ditampilkan, tidak ditawarkan).
const AT: TplVar = byLang(() => ({ key: 'username', label: '@username', desc: L('mention, mis. @pembeli', 'mention, e.g. @buyer') }))
const HANDLE: TplVar = byLang(() => ({ key: 'nama', label: 'username', desc: L('tanpa @, mis. pembeli', 'without @, e.g. buyer') }))
const profile = (desc: string): TplVar[] => [
  { key: 'nama', label: L('nama profil', 'profile name'), desc },
  { key: 'username', label: L('nama profil', 'profile name'), desc, hidden: true },
]
export const VARS = byLang(() => ({
  igComment: [AT, HANDLE],
  igDm: [HANDLE, AT],
  tiktok: [AT, HANDLE],
  fb: profile(L('mis. Budi Santoso', 'e.g. Budi Santoso')),
  wa: profile(L('nama WhatsApp pelanggan', 'customer\'s WhatsApp name')),
} satisfies Record<string, TplVar[]>))

const MIME = 'application/x-wany-var'
const TOKENS = /\{(username|nama)\}/gi
const HAS_TOKEN = /\{(username|nama)\}/i
const ZW = /[\u200b\ufeff]/g
const ZWSP = '\u200b'

const isChip = (n: Node | null | undefined): n is HTMLElement => !!n && n.nodeType === 1 && !!(n as HTMLElement).dataset.var
const chipOf = (n: Node | null): HTMLElement | null => {
  const el = n && (n.nodeType === 1 ? (n as HTMLElement) : n.parentElement)
  return (el?.closest('[data-var]') as HTMLElement | null) || null
}

function makeChip(key: string, vars: TplVar[]) {
  const v = vars.find((x) => x.key === key)
  const el = document.createElement('span')
  el.className = 'var-chip in'
  el.contentEditable = 'false'
  el.draggable = true
  el.dataset.var = key
  el.title = v ? v.label + ': ' + v.desc : key
  el.textContent = v ? v.label : key
  return el
}

// Teks -> node: baris dipisah <br>, token jadi chip. Chip di ujung baris diberi spasi nol-lebar supaya kursor bisa berada
// setelahnya (dibuang lagi saat dibaca). trailing = tambahkan <br> penampung bila teks diakhiri baris kosong.
function build(text: string, vars: TplVar[], trailing: boolean) {
  const frag = document.createDocumentFragment()
  text.split('\n').forEach((line, i) => {
    if (i) frag.appendChild(document.createElement('br'))
    let at = 0
    for (const m of line.matchAll(TOKENS)) {
      if (m.index! > at) frag.appendChild(document.createTextNode(line.slice(at, m.index)))
      frag.appendChild(makeChip(m[1].toLowerCase(), vars))
      at = m.index! + m[0].length
    }
    if (at < line.length) frag.appendChild(document.createTextNode(line.slice(at)))
    if (isChip(frag.lastChild)) frag.appendChild(document.createTextNode(ZWSP))
  })
  if (trailing && text.endsWith('\n')) frag.appendChild(document.createElement('br'))
  return frag
}

function hasContentAfter(n: Node) {
  for (let x = n.nextSibling; x; x = x.nextSibling) {
    if (x.nodeType === 1 || (x.nodeType === 3 && (x.nodeValue || '').replace(ZW, '') !== '')) return true
  }
  return false
}

// Node -> teks. <br> terakhir dalam bloknya hanya penampung baris kosong (tidak dihitung), kecuali saat menyalin potongan.
function serialize(root: Node, keepTrailingBr = false) {
  let out = ''
  const walk = (parent: Node) => {
    for (let n = parent.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) out += (n.nodeValue || '').replace(ZW, '').replace(/\u00a0/g, ' ')
      else if (n.nodeType === 1) {
        const el = n as HTMLElement
        if (el.dataset.var) out += '{' + el.dataset.var + '}'
        else if (el.tagName === 'BR') { if (keepTrailingBr || hasContentAfter(el)) out += '\n' }
        else {
          if (/^(DIV|P|LI)$/.test(el.tagName) && out && !out.endsWith('\n')) out += '\n'
          walk(el)
        }
      }
    }
  }
  walk(root)
  return out
}

function setCaret(node: Node, offset: number) {
  const sel = window.getSelection()
  if (!sel) return
  const r = document.createRange()
  r.setStart(node, offset)
  r.collapse(true)
  sel.removeAllRanges()
  sel.addRange(r)
}

// Posisi sisip yang sah: di dalam kolom, tidak di dalam chip, dan tidak setelah <br> penampung terakhir
function fixRange(root: HTMLElement, range: Range) {
  const inChip = chipOf(range.startContainer)
  if (inChip && root.contains(inChip)) { range.setStartAfter(inChip); range.collapse(true) }
  if (!root.contains(range.startContainer)) { range.selectNodeContents(root); range.collapse(false) }
  if (range.collapsed && range.startContainer === root && range.startOffset === root.childNodes.length && root.lastChild?.nodeName === 'BR') {
    range.setStartBefore(root.lastChild)
    range.collapse(true)
  }
}

function insertChip(root: HTMLElement, range: Range, key: string, vars: TplVar[]) {
  fixRange(root, range)
  range.deleteContents()
  const chip = makeChip(key, vars)
  range.insertNode(chip)
  // Spasi otomatis supaya chip tidak menempel ke kata atau chip lain: "Halo|!" -> "Halo [nama]!"
  const prev = visible(chip, 'previousSibling')
  if (isChip(prev)) chip.before(document.createTextNode(' '))
  else if (prev && prev.nodeType === 3 && /[\p{L}\p{N}.,!?:]$/u.test((prev.nodeValue || '').replace(ZW, ''))) prev.nodeValue += ' '
  const after = visible(chip, 'nextSibling')
  if (isChip(after)) chip.after(document.createTextNode(' '))
  let next = chip.nextSibling
  if (next && next.nodeType === 3 && /^[\p{L}\p{N}]/u.test(next.nodeValue || '')) next.nodeValue = ' ' + next.nodeValue
  if (!next || next.nodeType !== 3) { next = document.createTextNode(ZWSP); chip.after(next) }
  setCaret(next, (next.nodeValue || '').startsWith(ZWSP) ? 1 : 0)
}

// Tetangga terdekat yang terlihat (melewati teks kosong / spasi nol-lebar)
function visible(n: Node, dir: 'previousSibling' | 'nextSibling'): Node | null {
  let x = n[dir]
  while (x && x.nodeType === 3 && (x.nodeValue || '').replace(ZW, '') === '') x = x[dir]
  return x
}

// Chip dipindah: hapus beserta spasi nol-lebar pengiringnya, dan rapikan spasi ganda / spasi di awal baris yang tertinggal
function removeChip(chip: HTMLElement) {
  let next = chip.nextSibling
  chip.remove()
  if (next && next.nodeType === 3 && (next.nodeValue || '').replace(ZW, '') === '' && !isChip(visible(next, 'previousSibling'))) {
    const n2 = next.nextSibling
    next.remove()
    next = n2
  }
  const prev = visible(next || chip, 'previousSibling')
  if (next && next.nodeType === 3 && (next.nodeValue || '').startsWith(' ')
    && (!prev || prev.nodeName === 'BR' || (prev.nodeType === 3 && /\s$/.test(prev.nodeValue || '')))) next.nodeValue = (next.nodeValue || '').slice(1)
}

function insertFragment(root: HTMLElement, range: Range, text: string, vars: TplVar[]) {
  fixRange(root, range)
  range.deleteContents()
  const frag = build(text, vars, false)
  const last = frag.lastChild
  range.insertNode(frag)
  if (!last) return
  if (last.nodeName === 'BR' && !hasContentAfter(last)) last.after(document.createElement('br'))
  const r = document.createRange()
  r.setStartAfter(last)
  r.collapse(true)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(r)
}

function lineBreak(root: HTMLElement) {
  const sel = window.getSelection()
  if (!sel?.rangeCount) return
  const range = sel.getRangeAt(0)
  fixRange(root, range)
  range.deleteContents()
  const br = document.createElement('br')
  range.insertNode(br)
  if (!hasContentAfter(br)) br.after(document.createElement('br'))
  const r = document.createRange()
  r.setStartAfter(br)
  r.collapse(true)
  sel.removeAllRanges()
  sel.addRange(r)
}

// Ada token yang diketik manual, atau elemen selain <br> & chip (mis. <div> dari tempelan)?
function needsTidy(root: Node): boolean {
  for (let n = root.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 3) { if (HAS_TOKEN.test(n.nodeValue || '')) return true }
    else if (n.nodeType === 1 && !isChip(n) && (n.nodeName !== 'BR')) return true
  }
  return false
}

const rangeAt = (x: number, y: number): Range | null => {
  const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null }
  if (d.caretRangeFromPoint) return d.caretRangeFromPoint(x, y)
  const p = d.caretPositionFromPoint?.(x, y)
  if (!p) return null
  const r = document.createRange()
  r.setStart(p.offsetNode, p.offset)
  r.collapse(true)
  return r
}

interface Props {
  value: string
  onChange: (v: string) => void
  vars: TplVar[]
  rows?: number
  placeholder?: string
  label?: string
  id?: string
  disabled?: boolean
  onFocus?: () => void
  onBlur?: () => void
}

export function TemplateInput({ value, onChange, vars, rows = 3, placeholder, label, id, disabled, onFocus, onBlur }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef<string | null>(null)
  const sig = useRef('')
  const dragging = useRef<HTMLElement | null>(null)
  // Posisi kursor terakhir di kolom: klik chip di bawah kolom membuat kolom kehilangan fokus, chip disisipkan di sini
  const saved = useRef<Range | null>(null)
  const [empty, setEmpty] = useState(!value)
  const varsSig = vars.map((v) => v.key + ':' + v.label).join('|')

  // Nilai dari luar (muat awal, ganti pemicu, template) digambar ulang; ketikan sendiri tidak (kursor tetap di tempat)
  useLayoutEffect(() => {
    const root = ref.current
    if (!root || (value === last.current && varsSig === sig.current)) return
    root.replaceChildren(build(value, vars, true))
    last.current = value
    sig.current = varsSig
    setEmpty(!value)
  }, [value, varsSig]) // eslint-disable-line react-hooks/exhaustive-deps

  const sync = () => {
    const root = ref.current
    if (!root) return
    const v = serialize(root)
    setEmpty(v === '')
    if (v !== last.current) { last.current = v; onChange(v) }
  }
  const syncRef = useRef(sync)
  syncRef.current = sync

  // Enter = baris baru (<br>), juga dari keyboard HP yang tidak mengirim keydown Enter
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const onBefore = (e: InputEvent) => {
      if (e.inputType !== 'insertParagraph') return
      e.preventDefault()
      lineBreak(root)
      syncRef.current()
    }
    const onSel = () => {
      const sel = window.getSelection()
      if (sel?.rangeCount && root.contains(sel.anchorNode)) saved.current = sel.getRangeAt(0).cloneRange()
    }
    root.addEventListener('beforeinput', onBefore)
    document.addEventListener('selectionchange', onSel)
    return () => { root.removeEventListener('beforeinput', onBefore); document.removeEventListener('selectionchange', onSel) }
  }, [])

  const insertVar = (key: VarKey) => {
    const root = ref.current
    if (!root || disabled) return
    const sel = window.getSelection()
    let range: Range
    if (sel?.rangeCount && root.contains(sel.anchorNode)) range = sel.getRangeAt(0)
    else if (saved.current && root.contains(saved.current.startContainer)) range = saved.current.cloneRange()
    else { range = document.createRange(); range.selectNodeContents(root); range.collapse(false) }
    root.focus({ preventScroll: true })
    insertChip(root, range, key, vars)
    sync()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Backspace tepat setelah chip di ujung baris: buang spasi nol-lebar dulu supaya chip terhapus dengan sekali tekan
    if (e.key !== 'Backspace') return
    const sel = window.getSelection()
    if (!sel?.isCollapsed || !sel.anchorNode || sel.anchorNode.nodeType !== 3) return
    const node = sel.anchorNode as Text
    const off = sel.anchorOffset
    if (off > 0 && (node.nodeValue || '')[off - 1] === ZWSP) {
      node.deleteData(off - 1, 1)
      setCaret(node, off - 1)
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    const root = ref.current
    const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    const sel = window.getSelection()
    if (!root || !text || !sel?.rangeCount) return
    // Teks satu baris tanpa variabel lewat execCommand supaya Ctrl+Z tetap berfungsi
    if (!text.includes('\n') && !HAS_TOKEN.test(text) && document.execCommand('insertText', false, text)) return
    insertFragment(root, sel.getRangeAt(0), text, vars)
    sync()
  }

  // Salin / potong: chip ikut tersalin sebagai token, jadi bisa ditempel lagi sebagai chip
  const copySel = (e: ClipboardEvent<HTMLDivElement>, cut: boolean) => {
    const sel = window.getSelection()
    if (!sel?.rangeCount || sel.isCollapsed) return
    e.preventDefault()
    e.clipboardData.setData('text/plain', serialize(sel.getRangeAt(0).cloneContents(), true))
    if (cut && !disabled) { sel.getRangeAt(0).deleteContents(); sync() }
  }

  const onDragStart = (e: DragEvent<HTMLDivElement>) => {
    const chip = chipOf(e.target as Node)
    if (!chip) return // seret teks biasa: perilaku bawaan browser
    e.dataTransfer.setData(MIME, chip.dataset.var!)
    e.dataTransfer.setData('text/plain', '{' + chip.dataset.var + '}')
    e.dataTransfer.effectAllowed = 'copyMove'
    dragging.current = chip
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    const root = ref.current
    if (!root) return
    e.preventDefault()
    const moving = dragging.current
    dragging.current = null
    if (disabled) return
    const key = e.dataTransfer.getData(MIME) as VarKey
    const text = key ? '' : e.dataTransfer.getData('text/plain').replace(/\r\n?/g, '\n')
    const range = rangeAt(e.clientX, e.clientY)
    if (!range || (!key && !text)) return
    if (moving && chipOf(range.startContainer) === moving) return // dijatuhkan di tempatnya sendiri
    root.focus({ preventScroll: true })
    if (key) {
      insertChip(root, range, key, vars)
      // Chip yang dipindah di dalam kolom yang sama: hapus yang lama (beserta spasi nol-lebar pengiringnya)
      if (moving && root.contains(moving)) removeChip(moving)
    } else insertFragment(root, range, text, vars)
    sync()
  }

  // Selesai mengetik: "{nama}" yang diketik manual / sisa format tempelan dirapikan jadi chip & <br>.
  // Hanya bila perlu, supaya posisi kursor tersimpan (untuk klik chip di bawah kolom) tetap berlaku.
  const blur = () => {
    const root = ref.current
    if (root) {
      const v = serialize(root)
      if (needsTidy(root)) root.replaceChildren(build(v, vars, true))
      if (v !== last.current) { last.current = v; onChange(v) }
    }
    onBlur?.()
  }

  const palette = vars.filter((v) => !v.hidden)
  return (
    <div className={'tpl' + (disabled ? ' disabled' : '')}>
      <div
        ref={ref}
        id={id}
        className={'input tpl-input' + (empty ? ' is-empty' : '')}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        aria-disabled={disabled || undefined}
        data-placeholder={placeholder}
        style={{ minHeight: rows * 20 + 16 }}
        onInput={sync}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onCopy={(e) => copySel(e, false)}
        onCut={(e) => copySel(e, true)}
        onDragStart={onDragStart}
        onDragEnd={() => { dragging.current = null }}
        onDrop={onDrop}
        onFocus={onFocus}
        onBlur={blur}
      />
      {palette.length > 0 && (
        <div className="tpl-vars">
          <span className="tpl-vars-label"><span className="fine">{L('Seret ke kolom atau klik:', 'Drag into the field or click:')}</span><span className="coarse">{L('Ketuk untuk menyisipkan:', 'Tap to insert:')}</span></span>
          {palette.map((v) => (
            <span className="tpl-var" key={v.key}>
              <button
                type="button"
                className="var-chip"
                draggable={!disabled}
                disabled={disabled}
                title={L(`Sisipkan ${v.label} (${v.desc})`, `Insert ${v.label} (${v.desc})`)}
                onClick={() => insertVar(v.key)}
                onDragStart={(e) => {
                  e.dataTransfer.setData(MIME, v.key)
                  e.dataTransfer.setData('text/plain', '{' + v.key + '}')
                  e.dataTransfer.effectAllowed = 'copy'
                }}
              >{v.label}</button>
              <span className="tpl-var-desc">{v.desc}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// Teks bertoken untuk tampilan saja (kartu automasi, pratinjau): token jadi chip kecil
export function TemplateText({ text, vars }: { text: string; vars: TplVar[] }) {
  const parts: (string | { key: string })[] = []
  let at = 0
  for (const m of text.matchAll(TOKENS)) {
    if (m.index! > at) parts.push(text.slice(at, m.index))
    parts.push({ key: m[1].toLowerCase() })
    at = m.index! + m[0].length
  }
  if (at < text.length) parts.push(text.slice(at))
  return (
    <>
      {parts.map((p, i) => (typeof p === 'string' ? <Fragment key={i}>{p}</Fragment>
        : <span key={i} className="var-chip in static">{vars.find((v) => v.key === p.key)?.label || p.key}</span>))}
    </>
  )
}
