import { byLang, L, locale } from './i18n'
// Kanal TikTok (TikTok API for Business, Accounts API). Accounts API tidak punya DM:
// yang bisa dilakukan = profil & statistik, daftar video, membaca/membalas/menyembunyikan komentar.

export interface TtProfile {
  username?: string
  display_name?: string
  profile_image?: string
  followers_count?: number
  following_count?: number
  total_likes?: number
  videos_count?: number
  is_business_account?: boolean
}

export interface TtVideo {
  item_id: string
  caption?: string
  thumbnail_url?: string
  share_url?: string
  create_time?: number | string
  video_views?: number
  likes?: number
  comments?: number
  shares?: number
}

// Izin yang diminta saat menghubungkan akun TikTok, beserta alasannya (ditampilkan ke pengguna)
export const TT_SCOPES: { scope: string; label: string; why: string }[] = byLang(() => [
  { scope: 'user.info.basic, user.info.profile', label: L('Profil', 'Profile'), why: L('Menampilkan nama, foto, dan username akun yang terhubung.', 'Shows the name, photo, and username of the connected account.') },
  { scope: 'user.info.stats, user.insights', label: L('Statistik akun', 'Account statistics'), why: L('Jumlah pengikut, suka, dan video di dasbor.', 'Follower, like, and video counts on the dashboard.') },
  { scope: 'video.list, video.insights', label: L('Daftar video', 'Video list'), why: L('Menampilkan video beserta jumlah komentarnya.', 'Shows your videos and their comment counts.') },
  { scope: 'comment.list', label: L('Membaca komentar', 'Read comments'), why: L('Menampilkan komentar baru dari semua video.', 'Shows new comments from all videos.') },
  { scope: 'comment.list.manage', label: L('Mengelola komentar', 'Manage comments'), why: L('Membalas komentar publik dan menyembunyikan spam.', 'Reply to public comments and hide spam.') },
])

export const compact = (n?: number) => {
  const v = Number(n) || 0
  return v >= 1_000_000 ? (v / 1_000_000).toLocaleString(locale(), { maximumFractionDigits: 1 }) + L('jt', 'M')
    : v >= 1000 ? (v / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 }) + L('rb', 'k') : String(v)
}
