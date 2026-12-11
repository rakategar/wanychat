// Kirim jawaban AI untuk DM Instagram / Messenger (jendela 24 jam sudah terbuka karena pelanggan baru saja mengirim DM), lalu catat log.
// Log bertipe dm_out (rule = automasi AI DM) supaya ikut riwayat chat berikutnya dan analitik.
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
const accounts = {};
for (const it of $('Baca Akun').all()) if (it.json.ig_user_id) accounts[String(it.json.ig_user_id)] = it.json;
for (const it of $('Baca Halaman FB').all()) if (it.json && it.json.page_id) accounts['fb:' + it.json.page_id] = it.json;
const G = 'https://graph.instagram.com/' + (settings.graph_version || 'v23.0');
const GF = 'https://graph.facebook.com/' + (settings.fb_graph_version || settings.graph_version || 'v23.0');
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
  let answer = String($input.all()[i].json.text || '').trim().replace(/^["']|["']$/g, '');
  if (!answer || /^skip\b/i.test(answer)) {
    out.push({ json: Object.assign({}, base, { type: 'ai_dm', status: 'skipped', text: 'AI memilih tidak membalas', error: '' }) });
    continue;
  }
  // Batas teks Instagram 1000 karakter; watermark paket gratis ditempel di akhir
  const wm = src.watermark ? '\n\n' + src.watermark : '';
  answer = answer.slice(0, 1000 - wm.length) + wm;
  let ok = false;
  let error = '';
  try {
    const acc = accounts[(fb ? 'fb:' : '') + src.account_id] || {};
    const res = await helpers.httpRequest({
      method: 'POST', url: (fb ? GF : G) + '/' + (src.account_id || 'me') + '/messages',
      qs: { access_token: acc.access_token || '' },
      body: fb ? { recipient: { id: src.ig_user_id }, message: { text: answer }, messaging_type: 'RESPONSE' } : { recipient: { id: src.ig_user_id }, message: { text: answer } },
      json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 20000,
    });
    const b = res.body || {};
    ok = res.statusCode < 400 && !b.error;
    if (!ok) error = (b.error && b.error.message) || ('HTTP ' + res.statusCode);
  } catch (err) {
    error = err.message;
  }
  out.push({ json: Object.assign({}, base, { type: 'dm_out', status: ok ? 'ok' : 'error', text: answer, error: ok ? '' : 'Balasan AI: ' + error }) });
}
return out;
