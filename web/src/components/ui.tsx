import { Icon } from './Icon'
import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react'
import { byLang, L, locale } from '../i18n'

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
  return <span className="spin" aria-label={L('memuat', 'loading')} />
}

// Loader: logo Wanychat melayang naik-turun dengan bayangan (diam untuk prefers-reduced-motion). full = satu layar penuh.
export function Loader({ label = L('Memuat…', 'Loading…'), full }: { label?: string; full?: boolean }) {
  return (
    <div className={'logo-loader' + (full ? ' full' : '')} role="status" aria-live="polite">
      <span className="logo-float" aria-hidden><img src="/brand/maskot-bening.webp" width={88} height={88} alt="" /></span>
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
          <button className="btn" onClick={props.onCancel}>{L('Batal', 'Cancel')}</button>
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
    // Galat panjang (mis. alasan Page Facebook tidak dihubungkan) butuh waktu baca lebih lama: ±60 md per huruf, 6–15 detik
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? Math.min(15000, Math.max(6000, text.length * 60)) : 3000)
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
    return m < 60 ? L(`dalam ${m} mnt`, `in ${m} min`) : L(`dalam ${Math.round(m / 60)} jam`, `in ${Math.round(m / 60)} h`)
  }
  if (s < 60) return L('baru saja', 'just now')
  if (s < 3600) return L(`${Math.floor(s / 60)} mnt lalu`, `${Math.floor(s / 60)} min ago`)
  if (s < 86400) return L(`${Math.floor(s / 3600)} jam lalu`, `${Math.floor(s / 3600)} h ago`)
  return new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export const EVENT_META: Record<string, { label: string; color: string; icon: string }> = byLang(() => ({
  comment_in: { label: L('Komentar masuk', 'Comments in'), color: 'blue', icon: 'chat' },
  comment_reply: { label: L('Balas komentar', 'Comment reply'), color: 'purple', icon: 'reply' },
  private_reply: { label: L('DM pertama', 'First DM'), color: 'pink', icon: 'mail' },
  button_tap: { label: L('Tombol ditekan', 'Button taps'), color: 'yellow', icon: 'tap' },
  dm_in: { label: L('DM masuk', 'DMs in'), color: 'blue', icon: 'inbox' },
  dm_out: { label: L('DM terkirim', 'DMs sent'), color: 'pink', icon: 'send' },
  ai_reply: { label: L('Balasan AI', 'AI replies'), color: 'green', icon: 'spark' },
  followup: { label: 'Follow-up', color: 'orange', icon: 'clock' },
  quota: { label: L('Kuota habis', 'Quota used up'), color: 'orange', icon: 'stop' },
  security: { label: L('Keamanan', 'Security'), color: 'red', icon: 'shield' },
  tt_comment_in: { label: L('Komentar TikTok', 'TikTok comment'), color: 'blue', icon: 'chat' },
  tt_reply: { label: L('Balas komentar', 'Comment reply'), color: 'purple', icon: 'reply' },
  tt_ai_reply: { label: L('Balasan AI', 'AI replies'), color: 'green', icon: 'spark' },
  tt_hide: { label: L('Disembunyikan', 'Hidden'), color: 'orange', icon: 'eyeoff' },
  tt_error: { label: L('Koneksi TikTok', 'TikTok connection'), color: 'red', icon: 'alert' },
  tt_reply_hidden: { label: L('Balasan belum tampil', 'Reply not visible'), color: 'orange', icon: 'eyeoff' },
  tt_video_gone: { label: L('Video tidak tersedia', 'Video unavailable'), color: 'orange', icon: 'alert' },
  fb_hide: { label: L('Disembunyikan', 'Hidden'), color: 'orange', icon: 'eyeoff' },
  fb_like: { label: L('Disukai', 'Liked'), color: 'pink', icon: 'heart' },
  ref_in: { label: L('Buka link m.me', 'Opened m.me link'), color: 'green', icon: 'link' },
  menu_tap: { label: L('Menu / ice breaker', 'Menu / ice breaker'), color: 'yellow', icon: 'tap' },
  admin_reply: { label: L('Admin membalas', 'Admin replied'), color: 'purple', icon: 'user' },
  paused: { label: L('Automasi dijeda', 'Automation paused'), color: 'orange', icon: 'clock' },
  post_published: { label: L('Post terbit', 'Published posts'), color: 'green', icon: 'send' },
  post_failed: { label: L('Post gagal', 'Post failed'), color: 'red', icon: 'send' },
  ai_dm: { label: L('Balasan AI', 'AI replies'), color: 'green', icon: 'spark' },
  wa_status: { label: L('Gagal terkirim', 'Not delivered'), color: 'red', icon: 'alert' },
  order_new: { label: L('Pesanan baru', 'New order'), color: 'green', icon: 'bag' },
  order_proof: { label: L('Bukti bayar', 'Payment proof'), color: 'blue', icon: 'image' },
  order_error: { label: L('Pesanan', 'Orders'), color: 'orange', icon: 'bag' },
}))

export function Brand({ size = 20 }: { size?: number }) {
  return (
    <div className="brand" style={{ fontSize: size }}>
      <img className="brand-mark" src="/brand/logo-icon.png" alt="" /> Wanychat
    </div>
  )
}

// Status log dalam bahasa manusia (bukan kode mentah ok/error)
export const STATUS_LABEL: Record<string, string> = byLang(() => ({ ok: L('Berhasil', 'Success'), error: L('Gagal', 'Failed'), skipped: L('Dilewati', 'Skipped') }))

// Foto profil akun sosial. URL foto Instagram/Facebook/TikTok ditandatangani CDN dan kedaluwarsa
// (parameter oe= / x-expires=), jadi foto akun yang jarang dibuka bisa rusak sampai backend memperbaruinya.
// Komponen ini mencoba sumber cadangan (mis. foto publik Page Facebook) lalu jatuh ke inisial berwarna,
// sehingga tidak pernah tampil ikon gambar rusak.
const AV_COLORS = ['#7b5cf0', '#e0457b', '#ff9046', '#2f9e6b', '#3b82f6', '#a855f7', '#0ea5a4']
const avColor = (seed: string) => { let h = 0; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AV_COLORS[h % AV_COLORS.length] }
export function Avatar({ src, fallback, name = '', size, className = 'avatar', style }: { src?: string; fallback?: string; name?: string; size?: number; className?: string; style?: CSSProperties }) {
  const list = [src, fallback].filter((x): x is string => !!x)
  const [i, setI] = useState(0)
  useEffect(() => { setI(0) }, [src, fallback])
  const st: CSSProperties = { ...(size ? { width: size, height: size } : {}), ...style }
  if (i < list.length) {
    return <img className={className} style={st} src={list[i]} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" onError={() => setI((x) => x + 1)} />
  }
  const letter = name.replace(/^[@+\s]+/, '').slice(0, 1).toUpperCase()
  return <span className={className} style={{ ...st, background: name ? avColor(name) : undefined, fontSize: size ? Math.round(size * 0.42) : undefined }} aria-hidden>{letter}</span>
}
