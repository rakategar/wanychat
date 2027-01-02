import { useCallback, useEffect, useState } from 'react'
import { api, emptyTtRule, type Billing, type EventRow, type MatchMode, type Rule, type TikTokAccount } from '../api'
import { Confirm, Empty, EVENT_META, Field, Segmented, Loader, Spinner, STATUS_LABEL, Switch, timeAgo, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import type { TtVideo } from '../tiktok'
import { KeywordInput, Section } from './RuleEditor'
import { TemplateInput, TemplateText, VARS } from '../components/TemplateInput'
import { CommentPreview } from '../components/CommentPreview'
import { L, locale, S } from '../i18n'
import { planLabel } from '../plans'

// Automasi komentar TikTok: keyword -> balas publik / sembunyikan, atau balasan AI. Komentar dicek berkala (polling),
// bukan real-time, karena TikTok tidak mengirim notifikasi komentar ke aplikasi.
const T = { type: 'tiktok' }
const MAX = 150
export const pollMinutes = (_b?: Billing | null) => 2

type Kind = 'reply' | 'hide'

export function TtAutomations({ tiktok, billing, videos }: { tiktok: TikTokAccount; billing: Billing | null; videos: TtVideo[] | null }) {
  const toast = useToast()
  const [rules, setRules] = useState<Rule[] | null>(null)
  const [editing, setEditing] = useState<Rule | null>(null)
  const [deleting, setDeleting] = useState<Rule | null>(null)

  const load = useCallback(() => {
    api<{ rules: Rule[] }>('rules.list', T)
      .then((r) => setRules(r.rules.sort((a, b) => (b.id || 0) - (a.id || 0))))
      .catch((e) => { setRules([]); toast(e.message, 'error') })
  }, [toast])
  useEffect(load, [load])

  const toggle = async (rule: Rule, active: boolean) => {
    setRules((rs) => rs && rs.map((r) => (r.id === rule.id ? { ...r, active } : r)))
    try {
      await api('rules.save', { ...T, rule: { ...rule, active } })
      toast(active ? L(`"${rule.name}" aktif`, `"${rule.name}" is on`) : L(`"${rule.name}" dimatikan`, `"${rule.name}" is off`))
    } catch (e) { toast((e as Error).message, 'error'); load() }
  }
  const remove = async () => {
    if (!deleting) return
    const r = deleting
    setDeleting(null)
    try { await api('rules.delete', { ...T, id: r.id }); toast(L(`"${r.name}" dihapus`, `"${r.name}" deleted`)); load() } catch (e) { toast((e as Error).message, 'error') }
  }

  if (editing) return <TtRuleEditor initial={editing} videos={videos} username={tiktok.username} avatar={tiktok.avatar} billing={billing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />

  const limit = billing?.plan.rules || 0
  const full = !!limit && !!rules && rules.length >= limit
  const create = (r?: Rule) => (full ? toast(L(`Paket ${planLabel(billing?.plan.name)} maksimal ${limit} automasi per akun. Upgrade di menu Langganan.`, `The ${planLabel(billing?.plan.name)} plan allows up to ${limit} automations per account. Upgrade in the Subscription menu.`), 'error') : setEditing(r || emptyTtRule()))
  const spam = (): Rule => ({ ...emptyTtRule(), name: L('Sembunyikan spam', 'Hide spam'), keywords: 'slot, judi, gacor, pinjol, togel', hide_comment: true, comment_replies: '' })
  const thumb = (id: string) => videos?.find((v) => v.item_id === id)

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="row between">
        <p className="muted" style={{ margin: 0, maxWidth: 620 }}>
          {L('Komentar baru dicek tiap ', 'New comments are checked every ')}<b>{pollMinutes(billing)}{L(' menit', ' minutes')}</b>{L('. Hanya komentar yang masuk setelah automasi aktif yang diproses.', '. Only comments that arrive after the automation is on are processed.')}{limit > 0 && rules && <> <b>{rules.length}/{limit}</b>{L(' automasi terpakai.', ' automations used.')}</>}
        </p>
        <button className="btn primary" onClick={() => create()}>{L('+ Automasi baru', '+ New automation')}</button>
      </div>

      {!rules ? <Loader /> : rules.length === 0 ? (
        <Empty art="/lp/ic/tombol-dm.svg" title={L('Belum ada automasi TikTok', 'No TikTok automations yet')}>
          <p>{L('Contoh: orang komentar ', 'Example: someone comments ')}<code>harga</code>{L(' di video, lalu otomatis dibalas "Cek link di bio ya!". Atau sembunyikan komentar promosi judi otomatis.', ' on a video and automatically gets "Check the link in bio!". Or hide gambling promo comments automatically.')}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn primary" onClick={() => create()}>{L('Buat automasi balasan', 'Create a reply automation')}</button>
            <button className="btn" onClick={() => create(spam())}><Icon name="eyeoff" size={15} />{L(' Sembunyikan spam', ' Hide spam')}</button>
          </div>
        </Empty>
      ) : (
        <div className="grid two">
          {rules.map((r) => {
            const vids = r.post_ids === '*' ? [] : r.post_ids.split(',').map((s) => s.trim()).filter(Boolean)
            const kws = r.keywords.split(',').map((s) => s.trim()).filter(Boolean)
            const replies = r.comment_replies.split('\n').filter((s) => s.trim())
            return (
              <article key={r.id} className={'card rule-card' + (r.active ? '' : ' off')}>
                <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      {r.hide_comment ? <span className="badge orange">{L('Sembunyikan', 'Hide')}</span> : <span className="badge pink">{L('Balas komentar', 'Reply to comments')}</span>}
                      {r.ai_fallback && <span className="badge green">AI</span>}
                    </div>
                    <h3>{r.name}</h3>
                  </div>
                  <Switch checked={r.active} onChange={(v) => toggle(r, v)} />
                </div>
                <div className="small">
                  <span className="label">{L('Pemicu: ', 'Trigger: ')}</span>
                  {r.match_mode === 'any' ? L('semua komentar', 'all comments') : (
                    <span className="row" style={{ display: 'inline-flex', gap: 6 }}>
                      {kws.slice(0, 6).map((k) => <span key={k} className="chip" style={{ cursor: 'default', padding: '2px 8px' }}>{k}</span>)}
                      {kws.length > 6 && <span className="muted">+{kws.length - 6}</span>}
                      {r.match_mode === 'exact' && <span className="muted">{L('(persis)', '(exact)')}</span>}
                    </span>
                  )}
                </div>
                <div className="row small">
                  <span className="label">Video:</span>
                  {vids.length === 0 ? <span>{L('10 video terbaru', '10 latest videos')}</span> : (
                    <div className="thumbs">
                      {vids.slice(0, 5).map((id) => { const v = thumb(id); return v?.thumbnail_url ? <img key={id} src={v.thumbnail_url} alt="" /> : <span key={id} className="more"><Icon name="video" size={16} /></span> })}
                      {vids.length > 5 && <span className="more">+{vids.length - 5}</span>}
                    </div>
                  )}
                </div>
                {!r.hide_comment && (
                  <p className="small muted" style={{ margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                    {replies[0] ? <TemplateText text={replies[0]} vars={VARS.tiktok} /> : r.ai_fallback ? L('Dijawab AI', 'Answered by AI') : '-'}{replies.length > 1 && L(` (+${replies.length - 1} variasi)`, ` (+${replies.length - 1} variations)`)}
                  </p>
                )}
                <div className="row" style={{ marginTop: 'auto' }}>
                  <button className="btn sm" onClick={() => setEditing(r)}>Edit</button>
                  <button className="btn sm" onClick={() => create({ ...r, id: undefined, name: r.name + ' (salinan)', active: false })}>{L('Duplikat', 'Duplicate')}</button>
                  <span className="spacer" />
                  <button className="btn sm danger" onClick={() => setDeleting(r)}>{L('Hapus', 'Delete')}</button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {deleting && (
        <Confirm title={L('Hapus automasi?', 'Delete this automation?')} body={<>{L('Automasi ', 'The automation ')}<b>{deleting.name}</b>{L(' akan dihapus permanen. Log aktivitasnya tetap tersimpan.', ' will be permanently deleted. Its activity log is kept.')}</>}
          confirmLabel={L('Hapus', 'Delete')} onConfirm={remove} onCancel={() => setDeleting(null)} />
      )}
    </div>
  )
}

function TtRuleEditor({ initial, videos, username, avatar, billing, onCancel, onSaved }: {
  initial: Rule; videos: TtVideo[] | null; username: string; avatar?: string; billing: Billing | null; onCancel: () => void; onSaved: () => void
}) {
  const toast = useToast()
  const [r, setR] = useState<Rule>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = <K extends keyof Rule>(k: K, v: Rule[K]) => setR((x) => ({ ...x, [k]: v }))
  const kind: Kind = r.hide_comment ? 'hide' : 'reply'
  const [specific, setSpecific] = useState(!['', '*'].includes(initial.post_ids.trim()))
  const selected = specific ? r.post_ids.split(',').map((s) => s.trim()).filter((s) => s && s !== '*') : []
  const toggleVideo = (id: string) => set('post_ids', (selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]).join(','))
  const variants = r.comment_replies.split('\n').map((s) => s.trim()).filter(Boolean)
  const tooLong = variants.filter((v) => v.length > MAX)
  const plan = billing?.plan
  const canAi = !plan || plan.ai > 0 || (billing?.credits || 0) > 0
  const sample = (tpl: string) => tpl.replace(/\{username\}/gi, '@pembeli').replace(/\{nama\}/gi, 'pembeli')
  const firstKeyword = r.keywords.split(',')[0]?.trim() || 'harga'
  const sampleComment = kind === 'hide' ? `${firstKeyword} 88 gacor cek bio` : r.match_mode === 'any' ? 'keren kak!' : r.match_mode === 'exact' ? firstKeyword : `kak ${firstKeyword} berapa?`
  const firstVideo = specific && selected.length ? videos?.find((v) => v.item_id === selected[0]) : undefined

  const setKind = (k: Kind) => setR((x) => ({ ...x, hide_comment: k === 'hide', match_mode: k === 'hide' && x.match_mode === 'any' ? 'contains' : x.match_mode }))
  const save = async () => {
    setError('')
    if (specific && selected.length === 0) return setError(L('Pilih minimal satu video, atau pilih "Video terbaru".', 'Pick at least one video, or choose "Latest videos".'))
    if (kind === 'reply' && tooLong.length) return setError(L(`Balasan TikTok maksimal ${MAX} karakter per baris.`, `TikTok replies are limited to ${MAX} characters per line.`))
    setBusy(true)
    try {
      await api('rules.save', { ...T, rule: { ...r, post_ids: specific ? selected.join(',') : '*' } })
      toast(L(`Automasi "${r.name}" tersimpan`, `Automation "${r.name}" saved`))
      onSaved()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <button className="btn sm ghost" onClick={onCancel} style={{ marginLeft: -10, marginBottom: 6 }}><Icon name="back" size={15} />{L(' Kembali', ' Back')}</button>
          <h1>{initial.id ? L('Edit automasi TikTok', 'Edit TikTok automation') : L('Automasi TikTok baru', 'New TikTok automation')}</h1>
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
          <Section n={1} title={L('Nama & aksi', 'Name & action')}>
            <Field label={L('Nama automasi', 'Automation name')} htmlFor="tt-name">
              <input id="tt-name" className="input" value={r.name} onChange={(e) => set('name', e.target.value)} placeholder={L('mis. Tanya harga, arahkan ke bio', 'e.g. Price questions, point to bio')} />
            </Field>
            <Field label={L('Kalau komentar cocok', 'When a comment matches')} hint={kind === 'hide' ? L('Komentar disembunyikan dari publik (penulisnya tetap bisa melihat). Bisa ditampilkan lagi dari tab Komentar.', 'The comment is hidden from the public (its author can still see it). You can unhide it from the Comments tab.') : L('Wanychat membalas di kolom komentar video.', 'Wanychat replies in the video\'s comments.')}>
              <Segmented<Kind> value={kind} onChange={setKind} options={[{ value: 'reply', label: L('Balas komentar', 'Reply to comments') }, { value: 'hide', label: L('Sembunyikan komentar', 'Hide the comment') }]} />
            </Field>
          </Section>

          <Section n={2} title={L('Pemicu', 'Trigger')}>
            <Field label={L('Cocokkan', 'Match')} hint={r.match_mode === 'any' ? L('Setiap komentar baru akan dibalas.', 'Every new comment gets a reply.') : r.match_mode === 'exact' ? L('Hanya jika isinya persis sama dengan keyword (tidak peka huruf besar/kecil).', 'Only if the text is exactly the keyword (upper or lower case does not matter).') : L('Jika mengandung salah satu keyword (tidak peka huruf besar/kecil).', 'If it contains any of the keywords (upper or lower case does not matter).')}>
              <Segmented<MatchMode> value={r.match_mode} onChange={(v) => set('match_mode', v)}
                options={kind === 'hide' ? [{ value: 'contains', label: L('Mengandung keyword', 'Contains a keyword') }, { value: 'exact', label: L('Sama persis', 'Exact match') }]
                  : [{ value: 'contains', label: L('Mengandung keyword', 'Contains a keyword') }, { value: 'exact', label: L('Sama persis', 'Exact match') }, { value: 'any', label: L('Semua', 'All') }]} />
            </Field>
            {r.match_mode !== 'any' && (
              <Field label="Keyword" hint={L('Tekan Enter atau koma untuk menambah.', 'Press Enter or comma to add.')}>
                <KeywordInput value={r.keywords} onChange={(v) => set('keywords', v)} />
              </Field>
            )}
          </Section>

          <Section n={3} title="Video">
            <div className="row">
              <button type="button" className={'chip' + (!specific ? ' on' : '')} onClick={() => setSpecific(false)}>{L('🆕 10 video terbaru', '🆕 10 latest videos')}</button>
              <button type="button" className={'chip' + (specific ? ' on' : '')} onClick={() => setSpecific(true)}>{L('Pilih video ', 'Pick videos ')}{selected.length > 0 && `(${selected.length})`}</button>
            </div>
            <p className="hint">{specific
              ? L('Automasi video tertentu didahulukan di atas automasi "10 video terbaru": komentar di video ini ditangani automasi ini dulu (keyword, lalu balasan AI).', 'Automations for specific videos take priority over "10 latest videos": comments on these videos are handled by this automation first (keywords, then AI replies).')
              : L('Video baru otomatis ikut dipantau. Video yang punya automasi khusus tetap ditangani automasi khususnya lebih dulu; automasi ini jadi cadangan.', 'New videos are monitored automatically. Videos with their own automation are still handled by that one first; this one is the fallback.')}</p>
            {!specific ? null : videos === null ? <Spinner /> : videos.length === 0 ? <p className="hint">{L('Belum ada video.', 'No videos yet.')}</p> : (
              <div className="posts">
                {videos.map((v) => {
                  const on = selected.includes(v.item_id)
                  return (
                    <button key={v.item_id} type="button" className={'post' + (on ? ' on' : '')} onClick={() => toggleVideo(v.item_id)} title={v.caption || ''} aria-pressed={on}>
                      {v.thumbnail_url ? <img src={v.thumbnail_url} alt={v.caption?.slice(0, 60) || 'video'} loading="lazy" /> : <span aria-hidden><Icon name="video" /></span>}
                      <span className="tick">{on && <Icon name="check" size={13} stroke={2.5} />}</span>
                      <span className="cap">▶ {v.caption || L('Tanpa caption', 'No caption')}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </Section>

          {kind === 'reply' && (
            <Section n={4} title={L('Balasan komentar', 'Comment reply')}>
              <Field label={L('Variasi balasan', 'Reply variations')} hint={L(`Satu balasan per baris, dipilih acak. Maksimal ${MAX} karakter per baris (@username dihitung sesuai panjang username). Kosongkan bila hanya ingin balasan AI.`, `One reply per line, picked at random. Up to ${MAX} characters per line (@username counts at its real length). Leave empty for AI replies only.`)}>
                <TemplateInput label={L('Variasi balasan', 'Reply variations')} rows={4} value={r.comment_replies} vars={VARS.tiktok} onChange={(v) => set('comment_replies', v)} />
              </Field>
              {tooLong.length > 0 && <p className="hint" style={{ color: 'var(--danger)' }}>{tooLong.length}{L(' baris lebih dari ', ' line(s) over ')}{MAX}{L(' karakter.', ' characters.')}</p>}
              <p className="hint">{L('TikTok bisa menyaring balasan yang mirip spam, sehingga hanya kamu yang melihatnya. Jangan tulis link, buat kalimat yang benar-benar berbeda, dan jangan semuanya mengajak ke bio. Komentar sama dari orang yang sama dalam 10 menit hanya dibalas sekali.', 'TikTok may filter replies that look like spam, so only you can see them. Leave out links, write lines that really differ, and do not point every one to your bio. The same comment from the same person within 10 minutes is answered once.')}</p>
            </Section>
          )}

          {kind === 'reply' && (
            <Section n={5} title={L('Balasan AI', 'AI replies')} right={<Switch checked={r.ai_fallback} disabled={!canAi && !r.ai_fallback} onChange={(v) => set('ai_fallback', v)} />}>
              {!canAi ? <p className="hint"><span className="badge orange">{L('Kreator+', 'Creator+')}</span>{L(' Balasan AI tersedia mulai paket Kreator, atau beli top-up kredit AI. ', ' AI replies are available from the Creator plan, or with an AI credit top-up. ')}<a href="#/billing">{L('Lihat paket', 'See plans')}</a></p> : r.ai_fallback ? (
                <>
                <Field label={L('Konteks produk untuk AI', 'Product context for the AI')} hint={L('Komentar yang TIDAK cocok keyword dijawab AI (maks 150 karakter) berdasarkan konteks ini. Kuota AI dibagi dengan Instagram.', 'Comments that match NO keyword are answered by AI (150 characters max) from this context. The AI quota is shared with Instagram.')}>
                  <textarea className="input" rows={4} value={r.ai_context} onChange={(e) => set('ai_context', e.target.value)} placeholder={L('Nama produk, harga, cara order, link di bio, FAQ…', 'Product names, prices, how to order, link in bio, FAQ…')} />
                </Field>
                <label className="check" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
                  <input type="checkbox" checked={!!r.ai_reply_all} onChange={(e) => set('ai_reply_all', e.target.checked)} />
                  <span>{L('Balas semua komentar, termasuk "gamau", candaan, emoji, atau tag teman. Spam dan komentar kasar tetap dilewati.', 'Reply to every comment, including "no thanks", jokes, emoji, or tagged friends. Spam and abusive comments are still skipped.')}</span>
                </label>
                </>
              ) : <p className="hint">{L('Nyalakan supaya pertanyaan lain di video ini dijawab otomatis oleh AI.', 'Turn on to have AI answer other questions on these videos.')}</p>}
            </Section>
          )}
        </div>

        <aside className="preview-col">
          <div className="label" style={{ marginBottom: 10 }}>{L('Pratinjau', 'Preview')}</div>
          <CommentPreview platform="tiktok" owner={username} ownerAvatar={avatar} commenter="pembeli" comment={sampleComment}
            replies={kind === 'reply' ? variants.map((v) => sample(v).slice(0, MAX)) : []} ai={kind === 'reply' && r.ai_fallback && !variants.length}
            hidden={kind === 'hide'} post={firstVideo ? { thumb: firstVideo.thumbnail_url, caption: firstVideo.caption || '' } : null} />
        </aside>
      </div>
    </>
  )
}

export function TtActivity() {
  const toast = useToast()
  const [events, setEvents] = useState<EventRow[] | null>(null)
  const [errorsOnly, setErrorsOnly] = useState(false)
  const [clearing, setClearing] = useState(false)
  const load = useCallback(() => {
    api<{ events: EventRow[] }>('events.list', { ...T, limit: 300 })
      .then((r) => setEvents(r.events))
      .catch((e) => { setEvents((x) => x || []); toast(e.message, 'error') })
  }, [toast])
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])
  const shown = (events || []).filter((e) => !errorsOnly || e.status === 'error')

  return (
    <section className="card stack">
      <div className="row between">
        <div className="row" style={{ gap: 6 }}>
          <button className={'chip' + (!errorsOnly ? ' on' : '')} onClick={() => setErrorsOnly(false)}>{L('Semua', 'All')}</button>
          <button className={'chip' + (errorsOnly ? ' on' : '')} onClick={() => setErrorsOnly(true)}>Error</button>
        </div>
        <div className="row">
          <button className="btn sm danger" onClick={() => setClearing(true)}>{L('Bersihkan log', 'Clear log')}</button>
          <button className="btn sm" onClick={load}><Icon name="refresh" size={15} />{L(' Muat ulang', ' Refresh')}</button>
        </div>
      </div>
      {!events ? <Loader /> : shown.length === 0 ? (
        <Empty art="/lp/ic/komentar.svg" title={L('Belum ada aktivitas', 'No activity yet')}>{L('Komentar di video yang punya automasi aktif akan tercatat di sini.', 'Comments on videos with an active automation are logged here.')}</Empty>
      ) : (
        <div className="feed">
          {shown.map((e) => {
            const m = EVENT_META[e.type] || { label: e.type, color: '', icon: 'dots' }
            return (
              <div className="feed-item" key={e.id}>
                <div>
                  <span className={'badge ' + m.color}><Icon name={m.icon} size={13} /> {m.label}</span>
                  <div className="meta" style={{ marginTop: 4 }} title={new Date(e.createdAt).toLocaleString(locale())}>{timeAgo(e.createdAt)}</div>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="small">
                    {e.username ? <b>@{e.username}</b> : <span className="muted">{e.type === 'tt_error' || e.type === 'tt_video_gone' ? 'Wanychat' : '-'}</span>}
                    {e.rule_name && <span className="muted"> · {e.rule_name}</span>}
                  </div>
                  {e.text && <div className="text">{e.text}</div>}
                  {e.error && <div className="err">{S(e.error)}</div>}
                </div>
                <span className={'badge status-badge ' + (e.status === 'error' ? 'red' : e.status === 'skipped' ? '' : 'green')}>{STATUS_LABEL[e.status] || e.status}</span>
              </div>
            )
          })}
        </div>
      )}
      {clearing && (
        <Confirm title={L('Bersihkan log TikTok?', 'Clear the TikTok log?')} body={L('Semua log aktivitas akun TikTok ini dihapus permanen. Automasi tidak terpengaruh.', 'The whole activity log of this TikTok account is permanently deleted. Automations are not affected.')} confirmLabel={L('Hapus semua', 'Delete all')}
          onCancel={() => setClearing(false)}
          onConfirm={async () => { setClearing(false); try { await api('logs.clear', T); toast(L('Log dibersihkan', 'Log cleared')); load() } catch (e) { toast((e as Error).message, 'error') } }} />
      )}
    </section>
  )
}
