import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { api, mmeLink, type Channel, type MatchMode, type Media, type Rule } from '../api'
import { Avatar, Field, Segmented, Loader, Spinner, Switch, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { QrButton } from '../components/QrLink'
import { TemplateInput, VARS } from '../components/TemplateInput'
import { CommentPreview } from '../components/CommentPreview'
import type { Plan } from '../plans'
import { L, locale } from '../i18n'

interface Props {
  initial: Rule
  media: Media[] | null
  mediaError: string
  username: string
  avatar?: string
  plan: Plan | null
  credits?: number
  // facebook = automasi Page: komentar (+ sukai / sembunyikan), keyword DM Messenger, atau link m.me (ref)
  platform?: 'instagram' | 'facebook'
  pageId?: string
  onCancel: () => void
  onSaved: () => void
}

// Pesan DM bawaan per pemicu Facebook (diganti otomatis selama user belum mengubahnya)
const FB_DEFAULT_MSG: Partial<Record<Channel, string>> = {
  comment: 'Halo {nama}! Makasih udah komen. Tekan tombol di bawah ya, nanti aku kirim detailnya.',
  dm: 'Halo {nama}! Tekan tombol di bawah ya, nanti aku kirim detailnya.',
  ref: 'Halo {nama}! Makasih sudah mampir. Tekan tombol di bawah ya, nanti aku kirim detailnya.',
}

export default function RuleEditor({ initial, media, mediaError, username, avatar, plan, credits = 0, platform = 'instagram', pageId = '', onCancel, onSaved }: Props) {
  const fb = platform === 'facebook'
  const toast = useToast()
  const [r, setR] = useState<Rule>(initial)
  // Pratinjau mengikuti kolom yang sedang diisi: balasan komentar -> tampilan kolom komentar, pesan DM -> tampilan chat
  const [view, setView] = useState<'comment' | 'dm'>('comment')
  const showComments = () => setView('comment')
  const showDm = () => setView('dm')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = <K extends keyof Rule>(k: K, v: Rule[K]) => setR((x) => ({ ...x, [k]: v }))

  const [specific, setSpecific] = useState(!['', '*'].includes(initial.post_ids.trim()))
  const allPosts = !specific
  const selected = allPosts ? [] : r.post_ids.split(',').map((s) => s.trim()).filter((s) => s && s !== '*')
  const togglePost = (id: string) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]
    set('post_ids', next.join(','))
  }

  const save = async () => {
    setError('')
    if (r.channel === 'comment' && !allPosts && selected.length === 0) return setError(L('Pilih minimal satu post, atau pilih "Semua post".', 'Pick at least one post, or choose "All posts".'))
    if (!hide && r.dm_button_title && !r.dm_content) return setError(L('Isi "Pesan setelah tombol ditekan" atau kosongkan judul tombol.', 'Fill in "Message after the button is tapped", or clear the button title.'))
    if (hide && r.match_mode === 'any') return setError(L('Automasi sembunyikan komentar wajib memakai keyword.', 'An automation that hides comments must use keywords.'))
    if (ref && !/^[a-z0-9][a-z0-9_-]{1,39}$/.test(r.keywords)) return setError(L('Kode link 2-40 karakter: huruf kecil, angka, - atau _ (contoh: promo-desember).', 'Link code: 2-40 characters, lowercase letters, numbers, - or _ (example: promo-december).'))
    if (fb && !!r.dm_link_title !== !!r.dm_link_url) return setError(L('Tombol link butuh judul dan alamat (https://…), atau kosongkan keduanya.', 'The link button needs a title and an address (https://…), or leave both empty.'))
    setBusy(true)
    try {
      await api('rules.save', { ...(fb ? { type: 'facebook' } : {}), rule: { ...r, post_ids: allPosts ? '*' : selected.join(',') } })
      toast(L(`Automasi "${r.name}" tersimpan`, `Automation "${r.name}" saved`))
      onSaved()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const hide = fb && r.channel === 'comment' && !!r.hide_comment
  const ref = fb && r.channel === 'ref'
  const fbDm = fb && r.channel === 'dm'
  // Ganti pemicu Facebook: sembunyikan hanya untuk komentar; link m.me = kode persis; DM tanpa "Semua"
  const setChannel = (c: Channel) => setR((x) => ({ ...x, channel: c, hide_comment: c === 'comment' ? x.hide_comment : false,
    dm_message: Object.values(FB_DEFAULT_MSG).includes(x.dm_message) ? FB_DEFAULT_MSG[c] || x.dm_message : x.dm_message,
    match_mode: c === 'ref' ? 'exact' : c === 'dm' && x.match_mode === 'any' ? 'contains' : x.match_mode,
    keywords: c === 'ref' ? (x.channel === 'ref' ? x.keywords : '') : x.channel === 'ref' ? '' : x.keywords }))
  const link = ref && r.keywords ? mmeLink(pageId, r.keywords) : ''
  const linkOnContent = !!(r.dm_button_title && r.dm_content)
  const linkBtn = fb && r.dm_link_title && r.dm_link_url ? <div className="quick" style={{ alignSelf: 'flex-end' }}>↗ {r.dm_link_title}</div> : null
  const variants = r.comment_replies.split('\n').map((s) => s.trim()).filter(Boolean)
  // Facebook tidak punya @handle: {username} & {nama} = nama profil
  const who = fb ? 'Budi' : '@pembeli'
  const sample = (tpl: string) => tpl.replace(/\{username\}/gi, who).replace(/\{nama\}/gi, fb ? 'Budi' : 'pembeli')
  const firstKeyword = r.keywords.split(',')[0]?.trim() || 'info'
  const sampleComment = r.match_mode === 'any' ? 'mau dong kak' : r.match_mode === 'exact' ? firstKeyword : `kak ${firstKeyword} dong`
  const commentVars = fb ? VARS.fb : VARS.igComment
  const dmVars = fb ? VARS.fb : VARS.igDm
  const firstPost = !allPosts && selected.length ? media?.find((m) => m.id === selected[0]) : undefined
  const canFollowup = !plan || plan.followup
  const canAi = !plan || plan.ai > 0 || credits > 0
  const locked = (what: string) => <p className="hint"><span className="badge orange">{L('Kreator+', 'Creator+')}</span> {what}{L(' tersedia mulai paket Kreator. ', ' is available from the Creator plan. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a></p>

  return (
    <>
      <div className="page-head">
        <div>
          <button className="btn sm ghost" onClick={onCancel} style={{ marginLeft: -10, marginBottom: 6 }}><Icon name="back" size={15} />{L(' Kembali', ' Back')}</button>
          <h1>{initial.id ? L('Edit automasi', 'Edit automation') : L('Automasi baru', 'New automation')}</h1>
        </div>
        <div className="row save-bar">
          <Switch checked={r.active} onChange={(v) => set('active', v)} label={r.active ? L('Aktif', 'On') : L('Nonaktif', 'Off')} />
          <span className="spacer" />
          <button className="btn" onClick={onCancel}>{L('Batal', 'Cancel')}</button>
          <button className="btn primary" onClick={save} disabled={busy}>{busy ? <Spinner /> : L('Simpan', 'Save')}</button>
        </div>
      </div>

      {error && <div className="callout pink" role="alert" style={{ marginBottom: 20 }}>{error}</div>}

      <div className="editor">
        <div className="stack" style={{ gap: 22 }}>
          <Section n={1} title={L('Nama & pemicu', 'Name & trigger')}>
            <Field label={L('Nama automasi', 'Automation name')} htmlFor="name">
              <input id="name" className="input" value={r.name} onChange={(e) => set('name', e.target.value)} placeholder={L('mis. Promo kelas, kirim link', 'e.g. Class promo, send link')} />
            </Field>
            {fb && (
              <Field label={L('Dipicu oleh', 'Triggered by')} hint={ref ? L('Orang membuka link m.me (dari bio, website, iklan, atau QR) lalu langsung dapat pesan pembuka di Messenger.', 'Someone opens an m.me link (from a bio, website, ad, or QR) and gets an opening message in Messenger right away.')
                : fbDm ? L('Pesan Messenger yang mengandung keyword dibalas otomatis.', 'Messenger messages that contain a keyword get an automatic reply.') : undefined}>
                <Segmented<Channel>
                  value={r.channel}
                  onChange={setChannel}
                  options={[{ value: 'comment', label: L('Komentar post', 'Post comments') }, { value: 'dm', label: L('DM Messenger', 'Messenger DM') }, { value: 'ref', label: L('Link m.me', 'm.me link') }]}
                />
              </Field>
            )}
            {fb ? r.channel === 'comment' && (
              <Field label={L('Tindakan', 'Action')} hint={hide ? L('Komentar yang cocok disembunyikan dari publik (penulis & temannya tetap bisa melihat) dan tidak dibalas.', 'Matching comments are hidden from the public (the author & their friends can still see them) and get no reply.') : L('Komentar yang cocok dibalas, di-DM lewat Messenger, dan bisa disukai Page.', 'Matching comments get a reply, a Messenger DM, and can be liked by the Page.')}>
                <Segmented<'reply' | 'hide'>
                  value={hide ? 'hide' : 'reply'}
                  onChange={(v) => setR((x) => ({ ...x, hide_comment: v === 'hide', match_mode: v === 'hide' && x.match_mode === 'any' ? 'contains' : x.match_mode }))}
                  options={[{ value: 'reply', label: L('Balas & kirim DM', 'Reply & send DM') }, { value: 'hide', label: L('Sembunyikan komentar', 'Hide the comment') }]}
                />
              </Field>
            ) : (
              <Field label={L('Dipicu oleh', 'Triggered by')}>
                <Segmented
                  value={r.channel}
                  onChange={(v) => set('channel', v)}
                  options={[{ value: 'comment', label: L('Komentar post', 'Post comments') }, { value: 'dm', label: L('DM masuk', 'DMs in') }]}
                />
              </Field>
            )}
            {ref ? (
              <Field label={L('Kode link', 'Link code')} hint={L('Huruf kecil, angka, - atau _. Satu kode untuk satu automasi.', 'Lowercase letters, numbers, - or _. One code per automation.')}>
                <input className="input" data-no-emoji value={r.keywords} maxLength={40} placeholder="promo-desember"
                  onChange={(e) => set('keywords', e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))} />
                {link && (
                  <div className="row small" style={{ marginTop: 8, gap: 8 }}>
                    <code style={{ wordBreak: 'break-all' }}>{link}</code>
                    <button type="button" className="btn sm" onClick={() => navigator.clipboard?.writeText(link).then(() => toast(L('Link disalin', 'Link copied')), () => toast(L('Gagal menyalin', 'Could not copy'), 'error'))}>{L('Salin', 'Copy')}</button>
                    <QrButton link={link} code={r.keywords} />
                  </div>
                )}
              </Field>
            ) : <>
            <Field label={L('Cocokkan', 'Match')} hint={r.match_mode === 'any' ? L('Setiap komentar/DM akan dibalas.', 'Every comment/DM gets a reply.') : r.match_mode === 'exact' ? L('Hanya jika isinya persis sama dengan keyword (tidak peka huruf besar/kecil).', 'Only if the text is exactly the keyword (upper or lower case does not matter).') : L('Jika mengandung salah satu keyword (tidak peka huruf besar/kecil).', 'If it contains any of the keywords (upper or lower case does not matter).')}>
              <Segmented<MatchMode>
                value={r.match_mode}
                onChange={(v) => set('match_mode', v)}
                options={[{ value: 'contains', label: L('Mengandung keyword', 'Contains a keyword') }, { value: 'exact', label: L('Sama persis', 'Exact match') }, ...(hide || fbDm ? [] : [{ value: 'any' as MatchMode, label: L('Semua', 'All') }])]}
              />
            </Field>
            {r.match_mode !== 'any' && (
              <Field label="Keyword" hint={r.channel === 'dm' && r.ai_fallback ? L('Tekan Enter atau koma untuk menambah. Boleh kosong (beserta pesan balasan) jika automasi ini hanya untuk balasan AI.', 'Press Enter or comma to add. Can be empty (along with the reply message) if this automation is only for AI replies.') : L('Tekan Enter atau koma untuk menambah.', 'Press Enter or comma to add.')}>
                <KeywordInput value={r.keywords} onChange={(v) => set('keywords', v)} />
              </Field>
            )}
            </>}
          </Section>

          {r.channel === 'comment' && (
            <Section n={2} title={L('Postingan', 'Posts')}>
              <div className="row">
                <button type="button" className={'chip' + (allPosts ? ' on' : '')} onClick={() => setSpecific(false)}>{L('Semua post', 'All posts')}</button>
                <button type="button" className={'chip' + (!allPosts ? ' on' : '')} onClick={() => setSpecific(true)}>{L('Pilih post tertentu ', 'Pick specific posts ')}{selected.length > 0 && `(${selected.length})`}</button>
              </div>
              <p className="hint">{allPosts
                ? L('Post yang punya automasi khusus tetap ditangani automasi khususnya lebih dulu; automasi ini jadi cadangan untuk komentar yang tidak dijawabnya.', 'Posts with their own automation are still handled by that one first; this one is the fallback for comments it does not answer.')
                : L('Automasi khusus post didahulukan di atas automasi "Semua post": komentar di post ini ditangani automasi ini dulu (keyword, lalu balasan AI).', 'Automations for specific posts take priority over "All posts": comments on these posts are handled by this automation first (keywords, then AI replies).')}</p>
              {!allPosts && (
                media === null ? <Loader label={L('Memuat post…', 'Loading posts…')} /> : mediaError ? <div className="callout pink">{mediaError}</div> : (
                  <div className="posts">
                    {media.map((m) => {
                      const on = selected.includes(m.id)
                      return (
                        <button key={m.id} type="button" className={'post' + (on ? ' on' : '')} onClick={() => togglePost(m.id)} title={m.caption || ''} aria-pressed={on}>
                          <img src={m.thumbnail_url || m.media_url} alt={m.caption?.slice(0, 60) || 'post'} loading="lazy" />
                          <span className="tick">{on && <Icon name="check" size={13} stroke={2.5} />}</span>
                          <span className="cap">{m.media_type === 'VIDEO' ? '▶ ' : ''}{m.caption || new Date(m.timestamp).toLocaleDateString(locale())}</span>
                        </button>
                      )
                    })}
                  </div>
                )
              )}
            </Section>
          )}

          {hide && (
            <div className="callout yellow small">
              <b>{L('Moderasi.', 'Moderation.')}</b>{L(' Cocok untuk spam, promosi judi/pinjol, atau kata kasar. Komentar disembunyikan, bukan dihapus, jadi tetap bisa ditampilkan lagi dari Facebook.', ' Good for spam, gambling/loan promos, or abusive words. Comments are hidden, not deleted, so you can still unhide them from Facebook.')}
            </div>
          )}

          {r.channel === 'comment' && !hide && (
            <Section n={3} title={L('Balas komentar (publik)', 'Reply to the comment (public)')}>
              <Field label={L('Variasi balasan', 'Reply variations')} hint={L('Satu balasan per baris; dipilih acak supaya tidak terlihat seperti bot. Kosongkan jika tidak ingin membalas di kolom komentar.', 'One reply per line, picked at random so it does not look like a bot. Leave empty if you do not want to reply in the comments.')}>
                <TemplateInput label={L('Variasi balasan', 'Reply variations')} rows={4} value={r.comment_replies} vars={commentVars} onChange={(v) => set('comment_replies', v)} onFocus={showComments} />
              </Field>
              {fb && (
                <label className="check" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="checkbox" checked={!!r.like_comment} onChange={(e) => set('like_comment', e.target.checked)} />
                  <span>{L('Sukai komentar ini atas nama Page (tanda komentar sudah ditanggapi).', 'Like the comment as the Page (shows it has been handled).')}</span>
                </label>
              )}
            </Section>
          )}

          {!hide && <>
          <Section n={r.channel === 'comment' ? 4 : 2} title={r.channel === 'comment' ? L('DM pertama (private reply)', 'First DM (private reply)') : L('Balasan DM', 'DM reply')}>
            <Field label={L('Pesan', 'Message')} hint={r.channel === 'comment' ? L(`Terkirim ke siapa pun yang komentar, walau belum pernah ${fb ? L('chat di Messenger', 'Messenger chat') : 'DM'}. Hanya 1 pesan per komentar.`, `Sent to anyone who comments, even if they never sent a ${fb ? L('chat di Messenger', 'Messenger chat') : 'DM'} before. Only 1 message per comment.`)
              : ref ? L('Terkirim saat orang membuka link (juga orang yang belum pernah chat: lewat tombol Mulai).', 'Sent when someone opens the link (people who never chatted before get it through the Get Started button).') : undefined}>
              <TemplateInput label={L('Pesan', 'Message')} value={r.dm_message} vars={dmVars} onChange={(v) => set('dm_message', v)} onFocus={showDm} />
            </Field>
            <div className="grid two" style={{ gap: 14 }}>
              <Field label={L('Judul tombol (opsional)', 'Button title (optional)')} hint={L(`${r.dm_button_title.length}/20 karakter`, `${r.dm_button_title.length}/20 characters`)}>
                <input className="input" maxLength={20} value={r.dm_button_title} onChange={(e) => set('dm_button_title', e.target.value)} onFocus={showDm} placeholder={L('Kirim linknya', 'Send me the link')} />
              </Field>
            </div>
            {r.dm_button_title && (
              <Field label={L('Pesan setelah tombol ditekan', 'Message after the button is tapped')} hint={L('Biasanya berisi link / katalog. Saat tombol ditekan, jendela chat 24 jam terbuka.', 'Usually a link / catalog. Tapping the button opens the 24-hour chat window.')}>
                <TemplateInput label={L('Pesan setelah tombol ditekan', 'Message after the button is tapped')} value={r.dm_content} vars={dmVars} onChange={(v) => set('dm_content', v)} onFocus={showDm} placeholder={L('Ini linknya kak: https://…', 'Here is the link: https://…')} />
              </Field>
            )}
            {fb && (
              <div className="grid two" style={{ gap: 14 }}>
                <Field label={L('Tombol link (opsional)', 'Link button (optional)')} hint={L(`${(r.dm_link_title || '').length}/20 karakter`, `${(r.dm_link_title || '').length}/20 characters`)}>
                  <input className="input" maxLength={20} value={r.dm_link_title || ''} onChange={(e) => set('dm_link_title', e.target.value)} placeholder={L('Buka katalog', 'Open catalog')} />
                </Field>
                <Field label={L('Alamat link', 'Link address')} hint={linkOnContent ? L('Tombol muncul di pesan setelah tombol ditekan.', 'The button appears in the message sent after the first button is tapped.') : L('Tombol muncul di bawah pesan ini.', 'The button appears below this message.')}>
                  <input className="input" type="url" value={r.dm_link_url || ''} onChange={(e) => set('dm_link_url', e.target.value.trim())} placeholder="https://…" />
                </Field>
              </div>
            )}
            {r.channel === 'comment' && <div className="callout yellow small">
              <b>{L('Kenapa pakai tombol?', 'Why use a button?')}</b> {fb ? 'Messenger' : 'Instagram'}{L(' hanya mengizinkan 1 DM ke orang yang komentar', ' allows only 1 DM to someone who commented')}{fb ? L(' (maksimal 7 hari setelah komentar)', ' (up to 7 days after the comment)') : ''}{L('. Begitu dia menekan tombol, percakapan terbuka dan sistem boleh mengirim link + follow-up. Jika ', '. Once they tap the button, the chat opens and the system may send the link + follow-up. If ')}{fb ? 'Messenger' : 'Instagram'}{L(' menolak tombol, link langsung digabung ke DM pertama.', ' rejects the button, the link is added to the first DM instead.')}
            </div>}
          </Section>

          <Section n={r.channel === 'comment' ? 5 : 3} title="Follow-up" right={<Switch checked={r.followup_enabled} disabled={!canFollowup && !r.followup_enabled} onChange={(v) => set('followup_enabled', v)} />}>
            {!canFollowup ? locked('Follow-up') : r.followup_enabled ? (
              <>
                <Field label={L('Kirim setelah (menit)', 'Send after (minutes)')} hint={L('Dihitung dari DM pertama. Maksimal 1380 menit (23 jam).', 'Counted from the first DM. Up to 1380 minutes (23 hours).')}>
                  <input className="input" type="number" min={1} max={1380} value={r.followup_delay_min} onChange={(e) => set('followup_delay_min', Number(e.target.value))} style={{ maxWidth: 160 }} />
                </Field>
                <Field label={L('Pesan follow-up', 'Follow-up message')}>
                  <TemplateInput label={L('Pesan follow-up', 'Follow-up message')} rows={2} value={r.followup_message} vars={dmVars} onChange={(v) => set('followup_message', v)} onFocus={showDm} />
                </Field>
                <p className="hint">{L('Hanya terkirim jika orangnya sudah menekan tombol / membalas DM dalam 24 jam terakhir. Kalau tidak, statusnya jadi "expired".', 'Only sent if the person tapped the button / replied to the DM in the last 24 hours. Otherwise its status becomes "expired".')}</p>
              </>
            ) : <p className="hint">{L('Matikan jika tidak perlu pesan susulan.', 'Turn off if you do not need a follow-up message.')}</p>}
          </Section>

          {(r.channel === 'comment' || r.channel === 'dm') && (
            <Section n={r.channel === 'comment' ? 6 : 4} title={L('Balasan AI', 'AI replies')} right={<Switch checked={r.ai_fallback} disabled={!canAi && !r.ai_fallback} onChange={(v) => set('ai_fallback', v)} />}>
              {!canAi ? <p className="hint"><span className="badge orange">{L('Kreator+', 'Creator+')}</span>{L(' Balasan AI tersedia mulai paket Kreator, atau beli top-up kredit AI. ', ' AI replies are available from the Creator plan, or with an AI credit top-up. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a></p> : r.ai_fallback ? (
                <>
                <Field label={r.channel === 'dm' ? L('Konteks toko untuk AI', 'Store context for the AI') : L('Konteks produk untuk AI', 'Product context for the AI')}
                  hint={r.channel === 'dm'
                    ? L('DM yang TIDAK cocok automasi lain dijawab AI memakai konteks ini, riwayat chat terakhir, dan data Katalog (stok, harga, cara bayar).', 'DMs that match NO other automation are answered by AI using this context, recent chat history, and your Catalog (stock, prices, payment methods).')
                    : L('Komentar di post ini yang TIDAK cocok keyword akan dijawab AI di kolom komentar berdasarkan konteks ini dan data Katalog (stok & harga).', 'Comments on these posts that match NO keyword are answered by AI in the comments, using this context and your Catalog (stock & prices).')}>
                  <textarea className="input" rows={4} value={r.ai_context} onChange={(e) => set('ai_context', e.target.value)} placeholder={L('Nama toko, jam buka, ongkir, cara order, FAQ…', 'Store name, opening hours, shipping cost, how to order, FAQ…')} />
                </Field>
                {r.channel === 'comment' && (
                  <label className="check" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
                    <input type="checkbox" checked={!!r.ai_reply_all} onChange={(e) => set('ai_reply_all', e.target.checked)} />
                    <span>{L('Balas semua komentar, termasuk "gamau", candaan, emoji, atau tag teman. Spam dan komentar kasar tetap dilewati.', 'Reply to every comment, including "no thanks", jokes, emoji, or tagged friends. Spam and abusive comments are still skipped.')}</span>
                  </label>
                )}
                {r.channel === 'dm' && <OrdersCheck checked={!!r.ai_orders} onChange={(v) => set('ai_orders', v)} />}
                <p className="hint" style={{ marginTop: 8 }}>{L('Stok dan harga diambil dari menu ', 'Stock and prices come from the ')}<a href="#/catalog">{L('Katalog', 'Catalog')}</a>{L('; nomor rekening & QRIS dari menu ', 'menu; bank accounts & QRIS from ')}<a href="#/payments">{L('Pembayaran', 'Payments')}</a>.</p>
                </>
              ) : <p className="hint">{r.channel === 'dm'
                ? L('Nyalakan supaya DM lain (mis. "stok kaos hitam ada?") dijawab otomatis oleh AI dari data Katalog.', 'Turn on to have AI answer other DMs (e.g. "is the black shirt in stock?") from your Catalog.')
                : L('Nyalakan supaya pertanyaan lain di post ini dijawab otomatis oleh AI.', 'Turn on to have AI answer other questions on these posts.')}</p>}
            </Section>
          )}
          </>}
        </div>

        <aside className="preview-col">
          <div className="label" style={{ marginBottom: 10 }}>{L('Pratinjau', 'Preview')}</div>
          {r.channel === 'comment' && !hide && (
            <div className="preview-tabs">
              <Segmented<'comment' | 'dm'> value={view} onChange={setView}
                options={[{ value: 'comment', label: L('Kolom komentar', 'Comment section') }, { value: 'dm', label: fb ? 'Messenger' : 'DM' }]} />
            </div>
          )}
          {r.channel === 'comment' && (hide || view === 'comment') ? (
            <CommentPreview platform={fb ? 'facebook' : 'instagram'} owner={username} ownerAvatar={avatar}
              commenter={fb ? 'Budi' : 'pembeli'} comment={hide ? `${firstKeyword} 88 gacor cek bio` : sampleComment}
              replies={variants.map(sample)} ai={r.ai_fallback && !variants.length} hidden={hide} liked={fb && !!r.like_comment}
              post={firstPost ? { thumb: firstPost.thumbnail_url || firstPost.media_url, caption: firstPost.caption || '' } : null} />
          ) : (
          <div className="phone">
            <div className="phone-top">
              <Avatar src={avatar} name={username} />
              <div><div style={{ fontWeight: 700 }}>{fb ? username : '@' + username}</div><div className="small muted">{fb ? 'Facebook · Messenger' : 'Instagram'}</div></div>
            </div>
            <div className="phone-body">
              {r.channel === 'comment' ? (
                <div className="sys"><Icon name="reply" size={13} />{L(' Membalas komentar ', ' Replying to a comment ')}{who}: “{sampleComment}”</div>
              ) : ref ? (
                <div className="sys"><Icon name="link" size={13} />{L(' Membuka link m.me', ' Opened the m.me link')}{r.keywords ? ` (${r.keywords})` : ''}</div>
              ) : (
                <div className="bubble them">{r.match_mode === 'any' ? 'halo kak' : firstKeyword}</div>
              )}
              {r.dm_message && <div className="bubble me">{sample(r.dm_message)}</div>}
              {r.dm_message && !linkOnContent && linkBtn}
              {r.dm_button_title && r.dm_content && (
                <>
                  <div className="quick">{r.dm_button_title}</div>
                  <div className="bubble them">{r.dm_button_title}</div>
                  <div className="bubble me">{sample(r.dm_content)}</div>
                  {linkBtn}
                </>
              )}
              {r.followup_enabled && r.followup_message && (
                <>
                  <div className="sys"><Icon name="clock" size={13} /> {r.followup_delay_min}{L(' menit kemudian', ' minutes later')}</div>
                  <div className="bubble me">{sample(r.followup_message)}</div>
                </>
              )}
              {r.channel === 'comment' && !r.dm_message && <div className="sys">{L('Tidak mengirim DM', 'Sends no DM')}</div>}
            </div>
          </div>
          )}
        </aside>
      </div>
    </>
  )
}

export function Section({ n, title, right, children }: { n: number; title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card stack">
      <div className="row between" style={{ flexWrap: 'nowrap' }}>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <span className="step-num">{n}</span>
          <h2 className="card-title" style={{ margin: 0 }}>{title}</h2>
        </div>
        {right}
      </div>
      {children}
    </section>
  )
}

export function KeywordInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState('')
  const list = value.split(',').map((s) => s.trim()).filter(Boolean)
  const add = (raw: string) => {
    const parts = raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    const next = [...list]
    for (const p of parts) if (!next.includes(p)) next.push(p)
    onChange(next.join(', '))
    setDraft('')
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'Enter' || e.key === ',') && draft.trim()) { e.preventDefault(); add(draft) }
    if (e.key === 'Backspace' && !draft && list.length) onChange(list.slice(0, -1).join(', '))
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      {list.length > 0 && (
        <div className="row" style={{ gap: 6 }}>
          {list.map((k) => (
            <span key={k} className="chip on">
              {k}
              <button type="button" aria-label={L(`hapus ${k}`, `remove ${k}`)} style={{ color: 'inherit' }} onClick={() => onChange(list.filter((x) => x !== k).join(', '))}>×</button>
            </span>
          ))}
        </div>
      )}
      <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} onBlur={() => draft.trim() && add(draft)} placeholder={L('info, harga, link…', 'info, price, link…')} />
    </div>
  )
}

// Pencatatan pesanan oleh AI (DM Instagram / Messenger / WhatsApp): dipakai juga oleh editor automasi WhatsApp
export function OrdersCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10 }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: 3 }} />
      <span>{L('AI boleh mencatat pesanan. Saat pelanggan jelas setuju membeli, sistem mengirim total (dengan kode unik) dan cara bayar, lalu menahan stok. Bukti transfer dari pelanggan masuk ke menu ', 'AI may take orders. When a customer clearly agrees to buy, the system sends the total (with a unique code) and payment methods, then reserves the stock. The customer\'s transfer proof goes to ')}<a href="#/orders">{L('Pesanan', 'Orders')}</a>{L(' untuk kamu konfirmasi.', ' for you to confirm.')}</span>
    </label>
  )
}
