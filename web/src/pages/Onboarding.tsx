import { useEffect, useState, type ReactNode } from 'react'
import { accountLabel, api, connectUrl, type Billing, type Me, type Onboarding as Ob, type User } from '../api'
import { Brand, Loader, Spinner, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { ChannelLogo, FbGuide, IgCreatorGuide } from '../components/Connect'
import { inAppBrowser } from '../inapp'
import { loadPublicCatalog, planFeatures, rupiahShort, type Plan, type PublicTrial } from '../plans'

// Onboarding user baru: pilih kanal pertama (atau lihat-lihat dulu) -> untuk siapa -> tahu dari mana -> pilih paket.
// Posisi langkah ada di URL (#/onboarding?step=about) supaya bisa kembali dari halaman izin Instagram/TikTok.
type Step = 'channel' | 'about' | 'source' | 'plan'
const STEPS: Step[] = ['channel', 'about', 'source', 'plan']

const SOURCES: [string, string, string][] = [
  ['search', 'search', 'Mesin pencari (Google, Bing)'],
  ['instagram', 'image', 'Instagram'],
  ['facebook', 'chat', 'Facebook / Messenger'],
  ['tiktok', 'video', 'TikTok'],
  ['friend', 'users', 'Dari teman'],
  ['creator', 'user', 'Dari kreator yang saya ikuti'],
  ['ai_search', 'spark', 'AI (ChatGPT, Gemini, Claude, Perplexity)'],
  ['ads', 'target', 'Iklan online'],
  ['agency', 'flow', 'Dari agensi'],
  ['other', 'chat', 'Lainnya'],
]

const SIDE: Record<Step, { icon: string; title: string; sub: string }> = {
  channel: { icon: 'link', title: 'Mau mulai dari mana?', sub: 'Tenang, kanal lain bisa dihubungkan nanti.' },
  about: { icon: 'user', title: 'Sedikit tentang kamu', sub: 'Supaya Wanychat menyiapkan titik awal yang pas.' },
  source: { icon: 'target', title: 'Satu lagi dan selesai!', sub: 'Bantu kami muncul di tempat yang tepat.' },
  plan: { icon: 'card', title: 'Pilih paket', sub: 'Mulai gratis, naik paket kapan saja.' },
}

const readStep = (): Step => {
  const s = new URLSearchParams(window.location.hash.split('?')[1] || '').get('step') as Step
  return STEPS.includes(s) ? s : 'channel'
}

export default function Onboarding({ me, onUser, onDone }: { me: Me; onUser: (u: User) => void; onDone: (to: string) => void }) {
  const toast = useToast()
  const params = new URLSearchParams(window.location.hash.split('?')[1] || '')
  const [step, setStepState] = useState<Step>(() => (me.user.onboarding.step && me.user.onboarding.step !== 'done' && !params.get('step') ? me.user.onboarding.step as Step : readStep()))
  const [error, setError] = useState(params.get('error') || '')
  const connected = params.get('connected') as 'instagram' | 'tiktok' | 'facebook' | null
  const CH_NAME = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Page Facebook' } as const
  const [busy, setBusy] = useState('')
  const [fbGuide, setFbGuide] = useState(false)
  const ob = me.user.onboarding

  useEffect(() => {
    const f = () => { setStepState(readStep()); setError(new URLSearchParams(window.location.hash.split('?')[1] || '').get('error') || '') }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  useEffect(() => { if (connected) toast((CH_NAME[connected] || 'Instagram') + ' terhubung.') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (params.get('claimed') === '1') toast('Automasi & data akun Instagram lamamu ikut terhubung.') }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (patch: Partial<Ob> & { done?: boolean }) => {
    const r = await api<{ user: User }>('onboarding.save', patch)
    onUser(r.user)
    return r.user
  }
  const goStep = (s: Step) => { window.location.hash = '/onboarding?step=' + s }
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    try { await fn() } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
  }

  const side = SIDE[step]
  const linked = me.accounts.length > 0
  const inApp = inAppBrowser()

  return (
    <div className="auth onboarding">
      <aside className="auth-side card tint-yellow">
        <Brand />
        <div className="auth-pitch">
          <div className="ob-icon" aria-hidden><Icon name={connected && step === 'about' ? 'check' : side.icon} size={26} /></div>
          <h2>{connected && step === 'about' ? `${CH_NAME[connected] || 'Instagram'} kamu terhubung!` : side.title}</h2>
          <p style={{ margin: 0 }}>{side.sub}</p>
        </div>
        <ol className="ob-dots" aria-label="Langkah onboarding">
          {STEPS.map((s, i) => <li key={s} className={STEPS.indexOf(step) >= i ? 'on' : ''} aria-current={s === step ? 'step' : undefined} />)}
        </ol>
      </aside>

      <main className="auth-main">
        <div className="ob-body stack">
          {error && <div className="callout pink" role="alert">{error}</div>}

          {step === 'channel' && (
            <>
              <h1 className="auth-title">Hubungkan akun pertamamu</h1>
              {linked && <div className="callout yellow">Sudah terhubung: {me.accounts.map(accountLabel).join(', ')}. Kamu bisa lanjut.</div>}
              {/* Kembali dari halaman izin tanpa callback (tombol kembali / halaman error Instagram): jelaskan penyebab umum */}
              {!linked && !error && !connected && (ob.channel === 'instagram' || ob.channel === 'tiktok' || ob.channel === 'facebook') && (
                <div className="callout yellow" role="status">
                  <b>{CH_NAME[ob.channel as 'instagram']} belum terhubung.</b>{' '}
                  {ob.channel === 'instagram'
                    ? 'Pastikan akun Instagram-mu sudah akun Kreator (caranya ada di bawah), lalu coba lagi dan tekan "Izinkan" sampai kembali ke halaman ini.'
                    : ob.channel === 'facebook'
                    ? 'Coba lagi: masuk dengan akun Facebook pribadi yang menjadi admin Page, centang Page yang ingin dihubungkan, dan izinkan semua akses yang diminta sampai kembali ke halaman ini.'
                    : 'Coba lagi dan tekan "Izinkan" sampai kembali ke halaman ini.'}
                  {inApp && ` Kalau gagal di browser bawaan ${inApp}, buka Wanychat di Chrome/Safari.`}
                  {' '}Masih gagal? Email <a href="mailto:contact@remot.in">contact@remot.in</a>, atau lanjut lihat-lihat dulu.
                  {ob.channel === 'instagram' && <IgCreatorGuide open />}
                </div>
              )}
              <ChannelCard icon={<ChannelLogo type="instagram" size={44} />} title="Instagram" desc="Balas komentar jadi DM otomatis, tombol, follow-up, dan balasan AI." busy={busy === 'instagram'}
                onClick={() => run('instagram', async () => { await save({ channel: 'instagram', step: 'channel' }); window.location.href = connectUrl('instagram', 'onboarding') })} />
              <ChannelCard icon={<ChannelLogo type="tiktok" size={44} />} title="TikTok" desc="Kelola komentar video TikTok: balas dan sembunyikan spam dari satu tempat." busy={busy === 'tiktok'}
                onClick={() => run('tiktok', async () => { await save({ channel: 'tiktok', step: 'channel' }); window.location.href = connectUrl('tiktok', 'onboarding') })} />
              <ChannelCard icon={<ChannelLogo type="facebook" size={44} />} title="Facebook & Messenger" desc="Komentar di post Page jadi DM Messenger, balas DM ber-keyword, link m.me + QR, dan sembunyikan spam otomatis." busy={busy === 'facebook'}
                onClick={() => setFbGuide(true)} />
              {fbGuide && (
                <FbGuide from="onboarding" onClose={() => setFbGuide(false)}
                  onContinue={async () => { try { await save({ channel: 'facebook', step: 'channel' }) } catch (e) { toast((e as Error).message, 'error'); throw e } }} />
              )}
              <button className="btn ghost" disabled={!!busy} onClick={() => run('explore', async () => { await save({ channel: ob.channel || 'explore', step: 'about' }); goStep('about') })}>
                {linked ? 'Lanjut' : 'Lihat-lihat dulu tanpa menghubungkan'}
              </button>
              <p className="hint" style={{ margin: 0 }}>Instagram harus akun Kreator, bukan akun pribadi; untuk Facebook kamu harus admin Page-nya. Kamu masuk lewat halaman resmi Instagram/TikTok/Facebook; Wanychat tidak pernah melihat password-nya.</p>
              {(linked || error || connected || ob.channel !== 'instagram') && <IgCreatorGuide />}
            </>
          )}

          {step === 'about' && (
            <>
              <h1 className="auth-title">Akun ini untuk siapa?</h1>
              <div className="stack" role="radiogroup">
                {([['employer', 'users', 'Untuk kantor / tempat kerja'], ['myself', 'user', 'Untuk diri sendiri'], ['client', 'flow', 'Untuk klien']] as const).map(([v, icon, label]) => (
                  <button key={v} type="button" role="radio" aria-checked={ob.for_whom === v} className={'ob-option' + (ob.for_whom === v ? ' on' : '')} disabled={!!busy}
                    onClick={() => run(v, async () => { await save({ for_whom: v, step: 'source' }); goStep('source') })}>
                    <Icon name={icon} /> {label} {busy === v ? <Spinner /> : <span className="ob-radio" aria-hidden />}
                  </button>
                ))}
              </div>
              <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => goStep('channel')}><Icon name="back" size={15} /> Kembali</button>
            </>
          )}

          {step === 'source' && <SourceStep initial={ob.heard_from || []} busy={busy === 'source'} back={() => goStep('about')}
            next={(list) => run('source', async () => { await save({ heard_from: list, step: 'plan' }); goStep('plan') })} />}

          {step === 'plan' && <PlanStep busy={busy} back={() => goStep('source')} gift={me.billing.source === 'beta' && me.billing.plan.price > 0 ? me.billing : null}
            choose={(plan) => run(plan.id, async () => { await save({ step: 'done', done: true }); onDone(plan.price ? '/billing?plan=' + plan.id : '/dashboard') })} />}
        </div>
      </main>
    </div>
  )
}

function ChannelCard({ icon, title, desc, onClick, busy }: { icon: ReactNode; title: string; desc: string; onClick: () => void; busy: boolean }) {
  return (
    <button type="button" className="card ob-channel" onClick={onClick} disabled={busy}>
      <span className="ob-channel-icon" aria-hidden>{icon}</span>
      <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
        <b style={{ fontSize: 20 }}>{title}</b>
        <span className="small muted" style={{ display: 'block' }}>{desc}</span>
      </span>
      {busy ? <Spinner /> : <Icon name="right" />}
    </button>
  )
}

function SourceStep({ initial, busy, back, next }: { initial: string[]; busy: boolean; back: () => void; next: (list: string[]) => void }) {
  const [sel, setSel] = useState<string[]>(initial)
  const toggle = (k: string) => setSel(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k])
  return (
    <>
      <h1 className="auth-title">Tahu Wanychat dari mana?</h1>
      <div className="stack" style={{ gap: 10 }}>
        {SOURCES.map(([k, icon, label]) => (
          <label key={k} className={'ob-option' + (sel.includes(k) ? ' on' : '')}>
            <Icon name={icon} /> {label}
            <input type="checkbox" checked={sel.includes(k)} onChange={() => toggle(k)} />
          </label>
        ))}
      </div>
      <div className="row between">
        <button className="btn ghost sm" onClick={back}><Icon name="back" size={15} /> Kembali</button>
        <button className="btn primary" disabled={busy} onClick={() => next(sel)}>{busy ? <Spinner /> : 'Lanjut'}</button>
      </div>
    </>
  )
}

// gift = paket hadiah early access yang sedang aktif: tidak perlu memilih / membayar paket
function PlanStep({ busy, back, choose, gift }: { busy: string; back: () => void; choose: (p: Plan) => void; gift?: Billing | null }) {
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [trial, setTrial] = useState<PublicTrial | null>(null)
  useEffect(() => { loadPublicCatalog().then((c) => { setPlans(c.plans); setTrial(c.trial) }) }, [])
  if (!plans) return <Loader />
  const free = plans.find((p) => p.price === 0)
  if (gift && free) {
    const until = gift.period_end ? new Date(gift.period_end).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
    return (
      <>
        <h1 className="auth-title">Paket {gift.plan.name} kamu sudah aktif</h1>
        <div className="callout green ob-trial">
          <Icon name="spark" size={18} />
          <span><b>Hadiah peserta early access.</b> Kamu memakai paket {gift.plan.name} gratis{until && <> sampai <b>{until}</b></>}. Tidak perlu memilih atau membayar paket sekarang.</span>
        </div>
        <div className="row between">
          <button className="btn ghost sm" onClick={back}><Icon name="back" size={15} /> Kembali</button>
          {/* Paket gratis hanya dipakai untuk menutup onboarding (langsung ke Beranda); billing hadiah tidak berubah */}
          <button className="btn primary" disabled={!!busy} onClick={() => choose(free)}>{busy === free.id ? <Spinner /> : 'Masuk ke dasbor'}</button>
        </div>
      </>
    )
  }
  return (
    <>
      <h1 className="auth-title">Pilih paket kamu</h1>
      {trial && free && (
        <div className="callout blue ob-trial">
          <Icon name="spark" size={18} />
          <span><b>Mau coba dulu?</b> Lanjut dengan paket {free.name}, hubungkan akun Instagram, TikTok, atau Page Facebook, lalu aktifkan free trial {trial.plans && trial.plans.length > 1 ? plans.filter((p) => trial.plans!.includes(p.id)).map((p) => p.name).join(' atau ') : trial.plan_name} {trial.days} hari dari Beranda. Tanpa kartu, tidak ditagih otomatis.</span>
        </div>
      )}
      <div className="grid ob-plans">
        {plans.filter((p) => p.price > 0).map((p) => (
          <article key={p.id} className={'card plan' + (p.id === 'pro' ? ' tint-yellow featured' : '')}>
            {p.id === 'pro' && <span className="badge dark plan-tag">Paling laris</span>}
            <h3>{p.name}</h3>
            <div className="plan-price">{rupiahShort(p.price)}<span>/bulan</span></div>
            <ul className="plan-list">{planFeatures(p).slice(0, 5).map((f) => <li key={f}>{f}</li>)}</ul>
            <button className={'btn ' + (p.id === 'pro' ? 'dark' : '')} style={{ marginTop: 'auto' }} disabled={!!busy} onClick={() => choose(p)}>
              {busy === p.id ? <Spinner /> : 'Pilih ' + p.name}
            </button>
          </article>
        ))}
      </div>
      <div className="row between">
        <button className="btn ghost sm" onClick={back}><Icon name="back" size={15} /> Kembali</button>
        {free && (
          <button className="btn" disabled={!!busy} onClick={() => choose(free)}>
            {busy === free.id ? <Spinner /> : 'Lanjut dengan paket ' + free.name}
          </button>
        )}
      </div>
      <p className="hint" style={{ margin: 0 }}>Paket berbayar dibayar per bulan lewat Virtual Account, minimarket, atau e-wallet. Tanpa tagihan otomatis.</p>
    </>
  )
}
