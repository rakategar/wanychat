// ---- lib_orders.js (disisipkan build.py lewat //#include; butuh lib_catalog.js) ----
// Pesanan dari chat (DM Instagram, Messenger, WhatsApp). AI menutup jawabannya dengan penanda [[ORDER KODE=JUMLAH, ...]]
// bila pelanggan jelas setuju membeli; sistem yang menghitung total, kode unik, dan cara bayar (bukan AI).
// Stok TIDAK dikurangi saat pesanan dibuat: stok tersedia = stok katalog - jumlah di pesanan terbuka yang belum kedaluwarsa.
// Stok baru berkurang saat penjual mengonfirmasi lunas di panel. Bot tidak pernah menyatakan pembayaran diterima.

const ORDER_OPEN = ['menunggu_bayar', 'menunggu_verifikasi'];
const ORDER_MAX_OPEN = 3;      // pesanan terbuka per pelanggan
const ORDER_MAX_LINES = 10;    // baris produk per pesanan
const ORDER_MAX_QTY = 99;      // jumlah per baris
const ORDER_PROOF_MAX = 5 * 1024 * 1024;
const ORDER_PROOF_GRACE_MS = 3 * 86400000; // bukti masih diterima sampai 3 hari setelah batas bayar

const orderHours = (settings) => { const h = Math.round(Number(settings.order_expiry_hours)); return h >= 1 && h <= 168 ? h : 24; };
const productCode = (p) => String((p && p.sku) || '').trim() || 'P' + (p && p.id);
const orderItems = (o) => { try { const x = JSON.parse((o && o.items) || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
const orderTime = (v) => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : 0; };
const orderExpired = (o, now) => o.status === 'menunggu_bayar' && orderTime(o.expires_at) > 0 && orderTime(o.expires_at) <= (now || Date.now());
// Status untuk tampilan: menunggu_bayar yang lewat batas = kedaluwarsa (tanpa perlu menulis ulang baris)
const orderStatus = (o, now) => (orderExpired(o, now) ? 'kedaluwarsa' : String(o.status || ''));
// Masih menahan stok: menunggu bayar (belum lewat batas) atau menunggu verifikasi bukti
const orderHolds = (o, now) => o && (o.status === 'menunggu_verifikasi' || (o.status === 'menunggu_bayar' && !orderExpired(o, now)));

// product_id -> jumlah yang sedang ditahan pesanan terbuka grup
function reservedBy(orders, gid, now) {
  const r = {};
  for (const o of orders || []) {
    if (!o || String(o.owner_id) !== String(gid) || !orderHolds(o, now)) continue;
    for (const it of orderItems(o)) r[String(it.product_id)] = (r[String(it.product_id)] || 0) + (Number(it.qty) || 0);
  }
  return r;
}
// Salinan produk dengan stock = stok tersedia (dipakai konteks AI supaya tidak menjanjikan stok yang sudah dipesan orang)
const withAvailable = (products, orders, gid, now) => {
  const r = reservedBy(orders, gid, now);
  return (products || []).map(p => Object.assign({}, p, { stock: Math.max(0, (Number(p.stock) || 0) - (r[String(p.id)] || 0)) }));
};

// Ambil penanda pesanan dari jawaban AI. Penanda selalu dibuang dari teks yang dikirim ke pelanggan.
function parseOrderMarker(text) {
  const src = String(text || '');
  const re = /\[\[\s*ORDER\b([^\]]*)\]\]/gi;
  const m = re.exec(src);
  const clean = src.replace(/\[\[\s*ORDER\b[^\]]*\]\]/gi, '').replace(/\[\[[^\]]*$/, '').replace(/[ \t]+\n/g, '\n').trim();
  if (!m) return { clean, lines: null };
  const lines = [];
  for (const part of m[1].split(/[,;\n]/)) {
    const x = /^\s*([^\s=:*×]+?)\s*(?:=|:|\*|×|\s+x\s*)\s*(\d{1,4})\s*$/iu.exec(part);
    if (x) lines.push({ code: x[1], qty: Number(x[2]) });
  }
  return { clean, lines };
}

const ORDER_RULES = 'Pencatatan pesanan: kamu BOLEH mencatat pesanan. Hanya jika pelanggan sudah jelas menyebut produk dan jumlahnya ' +
  'DAN menyatakan setuju membeli (mis. "jadi", "saya pesan", "oke ambil", "checkout"), tulis di baris paling akhir balasanmu penanda ' +
  '[[ORDER KODE=JUMLAH]] (beberapa produk dipisah koma, mis. [[ORDER KP-01=2, P7=1]]) memakai kode di dalam [kode: ...] pada katalog. ' +
  'Jangan menulis penanda bila pelanggan masih bertanya, produk tidak ada di katalog, atau stok tidak cukup. ' +
  'Jangan menulis total, kode unik, atau nomor rekening sendiri: sistem mengirim ringkasan pesanan dan cara bayar otomatis setelah balasanmu. ' +
  'Jangan pernah menyatakan pembayaran sudah diterima atau lunas; bukti bayar dicek manual oleh admin. Ongkir dan alamat dikonfirmasi admin.';

function orderRp(n) { return catRp(n); }
function orderWhen(iso) {
  try {
    return new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' WIB';
  } catch (e) { return String(iso).slice(0, 16).replace('T', ' ') + ' UTC'; }
}
const ORDER_LABEL = { menunggu_bayar: 'menunggu pembayaran', menunggu_verifikasi: 'bukti bayar sedang dicek admin', lunas: 'lunas', batal: 'dibatalkan', kedaluwarsa: 'kedaluwarsa' };

// Ringkasan pesanan terbuka pelanggan untuk konteks AI (mis. pelanggan tanya "pesananku gimana?")
function openOrdersText(orders, accountId, contactId, now) {
  const mine = (orders || []).filter(o => o && String(o.account_id) === String(accountId) && String(o.contact_id) === String(contactId) && ORDER_OPEN.includes(o.status));
  if (!mine.length) return '';
  return 'Pesanan pelanggan ini yang belum selesai:\n' + mine.slice(-ORDER_MAX_OPEN).map(o => '- #' + o.order_id + ': ' +
    orderItems(o).map(i => i.name + ' x' + i.qty).join(', ') + ', total ' + orderRp(o.total) + ', status ' + ORDER_LABEL[orderStatus(o, now)]).join('\n') +
    '\nJika pelanggan menanyakan status, jawab sesuai status di atas. Jangan membuat penanda pesanan baru untuk barang yang sama.';
}

// Pesanan terbuka pelanggan yang menunggu bukti bayar (terbaru dulu). Lewat batas bayar masih diterima sampai 3 hari.
function proofOrder(orders, gid, accountId, contactId, now) {
  const t = now || Date.now();
  const list = (orders || []).filter(o => o && String(o.owner_id) === String(gid) && String(o.account_id) === String(accountId) &&
    String(o.contact_id) === String(contactId) && ORDER_OPEN.includes(o.status) &&
    !(o.status === 'menunggu_bayar' && orderTime(o.expires_at) > 0 && orderTime(o.expires_at) + ORDER_PROOF_GRACE_MS < t));
  list.sort((a, b) => (a.status === 'menunggu_bayar' ? 0 : 1) - (b.status === 'menunggu_bayar' ? 0 : 1) || orderTime(b.created_at) - orderTime(a.created_at));
  return list[0] || null;
}

function orderId(now) {
  const d = new Date((now || Date.now()) + 7 * 3600000).toISOString(); // tanggal WIB
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rnd = require('crypto').randomBytes(4);
  return 'W' + d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10) + '-' + Array.from(rnd).map(b => abc[b % abc.length]).join('');
}

// Susun pesanan dari penanda AI. Hasil { order } atau { error, reason } (error = teks untuk pelanggan).
function buildOrder(o) {
  const now = o.now || Date.now();
  const products = (o.products || []).filter(p => p && p.id && String(p.owner_id) === String(o.gid) && p.active !== false && p.active !== 'false');
  const orders = (o.orders || []).filter(x => x && String(x.owner_id) === String(o.gid));
  const mine = orders.filter(x => String(x.account_id) === String(o.account_id) && String(x.contact_id) === String(o.contact_id) && orderHolds(x, now));
  if (mine.length >= ORDER_MAX_OPEN) return { reason: 'too_many', error: 'Kakak masih punya ' + mine.length + ' pesanan yang belum dibayar. Selesaikan atau batalkan dulu ya, admin siap membantu.' };
  const merged = {};
  for (const l of o.lines || []) {
    const p = products.find(x => productCode(x).toLowerCase() === String(l.code).toLowerCase());
    if (!p) return { reason: 'unknown', error: 'Maaf kak, produk "' + String(l.code).slice(0, 40) + '" tidak ada di katalog. Admin akan bantu cek ya.' };
    const q = Number(l.qty);
    if (!Number.isInteger(q) || q < 1 || q > ORDER_MAX_QTY) return { reason: 'qty', error: 'Jumlah pesanan ' + p.name + ' harus 1–' + ORDER_MAX_QTY + '. Admin akan bantu untuk pesanan besar ya.' };
    merged[p.id] = { p, qty: (merged[p.id] ? merged[p.id].qty : 0) + q };
  }
  const lines = Object.values(merged);
  if (!lines.length) return { reason: 'empty', error: '' };
  if (lines.length > ORDER_MAX_LINES) return { reason: 'lines', error: 'Maksimal ' + ORDER_MAX_LINES + ' jenis produk per pesanan, kak. Admin akan bantu untuk pesanan besar ya.' };
  // Pelanggan mengulang "jadi" untuk pesanan yang sama dalam 30 menit: tidak dibuat dobel (dicek sebelum stok,
  // karena pesanan pertama itu sendiri sedang menahan stoknya)
  const key = JSON.stringify(lines.map(l => [Number(l.p.id), l.qty]).sort());
  const dup = mine.find(x => now - orderTime(x.created_at) < 1800000 && JSON.stringify(orderItems(x).map(i => [Number(i.product_id), Number(i.qty)]).sort()) === key);
  if (dup) return { reason: 'duplicate', error: '', order: dup };
  const reserved = reservedBy(orders, o.gid, now);
  for (const l of lines) {
    const avail = Math.max(0, (Number(l.p.stock) || 0) - (reserved[String(l.p.id)] || 0));
    if (l.qty > ORDER_MAX_QTY || l.qty > avail) {
      return { reason: 'stock', error: avail > 0 ? 'Maaf kak, stok ' + l.p.name + ' tinggal ' + avail + (l.p.unit ? ' ' + l.p.unit : '') + '. Mau ambil ' + avail + ' saja?'
        : 'Maaf kak, ' + l.p.name + ' sedang habis. Admin akan kabari kalau sudah ada lagi ya.' };
    }
  }
  const items = lines.map(l => ({ product_id: Number(l.p.id), code: productCode(l.p), name: String(l.p.name), qty: l.qty, price: Math.round(Number(l.p.price) || 0), unit: String(l.p.unit || '') }));
  const subtotal = items.reduce((n, i) => n + i.price * i.qty, 0);
  // Kode unik 1–999 ditambahkan ke total supaya transfer mudah dicocokkan; dihindari bentrok dengan pesanan terbuka lain
  const used = new Set(orders.filter(x => orderHolds(x, now)).map(x => Number(x.unique_code)));
  let code = 0;
  for (let i = 0; i < 20 && (!code || used.has(code)); i++) code = 1 + (require('crypto').randomBytes(2).readUInt16BE(0) % 999);
  const hours = orderHours(o.settings || {});
  return { order: {
    order_id: orderId(now), owner_id: String(o.gid), channel: String(o.channel), account_id: String(o.account_id), contact_id: String(o.contact_id),
    contact_name: String(o.contact_name || '').slice(0, 120), items: JSON.stringify(items), subtotal, unique_code: subtotal > 0 ? code : 0,
    total: subtotal + (subtotal > 0 ? code : 0), status: 'menunggu_bayar', proof_key: '', proof_hash: '', proof_at: null, note: '',
    expires_at: new Date(now + hours * 3600000).toISOString(), paid_at: null, created_at: new Date(now).toISOString(),
  } };
}

// Ringkasan + cara bayar yang dikirim sistem setelah jawaban AI. bold: fungsi penebal (WhatsApp *x*), default polos.
function orderSummary(order, methods, bold) {
  const b = bold || ((s) => s);
  const items = orderItems(order);
  const act = (methods || []).filter(m => m && m.active !== false && m.active !== 'false' && PAY_KINDS.includes(m.kind));
  const pay = act.map(m => m.kind === 'qris' ? '- QRIS ' + (m.label || '') + ' (gambar dikirim setelah pesan ini)'
    : '- ' + (m.kind === 'bank' ? 'Transfer ' : '') + (m.label || '') + ' ' + m.account_no + ' a.n. ' + m.account_name);
  const parts = [
    b('Pesanan #' + order.order_id),
    items.map(i => '• ' + i.name + ' x' + i.qty + ' @' + orderRp(i.price) + ' = ' + orderRp(i.price * i.qty)).join('\n'),
    'Subtotal: ' + orderRp(order.subtotal) + (Number(order.unique_code) ? '\nKode unik: ' + orderRp(order.unique_code) : '') +
      '\n' + b('Total bayar: ' + orderRp(order.total)) + (Number(order.unique_code) ? ' (mohon tepat sampai 3 digit terakhir)' : '') +
      '\nBayar sebelum: ' + orderWhen(order.expires_at),
    pay.length ? 'Pembayaran:\n' + pay.join('\n') : 'Cara pembayaran akan dikirim admin.',
    'Setelah bayar, kirim foto/screenshot bukti transfer di chat ini ya. Pesanan diproses setelah dicek admin. Ongkir (jika ada) dikonfirmasi admin.',
  ];
  return parts.join('\n\n');
}
// Gambar QRIS aktif grup (maks 2) untuk dikirim setelah ringkasan pesanan
const orderQris = (methods, base) => (base ? (methods || []).filter(m => m && m.kind === 'qris' && m.image_key && m.active !== false && m.active !== 'false')
  .slice(0, 2).map(m => ({ url: base + '/' + m.image_key, caption: m.label || 'QRIS' })) : []);

// Jenis gambar dari byte awal (bukti bayar). Hanya JPEG / PNG / WebP.
function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', ext: 'png' };
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

// Periksa bukti bayar dan siapkan unggahannya ke bucket privat (butuh lib_s3.js; dikirim node "Unggah Bukti").
// Hasil { ok, key, hash, put_url, binary } atau { ok:false, error }.
function proofFile(buf, order) {
  if (!buf || !buf.length) return { ok: false, error: 'gambar kosong' };
  if (buf.length > ORDER_PROOF_MAX) return { ok: false, error: 'gambar lebih dari 5 MB' };
  const kind = sniffImage(buf);
  if (!kind) return { ok: false, error: 'bukan gambar JPEG/PNG/WebP' };
  if (!s3CanWrite()) return { ok: false, error: 'penyimpanan S3/R2 belum disetel admin' };
  const hash = require('crypto').createHash('sha256').update(buf).digest('hex');
  const key = 'proofs/' + order.owner_id + '/' + order.order_id + '-' + hash.slice(0, 12) + '-' + require('crypto').randomBytes(6).toString('hex') + '.' + kind.ext;
  return { ok: true, key, hash, put_url: s3PutUrl(key, kind.mime, buf.length),
    binary: { file: { data: buf.toString('base64'), mimeType: kind.mime, fileName: 'bukti.' + kind.ext, fileExtension: kind.ext } } };
}
const proofAck = (order) => 'Terima kasih kak, bukti pembayaran untuk pesanan #' + order.order_id + ' sudah kami terima. Admin akan mengecek dulu, nanti kami kabari ya 🙏';
// Bukti ditolak karena isinya (bukan karena server): pelanggan diminta kirim ulang
const proofRetry = (err) => /5 MB|JPEG|kosong/.test(String(err)) ? 'Maaf kak, gambar belum bisa kami terima (' + err + '). Kirim ulang bukti transfer sebagai foto ya.' : '';

// Kolom wany_orders (urutan = cloud_setup / build.py)
const ORDER_FIELDS = ['order_id', 'owner_id', 'channel', 'account_id', 'contact_id', 'contact_name', 'items', 'subtotal', 'unique_code', 'total',
  'status', 'proof_key', 'proof_hash', 'proof_at', 'note', 'expires_at', 'paid_at', 'created_at', 'proof_prev'];
const ORDER_DATES = ['proof_at', 'expires_at', 'paid_at', 'created_at'];
const orderRow = (o) => Object.fromEntries(ORDER_FIELDS.map(k => [k, o[k] === undefined || o[k] === '' ? (ORDER_DATES.includes(k) ? null : '') : o[k]]));
// Bukti bayar diterima: status menunggu verifikasi + data bukti (baris utuh supaya upsert tidak mengosongkan kolom lain)
// Hash bukti yang pernah ditolak (dipisah koma, maks 10) supaya foto yang sama dikirim ulang tetap ditandai duplikat
const proofPrev = (o) => String((o && o.proof_prev) || '').split(',').filter(Boolean);
const withProof = (o, st) => orderRow(Object.assign({}, o, { status: 'menunggu_verifikasi', proof_key: st.key, proof_hash: st.hash, proof_at: new Date().toISOString() }));

// Pecah teks panjang per paragraf (batas Instagram 1000 karakter per pesan)
function chunkText(text, max) {
  const out = [];
  let cur = '';
  for (const para of String(text || '').split('\n\n')) {
    const add = (cur ? cur + '\n\n' : '') + para;
    if (add.length <= max) { cur = add; continue; }
    if (cur) out.push(cur);
    cur = para.length <= max ? para : para.slice(0, max);
  }
  if (cur) out.push(cur);
  return out;
}
// ---- akhir lib_orders.js ----
