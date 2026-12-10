import { Icon } from './Icon'
import { cloneElement, createContext, isValidElement, useCallback, useContext, useId, useState, type ReactElement, type ReactNode } from 'react'

// Label otomatis terhubung ke input tunggal di dalamnya (aksesibilitas & klik label)
export function Field(props: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  const auto = useId()
  const child = props.children
  const single = isValidElement(child) && ['input', 'textarea', 'select'].includes(child.type as string)
  const id = props.htmlFor || (single ? ((child as ReactElement<{ id?: string }>).props.id || auto) : undefined)
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      {single && !props.htmlFor ? cloneElement(child as ReactElement<{ id?: string }>, { id }) : child}
      {props.hint && <p className="hint">{props.hint}</p>}
    </div>
  )
}

export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span className="track" aria-hidden />
      {props.label && <span>{props.label}</span>}
    </label>
  )
}

export function Segmented<T extends string>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={props.value === o.value}
          className={props.value === o.value ? 'on' : ''}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Spinner() {
  return <span className="spin" aria-label="memuat" />
}

// Maskot mengintip dari tepi atas card (kepala di atas garis, dua cakar menumpang di tepi). Card induk: position relative.
export function MascotPeek({ className = '' }: { className?: string }) {
  return (
    <span className={'mascot-peek ' + className} aria-hidden>
      <img className="head" src="/brand/maskot/peek-kepala.webp" alt="" width={240} height={223} loading="lazy" />
      <img className="paw l" src="/brand/maskot/peek-cakar-kiri.webp" alt="" width={80} height={55} loading="lazy" />
      <img className="paw r" src="/brand/maskot/peek-cakar-kanan.webp" alt="" width={80} height={57} loading="lazy" />
    </span>
  )
}

// Loader maskot (duduk menjilat cakar); versi diam untuk prefers-reduced-motion. full = satu layar penuh.
export function Loader({ label = 'Memuat…', full }: { label?: string; full?: boolean }) {
  return (
    <div className={'mascot-loader' + (full ? ' full' : '')} role="status" aria-live="polite">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcSet="/brand/maskot/loading-statis.webp" />
        <img src="/brand/maskot/loading.webp" width={112} height={112} alt="" />
      </picture>
      <span>{label}</span>
    </div>
  )
}

// Pola empty state ManyChat: ilustrasi, judul, teks, lalu tombol
export function Empty(props: { icon?: ReactNode; art?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  const icon = typeof props.icon === 'string' ? <Icon name={props.icon} size={44} stroke={1.5} /> : props.icon
  return (
    <div className="empty">
      {(props.art || icon) && <div className="big" aria-hidden>{props.art ? <img src={props.art} alt="" loading="lazy" /> : icon}</div>}
      <h3>{props.title}</h3>
      {props.children && <div className="muted">{props.children}</div>}
      {props.action && <div style={{ marginTop: 16 }}>{props.action}</div>}
    </div>
  )
}

export function Confirm(props: { title: string; body: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; tone?: 'danger' | 'primary' }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" onClick={props.onCancel}>
      <div className="card modal stack" onClick={(e) => e.stopPropagation()}>
        <h3 className="card-title">{props.title}</h3>
        <div className="muted">{props.body}</div>
        <div className="row modal-actions">
          <button className="btn" onClick={props.onCancel}>Batal</button>
          <button className={'btn ' + (props.tone === 'primary' ? 'dark' : 'danger')} onClick={props.onConfirm} autoFocus>{props.confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}

// ----- Toasts -----
type Toast = { id: number; text: string; kind: 'ok' | 'error' }
const ToastCtx = createContext<(text: string, kind?: Toast['kind']) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={'toast ' + (t.kind === 'error' ? 'error' : '')}><Icon name={t.kind === 'error' ? 'alert' : 'check'} size={16} /><span>{t.text}</span></div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

// Halaman panel di-scroll di dalam <main> (desktop) atau dokumen (HP)
export const scrollTop = () => { window.scrollTo(0, 0); document.getElementById('main')?.scrollTo(0, 0) }

// ----- Formatting -----
export function timeAgo(iso?: string | null) {
  if (!iso) return '-'
  const d = new Date(iso).getTime()
  const s = Math.round((Date.now() - d) / 1000)
  if (s < 0) {
    const m = Math.round(-s / 60)
    return m < 60 ? `dalam ${m} mnt` : `dalam ${Math.round(m / 60)} jam`
  }
  if (s < 60) return 'baru saja'
  if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export const EVENT_META: Record<string, { label: string; color: string; icon: string }> = {
  comment_in: { label: 'Komentar masuk', color: 'blue', icon: 'chat' },
  comment_reply: { label: 'Balas komentar', color: 'purple', icon: 'reply' },
  private_reply: { label: 'DM pertama', color: 'pink', icon: 'mail' },
  button_tap: { label: 'Tombol ditekan', color: 'yellow', icon: 'tap' },
  dm_in: { label: 'DM masuk', color: 'blue', icon: 'inbox' },
  dm_out: { label: 'DM terkirim', color: 'pink', icon: 'send' },
  ai_reply: { label: 'Balasan AI', color: 'green', icon: 'spark' },
  followup: { label: 'Follow-up', color: 'orange', icon: 'clock' },
  quota: { label: 'Kuota habis', color: 'orange', icon: 'stop' },
  security: { label: 'Keamanan', color: 'red', icon: 'shield' },
  tt_comment_in: { label: 'Komentar TikTok', color: 'blue', icon: 'chat' },
  tt_reply: { label: 'Balas komentar', color: 'purple', icon: 'reply' },
  tt_ai_reply: { label: 'Balasan AI', color: 'green', icon: 'spark' },
  tt_hide: { label: 'Disembunyikan', color: 'orange', icon: 'eyeoff' },
  tt_error: { label: 'Koneksi TikTok', color: 'red', icon: 'alert' },
  fb_hide: { label: 'Disembunyikan', color: 'orange', icon: 'eyeoff' },
  fb_like: { label: 'Disukai', color: 'pink', icon: 'heart' },
  ref_in: { label: 'Buka link m.me', color: 'green', icon: 'link' },
  menu_tap: { label: 'Menu / ice breaker', color: 'yellow', icon: 'tap' },
  admin_reply: { label: 'Admin membalas', color: 'purple', icon: 'user' },
  paused: { label: 'Automasi dijeda', color: 'orange', icon: 'clock' },
  post_published: { label: 'Posting terbit', color: 'green', icon: 'send' },
  post_failed: { label: 'Posting gagal', color: 'red', icon: 'send' },
}

export function Brand({ size = 20 }: { size?: number }) {
  return (
    <div className="brand" style={{ fontSize: size }}>
      <img className="brand-mark" src="/brand/wanychat.png" alt="" /> Wanychat
    </div>
  )
}

// Status log dalam bahasa manusia (bukan kode mentah ok/error)
export const STATUS_LABEL: Record<string, string> = { ok: 'Berhasil', error: 'Gagal', skipped: 'Dilewati' }
