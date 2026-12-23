// Bukti bayar Instagram / Messenger sesudah node "Unggah Bukti": bila filenya tersimpan, pesanan jadi menunggu dicek dan pelanggan dikabari.
//#include lib_catalog.js
//#include lib_orders.js
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_s3.js
//#include lib_chat.js
const chat = chatBook();
const tokens = {};
for (const it of $('Baca Akun').all()) if (it.json && it.json.ig_user_id) tokens['instagram:' + it.json.ig_user_id] = it.json.access_token || '';
for (const it of $('Baca Halaman FB').all()) if (it.json && it.json.page_id) tokens['facebook:' + it.json.page_id] = it.json.access_token || '';
const G = 'https://graph.instagram.com/' + (settings.graph_version || 'v23.0');
const GF = 'https://graph.facebook.com/' + (settings.fb_graph_version || settings.graph_version || 'v23.0');
async function send(src, text) {
  const fb = src.platform === 'facebook';
  try {
    const res = await helpers.httpRequest({ method: 'POST', url: (fb ? GF : G) + '/' + src.account_id + '/messages',
      qs: { access_token: tokens[src.platform + ':' + src.account_id] || '' },
      body: Object.assign({ recipient: { id: src.ig_user_id }, message: { text } }, fb ? { messaging_type: 'RESPONSE' } : {}),
      json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 20000 });
    const b = res.body || {};
    return res.statusCode < 400 && !b.error ? { ok: true, id: b.message_id || '' } : { ok: false, error: (b.error && b.error.message) || ('HTTP ' + res.statusCode) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
const out = [];
const results = $input.all();
for (let i = 0; i < results.length; i++) {
  const src = $('Rute Aksi').itemMatching(i).json;
  const log = (e) => out.push({ json: Object.assign({ kind: 'log', account_id: src.account_id, type: 'order_proof', status: 'ok', rule_id: '', rule_name: '', ig_user_id: src.ig_user_id,
    username: src.username, ref_id: src.order.order_id, media_id: '', text: 'Bukti bayar pesanan #' + src.order.order_id, error: '' }, e) });
  const err = s3PutError(results[i].json);
  if (err) { log({ status: 'error', error: 'unggah bukti gagal: ' + err }); continue; }
  out.push({ json: { kind: 'order', order: src.order } });
  const text = proofAck(src.order);
  const r = await send(src, text);
  chat.add({ gid: src.owner_id, channel: src.platform, acc: src.account_id, contact: src.ig_user_id, dir: 'out', source: 'bot', mid: r.id, text,
    status: r.ok ? 'ok' : 'error', error: r.error, rule: 'Bukti bayar' });
  log({ text: 'Bukti bayar pesanan #' + src.order.order_id + ' diterima, menunggu dicek', error: r.ok ? '' : 'Balasan: ' + String(r.error).slice(0, 400) });
}
return out.concat(chat.items());
