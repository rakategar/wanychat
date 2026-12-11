// Kirim jawaban AI ke pelanggan WhatsApp (dalam jendela layanan 24 jam karena pelanggan baru saja mengirim pesan), lalu catat log.
// Bila pelanggan menanyakan cara bayar dan penjual punya QRIS, gambar QRIS dikirim setelah jawaban.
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
  let answer = String($input.all()[i].json.text || '').trim().replace(/^["']|["']$/g, '');
  if (!answer || /^skip\b/i.test(answer)) {
    out.push({ json: Object.assign({}, base, { type: 'ai_dm', status: 'skipped', text: 'AI memilih tidak membalas', error: '' }) });
    continue;
  }
  const wm = src.watermark ? '\n\n' + src.watermark : '';
  answer = answer.slice(0, 4000 - wm.length) + wm;
  const token = tokens[String(src.account_id)] || '';
  const send = (message) => waCall(helpers, 'POST', '/' + src.account_id + '/messages', token,
    { secret: secrets[String(src.account_id)] || '', body: Object.assign({ messaging_product: 'whatsapp', recipient_type: 'individual', to: src.ig_user_id }, message) });
  const r = await send({ type: 'text', text: { body: answer, preview_url: false } });
  out.push({ json: Object.assign({}, base, { type: 'dm_out', status: r.ok ? 'ok' : 'error', text: answer, error: r.ok ? '' : 'Balasan AI: ' + r.error }) });
  if (!r.ok) continue;
  let qris = [];
  try { qris = JSON.parse(src.qris || '[]'); } catch (e) { qris = []; }
  for (const q of Array.isArray(qris) ? qris : []) {
    if (!/^https:\/\//.test(String(q.url || ''))) continue;
    const ri = await send({ type: 'image', image: { link: q.url, caption: String(q.caption || 'QRIS').slice(0, 200) } });
    out.push({ json: Object.assign({}, base, { type: 'dm_out', status: ri.ok ? 'ok' : 'error', text: '[gambar QRIS] ' + (q.caption || ''), media_id: '', error: ri.ok ? '' : 'Gambar QRIS: ' + ri.error }) });
  }
}
return out;
