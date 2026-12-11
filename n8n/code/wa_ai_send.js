// Kirim jawaban AI ke pelanggan WhatsApp (dalam jendela layanan 24 jam karena pelanggan baru saja mengirim pesan), lalu catat log.
// Bila pelanggan menanyakan cara bayar dan penjual punya QRIS, gambar QRIS dikirim setelah jawaban.
// Automasi dengan pencatatan pesanan: penanda [[ORDER ...]] di jawaban AI -> pesanan baru (ringkasan + cara bayar + QRIS dikirim sistem).
//#include lib_catalog.js
//#include lib_orders.js
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_wa.js
const tokens = {};
const secrets = {};
for (const it of $('Baca WhatsApp').all()) if (it.json && it.json.phone_number_id) {
  tokens[String(it.json.phone_number_id)] = it.json.access_token || '';
  secrets[String(it.json.phone_number_id)] = waOwnSecret(it.json);
}
const products = $('Baca Produk').all().map(i => i.json).filter(p => p && p.id);
const methodsAll = $('Baca Metode Bayar').all().map(i => i.json).filter(m => m && m.id);
const openOrders = $('Baca Pesanan Terbuka').all().map(i => i.json).filter(o => o && o.order_id);
const mediaBase = String(settings.media_public_base || '').replace(/\/$/, '');
const out = [];

for (let i = 0; i < $input.all().length; i++) {
  const src = $('Rute WhatsApp').itemMatching(i).json;
  const base = { kind: 'log', account_id: src.account_id, rule_id: src.rule_id, rule_name: src.rule_name, ig_user_id: src.ig_user_id,
    username: src.username, ref_id: src.mid, media_id: '' };
  const llmError = $input.all()[i].json.error;
  if (llmError) {
    out.push({ json: Object.assign({}, base, { type: 'ai_dm', status: 'error', text: '', error: 'AI gagal: ' + String(llmError.message || llmError).slice(0, 400) }) });
    continue;
  }
  const raw = String($input.all()[i].json.text || '').trim().replace(/^["']|["']$/g, '');
  // Penanda pesanan selalu dibuang dari teks; hanya diproses bila automasi mengizinkan pencatatan pesanan
  const marker = parseOrderMarker(raw);
  const wantOrder = !!src.orders_on && !!marker.lines && marker.lines.length > 0;
  let answer = marker.clean.replace(/^["']|["']$/g, '').trim() || (wantOrder ? 'Siap kak, pesanannya kami catat ya.' : '');
  if (!answer || /^skip\b/i.test(answer)) {
    out.push({ json: Object.assign({}, base, { type: 'ai_dm', status: 'skipped', text: 'AI memilih tidak membalas', error: '' }) });
    continue;
  }
  const wm = src.watermark ? '\n\n' + src.watermark : '';
  answer = answer.slice(0, 4000 - wm.length) + wm;
  const token = tokens[String(src.account_id)] || '';
  const send = (message) => waCall(helpers, 'POST', '/' + src.account_id + '/messages', token,
    { secret: secrets[String(src.account_id)] || '', body: Object.assign({ messaging_product: 'whatsapp', recipient_type: 'individual', to: src.ig_user_id }, message) });
  const sendImage = async (q) => {
    if (!/^https:\/\//.test(String(q.url || ''))) return;
    const ri = await send({ type: 'image', image: { link: q.url, caption: String(q.caption || 'QRIS').slice(0, 200) } });
    out.push({ json: Object.assign({}, base, { type: 'dm_out', status: ri.ok ? 'ok' : 'error', text: '[gambar QRIS] ' + (q.caption || ''), media_id: '', error: ri.ok ? '' : 'Gambar QRIS: ' + ri.error }) });
  };
  const r = await send({ type: 'text', text: { body: answer, preview_url: false } });
  out.push({ json: Object.assign({}, base, { type: 'dm_out', status: r.ok ? 'ok' : 'error', text: answer, error: r.ok ? '' : 'Balasan AI: ' + r.error }) });
  if (!r.ok) continue;
  let qris = [];
  try { qris = JSON.parse(src.qris || '[]'); } catch (e) { qris = []; }
  if (!Array.isArray(qris)) qris = [];

  if (wantOrder) {
    const gid = String(src.owner_id || '');
    const built = buildOrder({ products, orders: openOrders, gid, channel: 'whatsapp', account_id: src.account_id,
      contact_id: src.ig_user_id, contact_name: src.username, lines: marker.lines, settings });
    if (built.order && built.reason !== 'duplicate') {
      const order = built.order;
      const methods = methodsAll.filter(m => String(m.owner_id) === gid);
      const summary = orderSummary(order, methods, (s) => '*' + s + '*');
      const rs = await send({ type: 'text', text: { body: summary.slice(0, 4096), preview_url: false } });
      if (rs.ok) {
        openOrders.push(order);
        out.push({ json: { kind: 'order', order: orderRow(order) } });
        out.push({ json: Object.assign({}, base, { type: 'order_new', status: 'ok', ref_id: order.order_id,
          text: 'Pesanan #' + order.order_id + ': ' + orderItems(order).map(x => x.name + ' x' + x.qty).join(', ') + ' — ' + catRp(order.total), error: '' }) });
        qris = orderQris(methods, mediaBase); // QRIS pesanan menggantikan QRIS dari pertanyaan cara bayar (tidak dobel)
      } else {
        out.push({ json: Object.assign({}, base, { type: 'order_error', status: 'error', text: 'Ringkasan pesanan gagal terkirim, pesanan tidak dibuat', error: rs.error }) });
        continue;
      }
    } else {
      if (built.error) {
        const re = await send({ type: 'text', text: { body: built.error, preview_url: false } });
        out.push({ json: Object.assign({}, base, { type: 'dm_out', status: re.ok ? 'ok' : 'error', text: built.error, error: re.ok ? '' : 'Pesan pesanan: ' + re.error }) });
      }
      out.push({ json: Object.assign({}, base, { type: 'order_error', status: 'skipped', text: built.reason === 'duplicate' ? 'Pesanan sama sudah tercatat #' + built.order.order_id
        : 'Pesanan tidak dibuat (' + built.reason + ')', error: '' }) });
    }
  }
  for (const q of qris) await sendImage(q);
}
return out;
