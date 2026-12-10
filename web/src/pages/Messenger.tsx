import { useEffect, useState } from 'react'
import { api, type FacebookPage, type MessengerCfg } from '../api'
import { Field, Loader, Segmented, Spinner, useToast } from '../components/ui'
import { Icon } from '../components/Icon'

// Profil Messenger Page: sapaan, tombol Mulai + pesan selamat datang, ice breaker, menu tetap, jeda saat admin membalas.
// Disimpan ke Wanychat dan langsung dipasang ke Messenger (Messenger Profile API) lewat aksi fb.messenger.save.
const PAUSE = [
  { value: '0', label: 'Tidak dijeda' }, { value: '30', label: '30 menit' }, { value: '60', label: '1 jam' },
  { value: '360', label: '6 jam' }, { value: '1440', label: '24 jam' },
]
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
    if (cfg.ice.some((x) => !x.q.trim() || !x.reply.trim())) return setError('Setiap ice breaker butuh pertanyaan dan balasan.')
    if (cfg.menu.some((x) => !x.title.trim())) return setError('Setiap item menu butuh judul.')
    if (cfg.menu.some((x) => (x.type === 'url' ? !/^https:\/\//i.test(x.url.trim()) : !x.reply.trim()))) return setError('Item menu "Buka link" butuh alamat https://, item "Balas teks" butuh balasan.')
    setBusy('save')
    try {
      const r = await api<{ page: FacebookPage }>('fb.messenger.save', { type: 'facebook', messenger: cfg })
      setCfg(normalize(r.page.messenger))
      toast('Profil Messenger tersimpan dan terpasang di Page.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  const resubscribe = async () => {
    setBusy('sub')
    try { await api('fb.subscribe', { type: 'facebook' }); setSubscribed(true); toast('Webhook Page diperbarui.') } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Messenger</h1>
          <p>Sapaan, tombol Mulai, pertanyaan cepat (ice breaker), menu, dan jeda otomatis saat admin membalas sendiri.</p>
        </div>
        <button className="btn primary" onClick={save} disabled={!!busy}>{busy === 'save' ? <Spinner /> : 'Simpan & pasang'}</button>
      </div>

      {subscribed === false && (
        <div className="callout yellow row" style={{ marginBottom: 20, justifyContent: 'space-between' }}>
          <span>Webhook Page ini perlu diperbarui supaya tombol Mulai, link m.me, dan jeda admin berfungsi.</span>
          <button className="btn sm" onClick={resubscribe} disabled={!!busy}>{busy === 'sub' ? <Spinner /> : 'Perbarui'}</button>
        </div>
      )}
      {error && <div className="callout pink" role="alert" style={{ marginBottom: 20 }}>{error}</div>}

      <div className="grid two">
        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>Sapaan & selamat datang</h2>
          <Field label="Sapaan" hint={`Tampil di layar chat sebelum orang mulai mengobrol. {{user_first_name}} = nama depan. ${cfg.greeting.length}/160`}>
            <textarea className="input" rows={2} maxLength={160} value={cfg.greeting} onChange={(e) => set('greeting', e.target.value)} placeholder="Halo {{user_first_name}}! Ada yang bisa kami bantu?" />
          </Field>
          <Field label="Pesan selamat datang" hint="Dikirim saat orang menekan tombol Mulai di percakapan baru. {nama} = nama profil. Kosongkan jika tidak perlu.">
            <textarea className="input" rows={3} value={cfg.welcome} onChange={(e) => set('welcome', e.target.value)} placeholder="Hai {nama}! Pilih pertanyaan di bawah atau ketik pesanmu." />
          </Field>
        </section>

        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>Jeda saat admin membalas</h2>
          <Field label="Jeda automasi" hint="Begitu admin membalas manual dari Inbox Page, automasi Messenger untuk orang itu diam selama waktu ini (keyword DM, menu, tombol, follow-up). Automasi komentar tetap jalan.">
            <select className="input" value={String(cfg.pause_min)} onChange={(e) => set('pause_min', Number(e.target.value))} style={{ maxWidth: 220 }}>
              {PAUSE.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </Field>
          <p className="hint" style={{ margin: 0 }}>Jika Page memakai balasan instan Meta Business Suite, balasan itu juga terhitung sebagai admin. Pilih "Tidak dijeda" bila automasi jadi terhenti.</p>
        </section>

        <section className="card stack">
          <div className="row between">
            <h2 className="card-title" style={{ margin: 0 }}>Ice breaker</h2>
            <button className="btn sm" disabled={cfg.ice.length >= 4} onClick={() => set('ice', [...cfg.ice, { q: '', reply: '' }])}><Icon name="plus" size={14} /> Tambah</button>
          </div>
          <p className="hint" style={{ margin: 0 }}>Maksimal 4 pertanyaan yang muncul di percakapan baru. Saat diketuk, balasannya dikirim otomatis.</p>
          {cfg.ice.length === 0 && <p className="small muted" style={{ margin: 0 }}>Belum ada ice breaker.</p>}
          {cfg.ice.map((x, i) => (
            <div key={x.id || 'n' + i} className="stack" style={{ gap: 8, paddingTop: 10, borderTop: '1px solid var(--n100)' }}>
              <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
                <input className="input" maxLength={80} value={x.q} onChange={(e) => setIce(i, 'q', e.target.value)} placeholder="Pertanyaan, mis. Jam buka?" aria-label={`Pertanyaan ${i + 1}`} />
                <button className="btn sm danger" onClick={() => set('ice', cfg.ice.filter((_, j) => j !== i))} aria-label="Hapus ice breaker"><Icon name="trash" size={14} /></button>
              </div>
              <textarea className="input" rows={2} value={x.reply} onChange={(e) => setIce(i, 'reply', e.target.value)} placeholder="Balasan otomatis" aria-label={`Balasan ${i + 1}`} />
            </div>
          ))}
        </section>

        <section className="card stack">
          <div className="row between">
            <h2 className="card-title" style={{ margin: 0 }}>Menu</h2>
            <button className="btn sm" disabled={cfg.menu.length >= 5} onClick={() => set('menu', [...cfg.menu, { title: '', type: 'reply', reply: '', url: '' }])}><Icon name="plus" size={14} /> Tambah</button>
          </div>
          <p className="hint" style={{ margin: 0 }}>Menu tetap di samping kolom ketik Messenger (maksimal 5): balas teks atau buka link.</p>
          {cfg.menu.length === 0 && <p className="small muted" style={{ margin: 0 }}>Belum ada menu.</p>}
          {cfg.menu.map((x, i) => (
            <div key={x.id || 'n' + i} className="stack" style={{ gap: 8, paddingTop: 10, borderTop: '1px solid var(--n100)' }}>
              <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
                <input className="input" maxLength={30} value={x.title} onChange={(e) => setMenu(i, 'title', e.target.value)} placeholder="Judul, mis. Alamat toko" aria-label={`Judul menu ${i + 1}`} />
                <button className="btn sm danger" onClick={() => set('menu', cfg.menu.filter((_, j) => j !== i))} aria-label="Hapus menu"><Icon name="trash" size={14} /></button>
              </div>
              <Segmented<'reply' | 'url'> value={x.type} onChange={(v) => setMenu(i, 'type', v)} options={[{ value: 'reply', label: 'Balas teks' }, { value: 'url', label: 'Buka link' }]} />
              {x.type === 'url'
                ? <input className="input" type="url" value={x.url} onChange={(e) => setMenu(i, 'url', e.target.value.trim())} placeholder="https://…" aria-label={`Link menu ${i + 1}`} />
                : <textarea className="input" rows={2} value={x.reply} onChange={(e) => setMenu(i, 'reply', e.target.value)} placeholder="Balasan otomatis" aria-label={`Balasan menu ${i + 1}`} />}
            </div>
          ))}
        </section>
      </div>
      <p className="hint" style={{ marginTop: 16 }}>Perubahan sapaan, ice breaker, dan menu bisa butuh beberapa menit sampai terlihat di aplikasi Messenger.</p>
    </>
  )
}
