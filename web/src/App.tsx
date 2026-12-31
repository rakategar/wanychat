import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { accountLabel, api, ApiError, avatarFallback, inboxApi, BETA_HOLD_EVENT, channelPref, switchAccount, type BetaInfo, type Me, type SocialAccount, type User } from './api'
import { Avatar, Loader, scrollTop, Spinner, useToast } from './components/ui'
import { Icon, type IconName } from './components/Icon'
import { fmt, planLabel } from './plans'
import { loadServerText, setLang, byLang, useLang, L, pl } from './i18n'
import { EmojiDock } from './components/Emoji'
import { LangToggle } from './components/LangToggle'
import { CHANNEL, ChannelLogo } from './components/Connect'
import Landing from './pages/Landing'
import Contact from './pages/Contact'
import Edukasi from './pages/Edukasi'
import NotFound from './pages/NotFound'
import AuthPage, { type AuthMode } from './pages/Auth'
import Onboarding from './pages/Onboarding'
import Dashboard from './pages/Dashboard'
import Automations from './pages/Automations'
import Activity from './pages/Activity'
import BillingPage from './pages/Billing'
import SettingsPage from './pages/Settings'
import AnalyticsPage from './pages/Analytics'
import TikTokPage from './pages/TikTok'
import FacebookPage from './pages/Facebook'
import PostingPage from './pages/Posting'
import ShopPage, { isShop } from './pages/Shop'
import { PLAN_ICON, PlanCard, planTone } from './components/PlanCard'
import InboxPage from './pages/Inbox'
import WhatsAppPage, { WhatsAppConnect } from './pages/WhatsApp'
import { BetaGate, BetaLanding, BetaWelcome } from './pages/Beta'

// Dasbor superadmin dimuat terpisah: tidak ikut terunduh oleh pengguna biasa
const AdminApp = lazy(() => import('./admin/AdminApp'))

// 'tiktok' = alamat lama (redirect OAuth TikTok): membuka dasbor kanal TikTok
export type Page = 'dashboard' | 'automations' | 'activity' | 'analytics' | 'billing' | 'settings' | 'tiktok' | 'posting' | 'messenger' | 'catalog' | 'payments' | 'whatsapp' | 'orders' | 'inbox' | 'profile'
type Channel = SocialAccount['type'] | 'none'
type NavItem = { id: Page; label: string; icon: IconName }

// Menu mengikuti akun yang sedang dibuka (seperti ManyChat): tiap kanal punya dasbornya sendiri
const CHANNEL_NAV: Record<Channel, NavItem[]> = byLang(() => ({
  instagram: [
    { id: 'dashboard', label: L('Beranda', 'Home'), icon: 'home' },
    { id: 'automations', label: L('Automasi', 'Automations'), icon: 'flow' },
    { id: 'posting', label: 'Post', icon: 'send' },
    { id: 'activity', label: L('Aktivitas', 'Activity'), icon: 'list' },
    { id: 'analytics', label: L('Analitik', 'Analytics'), icon: 'chart' },
  ],
  tiktok: [
    { id: 'dashboard', label: L('Beranda', 'Home'), icon: 'home' },
    { id: 'automations', label: L('Automasi', 'Automations'), icon: 'flow' },
    { id: 'posting', label: 'Post', icon: 'send' },
    { id: 'activity', label: L('Aktivitas', 'Activity'), icon: 'list' },
  ],
  facebook: [
    { id: 'dashboard', label: L('Beranda', 'Home'), icon: 'home' },
    { id: 'automations', label: L('Automasi', 'Automations'), icon: 'flow' },
    { id: 'messenger', label: 'Messenger', icon: 'chat' },
    { id: 'posting', label: 'Post', icon: 'send' },
    { id: 'activity', label: L('Aktivitas', 'Activity'), icon: 'list' },
    { id: 'analytics', label: L('Analitik', 'Analytics'), icon: 'chart' },
  ],
  whatsapp: [
    { id: 'dashboard', label: L('Beranda', 'Home'), icon: 'home' },
    { id: 'automations', label: L('Automasi', 'Automations'), icon: 'flow' },
    { id: 'activity', label: L('Aktivitas', 'Activity'), icon: 'list' },
    { id: 'profile', label: L('Profil', 'Profile'), icon: 'user' },
  ],
  none: [{ id: 'dashboard', label: L('Beranda', 'Home'), icon: 'home' }, { id: 'posting', label: 'Post', icon: 'send' }],
}))
// Inbox: satu daftar DM dari semua akun yang terhubung, jadi menunya sama di kanal mana pun
const INBOX_NAV: NavItem = { id: 'inbox', label: 'Inbox', icon: 'inbox' }
const ACCOUNT_NAV: NavItem[] = byLang(() => [
  // Toko berisi tab Pesanan, Katalog & Pembayaran (pages/Shop.tsx); satu toko per akun Wanychat, dipakai AI di semua kanal
  { id: 'orders', label: L('Toko', 'Store'), icon: 'store' },
  { id: 'billing', label: L('Langganan', 'Subscription'), icon: 'card' },
  { id: 'settings', label: L('Pengaturan', 'Settings'), icon: 'gear' },
])
const PAGES: Page[] = ['dashboard', 'automations', 'activity', 'analytics', 'billing', 'settings', 'tiktok', 'posting', 'messenger', 'catalog', 'payments', 'whatsapp', 'orders', 'inbox', 'profile']
const AUTH_MODES: AuthMode[] = ['login', 'register', 'verify', 'forgot', 'reset']

// Hash route: "" / "#/" = landing (tanpa panggilan API), "#/login" dst = halaman akun, "#/onboarding" = user baru,
// "#/dashboard" dst = panel, "#/admin" = dasbor superadmin
const readHash = () => {
  let [path, query = ''] = window.location.hash.replace(/^#\/?/, '').split('?')
  // #/tiktok & #/facebook: alamat pintas yang membuka dasbor kanal itu
  if (path === 'tiktok' || path === 'facebook') {
    channelPref.set(path)
    path = 'dashboard'
    window.history.replaceState(null, '', '#/dashboard' + (query ? '?' + query : ''))
  }
  // #/comments: alamat lama menu Komentar TikTok, sekarang bagian dari menu Post
  if (path === 'comments') {
    path = 'posting'; query = 'tab=terbit'
    window.history.replaceState(null, '', '#/posting?tab=terbit')
  }
  if (path === 'toko') {
    path = 'orders'
    window.history.replaceState(null, '', '#/orders')
  }
  return { path, params: new URLSearchParams(query) }
}
const KNOWN = new Set<string>([...PAGES, ...AUTH_MODES, 'onboarding', 'kontak', 'edukasi', 'facebook', 'beta'])
const isPanel = (path: string) => PAGES.includes(path as Page)
const needsSession = (path: string) => isPanel(path) || path === 'onboarding'
// #/beta (form early access) publik, tapi kalau browser ini pernah login, status akunnya dicek dulu tanpa memaksa login
const softSession = (path: string) => path === 'beta'
const pageFromHash = (): Page => {
  const { path } = readHash()
  return isPanel(path) ? (path as Page) : 'dashboard'
}

// Penanda non-rahasia bahwa browser ini pernah login (cookie sesi sendiri HttpOnly)
const HINT = 'wany_signed_in'
const hint = {
  get: () => { try { return localStorage.getItem(HINT) === '1' } catch { return false } },
  set: (on: boolean) => { try { if (on) localStorage.setItem(HINT, '1'); else localStorage.removeItem(HINT) } catch { /* mode privat */ } },
}

export default function App() {
  const [admin, setAdmin] = useState(() => readHash().path.startsWith('admin'))
  useEffect(() => {
    const f = () => setAdmin(readHash().path.startsWith('admin'))
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  if (admin) return <Suspense fallback={<Loader full />}><AdminApp /></Suspense>
  return <UserApp />
}

function UserApp() {
  const toast = useToast()
  const [me, setMeState] = useState<Me | null>(null)
  // Salinan sinkron untuk handler hashchange (bisa jalan sebelum React merender state baru)
  const meRef = useRef<Me | null>(null)
  const setMe = useCallback((m: Me | null) => { meRef.current = m; setMeState(m) }, [])
  const [route, setRoute] = useState(readHash)
  // Ganti bahasa = render ulang halaman publik dari awal (teksnya dibaca saat render)
  const lang = useLang()
  useEffect(() => { loadServerText() }, [lang])
  const [unread, setUnread] = useInboxUnread(!!me?.inbox, route.path === 'inbox')
  const [rail, setRail] = useRail()
  const [auth, setAuth] = useState<'checking' | 'out' | 'in'>(() => (needsSession(readHash().path) || (softSession(readHash().path) && hint.get()) ? 'checking' : 'out'))

  const loadMe = useCallback(async () => {
    const r = await api<Me>('auth.me')
    setMe(r)
    return r
  }, [setMe])

  // Pesan sekali jalan dari redirect OAuth / pembayaran (?linked=, ?connected=, ?error=, ?warn=), lalu dibersihkan dari URL
  const flash = useCallback(() => {
    const { path, params } = readHash()
    if (path === 'onboarding') return
    if (params.get('warn')) toast(params.get('warn')!, 'error')
    if (params.get('error') && isPanel(path)) toast(params.get('error')!, 'error')
    if (params.get('linked') === 'instagram') channelPref.set('instagram')
    if (params.get('linked') === 'instagram') toast(params.get('claimed') === '1' ? L('Instagram terhubung. Automasi dan data lamanya ikut masuk.', 'Instagram connected. Its earlier automations and data came along.') : L('Instagram terhubung.', 'Instagram connected.'))
    if (params.get('linked') === 'facebook' && path === 'posting') toast(L('Izin posting Facebook tersimpan.', 'Facebook posting permission saved.'))
    else if (params.get('linked') === 'facebook') {
      channelPref.set('facebook')
      const n = Number(params.get('pages') || 1)
      toast(n > 1 ? L(`${n} Page Facebook terhubung.`, `${n} Facebook Pages connected.`) : L('Page Facebook terhubung.', 'Facebook Page connected.'))
    }
    if (params.get('connected') === '1') toast(path === 'posting' ? L('Izin posting TikTok tersimpan.', 'TikTok posting permission saved.') : L('TikTok terhubung.', 'TikTok connected.'))
    // ?post= & ?tab= di #/posting (halaman status, tab) dan ?c= di #/inbox (percakapan) adalah alamat, bukan pesan sekali jalan
    if (isPanel(path) && params.size && !params.has('paid') && !params.has('plan') && !params.has('post') && !params.has('tab') && !params.has('c')) window.history.replaceState(null, '', '#/' + path)
  }, [toast])

  const checkAuth = useCallback(() => {
    setAuth('checking')
    loadMe()
      .then((r) => {
        hint.set(true)
        setAuth('in')
        const { path } = readHash()
        // Akun yang menunggu aktivasi early access tetap di halamannya (App menampilkan layar tunggu)
        if (r.beta && !r.beta.access) return
        // User yang belum menyelesaikan onboarding selalu diarahkan ke sana dulu (#/beta menampilkan tombol ke dasbor)
        if (!r.user.onboarding.done && path !== 'onboarding' && !softSession(path)) window.location.hash = '/onboarding'
        else flash()
      })
      .catch((e) => {
        const soft = softSession(readHash().path)
        if (!(soft && !(e instanceof ApiError && e.status === 401))) hint.set(false)
        setMe(null)
        setAuth('out')
        // #/beta tetap terbuka untuk tamu: sesi habis / server bermasalah tidak mengalihkan halaman
        if (soft) return
        if (e instanceof ApiError && e.status === 401) window.location.hash = '/login'
        else { toast(e.message, 'error'); window.history.replaceState(null, '', '#/') }
      })
  }, [loadMe, flash, toast, setMe])

  useEffect(() => {
    if (auth === 'checking') checkAuth()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onHash = () => {
      const r = readHash()
      const cur = meRef.current
      setRoute(r)
      if ((needsSession(r.path) || (softSession(r.path) && hint.get())) && !cur) checkAuth()
      else if (cur?.beta && !cur.beta.access) return // layar tunggu early access untuk semua halaman panel
      else if (isPanel(r.path) && cur && !cur.user.onboarding.done) window.location.hash = '/onboarding'
      else if (isPanel(r.path)) flash()
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [checkAuth, flash])

  // Server menolak permintaan karena akun ditahan mode beta (mis. mode beta baru dinyalakan / akses dicabut): muat ulang status
  useEffect(() => {
    const onHold = () => { if (meRef.current) loadMe().catch(() => {}) }
    window.addEventListener(BETA_HOLD_EVENT, onHold)
    return () => window.removeEventListener(BETA_HOLD_EVENT, onHold)
  }, [loadMe])

  const go = (p: Page) => { window.location.hash = '/' + p; scrollTop() }
  const logout = async () => {
    try { await api('auth.logout') } catch { /* sesi sudah habis */ }
    hint.set(false)
    setMe(null)
    setAuth('out')
    window.location.hash = '/'
  }
  const signedIn = (next: 'onboarding' | 'dashboard') => {
    setMe(null)
    setAuth('checking')
    window.location.hash = '/' + next
    checkAuth()
  }
  const setUser = (u: User) => { if (meRef.current) setMe({ ...meRef.current, user: u }) }
  const setBeta = (b: BetaInfo) => { if (meRef.current) setMe({ ...meRef.current, beta: b }) }
  // Cek ulang status early access: begitu disetujui, lanjut ke onboarding / dasbor
  const recheckBeta = async () => {
    const r = await loadMe()
    if (r.beta && !r.beta.access) return
    const to = r.user.onboarding.done ? '/dashboard' : '/onboarding'
    if (window.location.hash !== '#' + to) window.location.hash = to
  }

  const { path, params } = route
  if (path === 'kontak') return <Contact key={lang} signedIn={!!me || hint.get()} />
  if (path === 'edukasi') return <Edukasi key={lang} signedIn={!!me || hint.get()} slug={params.get('v') || ''} />
  if (path === 'beta' && auth !== 'checking') return me && me.beta && !me.beta.access
    ? <BetaGate me={me} onBeta={setBeta} onReload={recheckBeta} logout={logout} />
    : <BetaLanding me={auth === 'in' ? me : null} />
  if (AUTH_MODES.includes(path as AuthMode)) return <AuthPage mode={path as AuthMode} error={params.get('error') || ''} onSignedIn={signedIn} />
  // Hash route tak dikenal (#/xyz) = 404. Jangkar landing (#cara-kerja) tanpa "/" tetap ke landing.
  if (path && window.location.hash.startsWith('#/') && !KNOWN.has(path)) return <NotFound key={lang} signedIn={!!me || hint.get()} />
  if (auth === 'checking') return <Loader full />
  if (auth === 'out' || !me || !needsSession(path)) return <Landing key={lang} signedIn={!!me || hint.get()} />
  // Mode beta: akun yang belum disetujui hanya melihat form / layar menunggu aktivasi, di halaman panel mana pun
  if (me.beta && !me.beta.access) return <BetaGate me={me} onBeta={setBeta} onReload={recheckBeta} logout={logout} />
  if (path === 'onboarding') return <Onboarding key={params.get('step') || ''} me={me} onUser={setUser} onDone={(to) => { loadMe().catch(() => {}); window.location.hash = to }} />

  const { user, account, billing, accounts } = me
  const pref = channelPref.get()
  const channel: Channel = pref === 'tiktok' && me.tiktok ? 'tiktok' : pref === 'facebook' && me.facebook ? 'facebook'
    : pref === 'whatsapp' && me.whatsapp ? 'whatsapp'
    : account ? 'instagram' : me.tiktok ? 'tiktok' : me.facebook ? 'facebook' : me.whatsapp ? 'whatsapp' : 'none'
  const nav = me.inbox ? [CHANNEL_NAV[channel][0], INBOX_NAV, ...CHANNEL_NAV[channel].slice(1)] : CHANNEL_NAV[channel]
  const want = pageFromHash()
  // Halaman yang tidak ada di kanal ini (mis. Analitik saat membuka TikTok) jatuh ke dasbor kanal
  // #/whatsapp = formulir hubungkan nomor WhatsApp (tidak lewat OAuth), bisa dibuka dari kanal mana pun
  const page: Page = nav.some((n) => n.id === want) || ACCOUNT_NAV.some((n) => n.id === want) || isShop(want) || want === 'whatsapp' ? want : 'dashboard'
  const planName = planLabel(billing?.plan.name) || L('Gratis', 'Free')
  // Di HP, Inbox dibuka dari ikon di bilah atas supaya bilah bawah tidak penuh
  const tabs = [...CHANNEL_NAV[channel], ACCOUNT_NAV.find((n) => n.id === 'settings')!]
  const free = !billing || billing.plan.id === 'free'

  return (
    <div className={'shell' + (rail ? ' rail' : '')}>
      <Promo free={free} announcement={me.announcement} />
      <aside className="sidebar" aria-label={L('Menu utama', 'Main menu')}>
        <a className="sb-logo" href="#/" aria-label={L('Wanychat, ke halaman utama', 'Wanychat, go to the home page')}>
          <img className="brand-mark" src="/brand/logo-icon.png" alt="" /><span className="wordmark">Wanychat</span>
        </a>
        <WorkspaceSwitcher accounts={accounts} channel={channel} go={go} />
        <nav className="nav">
          {[...nav, ...ACCOUNT_NAV].map((n) => <NavButton key={n.id} item={n} on={page === n.id || (n.id === 'orders' && isShop(page))} go={go} count={n.id === 'orders' ? me.orders_pending || 0 : n.id === 'inbox' ? unread : 0} />)}
        </nav>
        <div className="sb-gap" />
        <button className="sb-collapse" onClick={() => setRail(!rail)} aria-label={rail ? L('Lebarkan menu', 'Expand menu') : L('Ciutkan menu', 'Collapse menu')} title={rail ? L('Lebarkan menu', 'Expand menu') : L('Ciutkan menu', 'Collapse menu')}>
          <Icon name={rail ? 'expand' : 'collapse'} size={16} />
        </button>
        <div className="sb-block">
          <div className="sb-lang"><Icon name="globe" /><span className="sb-lang-t">{L('Bahasa', 'Language')}</span><LangToggle /></div>
          <MeMenu user={user} go={go} logout={logout} />
          <a className="nav-item" href="#/kontak"><Icon name="help" /><span>{L('Bantuan', 'Help')}</span><span className="tip">{L('Bantuan', 'Help')}</span></a>
          {billing && <QuotaRing used={billing.usage.dm} limit={billing.plan.dm} />}
          <a className={'sb-pro tone-' + planTone(billing)} href="#/billing" aria-label={L('Paket ', 'Plan ') + planName} title={L('Paket ', 'Plan ') + planName}><Icon name={PLAN_ICON[planTone(billing)]} size={18} stroke={2.2} /></a>
        </div>
        {billing && <PlanCard billing={billing} />}
      </aside>

      <header className="mobile-bar">
        <a className="mb-logo" href="#/" aria-label={L('Wanychat, ke halaman utama', 'Wanychat, go to the home page')}><img src="/brand/logo-icon.png" alt="" width={32} height={32} /></a>
        <WorkspaceSwitcher accounts={accounts} channel={channel} go={go} compact />
        {me.inbox && (
          <button className={'mb-inbox' + (page === 'inbox' ? ' on' : '')} onClick={() => go('inbox')} aria-label={'Inbox' + (unread ? ', ' + unread + L(' belum dibaca', ' unread') : '')} aria-current={page === 'inbox' ? 'page' : undefined}>
            <Icon name="inbox" size={22} />{unread > 0 && <span className="nav-count" aria-hidden>{unread > 99 ? '99+' : unread}</span>}
          </button>
        )}
        <button className="mb-lang" onClick={() => setLang(lang === 'id' ? 'en' : 'id')} aria-label={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}><Icon name="globe" size={15} />{lang.toUpperCase()}</button>
        <button className={'mb-plan tone-' + planTone(billing)} onClick={() => go('billing')}>{free ? 'Upgrade' : billing.trial?.active ? <>Trial<span className="mb-plan-n"> {planName}</span></> : planName}</button>
      </header>

      <main className={'main' + (page === 'inbox' ? ' main-inbox' : '')} id="main">
        {page === 'dashboard' && <BetaWelcome beta={me.beta} />}
        {!!me.orders_pending && page === 'dashboard' && (
          <div className="callout green announce" role="status">
            {me.orders_pending}{L(' bukti bayar menunggu dicek. ', ` payment ${pl(me.orders_pending, 'proof')} waiting for your check. `)}<a href="#/orders">{L('Buka Toko', 'Open Store')}</a>
          </div>
        )}
        {billing?.group_inactive && channel === 'instagram' && (
          <div className="callout pink announce" role="status">
            {L('Akun ini tidak aktif: paket ', 'This account is inactive: the ')}{planLabel(billing.plan.name)}{L(' hanya untuk ', ' plan only covers ')}{billing.accounts_limit}{L(' akun Instagram. Automasi akun ini berhenti sampai paket dinaikkan atau akun lain dilepas. ', ' Instagram account(s). Its automations are stopped until you upgrade or disconnect another account. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a>
          </div>
        )}
        {channel === 'tiktok' && me.tiktok && ['dashboard', 'automations', 'activity'].includes(page) && (
          <TikTokPage key={me.tiktok.open_id} view={page as 'dashboard'} tiktok={me.tiktok} accounts={accounts} billing={billing} go={go} />
        )}
        {channel === 'facebook' && me.facebook && ['dashboard', 'automations', 'activity', 'analytics', 'messenger'].includes(page) && (
          <FacebookPage key={me.facebook.page_id} view={page as 'dashboard'} page={me.facebook} accounts={accounts} billing={billing} go={go} />
        )}
        {channel === 'whatsapp' && me.whatsapp && ['dashboard', 'automations', 'activity', 'profile'].includes(page) && (
          <WhatsAppPage key={me.whatsapp.phone_number_id} view={page as 'dashboard'} wa={me.whatsapp} accounts={accounts} billing={billing} go={go} reload={loadMe} />
        )}
        {page === 'whatsapp' && <WhatsAppConnect accounts={accounts} billing={billing} />}
        {channel !== 'tiktok' && channel !== 'facebook' && channel !== 'whatsapp' && <>
          {page === 'dashboard' && <Dashboard me={me} go={go} reload={loadMe} />}
          {page === 'automations' && <Automations account={account} billing={billing} />}
          {page === 'activity' && <Activity account={account} />}
          {page === 'analytics' && <AnalyticsPage account={account} billing={billing} go={go} />}
        </>}
        {page === 'posting' && <PostingPage me={me} params={params} reload={loadMe} />}
        {isShop(page) && <ShopPage tab={page} pending={me.orders_pending || 0} onChanged={loadMe} />}
        {page === 'inbox' && <InboxPage conv={params.get('c') || ''} onUnread={setUnread} />}
        {page === 'billing' && <BillingPage billing={billing} reload={loadMe} />}
        {page === 'settings' && <SettingsPage me={me} channel={channel} reload={loadMe} logout={logout} />}
      </main>

      <nav className="tabbar" aria-label="Menu">
        {tabs.map((n) => (
          <button key={n.id} className={page === n.id ? 'active' : ''} onClick={() => go(n.id)} aria-current={page === n.id ? 'page' : undefined}>
            <Icon name={n.icon} size={20} />{n.label}
          </button>
        ))}
      </nav>
      <EmojiDock />
    </div>
  )
}

function NavButton({ item, on, go, count = 0 }: { item: NavItem; on: boolean; go: (p: Page) => void; count?: number }) {
  return (
    <button className={'nav-item' + (on ? ' active' : '')} onClick={() => go(item.id)} aria-current={on ? 'page' : undefined}>
      <Icon name={item.icon} /><span>{item.label}</span><span className="tip" aria-hidden>{item.label}</span>
      {count > 0 && <span className="nav-count" aria-label={count + L(' perlu dicek', ' to check')}>{count > 99 ? '99+' : count}</span>}
    </button>
  )
}

// Jumlah percakapan belum dibaca untuk lencana menu. Saat halaman Inbox terbuka, halaman itu sendiri yang mengabarkan jumlahnya.
function useInboxUnread(enabled: boolean, open: boolean): [number, (n: number) => void] {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!enabled || open) return
    const tick = () => { if (!document.hidden) inboxApi<{ unread: number }>('inbox.count').then((r) => setN(r.unread || 0)).catch(() => { /* lencana boleh telat */ }) }
    tick()
    const id = window.setInterval(tick, 60000)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [enabled, open])
  return [enabled ? n : 0, setN]
}

// Lebar sidebar (214px / rail 64px) diingat per perangkat
const RAIL = 'wany_rail'
function useRail(): [boolean, (v: boolean) => void] {
  const [rail, set] = useState(() => { try { return localStorage.getItem(RAIL) === '1' } catch { return false } })
  return [rail, (v) => { set(v); try { localStorage.setItem(RAIL, v ? '1' : '0') } catch { /* mode privat */ } }]
}

// Banner hitam di atas panel: ajakan upgrade (paket Gratis) atau pengumuman admin. Bisa ditutup.
function Promo({ free, announcement }: { free: boolean; announcement: string }) {
  const key = 'wany_promo_' + (announcement ? 'a' + announcement.length + announcement.slice(0, 24) : 'free')
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem(key) === '1' } catch { return false } })
  if (hidden || (!announcement && !free)) return null
  const close = () => { setHidden(true); try { sessionStorage.setItem(key, '1') } catch { /* mode privat */ } }
  return (
    <div className={'promo' + (announcement ? ' info' : '')} role="status">
      <Icon name={announcement ? 'bell' : 'bolt'} />
      <div className="promo-text">
        {announcement
          ? <span>{announcement}</span>
          : <>
            <span>{L('Naikkan paket untuk kuota DM lebih besar dan DM tanpa tanda Wanychat', 'Upgrade for a bigger DM quota and DMs without the Wanychat tag')}</span>
            <a className="btn green sm" href="#/billing">{L('Lihat paket', 'See plans')}</a>
            <a className="link" href="/#harga">{L('Bandingkan harga', 'Compare prices')}</a>
          </>}
      </div>
      <button className="promo-x" onClick={close} aria-label={L('Tutup', 'Close')}><Icon name="x" size={16} /></button>
    </div>
  )
}

// Cincin kuota DM bulan ini (seperti "Free contacts limit" di ManyChat)
function QuotaRing({ used, limit }: { used: number; limit: number }) {
  const r = 8, c = 2 * Math.PI * r
  const pct = limit > 0 ? Math.min(1, used / limit) : 0
  return (
    <a className="sb-quota" href="#/billing" title={L(`DM otomatis bulan ini: ${fmt(used)} / ${limit > 0 ? fmt(limit) : L('tanpa batas', 'unlimited')}`, `Automated DMs this month: ${fmt(used)} / ${limit > 0 ? fmt(limit) : L('tanpa batas', 'unlimited')}`)}>
      <svg className={'ring' + (pct >= 1 ? ' full' : pct >= 0.8 ? ' warn' : '')} width={22} height={22} viewBox="0 0 22 22" aria-hidden>
        <circle className="track-c" cx={11} cy={11} r={r} />
        <circle className="val-c" cx={11} cy={11} r={r} strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
      </svg>
      <span>{L('DM otomatis', 'Automated DMs')}<b>{fmt(used)}/{limit > 0 ? fmt(limit) : '∞'}</b></span>
    </a>
  )
}

// Profil di dasar sidebar: nama, email, keluar
function MeMenu({ user, go, logout }: { user: User; go: (p: Page) => void; logout: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  const initial = (user.name || user.email).slice(0, 1).toUpperCase()
  return (
    <div className="me-menu" ref={ref}>
      <button className="nav-item" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {user.avatar ? <Avatar className="avatar-dot" src={user.avatar} name={user.name || user.email} /> : <span className="avatar-dot">{initial}</span>}
        <span>{L('Profil saya', 'My profile')}</span><span className="tip" aria-hidden>{L('Profil saya', 'My profile')}</span>
      </button>
      {open && (
        <div className="me-pop" role="menu">
          <div className="who">
            <div className="ellipsis" style={{ fontWeight: 600, color: 'var(--n900)' }}>{user.name || user.email}</div>
            <div className="small muted ellipsis">{user.email}</div>
          </div>
          <button role="menuitem" className="ws-item" onClick={() => { setOpen(false); go('settings') }}><Icon name="user" size={16} /> <span className="ellipsis">{L('Pengaturan akun', 'Account settings')}</span></button>
          <button role="menuitem" className="ws-item" onClick={() => { setOpen(false); go('billing') }}><Icon name="card" size={16} /> <span className="ellipsis">{L('Langganan', 'Subscription')}</span></button>
          <button role="menuitem" className="ws-item" onClick={logout}><Icon name="logout" size={16} /> <span className="ellipsis">{L('Keluar', 'Log out')}</span></button>
        </div>
      )}
    </div>
  )
}

// Pemilih akun di atas menu (seperti ManyChat): akun yang sedang dibuka + daftar akun Instagram, TikTok & Page Facebook
function WorkspaceSwitcher({ accounts, channel, go, compact }: { accounts: SocialAccount[]; channel: Channel; go: (p: Page) => void; compact?: boolean }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const cur = channel === 'none' ? null : accounts.find((a) => a.type === channel && a.current) || null
  const pick = async (a: SocialAccount) => {
    if (a.current) {
      channelPref.set(a.type)
      setOpen(false)
      if (a.type !== channel) { window.location.hash = '/dashboard'; window.location.reload() } else go('dashboard')
      return
    }
    setBusy(a.type + a.id)
    try { await switchAccount(a) } catch (e) { toast((e as Error).message, 'error'); setBusy('') }
  }
  const groups = (['instagram', 'tiktok', 'facebook', 'whatsapp'] as const).map((t) => ({ t, list: accounts.filter((a) => a.type === t) })).filter((g) => g.list.length)

  return (
    <div className={'ws' + (compact ? ' compact' : '')} ref={ref}>
      <button className="ws-current" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="ws-avatar">
          {cur ? <Avatar key={cur.type + cur.id} src={cur.avatar} fallback={avatarFallback(cur)} name={accountLabel(cur)} /> : <span className="avatar"><Icon name="plus" size={14} /></span>}
          {cur && <span className="ws-badge"><ChannelLogo type={cur.type} size={16} /></span>}
        </span>
        <span className="ws-text">
          <b className="ellipsis">{cur ? accountLabel(cur) : L('Belum ada akun', 'No account yet')}</b>
          <span className="small muted ellipsis">{cur ? CHANNEL[cur.type].label + (cur.active ? '' : L(' · tidak aktif', ' · inactive')) : L('Hubungkan Instagram, TikTok, Facebook, atau WhatsApp', 'Connect Instagram, TikTok, Facebook, or WhatsApp')}</span>
        </span>
        <span aria-hidden className="ws-caret"><Icon name="down" size={14} /></span>
      </button>
      {open && (
        <div className="ws-menu" role="menu">
          {groups.map((g) => (
            <div key={g.t} className="ws-group">
              <div className="ws-label"><ChannelLogo type={g.t} size={14} /> {CHANNEL[g.t].label}</div>
              {g.list.map((a) => {
                const on = a.type === channel && a.current
                return (
                  <button key={a.id} role="menuitem" className={'ws-item' + (on ? ' on' : '')} disabled={!!busy} onClick={() => pick(a)}>
                    <Avatar src={a.avatar} fallback={avatarFallback(a)} name={accountLabel(a)} />
                    <span className="ellipsis">{accountLabel(a)}</span>
                    {busy === a.type + a.id ? <Spinner /> : on ? <span aria-label={L('sedang dibuka', 'currently open')} style={{ display: "grid" }}><Icon name="check" size={16} /></span> : !a.active ? <span className="badge orange">{L('nonaktif', 'inactive')}</span> : null}
                  </button>
                )
              })}
            </div>
          ))}
          <button role="menuitem" className="ws-item add" onClick={() => { setOpen(false); go('settings') }}><Icon name="plus" size={15} /> {accounts.length ? L('Tambah / kelola akun', 'Add / manage accounts') : L('Hubungkan akun', 'Connect account')}</button>
        </div>
      )}
    </div>
  )
}
