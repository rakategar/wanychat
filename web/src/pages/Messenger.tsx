import { useEffect, useState } from 'react'
import { api, type FacebookPage, type MessengerCfg } from '../api'
import { Field, Loader, Segmented, Spinner, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { TemplateInput, VARS } from '../components/TemplateInput'
import { byLang, L } from '../i18n'

// Profil Messenger Page: tombol Mulai + pesan selamat datang, ice breaker, menu tetap, jeda saat admin membalas.
// Disimpan ke Wanychat dan langsung dipasang ke Messenger (Messenger Profile API) lewat aksi fb.messenger.save.
const PAUSE = byLang(() => [
  { value: '0', label: L('Tidak dijeda', 'No pause') }, { value: '30', label: L('30 menit', '30 minutes') }, { value: '60', label: L('1 jam', '1 hour') },
  { value: '360', label: L('6 jam', '6 hours') }, { value: '1440', label: L('24 jam', '24 hours') },
])
const normalize = (c?: Partial<MessengerCfg>): MessengerCfg => ({
  greeting: c?.greeting || '', welcome: c?.welcome || '',
  ice: Array.isArray(c?.ice) ? c.ice : [], menu: Array.isArray(c?.menu) ? c.menu : [],
  pause_min: c?.pause_min === undefined || c?.pause_min === null ? 60 : Number(c.pause_min),
})

interface Status { page: FacebookPage; subscribed: boolean | null; error: string }

export default function MessengerSettings({ page }: { page: FacebookPage }) {
  const toast = useToast()
  const [cfg, setCfg] = useState<MessengerCfg | null>(null)
  const [subscribed, setSubscribed] = useState<boolean | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    // Ambil dari server (bukan dari data Beranda yang mungkin sudah usang)
    api<Status>('fb.status', { type: 'facebook' })
      .then((st) => { setCfg(normalize(st.page?.messenger)); setSubscribed(st.subscribed) })
      .catch((e) => { setCfg(normalize(page.messenger)); toast((e as Error).message, 'error') })
  }, [page.page_id, toast]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!cfg) return <Loader />
  const set = <K extends keyof MessengerCfg>(k: K, v: MessengerCfg[K]) => setCfg((c) => c && { ...c, [k]: v })
  const setIce = (i: number, f: 'q' | 'reply', v: string) => set('ice', cfg.ice.map((x, j) => (j === i ? { ...x, [f]: v } : x)))
  const setMenu = (i: number, f: 'title' | 'type' | 'reply' | 'url', v: string) => set('menu', cfg.menu.map((x, j) => (j === i ? { ...x, [f]: v } : x)))

  const save = async () => {
    setError('')
    if (cfg.ice.some((x) => !x.q.trim() || !x.reply.trim())) return setError(L('Setiap ice breaker butuh pertanyaan dan balasan.', 'Every ice breaker needs a question and a reply.'))
    if (cfg.menu.some((x) => !x.title.trim())) return setError(L('Setiap item menu butuh judul.', 'Every menu item needs a title.'))
    if (cfg.menu.some((x) => (x.type === 'url' ? !/^https:\/\//i.test(x.url.trim()) : !x.reply.trim()))) return setError(L('Item menu "Buka link" butuh alamat https://, item "Balas teks" butuh balasan.', 'An "Open link" menu item needs an https:// address, and a "Text reply" item needs a reply.'))
    setBusy('save')
    try {
      const r = await api<{ page: FacebookPage }>('fb.messenger.save', { type: 'facebook', messenger: cfg })
      setCfg(normalize(r.page.messenger))
      toast(L('Profil Messenger tersimpan dan terpasang di Page.', 'Messenger profile saved and live on the Page.'))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  const resubscribe = async () => {
    setBusy('sub')
    try { await api('fb.subscribe', { type: 'facebook' }); setSubscribed(true); toast(L('Webhook Page diperbarui.', 'Page webhook updated.')) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Messenger</h1>
          <p>{L('Tombol Mulai + pesan selamat datang, pertanyaan cepat (ice breaker), menu, dan jeda otomatis saat admin membalas sendiri.', 'Get Started button + welcome message, quick questions (ice breakers), menu, and an automatic pause when an admin replies in person.')}</p>
        </div>
        <button className="btn primary" onClick={save} disabled={!!busy}>{busy === 'save' ? <Spinner /> : L('Simpan & pasang', 'Save & apply')}</button>
      </div>

      {subscribed === false && (
        <div className="callout yellow row" style={{ marginBottom: 20, justifyContent: 'space-between' }}>
          <span>{L('Webhook Page ini perlu diperbarui supaya tombol Mulai, link m.me, dan jeda admin berfungsi.', 'This Page\'s webhook needs an update so the Get Started button, m.me links, and admin pause work.')}</span>
          <button className="btn sm" onClick={resubscribe} disabled={!!busy}>{busy === 'sub' ? <Spinner /> : L('Perbarui', 'Update')}</button>
        </div>
      )}
      {error && <div className="callout pink" role="alert" style={{ marginBottom: 20 }}>{error}</div>}

      <div className="grid two">
        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>{L('Selamat datang', 'Welcome')}</h2>
          <Field label={L('Pesan selamat datang', 'Welcome message')} hint={L('Dikirim saat orang menekan tombol Mulai di percakapan baru. Kosongkan jika tidak perlu.', 'Sent when someone taps Get Started in a new chat. Leave empty if you do not need it.')}>
            <TemplateInput label={L('Pesan selamat datang', 'Welcome message')} value={cfg.welcome} vars={VARS.fb} onChange={(v) => set('welcome', v)} placeholder={L('Hai kak! Pilih pertanyaan di bawah atau ketik pesanmu.', 'Hi there! Pick a question below or type your message.')} />
          </Field>
        </section>

        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>{L('Jeda saat admin membalas', 'Pause when an admin replies')}</h2>
          <Field label={L('Jeda automasi', 'Pause automations')} hint={L('Begitu admin membalas manual dari Inbox Page, automasi Messenger untuk orang itu diam selama waktu ini (keyword DM, menu, tombol, follow-up). Automasi komentar tetap jalan.', 'As soon as an admin replies by hand from the Page Inbox, Messenger automations for that person stay quiet for this long (DM keywords, menu, buttons, follow-ups). Comment automations keep running.')}>
            <select className="input" value={String(cfg.pause_min)} onChange={(e) => set('pause_min', Number(e.target.value))} style={{ maxWidth: 220 }}>
              {PAUSE.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </Field>
          <p className="hint" style={{ margin: 0 }}>{L('Jika Page memakai balasan instan Meta Business Suite, balasan itu juga terhitung sebagai admin. Pilih "Tidak dijeda" bila automasi jadi terhenti.', 'If the Page uses Meta Business Suite instant replies, those count as an admin too. Choose "No pause" if your automations stop because of it.')}</p>
        </section>

        <section className="card stack">
          <div className="row between">
            <h2 className="card-title" style={{ margin: 0 }}>Ice breaker</h2>
            <button className="btn sm" disabled={cfg.ice.length >= 4} onClick={() => set('ice', [...cfg.ice, { q: '', reply: '' }])}><Icon name="plus" size={14} />{L(' Tambah', ' Add')}</button>
          </div>
          <p className="hint" style={{ margin: 0 }}>{L('Maksimal 4 pertanyaan yang muncul di percakapan baru. Saat diketuk, balasannya dikirim otomatis.', 'Up to 4 questions shown in new chats. When tapped, the reply is sent automatically.')}</p>
          {cfg.ice.length === 0 && <p className="small muted" style={{ margin: 0 }}>{L('Belum ada ice breaker.', 'No ice breakers yet.')}</p>}
          {cfg.ice.map((x, i) => (
            <div key={x.id || 'n' + i} className="stack" style={{ gap: 8, paddingTop: 10, borderTop: '1px solid var(--n100)' }}>
              <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
                <input className="input" maxLength={80} value={x.q} onChange={(e) => setIce(i, 'q', e.target.value)} placeholder={L('Pertanyaan, mis. Jam buka?', 'Question, e.g. Opening hours?')} aria-label={L(`Pertanyaan ${i + 1}`, `Question ${i + 1}`)} />
                <button className="btn sm danger" onClick={() => set('ice', cfg.ice.filter((_, j) => j !== i))} aria-label={L('Hapus ice breaker', 'Delete ice breaker')}><Icon name="trash" size={14} /></button>
              </div>
              <textarea className="input" rows={2} value={x.reply} onChange={(e) => setIce(i, 'reply', e.target.value)} placeholder={L('Balasan otomatis', 'Automatic reply')} aria-label={L(`Balasan ${i + 1}`, `Reply ${i + 1}`)} />
            </div>
          ))}
        </section>

        <section className="card stack">
          <div className="row between">
            <h2 className="card-title" style={{ margin: 0 }}>Menu</h2>
            <button className="btn sm" disabled={cfg.menu.length >= 5} onClick={() => set('menu', [...cfg.menu, { title: '', type: 'reply', reply: '', url: '' }])}><Icon name="plus" size={14} />{L(' Tambah', ' Add')}</button>
          </div>
          <p className="hint" style={{ margin: 0 }}>{L('Menu tetap di samping kolom ketik Messenger (maksimal 5): balas teks atau buka link.', 'The persistent menu next to the Messenger text box (up to 5): text reply or open link.')}</p>
          {cfg.menu.length === 0 && <p className="small muted" style={{ margin: 0 }}>{L('Belum ada menu.', 'No menu yet.')}</p>}
          {cfg.menu.map((x, i) => (
            <div key={x.id || 'n' + i} className="stack" style={{ gap: 8, paddingTop: 10, borderTop: '1px solid var(--n100)' }}>
              <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
                <input className="input" maxLength={30} value={x.title} onChange={(e) => setMenu(i, 'title', e.target.value)} placeholder={L('Judul, mis. Alamat toko', 'Title, e.g. Store address')} aria-label={L(`Judul menu ${i + 1}`, `Menu title ${i + 1}`)} />
                <button className="btn sm danger" onClick={() => set('menu', cfg.menu.filter((_, j) => j !== i))} aria-label={L('Hapus menu', 'Delete menu item')}><Icon name="trash" size={14} /></button>
              </div>
              <Segmented<'reply' | 'url'> value={x.type} onChange={(v) => setMenu(i, 'type', v)} options={[{ value: 'reply', label: L('Balas teks', 'Text reply') }, { value: 'url', label: L('Buka link', 'Open link') }]} />
              {x.type === 'url'
                ? <input className="input" type="url" value={x.url} onChange={(e) => setMenu(i, 'url', e.target.value.trim())} placeholder="https://…" aria-label={L(`Link menu ${i + 1}`, `Menu link ${i + 1}`)} />
                : <textarea className="input" rows={2} value={x.reply} onChange={(e) => setMenu(i, 'reply', e.target.value)} placeholder={L('Balasan otomatis', 'Automatic reply')} aria-label={L(`Balasan menu ${i + 1}`, `Menu reply ${i + 1}`)} />}
            </div>
          ))}
        </section>
      </div>
      <p className="hint" style={{ marginTop: 16 }}>{L('Perubahan ice breaker dan menu bisa butuh beberapa menit sampai terlihat di aplikasi Messenger.', 'Changes to ice breakers and the menu can take a few minutes to show in the Messenger app.')}</p>
    </>
  )
}
