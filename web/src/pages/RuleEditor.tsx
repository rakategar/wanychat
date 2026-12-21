import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { api, mmeLink, type Channel, type MatchMode, type Media, type Rule } from '../api'
import { Avatar, Field, Segmented, Loader, Spinner, Switch, useToast } from '../components/ui'
import { Icon } from '../components/Icon'
import { QrButton } from '../components/QrLink'
import { TemplateInput, VARS } from '../components/TemplateInput'
import { CommentPreview } from '../components/CommentPreview'
import type { Plan } from '../plans'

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
    if (r.channel === 'comment' && !allPosts && selected.length === 0) return setError('Pilih minimal satu post, atau pilih "Semua post".')
    if (!hide && r.dm_button_title && !r.dm_content) return setError('Isi "Pesan setelah tombol ditekan" atau kosongkan judul tombol.')
    if (hide && r.match_mode === 'any') return setError('Automasi sembunyikan komentar wajib memakai keyword.')
    if (ref && !/^[a-z0-9][a-z0-9_-]{1,39}$/.test(r.keywords)) return setError('Kode link 2-40 karakter: huruf kecil, angka, - atau _ (contoh: promo-desember).')
    if (fb && !!r.dm_link_title !== !!r.dm_link_url) return setError('Tombol link butuh judul dan alamat (https://…), atau kosongkan keduanya.')
    setBusy(true)
    try {
      await api('rules.save', { ...(fb ? { type: 'facebook' } : {}), rule: { ...r, post_ids: allPosts ? '*' : selected.join(',') } })
      toast(`Automasi "${r.name}" tersimpan`)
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
  const locked = (what: string) => <p className="hint"><span className="badge orange">Kreator+</span> {what} tersedia mulai paket Kreator. <a href="#/billing">Lihat paket</a></p>

  return (
    <>
      <div className="page-head">
        <div>
          <button className="btn sm ghost" onClick={onCancel} style={{ marginLeft: -10, marginBottom: 6 }}><Icon name="back" size={15} /> Kembali</button>
          <h1>{initial.id ? 'Edit automasi' : 'Automasi baru'}</h1>
        </div>
        <div className="row save-bar">
          <Switch checked={r.active} onChange={(v) => set('active', v)} label={r.active ? 'Aktif' : 'Nonaktif'} />
          <span className="spacer" />
          <button className="btn" onClick={onCancel}>Batal</button>
          <button className="btn primary" onClick={save} disabled={busy}>{busy ? <Spinner /> : 'Simpan'}</button>
        </div>
      </div>

      {error && <div className="callout pink" role="alert" style={{ marginBottom: 20 }}>{error}</div>}

      <div className="editor">
        <div className="stack" style={{ gap: 22 }}>
          <Section n={1} title="Nama & pemicu">
            <Field label="Nama automasi" htmlFor="name">
              <input id="name" className="input" value={r.name} onChange={(e) => set('name', e.target.value)} placeholder="mis. Promo kelas, kirim link" />
            </Field>
            {fb && (
              <Field label="Dipicu oleh" hint={ref ? 'Orang membuka link m.me (dari bio, website, iklan, atau QR) lalu langsung dapat pesan pembuka di Messenger.'
                : fbDm ? 'Pesan Messenger yang mengandung keyword dibalas otomatis.' : undefined}>
                <Segmented<Channel>
                  value={r.channel}
                  onChange={setChannel}
                  options={[{ value: 'comment', label: 'Komentar post' }, { value: 'dm', label: 'DM Messenger' }, { value: 'ref', label: 'Link m.me' }]}
                />
              </Field>
            )}
            {fb ? r.channel === 'comment' && (
              <Field label="Tindakan" hint={hide ? 'Komentar yang cocok disembunyikan dari publik (penulis & temannya tetap bisa melihat) dan tidak dibalas.' : 'Komentar yang cocok dibalas, di-DM lewat Messenger, dan bisa disukai Page.'}>
                <Segmented<'reply' | 'hide'>
                  value={hide ? 'hide' : 'reply'}
                  onChange={(v) => setR((x) => ({ ...x, hide_comment: v === 'hide', match_mode: v === 'hide' && x.match_mode === 'any' ? 'contains' : x.match_mode }))}
                  options={[{ value: 'reply', label: 'Balas & kirim DM' }, { value: 'hide', label: 'Sembunyikan komentar' }]}
                />
              </Field>
            ) : (
              <Field label="Dipicu oleh">
                <Segmented
                  value={r.channel}
                  onChange={(v) => set('channel', v)}
                  options={[{ value: 'comment', label: 'Komentar post' }, { value: 'dm', label: 'DM masuk' }]}
                />
              </Field>
            )}
            {ref ? (
              <Field label="Kode link" hint="Huruf kecil, angka, - atau _. Satu kode untuk satu automasi.">
                <input className="input" value={r.keywords} maxLength={40} placeholder="promo-desember"
                  onChange={(e) => set('keywords', e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))} />
                {link && (
                  <div className="row small" style={{ marginTop: 8, gap: 8 }}>
                    <code style={{ wordBreak: 'break-all' }}>{link}</code>
                    <button type="button" className="btn sm" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link disalin'), () => toast('Gagal menyalin', 'error'))}>Salin</button>
                    <QrButton link={link} code={r.keywords} />
                  </div>
                )}
              </Field>
            ) : <>
            <Field label="Cocokkan" hint={r.match_mode === 'any' ? 'Setiap komentar/DM akan dibalas.' : r.match_mode === 'exact' ? 'Hanya jika isinya persis sama dengan keyword (tidak peka huruf besar/kecil).' : 'Jika mengandung salah satu keyword (tidak peka huruf besar/kecil).'}>
              <Segmented<MatchMode>
                value={r.match_mode}
                onChange={(v) => set('match_mode', v)}
                options={[{ value: 'contains', label: 'Mengandung keyword' }, { value: 'exact', label: 'Sama persis' }, ...(hide || fbDm ? [] : [{ value: 'any' as MatchMode, label: 'Semua' }])]}
              />
            </Field>
            {r.match_mode !== 'any' && (
              <Field label="Keyword" hint={r.channel === 'dm' && r.ai_fallback ? 'Tekan Enter atau koma untuk menambah. Boleh kosong (beserta pesan balasan) jika automasi ini hanya untuk balasan AI.' : 'Tekan Enter atau koma untuk menambah.'}>
                <KeywordInput value={r.keywords} onChange={(v) => set('keywords', v)} />
              </Field>
            )}
            </>}
          </Section>

          {r.channel === 'comment' && (
            <Section n={2} title="Postingan">
              <div className="row">
                <button type="button" className={'chip' + (allPosts ? ' on' : '')} onClick={() => setSpecific(false)}>Semua post</button>
                <button type="button" className={'chip' + (!allPosts ? ' on' : '')} onClick={() => setSpecific(true)}>Pilih post tertentu {selected.length > 0 && `(${selected.length})`}</button>
              </div>
              <p className="hint">{allPosts
                ? 'Post yang punya automasi khusus tetap ditangani automasi khususnya lebih dulu; automasi ini jadi cadangan untuk komentar yang tidak dijawabnya.'
                : 'Automasi khusus post didahulukan di atas automasi "Semua post": komentar di post ini ditangani automasi ini dulu (keyword, lalu balasan AI).'}</p>
              {!allPosts && (
                media === null ? <Loader label="Memuat post…" /> : mediaError ? <div className="callout pink">{mediaError}</div> : (
                  <div className="posts">
                    {media.map((m) => {
                      const on = selected.includes(m.id)
                      return (
                        <button key={m.id} type="button" className={'post' + (on ? ' on' : '')} onClick={() => togglePost(m.id)} title={m.caption || ''} aria-pressed={on}>
                          <img src={m.thumbnail_url || m.media_url} alt={m.caption?.slice(0, 60) || 'post'} loading="lazy" />
                          <span className="tick">{on && <Icon name="check" size={13} stroke={2.5} />}</span>
                          <span className="cap">{m.media_type === 'VIDEO' ? '▶ ' : ''}{m.caption || new Date(m.timestamp).toLocaleDateString('id-ID')}</span>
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
              <b>Moderasi.</b> Cocok untuk spam, promosi judi/pinjol, atau kata kasar. Komentar disembunyikan, bukan dihapus,
              jadi tetap bisa ditampilkan lagi dari Facebook.
            </div>
          )}

          {r.channel === 'comment' && !hide && (
            <Section n={3} title="Balas komentar (publik)">
              <Field label="Variasi balasan" hint="Satu balasan per baris; dipilih acak supaya tidak terlihat seperti bot. Kosongkan jika tidak ingin membalas di kolom komentar.">
                <TemplateInput label="Variasi balasan" rows={4} value={r.comment_replies} vars={commentVars} onChange={(v) => set('comment_replies', v)} onFocus={showComments} />
              </Field>
              {fb && (
                <label className="check" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="checkbox" checked={!!r.like_comment} onChange={(e) => set('like_comment', e.target.checked)} />
                  <span>Sukai komentar ini atas nama Page (tanda komentar sudah ditanggapi).</span>
                </label>
              )}
            </Section>
          )}

          {!hide && <>
          <Section n={r.channel === 'comment' ? 4 : 2} title={r.channel === 'comment' ? 'DM pertama (private reply)' : 'Balasan DM'}>
            <Field label="Pesan" hint={r.channel === 'comment' ? `Terkirim ke siapa pun yang komentar, walau belum pernah ${fb ? 'chat di Messenger' : 'DM'}. Hanya 1 pesan per komentar.`
              : ref ? 'Terkirim saat orang membuka link (juga orang yang belum pernah chat: lewat tombol Mulai).' : undefined}>
              <TemplateInput label="Pesan" value={r.dm_message} vars={dmVars} onChange={(v) => set('dm_message', v)} onFocus={showDm} />
            </Field>
            <div className="grid two" style={{ gap: 14 }}>
              <Field label="Judul tombol (opsional)" hint={`${r.dm_button_title.length}/20 karakter`}>
                <input className="input" maxLength={20} value={r.dm_button_title} onChange={(e) => set('dm_button_title', e.target.value)} onFocus={showDm} placeholder="Kirim linknya" />
              </Field>
            </div>
            {r.dm_button_title && (
              <Field label="Pesan setelah tombol ditekan" hint="Biasanya berisi link / katalog. Saat tombol ditekan, jendela chat 24 jam terbuka.">
                <TemplateInput label="Pesan setelah tombol ditekan" value={r.dm_content} vars={dmVars} onChange={(v) => set('dm_content', v)} onFocus={showDm} placeholder="Ini linknya kak: https://…" />
              </Field>
            )}
            {fb && (
              <div className="grid two" style={{ gap: 14 }}>
                <Field label="Tombol link (opsional)" hint={`${(r.dm_link_title || '').length}/20 karakter`}>
                  <input className="input" maxLength={20} value={r.dm_link_title || ''} onChange={(e) => set('dm_link_title', e.target.value)} placeholder="Buka katalog" />
                </Field>
                <Field label="Alamat link" hint={linkOnContent ? 'Tombol muncul di pesan setelah tombol ditekan.' : 'Tombol muncul di bawah pesan ini.'}>
                  <input className="input" type="url" value={r.dm_link_url || ''} onChange={(e) => set('dm_link_url', e.target.value.trim())} placeholder="https://…" />
                </Field>
              </div>
            )}
            {r.channel === 'comment' && <div className="callout yellow small">
              <b>Kenapa pakai tombol?</b> {fb ? 'Messenger' : 'Instagram'} hanya mengizinkan 1 DM ke orang yang komentar{fb ? ' (maksimal 7 hari setelah komentar)' : ''}. Begitu dia menekan tombol,
              percakapan terbuka dan sistem boleh mengirim link + follow-up. Jika {fb ? 'Messenger' : 'Instagram'} menolak tombol, link langsung digabung ke DM pertama.
            </div>}
          </Section>

          <Section n={r.channel === 'comment' ? 5 : 3} title="Follow-up" right={<Switch checked={r.followup_enabled} disabled={!canFollowup && !r.followup_enabled} onChange={(v) => set('followup_enabled', v)} />}>
            {!canFollowup ? locked('Follow-up') : r.followup_enabled ? (
              <>
                <Field label="Kirim setelah (menit)" hint="Dihitung dari DM pertama. Maksimal 1380 menit (23 jam).">
                  <input className="input" type="number" min={1} max={1380} value={r.followup_delay_min} onChange={(e) => set('followup_delay_min', Number(e.target.value))} style={{ maxWidth: 160 }} />
                </Field>
                <Field label="Pesan follow-up">
                  <TemplateInput label="Pesan follow-up" rows={2} value={r.followup_message} vars={dmVars} onChange={(v) => set('followup_message', v)} onFocus={showDm} />
                </Field>
                <p className="hint">Hanya terkirim jika orangnya sudah menekan tombol / membalas DM dalam 24 jam terakhir. Kalau tidak, statusnya jadi "expired".</p>
              </>
            ) : <p className="hint">Matikan jika tidak perlu pesan susulan.</p>}
          </Section>

          {(r.channel === 'comment' || r.channel === 'dm') && (
            <Section n={r.channel === 'comment' ? 6 : 4} title="Balasan AI" right={<Switch checked={r.ai_fallback} disabled={!canAi && !r.ai_fallback} onChange={(v) => set('ai_fallback', v)} />}>
              {!canAi ? <p className="hint"><span className="badge orange">Kreator+</span> Balasan AI tersedia mulai paket Kreator, atau beli top-up kredit AI. <a href="#/billing">Lihat paket</a></p> : r.ai_fallback ? (
                <>
                <Field label={r.channel === 'dm' ? 'Konteks toko untuk AI' : 'Konteks produk untuk AI'}
                  hint={r.channel === 'dm'
                    ? 'DM yang TIDAK cocok automasi lain dijawab AI memakai konteks ini, riwayat chat terakhir, dan data Katalog (stok, harga, cara bayar).'
                    : 'Komentar di post ini yang TIDAK cocok keyword akan dijawab AI di kolom komentar berdasarkan konteks ini dan data Katalog (stok & harga).'}>
                  <textarea className="input" rows={4} value={r.ai_context} onChange={(e) => set('ai_context', e.target.value)} placeholder="Nama toko, jam buka, ongkir, cara order, FAQ…" />
                </Field>
                {r.channel === 'comment' && (
                  <label className="check" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
                    <input type="checkbox" checked={!!r.ai_reply_all} onChange={(e) => set('ai_reply_all', e.target.checked)} />
                    <span>Balas semua komentar, termasuk "gamau", candaan, emoji, atau tag teman. Spam dan komentar kasar tetap dilewati.</span>
                  </label>
                )}
                {r.channel === 'dm' && <OrdersCheck checked={!!r.ai_orders} onChange={(v) => set('ai_orders', v)} />}
                <p className="hint" style={{ marginTop: 8 }}>Stok dan harga diambil dari menu <a href="#/catalog">Katalog</a>; nomor rekening & QRIS dari menu <a href="#/payments">Pembayaran</a>.</p>
                </>
              ) : <p className="hint">{r.channel === 'dm'
                ? 'Nyalakan supaya DM lain (mis. "stok kaos hitam ada?") dijawab otomatis oleh AI dari data Katalog.'
                : 'Nyalakan supaya pertanyaan lain di post ini dijawab otomatis oleh AI.'}</p>}
            </Section>
          )}
          </>}
        </div>

        <aside className="preview-col">
          <div className="label" style={{ marginBottom: 10 }}>Pratinjau</div>
          {r.channel === 'comment' && !hide && (
            <div className="preview-tabs">
              <Segmented<'comment' | 'dm'> value={view} onChange={setView}
                options={[{ value: 'comment', label: 'Kolom komentar' }, { value: 'dm', label: fb ? 'Messenger' : 'DM' }]} />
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
                <div className="sys"><Icon name="reply" size={13} /> Membalas komentar {who}: “{sampleComment}”</div>
              ) : ref ? (
                <div className="sys"><Icon name="link" size={13} /> Membuka link m.me{r.keywords ? ` (${r.keywords})` : ''}</div>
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
                  <div className="sys"><Icon name="clock" size={13} /> {r.followup_delay_min} menit kemudian</div>
                  <div className="bubble me">{sample(r.followup_message)}</div>
                </>
              )}
              {r.channel === 'comment' && !r.dm_message && <div className="sys">Tidak mengirim DM</div>}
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
              <button type="button" aria-label={`hapus ${k}`} style={{ color: 'inherit' }} onClick={() => onChange(list.filter((x) => x !== k).join(', '))}>×</button>
            </span>
          ))}
        </div>
      )}
      <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} onBlur={() => draft.trim() && add(draft)} placeholder="info, harga, link…" />
    </div>
  )
}

// Pencatatan pesanan oleh AI (DM Instagram / Messenger / WhatsApp): dipakai juga oleh editor automasi WhatsApp
export function OrdersCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10 }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: 3 }} />
      <span>AI boleh mencatat pesanan. Saat pelanggan jelas setuju membeli, sistem mengirim total (dengan kode unik) dan cara bayar, lalu menahan stok.
        Bukti transfer dari pelanggan masuk ke menu <a href="#/orders">Pesanan</a> untuk kamu konfirmasi.</span>
    </label>
  )
}
