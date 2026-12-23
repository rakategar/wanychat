// Bukti bayar WhatsApp sesudah node "Unggah Bukti": bila filenya tersimpan, pesanan jadi menunggu dicek dan pelanggan dikabari.
//#include lib_catalog.js
//#include lib_orders.js
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_wa.js
//#include lib_s3.js
const accounts = {};
for (const it of $('Baca WhatsApp').all()) if (it.json && it.json.phone_number_id) accounts[String(it.json.phone_number_id)] = it.json;
const out = [];
const results = $input.all();
for (let i = 0; i < results.length; i++) {
  const src = $('Rute WhatsApp').itemMatching(i).json;
  const log = (e) => out.push({ json: Object.assign({ kind: 'log', account_id: src.account_id, type: 'order_proof', status: 'ok', rule_id: '', rule_name: '', ig_user_id: src.ig_user_id,
    username: src.username, ref_id: src.order.order_id, media_id: '', text: 'Bukti bayar pesanan #' + src.order.order_id, error: '' }, e) });
  const err = s3PutError(results[i].json);
  if (err) { log({ status: 'error', error: 'unggah bukti gagal: ' + err }); continue; }
  out.push({ json: { kind: 'order', order: src.order } });
  const acc = accounts[String(src.account_id)] || {};
  const r = await waCall(helpers, 'POST', '/' + src.account_id + '/messages', acc.access_token || '', { secret: waOwnSecret(acc),
    body: Object.assign({ messaging_product: 'whatsapp', recipient_type: 'individual', type: 'text', text: { body: proofAck(src.order), preview_url: false } }, waTo(src.ig_user_id)) });
  log({ text: 'Bukti bayar pesanan #' + src.order.order_id + ' diterima, menunggu dicek', error: r.ok ? '' : 'Balasan: ' + String(r.error).slice(0, 400) });
}
return out;
