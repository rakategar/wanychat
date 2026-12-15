import { useSyncExternalStore } from 'react'
import { functionalAllowed } from './consent'

// Bahasa halaman publik (landing, kontak, 404). Default Bahasa Indonesia; pilihan disimpan di localStorage.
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
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, getLang, () => 'id')
}
export const L = <T,>(id: T, en: T): T => (cur === 'en' ? en : id)
