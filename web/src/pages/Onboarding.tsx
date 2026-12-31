import { useEffect, useState, type ReactNode } from 'react'
import { accountLabel, api, connectUrl, type Billing, type Me, type Onboarding as Ob, type User } from '../api'
import { Brand, Loader, Spinner, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { ChannelLogo, FbGuide, IgCreatorGuide } from '../components/Connect'
import { inAppBrowser } from '../inapp'
import { loadPublicCatalog, planFeatures, planLabel, rupiahShort, type Plan, type PublicTrial } from '../plans'
import { byLang, L, locale, S } from '../i18n'

// Onboarding user baru: pilih kanal pertama (atau lihat-lihat dulu) -> untuk siapa -> tahu dari mana -> pilih paket.
// Posisi langkah ada di URL (#/onboarding?step=about) supaya bisa kembali dari halaman izin Instagram/TikTok.
type Step = 'channel' | 'about' | 'source' | 'plan'
const STEPS: Step[] = ['channel', 'about', 'source', 'plan']

const SOURCES: [string, string, string][] = byLang(() => [
  ['search', 'search', L('Mesin pencari (Google, Bing)', 'Search engine (Google, Bing)')],
  ['instagram', 'image', 'Instagram'],
  ['facebook', 'chat', 'Facebook / Messenger'],
  ['tiktok', 'video', 'TikTok'],
  ['friend', 'users', L('Dari teman', 'From a friend')],
  ['creator', 'user', L('Dari kreator yang saya ikuti', 'From a creator I follow')],
  ['ai_search', 'spark', L('AI (ChatGPT, Gemini, Claude, Perplexity)', 'AI (ChatGPT, Gemini, Claude, Perplexity)')],
  ['ads', 'target', L('Iklan online', 'Online ad')],
  ['agency', 'flow', L('Dari agensi', 'From an agency')],
  ['other', 'chat', L('Lainnya', 'Other')],
])

const SIDE: Record<Step, { icon: string; title: string; sub: string }> = byLang(() => ({
  channel: { icon: 'link', title: L('Mau mulai dari mana?', 'Where do you want to start?'), sub: L('Tenang, kanal lain bisa dihubungkan nanti.', 'You can connect other channels later.') },
  about: { icon: 'user', title: L('Sedikit tentang kamu', 'A little about you'), sub: L('Supaya Wanychat menyiapkan titik awal yang pas.', 'So Wanychat can set up the right starting point.') },
  source: { icon: 'target', title: L('Satu lagi dan selesai!', 'One more and you are done!'), sub: L('Bantu kami muncul di tempat yang tepat.', 'Help us show up in the right places.') },
  plan: { icon: 'card', title: L('Pilih paket', 'Choose a plan'), sub: L('Mulai gratis, naik paket kapan saja.', 'Start free, upgrade any time.') },
}))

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
  const CH_NAME = { instagram: 'Instagram', tiktok: 'TikTok', facebook: L('Page Facebook', 'Facebook Page') } as const
  const [busy, setBusy] = useState('')
  const [fbGuide, setFbGuide] = useState(false)
  const ob = me.user.onboarding

  useEffect(() => {
    const f = () => { setStepState(readStep()); setError(new URLSearchParams(window.location.hash.split('?')[1] || '').get('error') || '') }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  useEffect(() => { if (connected) toast((CH_NAME[connected] || 'Instagram') + L(' terhubung.', ' connected.')) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (params.get('claimed') === '1') toast(L('Automasi & data akun Instagram lamamu ikut terhubung.', 'The automations & data of your earlier Instagram account came along.')) }, []) // eslint-disable-line react-hooks/exhaustive-deps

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
          <h2>{connected && step === 'about' ? L(`${CH_NAME[connected] || 'Instagram'} kamu terhubung!`, `Your ${CH_NAME[connected] || 'Instagram'} is connected!`) : side.title}</h2>
          <p style={{ margin: 0 }}>{side.sub}</p>
        </div>
        <ol className="ob-dots" aria-label={L('Langkah onboarding', 'Onboarding steps')}>
          {STEPS.map((s, i) => <li key={s} className={STEPS.indexOf(step) >= i ? 'on' : ''} aria-current={s === step ? 'step' : undefined} />)}
        </ol>
      </aside>

      <main className="auth-main">
        <div className="ob-body stack">
          {error && <div className="callout pink" role="alert">{S(error)}</div>}

          {step === 'channel' && (
            <>
              <h1 className="auth-title">{L('Hubungkan akun pertamamu', 'Connect your first account')}</h1>
              {linked && <div className="callout yellow">{L('Sudah terhubung: ', 'Connected: ')}{me.accounts.map(accountLabel).join(', ')}{L('. Kamu bisa lanjut.', '. You can continue.')}</div>}
              {/* Kembali dari halaman izin tanpa callback (tombol kembali / halaman error Instagram): jelaskan penyebab umum */}
              {!linked && !error && !connected && (ob.channel === 'instagram' || ob.channel === 'tiktok' || ob.channel === 'facebook') && (
                <div className="callout yellow" role="status">
                  <b>{CH_NAME[ob.channel as 'instagram']}{L(' belum terhubung.', ' is not connected yet.')}</b>{' '}
                  {ob.channel === 'instagram'
                    ? L('Pastikan akun Instagram-mu sudah akun Kreator (caranya ada di bawah), lalu coba lagi dan tekan "Izinkan" sampai kembali ke halaman ini.', 'Make sure your Instagram is a Creator account (see how below), then try again and press "Allow" until you are back on this page.')
                    : ob.channel === 'facebook'
                    ? L('Coba lagi: masuk dengan akun Facebook pribadi yang menjadi admin Page, centang Page yang ingin dihubungkan, dan izinkan semua akses yang diminta sampai kembali ke halaman ini.', 'Try again: log in with the personal Facebook account that is an admin of the Page, tick the Page you want to connect, and allow all requested access until you are back on this page.')
                    : L('Coba lagi dan tekan "Izinkan" sampai kembali ke halaman ini.', 'Try again and press "Allow" until you are back on this page.')}
                  {inApp && L(` Kalau gagal di browser bawaan ${inApp}, buka Wanychat di Chrome/Safari.`, ` If it fails in the ${inApp} in-app browser, open Wanychat in Chrome/Safari.`)}
                  {' '}{L('Masih gagal? Email ', 'Still not working? Email ')}<a href="mailto:contact@remot.in">contact@remot.in</a>{L(', atau lanjut lihat-lihat dulu.', ', or keep looking around for now.')}
                  {ob.channel === 'instagram' && <IgCreatorGuide open />}
                </div>
              )}
              <ChannelCard icon={<ChannelLogo type="instagram" size={44} />} title="Instagram" desc={L('Balas komentar jadi DM otomatis, tombol, follow-up, dan balasan AI.', 'Turn comments into automated DMs, buttons, follow-ups, and AI replies.')} busy={busy === 'instagram'}
                onClick={() => run('instagram', async () => { await save({ channel: 'instagram', step: 'channel' }); window.location.href = connectUrl('instagram', 'onboarding') })} />
              <ChannelCard icon={<ChannelLogo type="tiktok" size={44} />} title="TikTok" desc={L('Kelola komentar video TikTok: balas dan sembunyikan spam dari satu tempat.', 'Manage TikTok video comments: reply and hide spam from one place.')} busy={busy === 'tiktok'}
                onClick={() => run('tiktok', async () => { await save({ channel: 'tiktok', step: 'channel' }); window.location.href = connectUrl('tiktok', 'onboarding') })} />
              <ChannelCard icon={<ChannelLogo type="facebook" size={44} />} title="Facebook & Messenger" desc={L('Komentar di post Page jadi DM Messenger, balas DM ber-keyword, link m.me + QR, dan sembunyikan spam otomatis.', 'Turn Page post comments into Messenger DMs, answer keyword DMs, m.me links + QR, and hide spam automatically.')} busy={busy === 'facebook'}
                onClick={() => setFbGuide(true)} />
              {fbGuide && (
                <FbGuide from="onboarding" onClose={() => setFbGuide(false)}
                  onContinue={async () => { try { await save({ channel: 'facebook', step: 'channel' }) } catch (e) { toast((e as Error).message, 'error'); throw e } }} />
              )}
              <button className="btn ghost" disabled={!!busy} onClick={() => run('explore', async () => { await save({ channel: ob.channel || 'explore', step: 'about' }); goStep('about') })}>
                {linked ? L('Lanjut', 'Continue') : L('Lihat-lihat dulu tanpa menghubungkan', 'Look around first without connecting')}
              </button>
              <p className="hint" style={{ margin: 0 }}>{L('Instagram harus akun Kreator, bukan akun pribadi; untuk Facebook kamu harus admin Page-nya. Kamu masuk lewat halaman resmi Instagram/TikTok/Facebook; Wanychat tidak pernah melihat password-nya.', 'Instagram must be a Creator account, not a personal one; for Facebook you must be an admin of the Page. You log in on the official Instagram/TikTok/Facebook page; Wanychat never sees your password.')}</p>
              {(linked || error || connected || ob.channel !== 'instagram') && <IgCreatorGuide />}
            </>
          )}

          {step === 'about' && (
            <>
              <h1 className="auth-title">{L('Akun ini untuk siapa?', 'Who is this account for?')}</h1>
              <div className="stack" role="radiogroup">
                {([['employer', 'users', L('Untuk kantor / tempat kerja', 'For work')], ['myself', 'user', L('Untuk diri sendiri', 'For myself')], ['client', 'flow', L('Untuk klien', 'For a client')]] as const).map(([v, icon, label]) => (
                  <button key={v} type="button" role="radio" aria-checked={ob.for_whom === v} className={'ob-option' + (ob.for_whom === v ? ' on' : '')} disabled={!!busy}
                    onClick={() => run(v, async () => { await save({ for_whom: v, step: 'source' }); goStep('source') })}>
                    <Icon name={icon} /> {label} {busy === v ? <Spinner /> : <span className="ob-radio" aria-hidden />}
                  </button>
                ))}
              </div>
              <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => goStep('channel')}><Icon name="back" size={15} />{L(' Kembali', ' Back')}</button>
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
      <h1 className="auth-title">{L('Tahu Wanychat dari mana?', 'How did you hear about Wanychat?')}</h1>
      <div className="stack" style={{ gap: 10 }}>
        {SOURCES.map(([k, icon, label]) => (
          <label key={k} className={'ob-option' + (sel.includes(k) ? ' on' : '')}>
            <Icon name={icon} /> {label}
            <input type="checkbox" checked={sel.includes(k)} onChange={() => toggle(k)} />
          </label>
        ))}
      </div>
      <div className="row between">
        <button className="btn ghost sm" onClick={back}><Icon name="back" size={15} />{L(' Kembali', ' Back')}</button>
        <button className="btn primary" disabled={busy} onClick={() => next(sel)}>{busy ? <Spinner /> : L('Lanjut', 'Continue')}</button>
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
    const until = gift.period_end ? new Date(gift.period_end).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) : ''
    return (
      <>
        <h1 className="auth-title">{L(`Paket ${gift.plan.name} kamu sudah aktif`, `Your ${planLabel(gift.plan.name)} plan is active`)}</h1>
        <div className="callout green ob-trial">
          <Icon name="spark" size={18} />
          <span><b>{L('Hadiah peserta early access.', 'Early access member gift.')}</b>{L(' Kamu memakai paket ', ' You are using the ')}{planLabel(gift.plan.name)}{L(' gratis', ' plan free')}{until && <>{L(' sampai ', ' until ')}<b>{until}</b></>}{L('. Tidak perlu memilih atau membayar paket sekarang.', '. No need to choose or pay for a plan now.')}</span>
        </div>
        <div className="row between">
          <button className="btn ghost sm" onClick={back}><Icon name="back" size={15} />{L(' Kembali', ' Back')}</button>
          {/* Paket gratis hanya dipakai untuk menutup onboarding (langsung ke Beranda); billing hadiah tidak berubah */}
          <button className="btn primary" disabled={!!busy} onClick={() => choose(free)}>{busy === free.id ? <Spinner /> : L('Masuk ke dasbor', 'Go to the dashboard')}</button>
        </div>
      </>
    )
  }
  return (
    <>
      <h1 className="auth-title">{L('Pilih paket kamu', 'Choose your plan')}</h1>
      {trial && free && (
        <div className="callout blue ob-trial">
          <Icon name="spark" size={18} />
          <span><b>{L('Mau coba dulu?', 'Want to try it first?')}</b>{L(' Lanjut dengan paket ', ' Continue with the ')}{planLabel(free.name)}{L(', hubungkan akun Instagram, TikTok, atau Page Facebook, lalu aktifkan free trial ', ' plan, connect an Instagram, TikTok, or Facebook Page account, then start the free trial of ')}{trial.plans && trial.plans.length > 1 ? plans.filter((p) => trial.plans!.includes(p.id)).map((p) => planLabel(p.name)).join(L(' atau ', ' or ')) : planLabel(trial.plan_name)}{L(' ', ' (')}{trial.days}{L(' hari dari Beranda. Tanpa kartu, tidak ditagih otomatis.', ' days), from Home. No card, no automatic charge.')}</span>
        </div>
      )}
      <div className="grid ob-plans">
        {plans.filter((p) => p.price > 0).map((p) => (
          <article key={p.id} className={'card plan' + (p.id === 'pro' ? ' tint-yellow featured' : '')}>
            {p.id === 'pro' && <span className="badge dark plan-tag">{L('Paling laris', 'Most popular')}</span>}
            <h3>{planLabel(p.name)}</h3>
            <div className="plan-price">{rupiahShort(p.price)}<span>{L('/bulan', '/month')}</span></div>
            <ul className="plan-list">{planFeatures(p).slice(0, 5).map((f) => <li key={f}>{f}</li>)}</ul>
            <button className={'btn ' + (p.id === 'pro' ? 'dark' : '')} style={{ marginTop: 'auto' }} disabled={!!busy} onClick={() => choose(p)}>
              {busy === p.id ? <Spinner /> : L('Pilih ', 'Choose ') + planLabel(p.name)}
            </button>
          </article>
        ))}
      </div>
      <div className="row between">
        <button className="btn ghost sm" onClick={back}><Icon name="back" size={15} />{L(' Kembali', ' Back')}</button>
        {free && (
          <button className="btn" disabled={!!busy} onClick={() => choose(free)}>
            {busy === free.id ? <Spinner /> : L(`Lanjut dengan paket ${free.name}`, `Continue with the ${planLabel(free.name)} plan`)}
          </button>
        )}
      </div>
      <p className="hint" style={{ margin: 0 }}>{L('Paket berbayar dibayar per bulan lewat Virtual Account, minimarket, atau e-wallet. Tanpa tagihan otomatis.', 'Paid plans are paid monthly by Virtual Account, convenience store, or e-wallet. No automatic billing.')}</p>
    </>
  )
}
