#!/usr/bin/env node
// Uji unit katalog + metode bayar: pemilihan produk, konteks AI, validasi.   node dev/test_catalog.mjs
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'

const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const lib = fs.readFileSync(path.join(CODE, 'lib_catalog.js'), 'utf8')
const L = new Function(lib + '\nreturn { catalogMatch, catalogContext, withCatalog, cleanProduct, cleanPay, payIntent, productView, payView, catNorm }')()

let pass = 0
const t = (name, fn) => { try { fn(); pass++ } catch (e) { console.error('GAGAL:', name, '\n ', e.message); process.exitCode = 1 } }

const P = [
  { id: 1, name: 'Kaos Polos Hitam', sku: 'KP-H', aliases: 'kaos hitam, tshirt hitam', price: 65000, stock: 12, unit: 'pcs', description: 'Katun 24s, size S-XL', active: true, low_stock: 5 },
  { id: 2, name: 'Hoodie Navy', sku: 'HD-N', aliases: 'sweater navy', price: 185000, stock: 0, unit: 'pcs', active: true },
  { id: 3, name: 'Topi Baseball', price: 45000, stock: 3, unit: 'pcs', active: true, low_stock: 5 },
  { id: 4, name: 'Produk Nonaktif', price: 1000, stock: 9, active: false },
]
const M = [
  { id: 1, kind: 'bank', label: 'BCA', account_no: '1234567890', account_name: 'Toko Maju', active: true },
  { id: 2, kind: 'ewallet', label: 'DANA', account_no: '081234567890', account_name: 'Toko Maju', active: true },
  { id: 3, kind: 'qris', label: 'QRIS Toko', image: 'm1', image_key: 'p/m1.jpg', active: true },
  { id: 4, kind: 'bank', label: 'BNI', account_no: '999999', account_name: 'X', active: false },
]

t('cocok nama/alias', () => {
  assert.equal(L.catalogMatch(P, 'kaos hitam ready kak?').items[0].id, 1)
  assert.equal(L.catalogMatch(P, 'sweater navy ada?').items[0].id, 2)
  assert.equal(L.catalogMatch(P, 'HD-N masih ada').items[0].id, 2)
})
t('produk nonaktif tidak pernah masuk', () => {
  assert.ok(!L.catalogMatch(P, 'produk nonaktif').items.some(p => p.id === 4))
})
t('tanpa kecocokan: katalog kecil dikirim utuh, ditandai tidak cocok', () => {
  const m = L.catalogMatch(P, 'ada apa aja?')
  assert.equal(m.matched, false); assert.equal(m.items.length, 3)
})
t('konteks: stok ada, habis, menipis', () => {
  const c = L.catalogContext(P, M, 'kaos hitam ada?')
  assert.match(c, /Kaos Polos Hitam.*Rp65\.000.*stok 12 pcs/)
  assert.match(L.catalogContext(P, M, 'hoodie navy ada?'), /Hoodie Navy.*HABIS/)
  assert.match(L.catalogContext(P, M, 'topi baseball'), /stok 3 pcs \(menipis\)/)
})
t('konteks selalu memuat aturan anti-mengarang', () => {
  assert.match(L.catalogContext(P, M, 'kaos'), /HANYA dari data katalog/)
})
t('metode bayar hanya muncul bila ditanya, nonaktif disembunyikan', () => {
  assert.ok(!/Metode pembayaran/.test(L.catalogContext(P, M, 'kaos hitam ada?')))
  const c = L.catalogContext(P, M, 'bayarnya gimana? transfer ke mana')
  assert.match(c, /BCA: 1234567890 a\.n\. Toko Maju/); assert.match(c, /DANA: 081234567890/); assert.match(c, /QRIS Toko/)
  assert.ok(!/BNI/.test(c))
})
t('katalog kosong: konteks kosong kecuali tanya bayar', () => {
  assert.equal(L.catalogContext([], [], 'ada stok?'), '')
  assert.equal(L.catalogContext([], M, 'ada stok?'), '')
  assert.match(L.catalogContext([], M, 'bayar ke mana'), /masih kosong/)
})
t('withCatalog menambah ke ai_context rule', () => {
  const x = L.withCatalog('Toko kaos Bandung', P, M, 'kaos hitam')
  assert.ok(x.startsWith('Toko kaos Bandung\n\n')); assert.match(x, /Kaos Polos Hitam/)
  assert.equal(L.withCatalog('abc', [], [], 'q'), 'abc')
})
t('payIntent', () => {
  assert.ok(L.payIntent('QRIS ada gak?')); assert.ok(L.payIntent('no rek berapa')); assert.ok(!L.payIntent('ada ukuran L?'))
})
t('produk: validasi', () => {
  assert.match(L.cleanProduct({ name: '', price: 1 }).error, /Nama/)
  assert.match(L.cleanProduct({ name: 'a', price: -1 }).error, /Harga/)
  assert.match(L.cleanProduct({ name: 'a', price: 1, stock: -2 }).error, /Stok/)
  assert.match(L.cleanProduct({ name: 'a', price: 1, sku: 'a b!' }).error, /SKU/)
  const r = L.cleanProduct({ name: ' Kaos ', price: '65000', stock: '7', aliases: 'a,, b\nc', sku: 'k 1' }).row
  assert.equal(r.name, 'Kaos'); assert.equal(r.price, 65000); assert.equal(r.stock, 7); assert.equal(r.aliases, 'a, b, c'); assert.equal(r.sku, 'k-1')
})
t('produk: gambar harus milik grup & siap', () => {
  assert.match(L.cleanProduct({ name: 'a', price: 1, image: 'zzz' }, []).error, /Gambar/)
  assert.match(L.cleanProduct({ name: 'a', price: 1, image: 'm1' }, [{ media_id: 'm1', kind: 'image', status: 'uploading' }]).error, /Gambar/)
  const r = L.cleanProduct({ name: 'a', price: 1, image: 'm1' }, [{ media_id: 'm1', kind: 'image', status: 'ready', obj_key: 'p/m1.jpg' }]).row
  assert.equal(r.image_key, 'p/m1.jpg')
})
t('bayar: bank', () => {
  assert.match(L.cleanPay({ kind: 'x' }).error, /jenis/)
  assert.match(L.cleanPay({ kind: 'bank', label: '' }).error, /bank/i)
  assert.match(L.cleanPay({ kind: 'bank', label: 'BCA', account_no: '12ab', account_name: 'A' }).error, /digit/)
  assert.match(L.cleanPay({ kind: 'bank', label: 'BCA', account_no: '123456', account_name: '' }).error, /pemilik/)
  assert.equal(L.cleanPay({ kind: 'bank', label: 'BCA', account_no: '123-456 7890', account_name: 'A' }).row.account_no, '1234567890')
})
t('bayar: e-wallet', () => {
  assert.match(L.cleanPay({ kind: 'ewallet', label: 'DANA', account_no: '12345', account_name: 'A' }).error, /HP/)
  assert.equal(L.cleanPay({ kind: 'ewallet', label: 'DANA', account_no: '+6281234567890', account_name: 'A' }).row.account_no, '081234567890')
})
t('bayar: QRIS wajib gambar valid', () => {
  assert.match(L.cleanPay({ kind: 'qris', label: 'QRIS' }, []).error, /QRIS/)
  const r = L.cleanPay({ kind: 'qris', label: 'QRIS', image: 'm1' }, [{ media_id: 'm1', kind: 'image', status: 'ready', obj_key: 'p/m1.jpg' }]).row
  assert.equal(r.image_key, 'p/m1.jpg'); assert.equal(r.account_no, '')
})
t('view: image_url dari media_public_base', () => {
  assert.equal(L.productView({ id: 1, name: 'a', image_key: 'p/x.jpg' }, 'https://media.remot.in').image_url, 'https://media.remot.in/p/x.jpg')
  assert.equal(L.payView({ id: 1, kind: 'qris' }, '').image_url, '')
})
console.log(process.exitCode ? 'ada yang gagal' : 'OK ' + pass + ' tes katalog')
