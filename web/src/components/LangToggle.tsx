import { L, setLang, useLang } from '../i18n'
import type { Lang } from '../i18n'

const NAMES: Record<Lang, string> = { id: 'Bahasa Indonesia', en: 'English' }

// Sakelar bahasa tampilan dasbor. Isi automasi, produk, dan chat milik pengguna tidak ikut diterjemahkan.
export function LangToggle({ full }: { full?: boolean }) {
  const lang = useLang()
  return (
    <div className="seg lang-seg" role="group" aria-label={L('Bahasa tampilan', 'Display language')}>
      {(['id', 'en'] as const).map((l) => (
        <button key={l} type="button" lang={l} className={lang === l ? 'on' : ''} aria-pressed={lang === l} aria-label={NAMES[l]} title={NAMES[l]} onClick={() => setLang(l)}>
          {full ? NAMES[l] : l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
