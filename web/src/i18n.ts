import { useSyncExternalStore } from 'react'
import { functionalAllowed } from './consent'

// Bahasa halaman publik dan panel. Default Bahasa Indonesia; pilihan disimpan di localStorage.
// Teks ditulis berpasangan di tempatnya: L('Teks Indonesia', 'English text').
export type Lang = 'id' | 'en'
const KEY = 'wany-lang'
let cur: Lang = 'id'
try { if (typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'en') cur = 'en' } catch { /* mode privat */ }
const subs = new Set<() => void>()
const apply = () => { if (typeof document !== 'undefined') document.documentElement.lang = cur }
apply()

export const getLang = () => cur
export function setLang(l: Lang) {
  if (l === cur) return
  cur = l
  // Preferensi bahasa = cookie fungsional: tidak disimpan bila pengguna menolaknya di banner privasi
  try { if (functionalAllowed()) localStorage.setItem(KEY, l) } catch { /* mode privat */ }
  apply()
  subs.forEach((f) => f())
}
export function useLang(): Lang {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => (cur === 'en' && toEn ? 'en+' : cur), () => 'id').slice(0, 2) as Lang
}
// Pesan dari server selalu Bahasa Indonesia. Kamus Inggrisnya diunduh hanya bila perlu; S() menerjemahkan teks yang datang dari server.
let toEn: ((s: string) => string) | null = null
export async function loadServerText() {
  if (cur !== 'en' || toEn) return
  try { toEn = (await import('./server-en')).toEnglish; subs.forEach((f) => f()) } catch { /* tetap tampil dalam Bahasa Indonesia */ }
}
export const S = (s?: string | null) => (s && cur === 'en' && toEn ? toEn(s) : s || '')
export const L = <T,>(id: T, en: T): T => (cur === 'en' ? en : id)

// Format tanggal & jam mengikuti bahasa (id: 17.00, en: 17:00)
export const locale = () => (cur === 'en' ? 'en-GB' : 'id-ID')
// Konstanta tingkat modul yang berisi teks L(): dibuat sekali per bahasa, dibaca sesuai bahasa yang sedang aktif.
//   const LABEL = byLang(() => ({ ok: L('Berhasil', 'Done') }))
export function byLang<T extends object>(make: () => T): T {
  const made: Partial<Record<Lang, T>> = {}
  const now = () => (made[cur] ||= make())
  return new Proxy(now(), {
    get: (_, k) => { const o = now(), v = Reflect.get(o, k); return typeof v === 'function' ? v.bind(o) : v },
    has: (_, k) => Reflect.has(now(), k),
    ownKeys: () => Reflect.ownKeys(now()),
    getOwnPropertyDescriptor: (_, k) => { const d = Reflect.getOwnPropertyDescriptor(now(), k); return d },
  })
}
// Akhiran jamak Inggris: 1 product, 2 products
export const pl = (n: number, one: string, many = one + 's') => (n === 1 ? one : many)
