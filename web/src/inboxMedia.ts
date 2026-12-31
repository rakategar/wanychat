import { inboxApi, type InboxMedia } from './api'
import { L } from './i18n'

// Lampiran balasan Inbox: periksa jenis & ukuran sesuai batas Meta, siapkan foto, rekam pesan suara, lalu unggah ke bucket privat
export interface OutFile { id: string; blob: Blob; mime: string; name: string; t: InboxMedia['t']; url: string; key?: string }
const MB = 1024 * 1024
export const MEDIA_ACCEPT = 'image/*,video/mp4,video/quicktime,video/webm'
export const FILE_ACCEPT = '.pdf,application/pdf,.m4a,.wav,audio/mp4,audio/x-m4a,audio/wav'
export const MAX_FILES = 5
const MIME: Record<string, string> = { 'audio/x-m4a': 'audio/mp4', 'audio/m4a': 'audio/mp4', 'audio/x-wav': 'audio/wav', 'audio/wave': 'audio/wav', 'audio/vnd.wave': 'audio/wav', 'image/jpg': 'image/jpeg' }
const EXT: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4a: 'audio/mp4', wav: 'audio/wav', pdf: 'application/pdf' }
const PLAIN = ['video/mp4', 'video/quicktime', 'video/webm', 'audio/mp4', 'audio/wav', 'application/pdf']

const outFile = (blob: Blob, mime: string, name: string): OutFile =>
  ({ id: Math.random().toString(36).slice(2), blob, mime, name, t: mime === 'application/pdf' ? 'file' : mime.split('/')[0], url: URL.createObjectURL(blob) })

export async function prepareFile(f: File): Promise<OutFile> {
  const mime = MIME[f.type] || f.type || EXT[(f.name.split('.').pop() || '').toLowerCase()] || ''
  if (mime.startsWith('image/')) {
    if ((mime === 'image/jpeg' || mime === 'image/png') && f.size <= 8 * MB) return outFile(f, mime, f.name)
    return outFile(await toJpeg(f), 'image/jpeg', f.name.replace(/\.\w+$/, '') + '.jpg')
  }
  if (!PLAIN.includes(mime)) throw new Error(L('Jenis file ini tidak didukung Meta. Pakai foto, video MP4/MOV/WebM, audio M4A/WAV, atau PDF.', 'Meta does not support this file type. Use a photo, MP4/MOV/WebM video, M4A/WAV audio, or PDF.'))
  if (!f.size) throw new Error(L('File kosong.', 'The file is empty.'))
  if (f.size > 25 * MB) throw new Error(L(`File ini ${(f.size / MB).toFixed(1)} MB. Batas Meta 25 MB.`, `This file is ${(f.size / MB).toFixed(1)} MB. Meta allows up to 25 MB.`))
  return outFile(f, mime, f.name)
}

// WebP, HEIC, GIF, atau foto besar -> JPEG maksimal 2048 px (Meta hanya menerima PNG/JPEG sampai 8 MB)
async function toJpeg(f: File): Promise<Blob> {
  const url = URL.createObjectURL(f)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const k = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.drawImage(img, 0, 0, c.width, c.height)
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88))
    if (!b) throw new Error('canvas')
    return b
  } catch { throw new Error(L('Foto ini tidak bisa dibaca browser. Simpan sebagai JPG atau PNG dulu.', 'Your browser cannot read this photo. Save it as JPG or PNG first.')) } finally { URL.revokeObjectURL(url) }
}

// Unggah sekali; kiriman ulang memakai kunci yang sama
export async function uploadFile(conv: string, f: OutFile): Promise<string> {
  if (f.key) return f.key
  const r = await inboxApi<{ key: string; url: string; headers: Record<string, string> }>('inbox.upload', { conv, mime: f.mime, size: f.blob.size })
  if (r.url) {
    let ok = false
    try { ok = (await fetch(r.url, { method: 'PUT', headers: r.headers, body: f.blob })).ok } catch { /* jaringan putus */ }
    if (!ok) throw new Error(L('Lampiran gagal diunggah. Periksa koneksi lalu coba lagi.', 'The attachment failed to upload. Check your connection and try again.'))
  }
  return (f.key = r.key)
}

// ----- Pesan suara: direkam browser lalu diubah ke WAV mono 16 kHz (format yang diterima Instagram dan Messenger) -----
export const canRecord = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && 'MediaRecorder' in window
export const REC_MAX = 300 // detik
export interface Recording { stop: () => Promise<OutFile>; cancel: () => void }
export async function startRecording(): Promise<Recording> {
  let stream: MediaStream
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch {
    throw new Error(L('Mikrofon tidak bisa dipakai. Izinkan akses mikrofon untuk situs ini di browser.', 'The microphone is not available. Allow microphone access for this site in your browser.'))
  }
  const rec = new MediaRecorder(stream)
  const parts: Blob[] = []
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
  const done = new Promise<void>((r) => { rec.onstop = () => r() })
  const off = () => stream.getTracks().forEach((t) => t.stop())
  rec.start()
  return {
    cancel: () => { if (rec.state !== 'inactive') rec.stop(); off() },
    stop: async () => {
      if (rec.state !== 'inactive') rec.stop()
      await done
      off()
      try {
        const ctx = new AudioContext()
        const src = await ctx.decodeAudioData(await new Blob(parts, { type: rec.mimeType }).arrayBuffer())
        ctx.close()
        const RATE = 16000
        const o = new OfflineAudioContext(1, Math.max(1, Math.ceil(src.duration * RATE)), RATE)
        const n = o.createBufferSource()
        n.buffer = src
        n.connect(o.destination)
        n.start()
        return outFile(wav((await o.startRendering()).getChannelData(0), RATE), 'audio/wav', L('Pesan suara', 'Voice message') + '.wav')
      } catch { throw new Error(L('Rekaman tidak bisa diproses. Coba rekam lagi.', 'The recording could not be processed. Try again.')) }
    },
  }
}
function wav(s: Float32Array, rate: number): Blob {
  const v = new DataView(new ArrayBuffer(44 + s.length * 2))
  const str = (at: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(at + i, t.charCodeAt(i)) }
  str(0, 'RIFF'); v.setUint32(4, 36 + s.length * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, s.length * 2, true)
  for (let i = 0; i < s.length; i++) { const x = Math.max(-1, Math.min(1, s[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true) }
  return new Blob([v], { type: 'audio/wav' })
}
