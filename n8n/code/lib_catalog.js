// ---- lib_catalog.js (disisipkan build.py lewat //#include) ----
// Katalog jualan + metode pembayaran penjual. Dipakai Admin API (validasi CRUD) dan Engine / TikTok Auto (konteks AI).
// Tanpa embedding: produk dipilih lewat kecocokan kata sederhana supaya konteks AI tetap kecil dan murah.

const CAT_MAX_CONTEXT = 15;      // produk yang disertakan di prompt AI
const CAT_MAX_ACTIVE = 2000;     // batas keras baris produk per grup
const PAY_KINDS = ['bank', 'ewallet', 'qris'];
const catNorm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const catRp = (n) => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
// Kata umum yang tidak membedakan produk
const CAT_STOP = new Set(['ada', 'kak', 'ka', 'min', 'gan', 'sis', 'ready', 'stok', 'stock', 'harga', 'berapa', 'brp', 'apa', 'yang', 'dan', 'atau', 'untuk', 'buat', 'nya', 'ya', 'dong', 'kah', 'masih', 'mau', 'tanya', 'info', 'ini', 'itu', 'di', 'ke', 'dari', 'ngga', 'nggak', 'gak', 'ga', 'tidak', 'bisa', 'order', 'beli', 'pesan', 'pcs']);

const isTrueCat = (v) => v === true || v === 'true';
const catTokens = (s) => catNorm(s).split(' ').filter(w => w.length > 1 && !CAT_STOP.has(w));

// Tanya soal bayar / transfer / rekening / QRIS -> metode pembayaran ikut ke konteks
const PAY_RE = /\b(bayar|pembayaran|transfer|tf|rekening|rek|norek|no rek|qris|barcode|e ?wallet|ewallet|dana|ovo|gopay|shopeepay|linkaja|bca|bni|bri|mandiri|cod|dp)\b/i;
const payIntent = (q) => PAY_RE.test(catNorm(q));

// Skor tiap produk terhadap pertanyaan: nama/alias/sku/deskripsi. Produk aktif tanpa kecocokan tetap dikembalikan bila katalog kecil.
function catalogMatch(products, question, max) {
  const list = (products || []).filter(p => p && p.name && p.active !== false && p.active !== 'false');
  const q = catNorm(question);
  const toks = catTokens(question);
  const scored = list.map(p => {
    const name = catNorm(p.name);
    const alias = catNorm(p.aliases);
    const sku = catNorm(p.sku);
    const desc = catNorm(p.description);
    let s = 0;
    if (name && q.includes(name)) s += 10;
    for (const a of String(p.aliases || '').split(/[,\n]/).map(catNorm).filter(Boolean)) if (q.includes(a)) s += 8;
    if (sku && (' ' + q + ' ').includes(' ' + sku + ' ')) s += 10;
    for (const t of toks) {
      if (name.split(' ').includes(t)) s += 3;
      else if (name.includes(t)) s += 2;
      if (alias.includes(t)) s += 2;
      if (desc.includes(t)) s += 1;
    }
    return { p, s };
  });
  const hits = scored.filter(x => x.s > 0).sort((a, b) => b.s - a.s || Number(a.p.id) - Number(b.p.id)).slice(0, max || CAT_MAX_CONTEXT).map(x => x.p);
  if (hits.length) return { items: hits, matched: true, total: list.length };
  // Tanpa kecocokan: katalog kecil dikirim utuh supaya AI bisa menjawab "ada apa saja", katalog besar hanya contoh
  return { items: list.slice(0, max || CAT_MAX_CONTEXT), matched: false, total: list.length };
}

function stockText(p) {
  const n = Math.max(0, Math.round(Number(p.stock) || 0));
  if (n <= 0) return 'HABIS';
  const low = Number(p.low_stock) || 0;
  return 'stok ' + n + (p.unit ? ' ' + p.unit : '') + (low > 0 && n <= low ? ' (menipis)' : '');
}

// Metode pembayaran aktif sebagai teks untuk AI. Gambar QRIS hanya disebut; pengiriman gambarnya diurus engine kanal.
function payContext(methods) {
  const act = (methods || []).filter(m => m && isTrueCat(m.active !== undefined ? m.active : true) && PAY_KINDS.includes(m.kind));
  if (!act.length) return 'Metode pembayaran: belum diatur penjual (arahkan pelanggan menunggu konfirmasi penjual).';
  const lines = act.map(m => m.kind === 'qris'
    ? '- QRIS ' + (m.label || '') + ' (gambar QRIS tersedia, bisa discan dari aplikasi bank / e-wallet apa saja)'
    : '- ' + (m.kind === 'bank' ? 'Transfer bank ' : 'E-wallet ') + (m.label || '') + ': ' + m.account_no + ' a.n. ' + m.account_name + (m.note ? ' (' + m.note + ')' : ''));
  return 'Metode pembayaran penjual:\n' + lines.join('\n');
}

// Aturan wajib untuk AI. Selalu disertakan bersama data katalog supaya AI tidak mengarang stok / harga.
const CATALOG_RULES = 'Aturan katalog: jawab stok, harga, dan varian HANYA dari data katalog di bawah. ' +
  'Jika produk tidak ada di katalog, katakan belum ada datanya dan sarankan menunggu penjual; jangan mengarang. ' +
  'Jangan menjanjikan stok di luar angka yang tertulis, jangan memberi diskon atau harga lain, dan jangan menyebut nomor rekening yang tidak tertulis di daftar pembayaran.';

// Teks konteks lengkap untuk satu pertanyaan pelanggan; '' bila penjual belum punya katalog maupun metode bayar.
// opts.codes: tampilkan [kode: ...] tiap produk (dipakai penanda pesanan AI di DM)
function catalogContext(products, methods, question, opts) {
  const codes = !!(opts && opts.codes);
  const m = catalogMatch(products, question, CAT_MAX_CONTEXT);
  const wantsPay = payIntent(question);
  const hasPay = (methods || []).some(x => x && isTrueCat(x.active !== undefined ? x.active : true));
  if (!m.total && !(wantsPay && hasPay)) return '';
  const parts = [CATALOG_RULES];
  if (m.total) {
    parts.push((m.matched ? 'Produk yang relevan' : 'Contoh produk di katalog') + ' (' + m.items.length + ' dari ' + m.total + '):\n' +
      m.items.map(p => '- ' + p.name + (codes ? ' [kode: ' + (String(p.sku || '').trim() || 'P' + p.id) + ']' : p.sku ? ' [' + p.sku + ']' : '') + ': ' + catRp(p.price) + (p.unit ? '/' + p.unit : '') + ', ' + stockText(p) +
        (p.description ? ' — ' + String(p.description).slice(0, 160).replace(/\s+/g, ' ') : '')).join('\n'));
  } else {
    parts.push('Katalog penjual masih kosong.');
  }
  if (wantsPay) parts.push(payContext(methods));
  return parts.join('\n\n');
}
// Gabungkan konteks katalog ke ai_context rule (rule boleh kosong)
const withCatalog = (aiContext, products, methods, question, opts) => {
  const c = catalogContext(products, methods, question, opts);
  return c ? (String(aiContext || '').trim() ? String(aiContext).trim() + '\n\n' : '') + c : String(aiContext || '');
};

// ---------- Validasi input panel ----------
const cleanText = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
// Bilangan bulat dalam [lo, hi]; di luar rentang atau bukan angka = NaN (ditolak, tidak dipotong diam-diam)
const intIn = (v, lo, hi) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : NaN; };

// Hasil { error } atau { row } (tanpa owner_id; diisi pemanggil). `images` = baris media grup (untuk memastikan gambar milik grup & siap)
function cleanProduct(p, images) {
  p = p || {};
  const name = cleanText(p.name, 120);
  if (!name) return { error: 'Nama produk wajib diisi.' };
  const price = Math.round(Number(p.price));
  if (!Number.isFinite(price) || price < 0 || price > 1e10) return { error: 'Harga tidak valid.' };
  const stock = intIn(p.stock === '' || p.stock === undefined ? 0 : p.stock, 0, 1e7);
  if (!Number.isFinite(stock)) return { error: 'Stok harus bilangan bulat 0 atau lebih.' };
  const low = intIn(p.low_stock === '' || p.low_stock === undefined ? 0 : p.low_stock, 0, 1e7);
  if (!Number.isFinite(low)) return { error: 'Batas stok menipis tidak valid.' };
  const aliases = cleanText(p.aliases, 300).split(/[,\n]/).map(s => s.trim()).filter(Boolean).slice(0, 15).join(', ');
  const sku = cleanText(p.sku, 40).replace(/\s+/g, '-');
  if (sku && !/^[\p{L}\p{N}._-]+$/u.test(sku)) return { error: 'SKU hanya boleh huruf, angka, titik, minus, dan garis bawah.' };
  const img = imageRef(p.image, images);
  if (img.error) return img;
  return { row: { sku, name, aliases, description: cleanText(p.description, 600), price, stock, unit: cleanText(p.unit, 20), image: img.image,
    image_key: img.image_key, active: p.active !== false && p.active !== 'false', low_stock: low } };
}
// image kosong = tanpa gambar; selain itu harus media_id gambar JPEG milik grup yang sudah `ready`
function imageRef(id, images) {
  id = cleanText(id, 64);
  if (!id) return { image: '', image_key: '' };
  const m = (images || []).find(x => x && String(x.media_id) === id);
  if (!m || m.kind !== 'image' || !['ready', 'attached'].includes(m.status)) return { error: 'Gambar belum selesai diunggah atau bukan milik akun ini.' };
  return { image: id, image_key: String(m.obj_key || '') };
}

const WALLETS = ['dana', 'ovo', 'gopay', 'shopeepay', 'linkaja', 'isaku', 'sakuku', 'jenius'];
function cleanPay(p, images) {
  p = p || {};
  const kind = String(p.kind || '');
  if (!PAY_KINDS.includes(kind)) return { error: 'Pilih jenis pembayaran: bank, e-wallet, atau QRIS.' };
  const label = cleanText(p.label, 40);
  if (!label) return { error: kind === 'bank' ? 'Nama bank wajib diisi (mis. BCA).' : kind === 'ewallet' ? 'Nama e-wallet wajib diisi (mis. DANA).' : 'Beri nama QRIS (mis. QRIS Toko).' };
  const row = { kind, label, account_no: '', account_name: '', image: '', image_key: '', note: cleanText(p.note, 160), active: p.active !== false && p.active !== 'false' };
  if (kind === 'qris') {
    const img = imageRef(p.image, images);
    if (img.error) return img;
    if (!img.image) return { error: 'Unggah gambar QRIS.' };
    return { row: Object.assign(row, img) };
  }
  const no = cleanText(p.account_no, 30).replace(/[\s.-]/g, '');
  const holder = cleanText(p.account_name, 80);
  if (!holder) return { error: 'Nama pemilik rekening / akun wajib diisi.' };
  if (kind === 'bank') {
    if (!/^\d{6,20}$/.test(no)) return { error: 'Nomor rekening harus 6–20 digit angka.' };
  } else {
    // E-wallet Indonesia: nomor HP 08xx / 628xx / +628xx (9–13 digit setelah 8)
    const n = no.replace(/^\+/, '');
    if (!/^(08|628)\d{7,12}$/.test(n)) return { error: 'Nomor e-wallet harus nomor HP Indonesia (08… atau 628…).' };
    return { row: Object.assign(row, { account_no: n.startsWith('62') ? '0' + n.slice(2) : n, account_name: holder }) };
  }
  return { row: Object.assign(row, { account_no: no, account_name: holder }) };
}

// Bentuk untuk panel (tanpa kolom internal); image_url dihitung dari media_public_base
function productView(p, base) {
  return { id: Number(p.id), sku: p.sku || '', name: p.name || '', aliases: p.aliases || '', description: p.description || '', price: Number(p.price) || 0,
    stock: Number(p.stock) || 0, unit: p.unit || '', image: p.image || '', image_url: p.image_key && base ? base + '/' + p.image_key : '',
    active: p.active !== false && p.active !== 'false', low_stock: Number(p.low_stock) || 0 };
}
function payView(m, base) {
  return { id: Number(m.id), kind: m.kind, label: m.label || '', account_no: m.account_no || '', account_name: m.account_name || '', note: m.note || '',
    image: m.image || '', image_url: m.image_key && base ? base + '/' + m.image_key : '', active: m.active !== false && m.active !== 'false' };
}
// ---- akhir lib_catalog.js ----
