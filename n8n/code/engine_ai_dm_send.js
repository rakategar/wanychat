// Kirim jawaban AI untuk DM Instagram / Messenger (jendela 24 jam sudah terbuka karena pelanggan baru saja mengirim DM), lalu catat log.
// Log bertipe dm_out (rule = automasi AI DM) supaya ikut riwayat chat berikutnya dan analitik.
// Automasi dengan pencatatan pesanan: penanda [[ORDER ...]] di jawaban AI -> pesanan baru (ringkasan + cara bayar + QRIS dikirim sistem).
//#include lib_catalog.js
//#include lib_orders.js
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_chat.js
const chat = chatBook();
const accounts = {};
for (const it of $('Baca Akun').all()) if (it.json.ig_user_id) accounts[String(it.json.ig_user_id)] = it.json;
for (const it of $('Baca Halaman FB').all()) if (it.json && it.json.page_id) accounts['fb:' + it.json.page_id] = it.json;
const G = 'https://graph.instagram.com/' + (settings.graph_version || 'v23.0');
const GF = 'https://graph.facebook.com/' + (settings.fb_graph_version || settings.graph_version || 'v23.0');
const products = $('Baca Produk').all().map(i => i.json).filter(p => p && p.id);
const methodsAll = $('Baca Metode Bayar').all().map(i => i.json).filter(m => m && m.id);
const openOrders = $('Baca Pesanan Terbuka').all().map(i => i.json).filter(o => o && o.order_id);
const mediaBase = String(settings.media_public_base || '').replace(/\/$/, '');
const out = [];

for (let i = 0; i < $input.all().length; i++) {
  const src = $('Rute Aksi').itemMatching(i).json;
  const fb = src.platform === 'facebook';
  const base = {
    kind: 'log', account_id: src.account_id, rule_id: src.rule_id, rule_name: src.rule_name, ig_user_id: src.ig_user_id,
    username: src.username, ref_id: src.mid, media_id: '',
  };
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
  // Batas teks Instagram 1000 karakter; watermark paket gratis ditempel di akhir
  const wm = src.watermark ? '\n\n' + src.watermark : '';
  answer = answer.slice(0, 1000 - wm.length) + wm;
  const acc = accounts[(fb ? 'fb:' : '') + src.account_id] || {};
  async function send(message) {
    try {
      const res = await helpers.httpRequest({
        method: 'POST', url: (fb ? GF : G) + '/' + (src.account_id || 'me') + '/messages',
        qs: { access_token: acc.access_token || '' },
        body: fb ? { recipient: { id: src.ig_user_id }, message, messaging_type: 'RESPONSE' } : { recipient: { id: src.ig_user_id }, message },
        json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 20000,
      });
      const b = res.body || {};
      const ok = res.statusCode < 400 && !b.error;
      return { ok, id: b.message_id || '', error: ok ? '' : (b.error && b.error.message) || ('HTTP ' + res.statusCode) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }
  // Catat pesan keluar ke Inbox (lib_chat.js); source ai = jawaban AI, bot = pesan sistem (ringkasan pesanan, QRIS)
  const note = (r, text, source, media) => chat.add({ gid: String(src.owner_id || ''), channel: fb ? 'facebook' : 'instagram', acc: src.account_id, contact: src.ig_user_id,
    dir: 'out', source, mid: r.id, text, type: media ? 'image' : 'text', media, status: r.ok ? 'ok' : 'error', error: r.error, rule: src.rule_name });
  const sent = await send({ text: answer });
  note(sent, answer, 'ai');
  out.push({ json: Object.assign({}, base, { type: 'dm_out', status: sent.ok ? 'ok' : 'error', text: answer, error: sent.ok ? '' : 'Balasan AI: ' + sent.error }) });
  if (!sent.ok || !wantOrder) continue;

  const gid = String(src.owner_id || '');
  const built = buildOrder({ products, orders: openOrders, gid, channel: fb ? 'facebook' : 'instagram', account_id: src.account_id,
    contact_id: src.ig_user_id, contact_name: src.username, lines: marker.lines, settings });
  if (!built.order || built.reason === 'duplicate') {
    if (built.error) {
      const r = await send({ text: built.error });
      note(r, built.error, 'bot');
      out.push({ json: Object.assign({}, base, { type: 'dm_out', status: r.ok ? 'ok' : 'error', text: built.error, error: r.ok ? '' : 'Pesan pesanan: ' + r.error }) });
    }
    out.push({ json: Object.assign({}, base, { type: 'order_error', status: 'skipped', text: built.reason === 'duplicate' ? 'Pesanan sama sudah tercatat #' + built.order.order_id
      : 'Pesanan tidak dibuat (' + built.reason + ')', error: '' }) });
    continue;
  }
  const order = built.order;
  const methods = methodsAll.filter(m => String(m.owner_id) === gid);
  let ok = true;
  let err = '';
  for (const part of chunkText(orderSummary(order, methods), 1000)) {
    const r = await send({ text: part });
    note(r, part, 'bot');
    if (!r.ok) { ok = false; err = r.error; break; }
  }
  if (!ok) {
    out.push({ json: Object.assign({}, base, { type: 'order_error', status: 'error', text: 'Ringkasan pesanan gagal terkirim, pesanan tidak dibuat', error: err }) });
    continue;
  }
  openOrders.push(order);
  out.push({ json: { kind: 'order', order: orderRow(order) } });
  out.push({ json: Object.assign({}, base, { type: 'order_new', status: 'ok', ref_id: order.order_id,
    text: 'Pesanan #' + order.order_id + ': ' + orderItems(order).map(x => x.name + ' x' + x.qty).join(', ') + ' — ' + catRp(order.total), error: '' }) });
  for (const q of orderQris(methods, mediaBase)) {
    const r = await send({ attachment: { type: 'image', payload: { url: q.url, is_reusable: true } } });
    note(r, q.caption, 'bot', [{ t: 'image', u: q.url, n: '' }]);
    if (!r.ok) out.push({ json: Object.assign({}, base, { type: 'dm_out', status: 'error', text: '[gambar QRIS] ' + q.caption, error: 'Gambar QRIS: ' + r.error }) });
  }
}
out.push(...chat.items());
return out;
