import type { InboxAccount, InboxConv, InboxMsg } from '../api'
import { byLang, L, locale } from '../i18n'
import type { OutFile } from '../inboxMedia'

// Dipakai bersama halaman Inbox: jam & tanggal, nama kontak, cuplikan pesan
export const WINDOW_MS = 24 * 3600000 // aturan Meta: balasan hanya boleh dikirim dalam 24 jam sejak pesan terakhir pelanggan
export const TEXT_MAX = 1000 // byte UTF-8 per pesan (batas Instagram)
export const APP: Record<InboxAccount['channel'], string> = { instagram: 'Instagram', facebook: 'Messenger' }

export type Msg = InboxMsg & { local?: boolean; retry?: 'same' | 'new'; file?: OutFile }

export const ms = (iso?: string) => (iso ? new Date(iso).getTime() : 0)
export const clock = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
export const dayKey = (iso: string) => new Date(iso).toDateString()
const TODAY = () => new Date().toDateString()
const dayAt = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toDateString() }
export const dayLabel = (iso: string) => {
  const k = dayKey(iso)
  if (k === TODAY()) return L('Hari ini', 'Today')
  if (k === dayAt(-1)) return L('Kemarin', 'Yesterday')
  return new Date(iso).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
}
export const shortWhen = (iso: string) => {
  if (!iso) return ''
  const k = dayKey(iso)
  if (k === TODAY()) return clock(iso)
  if (k === dayAt(-1)) return L('Kemarin', 'Yesterday')
  return new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
}
const soon = (iso: string) => (dayKey(iso) === dayAt(1) ? L('besok', 'tomorrow') : new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }))
export const untilText = (iso: string) => (dayKey(iso) === TODAY() ? L('pukul ', 'at ') + clock(iso) : soon(iso) + L(' pukul ', ' at ') + clock(iso))

export const who = (c: InboxConv) => c.name || (c.username ? '@' + c.username : L('Pelanggan ', 'Customer on ') + APP[c.channel])
export const TYPE_LABEL: Record<string, string> = byLang(() => ({
  image: L('Foto', 'Photo'), audio: L('Pesan suara', 'Voice message'), video: 'Video', file: 'File', share: L('Postingan dibagikan', 'Shared a post'),
  story_mention: L('Menyebut kamu di story', 'Mentioned you in a story'), story_reply: L('Membalas story kamu', 'Replied to your story'),
  template: L('Pesan bertombol', 'Message with buttons'), button: L('Tombol ditekan', 'Button tapped'), unsupported: L('Pesan yang tidak bisa ditampilkan di sini', 'Message that cannot be shown here'), unsent: L('Pesan ditarik', 'Message unsent'),
}))
export const SOURCE: Record<string, string> = byLang(() => ({ customer: '', bot: 'Bot', ai: 'AI', admin: L('Kamu', 'You'), note: L('Catatan internal', 'Internal note') }))
export const preview = (c: InboxConv) => (c.last_dir === 'out' ? (c.last_source === 'bot' ? 'Bot: ' : c.last_source === 'ai' ? 'AI: ' : L('Kamu: ', 'You: ')) : '') + (c.last_text || TYPE_LABEL[c.last_type] || '')
export const newRef = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12))
export const byteLen = (s: string) => new TextEncoder().encode(s).length
export const convHash = (id: string) => '/inbox' + (id ? '?c=' + encodeURIComponent(id) : '')

// Nilai input datetime-local (jam perangkat)
export const localInput = (t: number) => { const d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16) }
