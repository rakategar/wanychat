// Kirim balasan terjadwal yang sudah waktunya (tiap 1 menit). Baris yang masuk sudah diklaim (status pending -> sending) oleh node
// "Klaim Terjadwal", jadi satu jadwal tidak mungkin dikirim dua putaran. Percakapan berbeda dikirim bersamaan, pesan dalam satu
// percakapan berurutan. Bot tidak dijeda: saat jadwal terkirim, admin belum tentu sedang di depan layar.
const helpers = this.helpers;
const settings = {};
for (const it of $('Baca Settings Jadwal').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_plans.js
//#include lib_s3.js
//#include lib_chat.js
//#include lib_chat_view.js
//#include lib_chat_send.js
const STOP_AT = Date.now() + 12000; // timeout eksekusi 60 detik, satu kiriman bisa 40 detik: setelah ini sisanya dikembalikan ke antrean
const jobs = $('Klaim Terjadwal').all().map(i => i.json).filter(j => j && j.id && j.ref);
const igRows = $('Baca Akun Jadwal').all().map(i => i.json).filter(a => a && a.ig_user_id && a.access_token);
const fbRows = $('Baca Halaman Jadwal').all().map(i => i.json).filter(a => a && a.page_id && a.access_token);
const billing = latestBy($('Baca Billing Jadwal').all().map(i => i.json), 'account_id');
const convs = {};
for (const it of $('Pilih Percakapan Jadwal').all()) if (it.json && it.json.id) convs[it.json.owner_id + '|' + it.json.conv_id] = it.json;
const plans = loadPlans(settings);
const out = [];

async function one(j) {
  const gid = String(j.owner_id);
  const media = chatMediaList(j);
  const type = media.length ? media[0].t : 'text';
  const conv = convs[gid + '|' + j.conv_id];
  const fb = j.channel === 'facebook';
  const mine = fb ? fbRows.filter(a => String(a.owner_id) === gid) : igRows.filter(a => groupOf(a) === gid);
  const acc = mine.find(a => String(fb ? a.page_id : a.ig_user_id) === String(j.account_id));
  const bill = billing[gid] || null;
  const plan = effectivePlan(bill, plans, loadTrial(settings));
  let r;
  if (!acc || !conv) r = { ok: false, gone: true, error: 'Akun sudah dilepas dari Wanychat.' };
  else if (!chatOn(gid) || (bill && isTrue(bill.suspended))) r = { ok: false, error: 'Inbox tidak aktif untuk akun ini.' };
  else if (!(fb ? fbActiveInGroup(acc, mine, plan) : activeInGroup(acc, mine, plan))) r = { ok: false, error: 'Akun ini tidak aktif di paket ' + plan.name + '.' };
  else if (Date.now() - viewMs(conv.last_in_at) >= CHAT_WINDOW_MS) r = { ok: false, error: 'Jendela balas 24 jam sudah lewat.' };
  else r = await chatDeliver({ channel: j.channel, account_id: String(j.account_id), token: acc.access_token, contact: String(j.contact_id), text: j.text || '', media });
  const why = r.ok ? '' : r.why || r.error;
  out.push({ json: { kind: 'job', id: j.id, status: r.ok ? 'sent' : 'failed', error: why.slice(0, 500) } });
  if (r.gone) return; // percakapannya dihapus Scheduler, jadi tidak ada tempat mencatat
  const at = new Date().toISOString();
  const row = Object.assign(chatMsg({ gid, channel: j.channel, acc: j.account_id, contact: j.contact_id, dir: 'out', source: 'admin', type, text: j.text, media,
    mid: r.mid || 'send:' + j.ref, ref: j.ref, status: r.ok ? 'ok' : 'error', error: why, at: Date.now(), rule: 'Terjadwal' }), { has_media: media.length > 0 });
  out.push({ json: Object.assign({ kind: 'msg' }, row) });
  if (r.ok) out.push({ json: { kind: 'conv', conv_id: j.conv_id, owner_id: gid, last_text: row.text.slice(0, 300), last_type: type, last_dir: 'out', last_source: 'admin', last_mid: row.mid, last_at: at } });
  out.push({ json: { kind: 'log', account_id: String(j.account_id), type: 'admin_reply', status: r.ok ? 'ok' : 'error', rule_id: '', rule_name: 'Inbox Wanychat (terjadwal)', ig_user_id: String(j.contact_id),
    username: conv.username || '', ref_id: row.mid, media_id: '', text: chatLabel({ text: j.text, type }), error: why.slice(0, 500) } });
}

const groups = {};
for (const j of jobs.sort((a, b) => viewMs(a.send_at) - viewMs(b.send_at) || a.id - b.id)) (groups[j.owner_id + '|' + j.conv_id] = groups[j.owner_id + '|' + j.conv_id] || []).push(j);
await Promise.all(Object.values(groups).map(async (list) => {
  for (const j of list) {
    if (Date.now() > STOP_AT) out.push({ json: { kind: 'job', id: j.id, status: 'pending', error: '' } });
    else await one(j);
  }
}));
return out;
