import { L } from './i18n'

// Isi halaman Edukasi (#/edukasi). Menambah konten = menambah satu entri di getLessons(), halamannya ikut sendiri.
//
//  - file    : video di public/edukasi/ (mp4, H.264, faststart). Poster wajib: public/edukasi/<nama>.webp, 1280x720.
//  - youtube : ID video YouTube (bagian setelah watch?v=). Kalau diisi, pemutar memakai YouTube dan file diabaikan,
//              jadi video yang sudah diunggah ke YouTube cukup diisi ID-nya lalu mp4-nya dihapus dari repo.
//  - steps   : potongan langkah [detik, judul]; diklik untuk melompat ke bagian itu.
//
// Kategori tanpa isi tidak ditampilkan. Kategori 'umkm' untuk materi jualan umum, di luar cara pakai Wanychat.
export type Topic = 'tutorial' | 'umkm'
export type Lesson = {
  slug: string // dipakai di tautan #/edukasi?v=slug, jangan diubah setelah dibagikan
  topic: Topic
  title: string
  desc: string
  length: string
  poster: string
  file?: string
  youtube?: string
  steps?: [number, string][]
}

export const getTopics = (): { id: Topic; label: string }[] => [
  { id: 'tutorial', label: L('Tutorial Wanychat', 'Wanychat tutorials') },
  { id: 'umkm', label: L('Tips UMKM', 'Small business tips') },
]

export const getLessons = (): Lesson[] => [
  {
    slug: 'daftar-early-access',
    topic: 'tutorial',
    title: L('Cara daftar early access', 'How to join early access'),
    desc: L('Dari mengisi formulir, menerima undangan penguji, sampai akunmu terhubung dan siap dipakai.', 'From filling in the form and accepting the tester invite to connecting your account.'),
    length: '3:14',
    poster: '/edukasi/daftar-early-access.webp',
    file: '/edukasi/daftar-early-access.mp4',
    steps: [
      [16, L('Buka halaman pendaftaran', 'Open the sign-up page')],
      [38, L('Isi formulir', 'Fill in the form')],
      [74, L('Masukkan kode verifikasi', 'Enter the verification code')],
      [97, L('Baca email persetujuan', 'Read the approval email')],
      [124, L('Terima undangan di Instagram', 'Accept the invite on Instagram')],
      [141, L('Terima undangan di Facebook', 'Accept the invite on Facebook')],
      [167, L('Masuk dan hubungkan akun', 'Log in and connect your account')],
    ],
  },
  {
    slug: 'balas-komentar-otomatis',
    topic: 'tutorial',
    title: L('Balas komentar otomatis', 'Reply to comments automatically'),
    desc: L('Buat automasi yang membalas komentar di Instagram, Facebook, dan TikTok, lalu cek hasilnya.', 'Build an automation that replies to comments on Instagram, Facebook, and TikTok, then check the results.'),
    length: '3:14',
    poster: '/edukasi/balas-komentar-otomatis.webp',
    file: '/edukasi/balas-komentar-otomatis.mp4',
    steps: [
      [17, L('Instagram: buat automasi dan keyword', 'Instagram: create the automation and keywords')],
      [40, L('Pilih postingan', 'Choose the post')],
      [50, L('Tulis balasan komentar', 'Write the comment replies')],
      [64, L('Atur DM dan tombolnya', 'Set up the DM and its button')],
      [104, L('Facebook: komentar dan Messenger', 'Facebook: comments and Messenger')],
      [139, L('TikTok: balas di kolom komentar', 'TikTok: reply in the comments')],
      [170, L('Coba dan cek hasilnya', 'Test it and check the results')],
    ],
  },
  {
    slug: 'balas-dm-otomatis',
    topic: 'tutorial',
    title: L('Balas DM otomatis', 'Reply to DMs automatically'),
    desc: L('Buat automasi yang menjawab DM Instagram dan Messenger, lengkap dengan tombol, follow-up, dan balasan AI.', 'Build an automation that answers Instagram and Messenger DMs, with buttons, follow-ups, and AI replies.'),
    length: '3:22',
    poster: '/edukasi/balas-dm-otomatis.webp',
    file: '/edukasi/balas-dm-otomatis.mp4',
    steps: [
      [16, L('Instagram: buka menu Automasi', 'Instagram: open the Automations menu')],
      [28, L('Pilih pemicu DM masuk', 'Choose the incoming DM trigger')],
      [36, L('Isi keyword', 'Enter the keywords')],
      [50, L('Tulis balasan dan tombolnya', 'Write the reply and its button')],
      [74, L('Follow-up dan Balasan AI', 'Follow-ups and AI replies')],
      [105, L('Facebook: DM Messenger', 'Facebook: Messenger DMs')],
      [129, L('Pemicu link dan kode QR', 'Link trigger and QR code')],
      [143, L('Sambutan dan ice breaker', 'Welcome message and ice breakers')],
      [173, L('TikTok: hanya balasan komentar', 'TikTok: comment replies only')],
      [181, L('Coba dan cek hasilnya', 'Test it and check the results')],
    ],
  },
  {
    slug: 'posting-multi-platform',
    topic: 'tutorial',
    title: L('Posting multi platform', 'Post to multiple platforms'),
    desc: L('Unggah satu konten ke Instagram, Facebook, dan TikTok sekaligus, pasang automasinya, lalu balas komentar dari Wanychat.', 'Publish one post to Instagram, Facebook, and TikTok at once, add its automation, then reply to comments from Wanychat.'),
    length: '3:11',
    poster: '/edukasi/posting-multi-platform.webp',
    file: '/edukasi/posting-multi-platform.mp4',
    steps: [
      [15, L('Buka menu Post', 'Open the Post menu')],
      [22, L('Izinkan posting', 'Allow posting')],
      [35, L('Pilih foto atau video', 'Choose photos or a video')],
      [53, L('Tulis caption', 'Write the caption')],
      [62, L('Centang akun tujuan', 'Tick the accounts')],
      [75, L('Opsi khusus TikTok', 'TikTok options')],
      [90, L('Terbitkan sekarang atau jadwalkan', 'Publish now or schedule')],
      [103, L('Pantau status', 'Follow the status')],
      [122, L('Buat automasi untuk postingan ini', 'Create an automation for this post')],
      [145, L('Post terbit dan komentarnya', 'Published posts and their comments')],
      [162, L('Riwayat dan kuota', 'History and quota')],
    ],
  },
]
