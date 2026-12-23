import { useCallback, useEffect, useRef, useState } from 'react'
import type { Page } from '../App'
import { api, ApiError, emptyRule, switchAccount, type Billing, type Rule, type SocialAccount, type WhatsAppNumber } from '../api'
import { Confirm, Empty, Field, Loader, Segmented, Spinner, Switch, timeAgo, useToast } from '../components/ui'
import { TemplateInput, TemplateText, VARS } from '../components/TemplateInput'
import { Icon } from '../components/Icon'
import { ChannelLogo } from '../components/Connect'
import { ActivityLog } from './Activity'
import { OrdersCheck } from './RuleEditor'
import WaProfile from './WaProfile'

export type WaView = 'dashboard' | 'automations' | 'activity' | 'profile'

interface Status {
  connected: boolean
  ready: boolean
  whatsapp?: WhatsAppNumber
  profile: { display_phone_number?: string; verified_name?: string; quality_rating?: string; name_status?: string; messaging_limit_tier?: string; code_verification_status?: string; status?: string } | null
  error: string
  subscribed: boolean | null
  registered?: boolean | null // nomor sudah terdaftar di Cloud API (server lama: tidak ada, dihitung dari profile.status)
  health?: { code: number; entity: string; text: string }[] // hambatan kirim pesan menurut Meta
  active: boolean
  rules_used: number
  webhook_url: string
  own_app?: boolean
  verify_token?: string
}

// Jumlah nomor WhatsApp paket ini (server lama tanpa wa_limit: ikut jumlah akun)
export const waLimitOf = (b: Billing | null) => (b ? b.wa_limit ?? b.accounts_limit : 1)

const QUALITY: Record<string, [string, string]> = { GREEN: ['green', 'Kualitas tinggi'], YELLOW: ['yellow', 'Kualitas sedang'], RED: ['red', 'Kualitas rendah'] }

// Kanal WhatsApp Business (Cloud API resmi Meta): dasbor, automasi pesan, aktivitas
export default function WhatsAppPage({ wa, accounts, billing, view, go, reload }: {
  wa: WhatsAppNumber; accounts: SocialAccount[]; billing: Billing | null; view: WaView; go: (p: Page) => void; reload: () => Promise<unknown>
}) {
  const inactive = accounts.some((a) => a.type === 'whatsapp' && a.id === wa.phone_number_id && !a.active)
  const banner = inactive && (
    <div className="callout pink announce" role="status">
      {waLimitOf(billing) === 0
        ? <>Automasi nomor ini berhenti: WhatsApp hanya tersedia di paket Bisnis. Pesan masuk tetap tercatat, tapi tidak dibalas. <a href={'#/billing?plan=' + (billing?.wa_plan || 'bisnis')}>Upgrade ke Bisnis</a></>
        : <>Automasi nomor ini berhenti: paket {billing?.plan.name} hanya untuk {waLimitOf(billing)} nomor WhatsApp. Naikkan paket atau lepas nomor lain. <a href="#/billing">Lihat paket</a></>}
    </div>
  )
  if (view === 'automations') return <>{banner}<WaAutomations key={wa.phone_number_id} billing={billing} /></>
  if (view === 'activity') return <>{banner}<ActivityLog key={wa.phone_number_id} type="whatsapp" /></>
  if (view === 'profile') return <>{banner}<WaProfile key={wa.phone_number_id} wa={wa} /></>
  return <>{banner}<Dashboard wa={wa} billing={billing} go={go} reload={reload} /></>
}

function Dashboard({ wa, billing, go, reload }: { wa: WhatsAppNumber; billing: Billing | null; go: (p: Page) => void; reload: () => Promise<unknown> }) {
  const toast = useToast()
  const [st, setSt] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [pin, setPin] = useState<string | null>(null) // diisi hanya bila nomor sudah punya PIN dua langkah

  const load = useCallback(() => { api<Status>('wa.status').then(setSt).catch((e) => toast(e.message, 'error')) }, [toast])
  useEffect(load, [load])

  const subscribe = async () => {
    setBusy(true)
    try { await api('wa.subscribe'); toast('Webhook WhatsApp aktif.'); setSt((s) => s && { ...s, subscribed: true }) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const register = async () => {
    setBusy(true)
    try {
      await api('wa.register', { phone_number_id: wa.phone_number_id, ...(pin ? { pin } : {}) })
      setPin(null)
      toast('Nomor terdaftar di WhatsApp Cloud API.')
      load()
    } catch (e) {
      if (e instanceof ApiError && e.data?.need_pin) setPin((x) => x ?? '')
      toast((e as Error).message, 'error')
    } finally { setBusy(false) }
  }
  const w = st?.whatsapp || wa
  const broken = !!(st?.error || w.token_error)
  // Nomor hasil Embedded Signup harus didaftarkan ke Cloud API (status CONNECTED) sebelum bisa mengirim/menerima pesan
  const unregistered = st?.registered === undefined
    ? !!st?.profile?.status && !['CONNECTED', 'FLAGGED', 'RESTRICTED'].includes(st.profile.status)
    : st.registered === false
  const q = QUALITY[st?.profile?.quality_rating || w.quality || '']

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dasbor WhatsApp</h1>
          <p>Pesan WhatsApp Business dijawab otomatis lewat keyword, tombol, dan AI yang membaca katalog toko.</p>
        </div>
      </div>
      <div className="stack" style={{ gap: 20 }}>
        <section className="card tt-profile">
          <div className="row" style={{ flexWrap: 'nowrap', gap: 14 }}>
            <span className="avatar wa-avatar" style={{ width: 64, height: 64 }}><ChannelLogo type="whatsapp" size={34} /></span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }} className="ellipsis">{w.verified_name || w.display_phone}</div>
              <div className="muted small row" style={{ gap: 6 }}><ChannelLogo type="whatsapp" size={14} /> {w.display_phone || 'WhatsApp Business'} <a href="#/profile">Edit profil</a></div>
              {q && <div className="row small" style={{ gap: 8, marginTop: 4 }}><span className={'badge ' + q[0]}>{q[1]}</span>
                {st?.profile?.messaging_limit_tier && <span className="muted">Batas {st.profile.messaging_limit_tier.replace('TIER_', '').toLowerCase()} percakapan/hari</span>}</div>}
            </div>
          </div>
          <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
            {!st ? <Spinner />
              : broken ? <><span className="badge orange">Perlu dihubungkan ulang</span><a className="btn sm wa-btn" href="#/whatsapp">Perbarui token</a></>
              : unregistered ? <><span className="badge orange">Nomor belum terdaftar</span><button className="btn sm" onClick={register} disabled={busy}>{busy ? <Spinner /> : 'Daftarkan nomor'}</button></>
              : st.subscribed === false ? <><span className="badge orange">Webhook belum aktif</span><button className="btn sm" onClick={subscribe} disabled={busy}>{busy ? <Spinner /> : 'Aktifkan'}</button></>
              : <span className="badge green">● Terhubung</span>}
            {w.connected_at && <span className="small muted">Terhubung {timeAgo(w.connected_at)}</span>}
          </div>
        </section>
        {broken && <div className="callout pink" role="alert" style={{ margin: 0 }}>{st?.error || w.token_error}</div>}
        {pin !== null && unregistered && (
          <section className="card stack" style={{ maxWidth: 640 }}>
            <Field label="PIN verifikasi dua langkah nomor ini" hint="6 angka yang dulu dibuat untuk nomor ini. Lupa PIN? Matikan verifikasi dua langkah di WhatsApp Manager → Nomor telepon, lalu daftarkan lagi.">
              <input className="input" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="6 angka" />
            </Field>
            <div className="row"><button className="btn primary" disabled={busy || pin.length !== 6} onClick={register}>{busy ? <Spinner /> : 'Daftarkan nomor'}</button></div>
          </section>
        )}
        {!!st?.health?.length && (
          <div className="callout yellow" role="status" style={{ margin: 0 }}>
            <b>Catatan dari Meta untuk nomor ini</b>
            <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
              {st.health.map((h) => <li key={h.code + h.entity}>{h.text}</li>)}
            </ul>
          </div>
        )}

        <div className="grid three">
          {([['automations', 'flow', 'Automasi', `Keyword → balasan, tombol balasan cepat, dan AI yang menjawab stok & harga dari katalog.${st ? ` ${st.rules_used} automasi.` : ''}`],
            ['catalog', 'box', 'Katalog', 'Produk, harga, dan stok yang dipakai AI untuk menjawab pelanggan.'],
            ['activity', 'inbox', 'Aktivitas', 'Pesan masuk, balasan terkirim, dan pesan yang gagal terkirim.']] as const).map(([id, icon, title, desc]) => (
            <button key={id} className="card stack tt-shortcut" onClick={() => go(id)}>
              <b className="row" style={{ fontSize: 15, fontWeight: 600, gap: 8 }}><Icon name={icon} /> {title}<Icon name="right" size={16} className="push" /></b>
              <span className="small muted">{desc}</span>
            </button>
          ))}
        </div>

        {st?.own_app && (
          <section className="card stack">
            <div>
              <h2 className="card-title">Webhook app Meta kamu</h2>
              <p className="card-sub" style={{ margin: 0 }}>Nomor ini memakai app Meta milikmu. Pesan baru masuk ke Wanychat hanya bila webhook app itu (WhatsApp → Configuration)
                memakai alamat dan verify token ini, field <code>messages</code> aktif, dan app dalam mode Live.</p>
            </div>
            <span className="small muted">Callback URL</span><Copy value={st.webhook_url} />
            <span className="small muted">Verify token</span><Copy value={st.verify_token || ''} />
          </section>
        )}

        <AiSettings wa={w} billing={billing} reload={reload} />

        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>Aturan WhatsApp yang perlu diketahui</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
            <li>Bot hanya membalas dalam <b>24 jam</b> setelah pelanggan mengirim pesan (jendela layanan WhatsApp). Pesan di luar jendela butuh template yang disetujui Meta, belum didukung.</li>
            <li>Foto dari pelanggan yang punya pesanan belum lunas dianggap bukti bayar dan masuk ke menu <a href="#/orders">Pesanan</a>. Bot tidak pernah menyatakan lunas: pembayaran selalu kamu cek manual.</li>
            <li>Biaya: percakapan yang dimulai pelanggan gratis. Untuk pesan template (di luar 24 jam) Meta meminta metode pembayaran di WhatsApp Manager.</li>
            <li>Kalau pelanggan menanyakan cara bayar, AI menyebut rekening dari menu <a href="#/payments">Pembayaran</a> dan mengirim gambar QRIS bila ada.</li>
          </ul>
        </section>
      </div>
    </>
  )
}

function AiSettings({ wa, billing, reload }: { wa: WhatsAppNumber; billing: Billing | null; reload: () => Promise<unknown> }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [ai, setAi] = useState(wa.ai_enabled)
  const [persona, setPersona] = useState(wa.ai_persona)
  const canPersona = !billing || billing.plan.persona
  const save = async () => {
    setBusy(true)
    try {
      await api('settings.save', canPersona ? { type: 'whatsapp', ai_enabled: ai, ai_persona: persona } : { type: 'whatsapp', ai_enabled: ai })
      await reload()
      toast('Pengaturan AI tersimpan')
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <section className="card stack">
      <div>
        <h2 className="card-title">Balasan AI</h2>
        <p className="card-sub" style={{ margin: 0 }}>Menjawab pesan yang tidak cocok keyword, bila ada automasi yang menyalakan "Balasan AI".</p>
      </div>
      <Switch checked={ai} onChange={setAi} label={ai ? 'AI aktif di nomor ini' : 'AI dimatikan'} />
      <Field label="Gaya bahasa AI" hint={canPersona
        ? "Contoh: sapa dengan 'kak', maksimal 3 kalimat, tawarkan produk lain kalau stok habis."
        : <>Persona sendiri tersedia mulai paket Pro. Sekarang memakai gaya bawaan Wanychat. <a href="#/billing">Lihat paket</a></>}>
        <textarea className="input" rows={4} value={persona} disabled={!canPersona} onChange={(e) => setPersona(e.target.value)} />
      </Field>
      <div className="row"><button className="btn primary" disabled={busy} onClick={save}>{busy ? <Spinner /> : 'Simpan'}</button></div>
    </section>
  )
}

// ---------- Automasi pesan WhatsApp (keyword -> balasan / tombol, atau AI) ----------
const emptyWaRule = (): Rule => ({ ...emptyRule(), channel: 'dm', keywords: '', comment_replies: '', dm_message: '', dm_button_title: '', followup_enabled: false })

function WaAutomations({ billing }: { billing: Billing | null }) {
  const toast = useToast()
  const [rules, setRules] = useState<Rule[] | null>(null)
  const [editing, setEditing] = useState<Rule | null>(null)
  const [deleting, setDeleting] = useState<Rule | null>(null)
  const scope = { type: 'whatsapp' }

  const load = useCallback(() => {
    api<{ rules: Rule[] }>('rules.list', scope)
      .then((r) => setRules(r.rules.sort((a, b) => (b.id || 0) - (a.id || 0))))
      .catch((e) => { setRules([]); toast(e.message, 'error') })
  }, [toast]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load])

  const toggle = async (rule: Rule, active: boolean) => {
    setRules((rs) => rs && rs.map((r) => (r.id === rule.id ? { ...r, active } : r)))
    try { await api('rules.save', { ...scope, rule: { ...rule, active } }); toast(active ? `"${rule.name}" aktif` : `"${rule.name}" dimatikan`) }
    catch (e) { toast((e as Error).message, 'error'); load() }
  }
  const remove = async () => {
    if (!deleting) return
    const r = deleting
    setDeleting(null)
    try { await api('rules.delete', { ...scope, id: r.id }); toast(`"${r.name}" dihapus`); load() } catch (e) { toast((e as Error).message, 'error') }
  }

  if (editing) return <WaRuleEditor initial={editing} billing={billing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />

  const limit = billing?.plan.rules || 0
  const full = !!limit && !!rules && rules.length >= limit
  const create = (r?: Partial<Rule>) => (full ? toast(`Paket ${billing?.plan.name} maksimal ${limit} automasi. Upgrade di menu Langganan.`, 'error') : setEditing({ ...emptyWaRule(), ...r }))
  const hasAi = !!rules?.some((r) => r.ai_fallback)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Automasi WhatsApp</h1>
          <p>Keyword di pesan pelanggan jadi balasan otomatis, tombol balasan cepat, atau jawaban AI dari katalog.
            {limit > 0 && rules && <> <b>{rules.length}/{limit}</b> automasi terpakai.</>}</p>
        </div>
        <button className="btn primary" onClick={() => create()}><Icon name="plus" size={16} /> Automasi baru</button>
      </div>
      {rules && !hasAi && (
        <div className="callout announce" role="status" style={{ marginBottom: 16 }}>
          Belum ada automasi AI. <button className="btn sm" onClick={() => create({ name: 'Jawab pertanyaan pelanggan (AI)', ai_fallback: true, ai_context: '' })}>Buat automasi AI</button>
          <span className="small muted"> AI menjawab stok, harga, dan cara bayar dari Katalog & Pembayaran.</span>
        </div>
      )}
      {!rules ? <Loader /> : rules.length === 0 ? (
        <Empty art="/lp/ic/tombol-dm.svg" title="Belum ada automasi">
          <p>Contoh: pelanggan kirim <code>harga</code>, lalu otomatis dapat daftar harga dan tombol "Lihat katalog".</p>
          <button className="btn primary" onClick={() => create()}>Buat automasi pertama</button>
        </Empty>
      ) : (
        <div className="grid two">
          {rules.map((r) => {
            const kws = r.keywords.split(',').map((s) => s.trim()).filter(Boolean)
            return (
              <article key={r.id} className={'card rule-card' + (r.active ? '' : ' off')}>
                <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      {r.dm_message && <span className="badge blue">Balasan</span>}
                      {r.dm_button_title && r.dm_content && <span className="badge yellow">Tombol</span>}
                      {r.ai_fallback && <span className="badge green">AI</span>}
                    </div>
                    <h3>{r.name}</h3>
                  </div>
                  <Switch checked={r.active} onChange={(v) => toggle(r, v)} />
                </div>
                <div className="small">
                  <span className="label">Pemicu: </span>
                  {kws.length === 0 ? 'pesan yang tidak cocok automasi lain' : (
                    <span className="row" style={{ display: 'inline-flex', gap: 6 }}>
                      {kws.slice(0, 6).map((k) => <span key={k} className="chip" style={{ cursor: 'default', padding: '2px 8px' }}>{k}</span>)}
                      {kws.length > 6 && <span className="muted">+{kws.length - 6}</span>}
                      {r.match_mode === 'exact' && <span className="muted">(persis)</span>}
                    </span>
                  )}
                </div>
                <p className="small muted" style={{ margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                  {r.dm_message ? <><Icon name="mail" size={14} /> <TemplateText text={r.dm_message} vars={VARS.wa} /></> : <><Icon name="spark" size={14} /> Dijawab AI dari katalog{r.ai_context ? ': ' + r.ai_context : ''}</>}
                </p>
                <div className="row" style={{ marginTop: 'auto' }}>
                  <button className="btn sm" onClick={() => setEditing(r)}>Edit</button>
                  <span className="spacer" />
                  <button className="btn sm danger" onClick={() => setDeleting(r)}>Hapus</button>
                </div>
              </article>
            )
          })}
        </div>
      )}
      {deleting && (
        <Confirm title="Hapus automasi?" body={<>Automasi <b>{deleting.name}</b> akan dihapus permanen. Log aktivitasnya tetap tersimpan.</>}
          confirmLabel="Hapus" onConfirm={remove} onCancel={() => setDeleting(null)} />
      )}
    </>
  )
}

function WaRuleEditor({ initial, billing, onCancel, onSaved }: { initial: Rule; billing: Billing | null; onCancel: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [r, setR] = useState<Rule>(initial)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<Rule>) => setR((x) => ({ ...x, ...patch }))
  const aiOnly = r.ai_fallback && !r.dm_message.trim()
  const aiAllowed = !billing || billing.plan.ai > 0 || (billing.credits || 0) > 0
  const save = async () => {
    if (r.dm_message.length > 1000 || r.dm_content.length > 1000) return toast('Balasan maksimal 1000 karakter.', 'error')
    setBusy(true)
    try { await api('rules.save', { type: 'whatsapp', rule: r }); toast('Automasi tersimpan'); onSaved() }
    catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{initial.id ? 'Edit automasi' : 'Automasi baru'}</h1>
          <p>Automasi WhatsApp membalas pesan masuk dalam jendela layanan 24 jam.</p>
        </div>
      </div>
      <section className="card stack" style={{ maxWidth: 720 }}>
        <Field label="Nama automasi"><input className="input" value={r.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} placeholder="Daftar harga" /></Field>
        <Field label="Keyword" hint={aiOnly ? 'Boleh kosong untuk automasi AI: AI menjawab pesan yang tidak cocok automasi lain.' : 'Pisahkan dengan koma. Contoh: harga, pricelist, katalog'}>
          <input className="input" value={r.keywords} maxLength={1000} onChange={(e) => set({ keywords: e.target.value })} placeholder="harga, pricelist" />
        </Field>
        <label className="row small" style={{ gap: 8 }}>
          <input type="checkbox" checked={r.match_mode === 'exact'} onChange={(e) => set({ match_mode: e.target.checked ? 'exact' : 'contains' })} /> Pesan harus persis sama dengan keyword
        </label>
        <Field label="Balasan" hint={`Kosongkan bila hanya ingin dijawab AI. ${r.dm_message.length}/1000 karakter.`}>
          <TemplateInput label="Balasan" rows={4} value={r.dm_message} vars={VARS.wa} onChange={(v) => set({ dm_message: v })} placeholder="Halo kak, ini daftar harga kami…" />
        </Field>
        {!!r.dm_message.trim() && (
          <div className="grid two">
            <Field label="Tombol balasan cepat (opsional)" hint="Maksimal 20 karakter.">
              <input className="input" value={r.dm_button_title} maxLength={20} onChange={(e) => set({ dm_button_title: e.target.value })} placeholder="Lihat katalog" />
            </Field>
            <Field label="Pesan setelah tombol ditekan">
              <TemplateInput label="Pesan setelah tombol ditekan" rows={2} value={r.dm_content} vars={VARS.wa} disabled={!r.dm_button_title} onChange={(v) => set({ dm_content: v })} placeholder="https://toko.id/katalog" />
            </Field>
          </div>
        )}
        <div className="stack" style={{ gap: 8 }}>
          <Switch checked={r.ai_fallback} disabled={!aiAllowed && !r.ai_fallback} onChange={(v) => set({ ai_fallback: v })}
            label={<>Balasan AI untuk pesan yang tidak cocok keyword {!aiAllowed && <a href="#/billing" className="small">(butuh paket Kreator / kredit AI)</a>}</>} />
          {r.ai_fallback && (
            <Field label="Konteks untuk AI" hint={<>Info toko yang tidak ada di katalog: jam buka, ongkir, alamat, garansi. Stok & harga otomatis dari <a href="#/catalog">Katalog</a>, rekening dari <a href="#/payments">Pembayaran</a>.</>}>
              <textarea className="input" rows={4} maxLength={4000} value={r.ai_context} onChange={(e) => set({ ai_context: e.target.value })} placeholder="Buka 09.00-21.00. Kirim dari Bandung, ongkir dihitung saat checkout." />
            </Field>
          )}
          {r.ai_fallback && <OrdersCheck checked={!!r.ai_orders} onChange={(v) => set({ ai_orders: v })} />}
        </div>
        <Switch checked={r.active} onChange={(v) => set({ active: v })} label={r.active ? 'Aktif' : 'Nonaktif'} />
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? <Spinner /> : 'Simpan'}</button>
          <button className="btn" onClick={onCancel}>Batal</button>
        </div>
      </section>
    </>
  )
}

// ---------- Hubungkan nomor (token System User dari Meta Business Suite) ----------
interface Setup { ready: boolean; webhook_url: string; verify_token: string; wanychat_app_id: string; signup: { app_id: string; config_id: string; version: string; open?: boolean } | null }

// ---------- Embedded Signup: popup Facebook resmi (penjual memilih / membuat akun WhatsApp Business & nomor tanpa Meta for Developers) ----------
interface FbSdk {
  init: (o: Record<string, unknown>) => void
  login: (cb: (r: { authResponse?: { code?: string } | null; status?: string }) => void, o: Record<string, unknown>) => void
}
declare global { interface Window { FB?: FbSdk; fbAsyncInit?: () => void } }
let sdkPromise: Promise<FbSdk> | null = null
function loadFbSdk(appId: string, version: string): Promise<FbSdk> {
  if (sdkPromise) return sdkPromise
  sdkPromise = new Promise<FbSdk>((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: false, xfbml: false, version })
      resolve(window.FB!)
    }
    const el = document.createElement('script')
    el.src = 'https://connect.facebook.net/en_US/sdk.js'
    el.async = true
    el.crossOrigin = 'anonymous'
    const failed = () => { sdkPromise = null; reject(new Error('Tombol Facebook gagal dimuat. Matikan pemblokir iklan untuk situs ini, lalu muat ulang halaman.')) }
    el.onerror = failed
    // Pemblokir iklan bisa mengganti SDK dengan berkas kosong: onerror tidak terpanggil dan FB tidak pernah siap
    setTimeout(() => { if (!window.FB) failed() }, 15000)
    document.body.appendChild(el)
  })
  return sdkPromise
}
type Session = { phone_number_id?: string; waba_id?: string }

// Pesan galat popup dalam bahasa penjual. 2655111 / 2494091 = app Wanychat belum punya akses lanjutan / verifikasi bisnis belum selesai.
function explainSignupError(message: string, code?: string) {
  if (/2655111|2494091/.test(String(code || '')) || /onboard|advanced access|akses lanjutan|business verification|verifikasi bisnis/i.test(message))
    return 'Meta belum mengizinkan Wanychat menghubungkan nomor lewat Facebook. Pakai cara manual di halaman ini. (Facebook: ' + message + ')'
  return 'Facebook: ' + (message || 'pendaftaran gagal')
}

function WaSignup({ setup, disabled, onDone }: { setup: NonNullable<Setup['signup']>; disabled: boolean; onDone: (n: WhatsAppNumber) => Promise<unknown> }) {
  const toast = useToast()
  const [fb, setFb] = useState<FbSdk | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const session = useRef<Session | null>(null)
  const code = useRef('')
  const sent = useRef(false)
  const failed = useRef(false)
  useEffect(() => { loadFbSdk(setup.app_id, setup.version).then(setFb).catch((e) => setProblem(e.message)) }, [setup.app_id, setup.version])

  // Kegagalan di popup tidak pernah sampai ke server, jadi dilaporkan supaya penyebabnya bisa dicari di log
  const stop = useCallback((text: string, report: Record<string, unknown>) => {
    if (failed.current) return
    failed.current = true
    setBusy(false)
    setProblem(text)
    api('wa.report', { ...report, ...session.current }).catch(() => {})
  }, [])

  // ID nomor / WABA boleh kosong (mode coexistence, atau event popup tidak sampai): server mencarinya dari kode Facebook
  const finish = useCallback(async () => {
    if (sent.current || failed.current || !code.current) return
    sent.current = true
    try {
      const r = await api<{ whatsapp: WhatsAppNumber; warning?: string }>('wa.signup', { code: code.current, ...session.current })
      if (r.warning) toast(r.warning, 'error')
      else toast('WhatsApp ' + (r.whatsapp.display_phone || '') + ' terhubung.')
      await onDone(r.whatsapp)
    } catch (e) { setProblem((e as Error).message); setBusy(false) }
  }, [onDone, toast])

  // Data sesi (nomor & WABA terpilih) dikirim popup Facebook lewat postMessage
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      let host = ''
      try { host = new URL(ev.origin).hostname } catch { return }
      if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return
      let d: { type?: string; event?: string; data?: Record<string, string> }
      try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data } catch { return }
      if (!d || d.type !== 'WA_EMBEDDED_SIGNUP') return
      const x = d.data || {}
      if (String(d.event || '').startsWith('FINISH')) {
        session.current = { phone_number_id: x.phone_number_id, waba_id: x.waba_id }
        finish()
      } else if (d.event === 'CANCEL' || d.event === 'ERROR') {
        const report = { event: d.event, step: x.current_step, error: x.error_message, error_code: x.error_code || x.error_id, session_id: x.session_id }
        if (x.error_message || d.event === 'ERROR') stop(explainSignupError(x.error_message || '', x.error_code || x.error_id), report)
        else stop('Pendaftaran dibatalkan' + (x.current_step ? ' di langkah ' + x.current_step.toLowerCase().replace(/_/g, ' ') : '') + '. Klik tombolnya lagi untuk mengulang.', report)
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [finish, stop])

  // FB.login dipanggil langsung dari klik supaya popup tidak diblokir browser
  const start = () => {
    if (!fb) return
    session.current = null; code.current = ''; sent.current = false; failed.current = false
    setProblem('')
    setBusy(true)
    fb.login((r) => {
      if (!r.authResponse?.code) {
        if (session.current) stop('Nomornya sudah dibuat di Facebook, tapi popup ditutup sebelum tombol Selesai diklik. Ulangi, pilih akun dan nomor yang sama, lalu klik Selesai.', { event: 'CLOSED_BEFORE_FINISH', status: r.status })
        else stop('Popup Facebook tertutup sebelum selesai.' + (setup.open ? ' Kalau popup tidak muncul sama sekali, izinkan popup untuk situs ini di browser.'
          : ' Kalau di popup tertulis Wanychat "tidak bisa melakukan onboarding pelanggan saat ini", itu karena Meta masih meninjau bisnis Wanychat: pakai cara manual di halaman ini.'), { event: 'CLOSED', status: r.status })
        return
      }
      // Kode diterima = penjual tetap menyelesaikan popup walau sempat ada galat di tengah jalan
      code.current = r.authResponse.code
      failed.current = false
      setProblem('')
      setBusy(true)
      if (session.current) finish()
      else setTimeout(finish, 3000)
    }, { config_id: setup.config_id, response_type: 'code', override_default_response_type: true, extras: { setup: {} } })
  }

  return (
    <>
      <button className="btn wa-btn" style={{ alignSelf: 'flex-start' }} disabled={disabled || busy || !fb} onClick={start}>
        {busy || (!fb && !problem) ? <Spinner /> : <ChannelLogo type="whatsapp" size={20} />} Hubungkan dengan Facebook
      </button>
      {problem && <div className="callout pink" role="alert" style={{ margin: 0 }}>{problem}</div>}
    </>
  )
}
type Mode = 'own' | 'wanychat'

function Copy({ value }: { value: string }) {
  const toast = useToast()
  return (
    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <code className="ellipsis" style={{ minWidth: 0, wordBreak: 'break-all' }}>{value || '-'}</code>
      {value && <button className="btn sm" type="button" onClick={() => navigator.clipboard?.writeText(value).then(() => toast('Disalin'), () => toast('Gagal menyalin', 'error'))}>Salin</button>}
    </span>
  )
}

export function WhatsAppConnect({ accounts, billing }: { accounts: SocialAccount[]; billing: Billing | null }) {
  const toast = useToast()
  const [setup, setSetup] = useState<Setup | null>(null)
  const [manual, setManual] = useState(false)
  const [popup, setPopup] = useState(false)
  const numbers = accounts.filter((a) => a.type === 'whatsapp')
  const limit = waLimitOf(billing)
  const full = numbers.length >= limit
  useEffect(() => {
    if (limit === 0) return
    api<Setup>('wa.setup').then((s) => { setSetup(s); setManual(!s.signup?.open); setPopup(!!s.signup?.open) }).catch((e) => toast(e.message, 'error'))
  }, [toast, limit])
  const done = useCallback((n: WhatsAppNumber) => switchAccount({ type: 'whatsapp', id: n.phone_number_id }), [])
  // Popup Facebook menunggu Meta (verifikasi bisnis + App Review Wanychat): cara manual didahulukan
  const waiting = !!setup?.signup && !setup.signup.open
  if (limit === 0) return <WaUpgrade billing={billing} />
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="row" style={{ gap: 10 }}><ChannelLogo type="whatsapp" size={28} /> Hubungkan WhatsApp Business</h1>
          <p>Memakai WhatsApp Business Platform resmi dari Meta. Pelanggan chat ke nomor tokomu, Wanychat yang membalas.</p>
        </div>
      </div>
      {!setup ? <Loader /> : (
        <div className="stack" style={{ gap: 20 }}>
          {waiting && (
            <div className="callout yellow" role="status" style={{ margin: 0 }}>
              <b>Hubungkan lewat Facebook belum dibuka.</b> Meta masih meninjau bisnis Wanychat, jadi popup Facebook menolak nomor baru.
              Sementara ini hubungkan nomormu dengan cara manual di bawah: memakai app Meta milikmu sendiri, tidak perlu menunggu peninjauan Wanychat.
            </div>
          )}
          {setup.signup && popup && (
            <section className="card stack" style={waiting ? { order: 3 } : undefined}>
              <h2 className="card-title" style={{ margin: 0 }}>Hubungkan lewat Facebook</h2>
              <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
                <li>Klik tombol di bawah, lalu masuk dengan akun Facebook pemilik bisnis.</li>
                <li>Pilih atau buat <b>portofolio bisnis</b> dan <b>akun WhatsApp Business</b>.</li>
                <li>Masukkan <b>nomor HP toko</b> dan nama tampilan, lalu ketik kode verifikasi yang dikirim lewat SMS/telepon.</li>
                <li>Klik <b>Selesai</b>. Wanychat otomatis mengaktifkan webhook dan mendaftarkan nomormu.</li>
              </ol>
              <div className="callout" style={{ margin: 0 }}>
                <b>Penting:</b> nomor yang dipakai tidak bisa sekaligus dipakai di aplikasi WhatsApp/WA Business di HP.
                Kalau nomor itu masih aktif di aplikasi, hapus dulu akun WhatsApp-nya di HP (Setelan → Akun → Hapus akun), atau pakai nomor baru.
              </div>
              <WaSignup setup={setup.signup} disabled={full} onDone={done} />
              <p className="hint" style={{ margin: 0 }}>
                {full ? <>Paket {billing?.plan.name} maksimal {limit} nomor WhatsApp. <a href="#/billing">Naikkan paket</a> atau lepas nomor lain.</>
                  : <>Paket {billing?.plan.name}: {limit} nomor WhatsApp ({numbers.length} terpakai). Percakapan yang dimulai pelanggan gratis dari Meta.</>}
              </p>
            </section>
          )}
          {setup.signup?.open && (
            <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setManual(!manual)}>
              {manual ? 'Sembunyikan cara manual' : 'Sudah punya app Meta sendiri? Hubungkan manual'}
            </button>
          )}
          {waiting && (
            <button className="btn ghost sm" style={{ alignSelf: 'flex-start', order: 2 }} onClick={() => setPopup(!popup)}>
              {popup ? 'Sembunyikan cara lewat Facebook' : 'Tim Wanychat: uji hubungkan lewat Facebook'}
            </button>
          )}
          {manual && <WaManual setup={setup} accounts={accounts} billing={billing} />}
        </div>
      )}
    </>
  )
}

// Paket tanpa WhatsApp: ajak upgrade ke Bisnis (server juga menolak wa.connect / wa.signup)
function WaUpgrade({ billing }: { billing: Billing | null }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="row" style={{ gap: 10 }}><ChannelLogo type="whatsapp" size={28} /> WhatsApp Business</h1>
          <p>Balas chat WhatsApp pelanggan otomatis dengan keyword, tombol, dan AI, lewat WhatsApp Business Platform resmi dari Meta.</p>
        </div>
      </div>
      <section className="card stack" style={{ maxWidth: 640 }}>
        <span className="badge" style={{ alignSelf: 'flex-start' }}>Khusus paket Bisnis</span>
        <h2 className="card-title" style={{ margin: 0 }}>WhatsApp tersedia di paket Bisnis</h2>
        <p className="small" style={{ margin: 0 }}>
          Paket {billing?.plan.name || 'kamu'} sudah mencakup Instagram, Page Facebook, dan TikTok. Untuk menghubungkan nomor WhatsApp Business,
          balas chat otomatis, mencatat pesanan, dan mengirim QRIS dari WhatsApp, naikkan langganan ke paket Bisnis (hingga 5 nomor).
        </p>
        <a className="btn primary" style={{ alignSelf: 'flex-start' }} href={'#/billing?plan=' + (billing?.wa_plan || 'bisnis')}>Upgrade ke Bisnis</a>
      </section>
    </>
  )
}

// Cara manual (developer): token System User + Phone number ID + WABA ID (app Meta sendiri, atau app Wanychat untuk bisnis pemilik app)
function WaManual({ setup, accounts, billing }: { setup: Setup; accounts: SocialAccount[]; billing: Billing | null }) {
  const toast = useToast()
  const [mode, setMode] = useState<Mode>('own')
  const [f, setF] = useState({ phone_number_id: '', waba_id: '', access_token: '', app_secret: '', pin: '' })
  const [busy, setBusy] = useState(false)
  const numbers = accounts.filter((a) => a.type === 'whatsapp')
  const limit = waLimitOf(billing)
  const own = mode === 'own'
  const ready = !!f.phone_number_id && !!f.waba_id && !!f.access_token && (!own || /^[a-f0-9]{32}$/i.test(f.app_secret.trim())) && (!f.pin || f.pin.length === 6)
  const connect = async () => {
    setBusy(true)
    try {
      const r = await api<{ whatsapp: WhatsAppNumber; warning?: string }>('wa.connect', { ...f, app_secret: own ? f.app_secret.trim() : '' })
      if (r.warning) toast(r.warning, 'error')
      else toast('WhatsApp ' + (r.whatsapp.display_phone || '') + ' terhubung.')
      await switchAccount({ type: 'whatsapp', id: r.whatsapp.phone_number_id })
    } catch (e) { toast((e as Error).message, 'error'); setBusy(false) }
  }
  const webhook = setup.webhook_url || window.location.origin + '/webhook/wany-wa'
  return (
    <>
      <div className="grid two" style={{ alignItems: 'start' }}>
        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>Data nomor</h2>
          <Segmented<Mode> value={mode} onChange={setMode} options={[
            { value: 'own', label: 'App Meta sendiri' },
            { value: 'wanychat', label: 'App Wanychat' },
          ]} />
          <p className="hint" style={{ margin: 0 }}>{own
            ? 'Untuk penjual: kamu membuat app di Meta for Developers, lalu webhook app itu diarahkan ke Wanychat.'
            : !setup.ready ? 'Mode ini belum disiapkan admin Wanychat. Pakai "App Meta sendiri".'
            : 'Hanya untuk nomor di bisnis yang punya akses ke app Wanychat (token System User dibuat untuk app Wanychat).'}</p>
          <Field label="Phone number ID" hint="Meta for Developers → app → WhatsApp → API Setup.">
            <input className="input" inputMode="numeric" value={f.phone_number_id} onChange={(e) => setF({ ...f, phone_number_id: e.target.value.trim() })} placeholder="1060000000000001" />
          </Field>
          <Field label="WhatsApp Business Account ID" hint="Di halaman yang sama, di bawah nomor telepon.">
            <input className="input" inputMode="numeric" value={f.waba_id} onChange={(e) => setF({ ...f, waba_id: e.target.value.trim() })} placeholder="2000000000001" />
          </Field>
          <Field label="Access token permanen" hint="Token System User (bukan token sementara 24 jam) dengan izin whatsapp_business_messaging dan whatsapp_business_management.">
            <input className="input" type="password" autoComplete="off" value={f.access_token} onChange={(e) => setF({ ...f, access_token: e.target.value.trim() })} placeholder="EAA…" />
          </Field>
          {own && (
            <Field label="App Secret" hint="App settings → Basic → App secret (32 karakter). Dipakai untuk memastikan webhook benar-benar dari app kamu.">
              <input className="input" type="password" autoComplete="off" value={f.app_secret} onChange={(e) => setF({ ...f, app_secret: e.target.value.trim() })} placeholder="32 karakter" />
            </Field>
          )}
          <Field label="PIN verifikasi dua langkah (opsional)" hint="Isi hanya kalau nomor ini sudah punya PIN 6 angka. Kosongkan untuk nomor baru: Wanychat yang membuatnya.">
            <input className="input" inputMode="numeric" autoComplete="off" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '') })} placeholder="6 angka" />
          </Field>
          <div className="row">
            <button className="btn wa-btn" disabled={busy || !ready || (!own && !setup.ready)} onClick={connect}>
              {busy ? <Spinner /> : <><ChannelLogo type="whatsapp" size={20} /> Hubungkan nomor</>}
            </button>
          </div>
          <p className="hint" style={{ margin: 0 }}>
            Token dan App Secret disimpan di server Wanychat dan tidak pernah ditampilkan lagi di panel. Paket {billing?.plan.name}: {limit} nomor WhatsApp ({numbers.length} terpakai).
          </p>
        </section>
        <section className="card stack">
          <h2 className="card-title" style={{ margin: 0 }}>Langkah di Meta</h2>
          {own ? (
            <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              <li>Di <b>developers.facebook.com</b>, buat app tipe <b>Business</b> yang terhubung ke bisnis pemilik nomor, lalu tambahkan produk <b>WhatsApp</b>.</li>
              <li><b>WhatsApp → Configuration → Webhook → Edit</b>: isi Callback URL dan Verify token di bawah, klik <b>Verify and save</b>, lalu di <b>Webhook fields</b> aktifkan <code>messages</code>.
                <div className="stack" style={{ gap: 4, margin: '6px 0' }}>
                  <span className="small muted">Callback URL</span><Copy value={webhook} />
                  <span className="small muted">Verify token</span><Copy value={setup.verify_token || ''} />
                </div>
              </li>
              <li>Di <b>Meta Business Suite → Pengaturan bisnis → Pengguna sistem</b>, buat System User (Admin), tambahkan aset app ini dan akun WhatsApp (kontrol penuh), lalu <b>Buat token</b> untuk app ini dengan izin <code>whatsapp_business_messaging</code> + <code>whatsapp_business_management</code>, masa berlaku <b>Tidak pernah</b>.</li>
              <li>Salin <b>App Secret</b> (App settings → Basic), Phone number ID, dan WABA ID ke formulir ini.</li>
              <li>Pastikan app dalam mode <b>Live</b> (isi URL kebijakan privasi di App settings → Basic) supaya pesan dari pelanggan sungguhan ikut dikirim ke webhook.</li>
              <li>Akun WhatsApp Business yang baru dibuat ditinjau Meta dulu (bisa beberapa hari). Sebelum disetujui, nomor bisa ditolak saat didaftarkan: cukup klik <b>Daftarkan nomor</b> lagi di dasbor WhatsApp setelah disetujui.</li>
            </ol>
          ) : (
            <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              <li>Buka <b>Meta Business Suite → Pengaturan bisnis → Akun WhatsApp</b>, pastikan nomor terdaftar dan nama tampilan disetujui.</li>
              <li>Di <b>Pengguna sistem</b>, buat System User (Admin), tambahkan aset akun WhatsApp dan app Wanychat{setup.wanychat_app_id ? ` (${setup.wanychat_app_id})` : ''}, lalu <b>Buat token</b> untuk app Wanychat dengan izin <code>whatsapp_business_messaging</code> + <code>whatsapp_business_management</code>, masa berlaku <b>Tidak pernah</b>.</li>
              <li>Salin Phone number ID dan WABA ID dari <b>WhatsApp → API Setup</b>, lalu tempel di formulir ini. Webhook didaftarkan otomatis ke <code style={{ wordBreak: 'break-all' }}>{webhook}</code>.</li>
            </ol>
          )}
          {numbers.length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              <b className="small">Nomor terhubung</b>
              {numbers.map((a) => <span key={a.id} className="small row" style={{ gap: 6 }}><ChannelLogo type="whatsapp" size={14} /> {a.name || a.username}{a.token_refresh_error ? ' · perlu token baru' : ''}</span>)}
              <span className="hint">Untuk memperbarui token, isi ulang formulir dengan Phone number ID yang sama.</span>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
