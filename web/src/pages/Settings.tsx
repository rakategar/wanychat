import { useEffect, useState, type ReactNode } from 'react'
import { accountLabel, api, avatarFallback, connectUrl, switchAccount, type Account, type Billing, type FacebookPage, type Me, type Profile, type SocialAccount } from '../api'
import { Avatar, Confirm, Field, Spinner, Switch, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { InstallCard } from '../components/Install'
import { LangToggle } from '../components/LangToggle'
import { CHANNEL, ChannelLogo, FbConnect } from '../components/Connect'
import { L, locale, pl } from '../i18n'
import { planLabel } from '../plans'

type Sub = { subscribed_fields: string[] }

export default function SettingsPage({ me, channel, reload, logout }: { me: Me; channel: string; reload: () => Promise<Me>; logout: () => void }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{L('Akun', 'Account')}</h1>
          <p>{L('Profil akun Wanychat, akun Instagram, TikTok, Page Facebook & WhatsApp yang terhubung, dan gaya balasan AI.', 'Your Wanychat profile, connected Instagram, TikTok, Facebook Page & WhatsApp accounts, and AI reply style.')}</p>
        </div>
      </div>
      <div className="grid two">
        <ProfileSection me={me} reload={reload} logout={logout} />
        <LinkedAccounts me={me} channel={channel} reload={reload} />
        <section className="card stack" style={{ gap: 10 }}>
          <h2 style={{ margin: 0 }}>{L('Toko', 'Store')}</h2>
          <p className="muted" style={{ margin: 0 }}>{L('Pesanan dari chat, produk, stok, dan cara bayar yang dipakai AI untuk menjawab pelanggan di semua kanal.', 'Chat orders, products, stock, and payment methods the AI uses to answer customers on every channel.')}</p>
          <div className="row" style={{ gap: 8 }}>
            <a className="btn" href="#/orders"><Icon name="bag" size={16} />{L(' Pesanan', ' Orders')}{me.orders_pending ? ' (' + me.orders_pending + ')' : ''}</a>
            <a className="btn" href="#/catalog"><Icon name="box" size={16} />{L(' Katalog', ' Catalog')}</a>
            <a className="btn" href="#/payments"><Icon name="wallet" size={16} />{L(' Pembayaran', ' Payments')}</a>
          </div>
        </section>
        {channel === 'instagram' && me.account && <InstagramSection key={me.account.ig_user_id} account={me.account} billing={me.billing} reload={reload} />}
        {channel === 'facebook' && me.facebook && <FacebookSection key={me.facebook.page_id} page={me.facebook} billing={me.billing} reload={reload} />}
        <section className="card stack" style={{ gap: 10 }}>
          <h2 style={{ margin: 0 }}>{L('Bahasa tampilan', 'Display language')}</h2>
          <p className="muted" style={{ margin: 0 }}>{L('Mengubah bahasa menu dan tombol di dasbor. Automasi, produk, dan chat kamu tidak ikut diterjemahkan.', 'Changes the language of the dashboard menus and buttons. Your automations, products, and chats are not translated.')}</p>
          <LangToggle full />
        </section>
        <InstallCard />
      </div>
    </>
  )
}

function ProfileSection({ me, reload, logout }: { me: Me; reload: () => Promise<Me>; logout: () => void }) {
  const toast = useToast()
  const { user } = me
  const [name, setName] = useState(user.name)
  const [promo, setPromo] = useState(user.marketing_opt_in)
  const [pw, setPw] = useState({ current: '', next: '' })
  const [busy, setBusy] = useState('')
  const run = async (label: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(label)
    try { await fn(); toast(ok) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
  }
  return (
    <section className="card stack">
      <div className="row" style={{ flexWrap: 'nowrap', gap: 14 }}>
        {user.avatar ? <img className="avatar" style={{ width: 64, height: 64 }} src={user.avatar} alt="" referrerPolicy="no-referrer" />
          : <span className="avatar" style={{ width: 64, height: 64 }}>{(user.name || user.email).slice(0, 1).toUpperCase()}</span>}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }} className="ellipsis">{user.name || L('Akun Wanychat', 'Wanychat account')}</div>
          <div className="muted ellipsis">{user.email}</div>
          <div className="row small" style={{ gap: 6, marginTop: 4 }}>
            {user.email_verified && <span className="badge green">{L('Email terverifikasi', 'Email verified')}</span>}
            {user.has_google && <span className="badge">Google</span>}
            {user.has_password && <span className="badge">Password</span>}
          </div>
        </div>
      </div>
      <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); run('profile', async () => { await api('user.update', { name, marketing_opt_in: promo }); await reload() }, L('Profil tersimpan', 'Profile saved')) }}>
        <Field label={L('Nama', 'Name')}><input className="input" value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} /></Field>
        <Switch checked={promo} onChange={setPromo} label={L('Terima tips & promo Wanychat lewat email', 'Get Wanychat tips & offers by email')} />
        <button className="btn primary" disabled={!!busy}>{busy === 'profile' ? <Spinner /> : L('Simpan profil', 'Save profile')}</button>
      </form>
      <hr className="rule" />
      <form className="stack" style={{ gap: 12 }} onSubmit={(e) => {
        e.preventDefault()
        run('pw', async () => { await api('user.password', pw); setPw({ current: '', next: '' }); await reload() }, user.has_password ? L('Password diganti', 'Password changed') : L('Password dibuat. Sekarang bisa masuk dengan email + password.', 'Password created. You can now log in with email + password.'))
      }}>
        <h3 className="card-title" style={{ margin: 0 }}>{user.has_password ? L('Ganti password', 'Change password') : L('Buat password', 'Create password')}</h3>
        {!user.has_password && <p className="small muted" style={{ margin: 0 }}>{L('Akunmu dibuat dengan Google. Buat password supaya bisa masuk juga dengan email.', 'Your account was created with Google. Create a password so you can also log in with email.')}</p>}
        {user.has_password && (
          <Field label={L('Password lama', 'Current password')}><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
        )}
        <Field label={L('Password baru', 'New password')} hint={L('Minimal 8 karakter, berisi huruf dan angka.', 'At least 8 characters, with letters and numbers.')}>
          <input className="input" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
        </Field>
        <button className="btn" disabled={!!busy || !pw.next}>{busy === 'pw' ? <Spinner /> : user.has_password ? L('Ganti password', 'Change password') : L('Buat password', 'Create password')}</button>
      </form>
      <hr className="rule" />
      <div className="row"><span className="spacer" /><button className="btn sm danger" onClick={logout}>{L('Keluar', 'Log out')}</button></div>
    </section>
  )
}

// Akun Instagram yang sedang dibuka: status koneksi + gaya balasan AI
function InstagramSection({ account, billing, reload }: { account: Account; billing: Billing | null; reload: () => Promise<Me> }) {
  const toast = useToast()
  const [busy, setBusy] = useState('')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [subs, setSubs] = useState<string[] | null>(null)
  const [statusError, setStatusError] = useState('')
  const [ai, setAi] = useState(account.ai_enabled)
  const [persona, setPersona] = useState(account.ai_persona)

  const check = async () => {
    setStatusError('')
    try {
      const r = await api<{ profile: Profile; subscriptions: Sub[] | null }>('ig.test')
      setProfile(r.profile)
      setSubs(r.subscriptions ? r.subscriptions.flatMap((s) => s.subscribed_fields) : [])
    } catch (e) {
      setStatusError((e as Error).message)
    }
  }
  useEffect(() => { check() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (label: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(label)
    try { await fn(); toast(ok) } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
  }

  const connected = !statusError
  const listening = !!subs?.includes('comments') && !!subs?.includes('messages')
  const expires = account.token_expires_at ? new Date(account.token_expires_at) : null
  const canPersona = !billing || billing.plan.persona

  return (
    <>
      <section className="card stack">
        <div className="row" style={{ flexWrap: 'nowrap', gap: 14 }}>
          <Avatar src={account.avatar} name={account.username} size={56} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 20, letterSpacing: '-0.02em' }}><span className="row" style={{ gap: 8 }}><ChannelLogo type="instagram" size={22} />@{account.username}</span></div>
            <div className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{account.name}</div>
            {profile && <div className="small"><b>{profile.followers_count?.toLocaleString(locale())}</b>{L(' pengikut · ', ' followers · ')}<b>{profile.media_count}</b>{L(' post', ' posts')}</div>}
          </div>
        </div>

        <div>
          <Status ok={subs === null && !statusError ? null : connected} title={connected ? L('Instagram terhubung', 'Instagram connected') : L('Koneksi bermasalah', 'Connection problem')}
            desc={statusError || L('Izin membaca komentar & mengirim DM aktif.', 'Permission to read comments & send DMs is active.')} />
          <Status ok={subs === null ? null : listening} title={listening ? L('Menerima komentar & DM', 'Receiving comments & DMs') : L('Belum menerima komentar & DM', 'Not receiving comments & DMs yet')}
            desc={listening ? L('Setiap komentar baru langsung diproses.', 'Every new comment is processed right away.') : L('Tekan "Perbaiki" supaya komentar dan DM diteruskan ke sistem.', 'Press "Fix" so comments and DMs reach the system.')}
            action={subs !== null && !listening && connected ? (
              <button className="btn sm green" disabled={!!busy} onClick={() => run('sub', async () => { await api('ig.subscribe'); await check() }, L('Sudah menerima komentar & DM', 'Now receiving comments & DMs'))}>
                {busy === 'sub' ? <Spinner /> : L('Perbaiki', 'Fix')}
              </button>
            ) : undefined} />
          <Status ok={!account.token_refresh_error} title={L('Koneksi diperpanjang otomatis', 'Connection renews automatically')}
            desc={account.token_refresh_error
              ? L('Gagal memperpanjang. Hubungkan ulang Instagram.', 'Renewal failed. Please reconnect Instagram.')
              : expires ? L(`Aman sampai ${expires.toLocaleDateString(locale(), { dateStyle: 'long' })}, lalu diperpanjang sendiri.`, `Good until ${expires.toLocaleDateString(locale(), { dateStyle: 'long' })}, then renews by itself.`) : L('Diperpanjang sendiri setiap hari.', 'Renews by itself every day.')} />
        </div>

        <div className="row">
          <button className="btn sm" disabled={!!busy} onClick={() => run('check', async () => { await check(); await reload() }, L('Status diperbarui', 'Status refreshed'))}>
            {busy === 'check' ? <Spinner /> : L('Periksa ulang', 'Check again')}
          </button>
          <a className="btn sm" href={connectUrl('instagram')}>{L('Hubungkan ulang Instagram', 'Reconnect Instagram')}</a>
        </div>
      </section>

      <section className="card stack">
        <div>
          <h2 className="card-title">{L('Balasan AI · @', 'AI replies · @')}{account.username}</h2>
          <p className="card-sub" style={{ margin: 0 }}>{L('Menjawab komentar yang tidak cocok keyword di automasi yang menyalakan "Balasan AI".', 'Answers comments that match no keyword, in automations with "AI replies" on.')}</p>
        </div>
        <Switch checked={ai} onChange={setAi} label={ai ? L('AI aktif', 'AI is on') : L('AI dimatikan', 'AI is off')} />
        <Field label={L('Gaya bahasa AI', 'AI tone of voice')} hint={canPersona
          ? L("Tulis seperti memberi arahan ke admin baru. Contoh: sapa dengan 'kak', maksimal 2 kalimat, jangan sebut harga.", 'Write it like instructions to a new admin. Example: greet with \'kak\', 2 sentences at most, do not mention prices.')
          : <>{L('Persona sendiri tersedia mulai paket Pro. Sekarang memakai gaya bawaan Wanychat. ', 'Your own persona is available from the Pro plan. The Wanychat default style is in use now. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a></>}>
          <textarea className="input" rows={5} value={persona} disabled={!canPersona} onChange={(e) => setPersona(e.target.value)} />
        </Field>
        <button className="btn primary" disabled={!!busy} onClick={() => run('ai', async () => { await api('settings.save', canPersona ? { ai_enabled: ai, ai_persona: persona } : { ai_enabled: ai }); await reload() }, L('Pengaturan AI tersimpan', 'AI settings saved'))}>
          {busy === 'ai' ? <Spinner /> : L('Simpan', 'Save')}
        </button>
      </section>
    </>
  )
}

// Page Facebook yang sedang dibuka: gaya balasan AI (status koneksi ada di Dasbor Facebook)
function FacebookSection({ page, billing, reload }: { page: FacebookPage; billing: Billing | null; reload: () => Promise<Me> }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [ai, setAi] = useState(page.ai_enabled)
  const [persona, setPersona] = useState(page.ai_persona)
  const canPersona = !billing || billing.plan.persona
  const save = async () => {
    setBusy(true)
    try {
      await api('settings.save', canPersona ? { type: 'facebook', ai_enabled: ai, ai_persona: persona } : { type: 'facebook', ai_enabled: ai })
      await reload()
      toast(L('Pengaturan AI tersimpan', 'AI settings saved'))
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <section className="card stack">
      <div>
        <h2 className="card-title row" style={{ gap: 8 }}><ChannelLogo type="facebook" size={18} />{L(' Balasan AI · ', ' AI replies · ')}{page.name}</h2>
        <p className="card-sub" style={{ margin: 0 }}>{L('Menjawab komentar di post Page yang tidak cocok keyword, di automasi yang menyalakan "Balasan AI".', 'Answers Page post comments that match no keyword, in automations with "AI replies" on.')}</p>
      </div>
      <Switch checked={ai} onChange={setAi} label={ai ? L('AI aktif', 'AI is on') : L('AI dimatikan', 'AI is off')} />
      <Field label={L('Gaya bahasa AI', 'AI tone of voice')} hint={canPersona
        ? L("Tulis seperti memberi arahan ke admin baru. Contoh: sapa dengan 'kak', maksimal 2 kalimat, jangan sebut harga.", 'Write it like instructions to a new admin. Example: greet with \'kak\', 2 sentences at most, do not mention prices.')
        : <>{L('Persona sendiri tersedia mulai paket Pro. Sekarang memakai gaya bawaan Wanychat. ', 'Your own persona is available from the Pro plan. The Wanychat default style is in use now. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a></>}>
        <textarea className="input" rows={5} value={persona} disabled={!canPersona} onChange={(e) => setPersona(e.target.value)} />
      </Field>
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={save}>{busy ? <Spinner /> : L('Simpan', 'Save')}</button>
        <FbConnect className="btn sm fb-btn">{L('Hubungkan ulang Facebook', 'Reconnect Facebook')}</FbConnect>
      </div>
    </section>
  )
}

function Status({ ok, title, desc, action }: { ok: boolean | null; title: string; desc: string; action?: ReactNode }) {
  return (
    <div className="check">
      <span className={'dot ' + (ok === null ? 'warn' : ok ? 'ok' : 'bad')} aria-hidden><Icon name={ok === null ? 'dots' : ok ? 'check' : 'x'} size={13} stroke={2.5} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, color: 'var(--n900)' }}>{title}</div>
        <div className="small muted" style={{ wordBreak: 'break-word' }}>{desc}</div>
      </div>
      {action}
    </div>
  )
}

// Akun sosial milik user: batas akun paket per platform (Instagram, TikTok & Page Facebook masing-masing), tiap akun punya dasbor sendiri
function LinkedAccounts({ me, channel, reload }: { me: Me; channel: string; reload: () => Promise<Me> }) {
  const toast = useToast()
  const [busy, setBusy] = useState('')
  const [unlink, setUnlink] = useState<SocialAccount | null>(null)
  const { accounts, billing } = me
  const limit = billing.accounts_limit
  const freeIg = Math.max(0, limit - accounts.filter((a) => a.type === 'instagram').length)
  const freeTt = Math.max(0, limit - accounts.filter((a) => a.type === 'tiktok').length)
  const freeFb = Math.max(0, limit - accounts.filter((a) => a.type === 'facebook').length)
  const freeWa = Math.max(0, limit - accounts.filter((a) => a.type === 'whatsapp').length)
  return (
    <section className="card stack">
      <div>
        <h2 className="card-title">{L('Akun sosial terhubung', 'Connected social accounts')}</h2>
        <p className="card-sub" style={{ margin: 0 }}>
          {L('Paket ', '')}{planLabel(billing.plan.name)}{L('', ' plan')}: {limit}{L(' akun Instagram + ', ' Instagram + ')}{limit}{L(' akun TikTok + ', ' TikTok + ')}{limit}{L(' Page Facebook + ', ` Facebook ${pl(limit, 'Page')} + `)}{limit}{L(' nomor WhatsApp', ` WhatsApp ${pl(limit, 'number')}`)}{limit > 1 ? L(', kuota DM & AI dipakai bersama', ', DM & AI quota shared') : ''}.{' '}
          {limit < 5 && <a href="#/billing">{L('Butuh lebih banyak?', 'Need more?')}</a>}
        </p>
      </div>
      <div>
        {accounts.length === 0 && <p className="muted" style={{ margin: 0 }}>{L('Belum ada akun terhubung.', 'No account connected yet.')}</p>}
        {accounts.map((a) => (
          <div key={a.type + a.id} className="member-row">
            <Avatar src={a.avatar} fallback={avatarFallback(a)} name={accountLabel(a)} />
            <div>
              <div className="ellipsis" style={{ fontWeight: 700 }}>{accountLabel(a)}</div>
              <div className="small muted">
                <ChannelLogo type={a.type} size={14} /> {CHANNEL[a.type].label}{a.current && a.type === channel ? L(' · sedang dibuka', ' · currently open') : ''}{!a.active ? L(' · tidak aktif (melebihi paket)', ' · inactive (over the plan limit)') : ''}
                {a.token_refresh_error ? L(' · perlu dihubungkan ulang', ' · needs reconnecting') : ''}
              </div>
            </div>
            {!a.current && (
              <button className="btn sm" disabled={!!busy} onClick={async () => { setBusy(a.id); try { await switchAccount(a) } catch (e) { toast((e as Error).message, 'error'); setBusy('') } }}>
                {busy === a.id ? <Spinner /> : L('Buka', 'Open')}
              </button>
            )}
            <button className="btn sm ghost" disabled={!!busy} onClick={() => setUnlink(a)}>{L('Lepas', 'Disconnect')}</button>
          </div>
        ))}
      </div>
      {freeIg + freeTt + freeFb + freeWa > 0 ? (
        <>
          <div className="row">
            {freeIg > 0 && <a className="btn ig-btn" href={connectUrl('instagram')}><ChannelLogo type="instagram" size={20} />{L(' Tambah Instagram', ' Add Instagram')}</a>}
            {freeTt > 0 && <a className="btn tt-btn" href={connectUrl('tiktok')}><ChannelLogo type="tiktok" size={20} />{L(' Tambah TikTok', ' Add TikTok')}</a>}
            {freeFb > 0 && <FbConnect className="btn fb-btn"><ChannelLogo type="facebook" size={20} />{L(' Tambah Page Facebook', ' Add Facebook Page')}</FbConnect>}
            {freeWa > 0 && <a className="btn wa-btn" href={connectUrl('whatsapp')}><ChannelLogo type="whatsapp" size={20} />{L(' Tambah WhatsApp', ' Add WhatsApp')}</a>}
          </div>
          <p className="hint" style={{ margin: 0 }}>{L('Slot tersisa: ', 'Slots left: ')}{freeIg} Instagram, {freeTt} TikTok, {freeFb}{L(' Page Facebook, ', ' Facebook Page, ')}{freeWa}{L(' WhatsApp. Di Facebook kamu bisa mencentang beberapa Page sekaligus. Kamu akan diarahkan ke halaman izin resmi. Untuk menambah akun lain di aplikasi yang sama, keluar dulu dari akun yang sedang login di instagram.com / tiktok.com.', ' WhatsApp. On Facebook you can tick several Pages at once. You will be taken to the official permission page. To add another account on the same platform, first log out of the current one at instagram.com / tiktok.com.')}</p>
        </>
      ) : <p className="hint" style={{ margin: 0 }}>{L('Semua slot Instagram, TikTok, Page Facebook & WhatsApp paket ini terpakai. ', 'All Instagram, TikTok, Facebook Page & WhatsApp slots of this plan are in use. ')}<a href="#/billing">{L('Naikkan paket', 'Upgrade')}</a>{L(' untuk menambah akun.', ' to add accounts.')}</p>}
      {unlink && (
        <Confirm
          title={L(`Lepas ${accountLabel(unlink)}?`, `Disconnect ${accountLabel(unlink)}?`)}
          body={<p style={{ margin: 0 }}>{unlink.type === 'tiktok'
            ? L('Izin akun TikTok ini dihapus dari Wanychat, dan semua automasi serta log aktivitasnya ikut dihapus permanen.', 'This TikTok account\'s permission is removed from Wanychat, and all its automations and activity log are permanently deleted.')
            : unlink.type === 'whatsapp'
            ? L('Token nomor ini dihapus dari Wanychat dan bot berhenti membalas. Semua automasi dan log aktivitas nomor ini ikut dihapus permanen.', 'This number\'s token is removed from Wanychat and the bot stops replying. All its automations and activity log are permanently deleted.')
            : unlink.type === 'facebook'
            ? L('Webhook Page ini dilepas dan izinnya dihapus dari Wanychat. Semua automasi, log aktivitas, dan follow-up Page ini ikut dihapus permanen.', 'This Page\'s webhook is disconnected and its permission removed from Wanychat. All its automations, activity log, and follow-ups are permanently deleted.')
            : L('Automasi akun ini berhenti dan izinnya dihapus dari Wanychat. Automasi & log tetap tersimpan dan kembali aktif kalau akun dihubungkan lagi.', 'This account\'s automations stop and its permission is removed from Wanychat. Automations & logs are kept and resume when you connect the account again.')}</p>}
          confirmLabel={L('Lepas akun', 'Disconnect account')}
          onCancel={() => setUnlink(null)}
          onConfirm={async () => {
            const target = unlink
            setUnlink(null)
            setBusy(target.id)
            try {
              await api('accounts.unlink', { type: target.type, id: target.id })
              toast(accountLabel(target) + L(' dilepas', ' disconnected'))
              await reload()
            } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
          }}
        />
      )}
    </section>
  )
}
