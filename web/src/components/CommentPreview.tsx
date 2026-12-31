import { useState, type ReactNode } from 'react'
import { Icon } from './Icon'
import { byLang, L } from '../i18n'

// Pratinjau kolom komentar mirip aplikasi aslinya (Instagram, Facebook, TikTok): komentar pembeli + balasan otomatis
// akun/Page sebagai balasan berutas. Dipakai editor automasi saat kolom "Balas komentar" sedang diisi.
export type CommentPlatform = 'instagram' | 'facebook' | 'tiktok'

interface Props {
  platform: CommentPlatform
  owner: string // username (tanpa @) atau nama Page
  ownerAvatar?: string
  commenter: string // username (tanpa @) atau nama profil
  comment: string
  replies?: string[] // variasi balasan (sudah diisi contoh nama); kosong = tidak membalas
  ai?: boolean // tidak ada balasan tetap: dijawab AI
  hidden?: boolean // komentar disembunyikan otomatis
  liked?: boolean // Facebook: komentar disukai Page
  post?: { thumb?: string; caption?: string } | null // post tertentu yang dipilih
}

const TITLE: Record<CommentPlatform, string> = byLang(() => ({ instagram: L('Komentar', 'Comments'), facebook: L('Komentar', 'Comments'), tiktok: L('2 komentar', '2 comments') }))

export function CommentPreview({ platform, owner, ownerAvatar, commenter, comment, replies = [], ai, hidden, liked, post }: Props) {
  const [i, setI] = useState(0)
  const n = replies.length
  const at = n ? Math.min(i, n - 1) : 0
  const reply = hidden ? '' : replies[at] || ''
  const showReply = !hidden && (!!reply || !!ai)
  const handle = platform !== 'facebook'
  const text = (t: string) => (handle ? mentions(t) : t)

  return (
    <div className="stack" style={{ gap: 8 }}>
      {n > 1 && !hidden && (
        <div className="cp-pager">
          <span>{L('Variasi ', 'Variation ')}{at + 1}{L(' dari ', ' of ')}{n} <span className="muted">{L('(dipilih acak)', '(picked at random)')}</span></span>
          <span className="row" style={{ gap: 4 }}>
            <button type="button" className="btn sm icon" aria-label={L('Variasi sebelumnya', 'Previous variation')} onClick={() => setI((at - 1 + n) % n)}><Icon name="left" size={14} /></button>
            <button type="button" className="btn sm icon" aria-label={L('Variasi berikutnya', 'Next variation')} onClick={() => setI((at + 1) % n)}><Icon name="right" size={14} /></button>
          </span>
        </div>
      )}
      <div className={'phone cp cp-' + platform}>
        <div className="cp-screen">
          <div className="cp-head">
            {platform !== 'facebook' && <span className="cp-grab" aria-hidden />}
            <b>{TITLE[platform]}</b>
            {platform === 'tiktok' && <span className="cp-x" aria-hidden><Icon name="x" size={16} /></span>}
          </div>
          {post && (post.thumb || post.caption) && (
            <div className="cp-post">
              {post.thumb ? <img src={post.thumb} alt="" /> : <span className="cp-post-ph"><Icon name="image" size={14} /></span>}
              <span className="ellipsis"><b>{owner}</b> {post.caption || ''}</span>
            </div>
          )}
          <div className="cp-list">
            <Item platform={platform} name={commenter} avatar={<Av name={commenter} />} time={L('2 mnt', '2 min')} text={text(comment)} hidden={hidden} liked={liked} likes={liked ? 1 : 0} />
            {showReply && (
              <div className="cp-thread">
                <Item platform={platform} name={owner} avatar={<Av name={owner} src={ownerAvatar} owner />} time={L('1 mnt', '1 min')} owner
                  text={reply ? text(reply) : <span className="cp-ai"><Icon name="spark" size={13} />{L(' Dijawab AI sesuai konteks & katalog', ' Answered by AI from your context & catalog')}</span>} />
              </div>
            )}
            {hidden && <div className="cp-hidden"><Icon name="eyeoff" size={13} />{L(' Disembunyikan otomatis: hanya penulis & temannya yang bisa melihat', ' Hidden automatically: only the author & their friends can see it')}</div>}
            {!showReply && !hidden && <div className="cp-none">{L('Tidak dibalas di kolom komentar', 'No reply in the comments')}{platform === 'tiktok' ? '' : L(' (hanya DM)', ' (DM only)')}</div>}
          </div>
          <div className="cp-input">
            <Av name={owner} src={ownerAvatar} owner small />
            <span>{platform === 'facebook' ? L('Tulis komentar…', 'Write a comment…') : platform === 'tiktok' ? L('Tambahkan komentar…', 'Add a comment…') : L(`Tambahkan komentar untuk ${commenter}…`, `Add a comment for ${commenter}…`)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function Item({ platform, name, avatar, time, text, owner, hidden, liked, likes = 0 }: {
  platform: CommentPlatform; name: string; avatar: ReactNode; time: string; text: ReactNode; owner?: boolean; hidden?: boolean; liked?: boolean; likes?: number
}) {
  if (platform === 'facebook') {
    return (
      <div className={'cp-item' + (hidden ? ' is-hidden' : '')}>
        {avatar}
        <div className="cp-main">
          <div className="cp-bubble">
            {owner && <span className="cp-author">{L('Penulis', 'Author')}</span>}
            <b>{name}</b>
            <div>{text}</div>
            {liked && <span className="cp-like" aria-label={L('Disukai Page', 'Liked by the Page')}><Icon name="thumb" size={10} stroke={2.4} /> 1</span>}
          </div>
          <div className="cp-meta">{time}<span>{L('Suka', 'Like')}</span><span>{L('Balas', 'Reply')}</span></div>
        </div>
      </div>
    )
  }
  return (
    <div className={'cp-item' + (hidden ? ' is-hidden' : '')}>
      {avatar}
      <div className="cp-main">
        {platform === 'instagram'
          ? <div className="cp-name"><b>{name}</b> <span>{time}</span></div>
          : <div className="cp-name">{name}{owner && <span className="cp-creator">{L('Kreator', 'Creator')}</span>}</div>}
        <div className="cp-text">{text}</div>
        <div className="cp-meta">{platform === 'tiktok' && <span>{time}</span>}<span>{L('Balas', 'Reply')}</span></div>
      </div>
      <span className="cp-heart" aria-hidden><Icon name="heart" size={platform === 'tiktok' ? 16 : 13} />{platform === 'tiktok' && <small>{owner ? 1 : 12}</small>}</span>
    </div>
  )
}

function Av({ name, src, owner, small }: { name: string; src?: string; owner?: boolean; small?: boolean }) {
  const [bad, setBad] = useState(false)
  const cls = 'cp-av' + (owner ? ' own' : '') + (small ? ' sm' : '')
  if (src && !bad) return <img className={cls} src={src} alt="" onError={() => setBad(true)} />
  return <span className={cls} aria-hidden>{(name.replace(/^@/, '')[0] || '?').toUpperCase()}</span>
}

// @mention di Instagram & TikTok tampil sebagai tautan
function mentions(t: string): ReactNode {
  const parts = t.split(/(@[\w.]+)/g)
  return parts.map((p, k) => (k % 2 ? <span key={k} className="cp-mention">{p}</span> : p))
}
