// Echo Instagram = pesan keluar dari akun ini, termasuk yang dikirim Wanychat sendiri. Setelah jeda singkat (node "Tunggu Echo")
// pesan kiriman Wanychat sudah tercatat di wany_messages dan disaring node "Echo Baru", jadi yang sampai di sini dikirim admin
// langsung dari aplikasi Instagram: pesannya dicatat di Inbox dan automasi kontak itu dijeda.
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
//#include lib_chat.js
// Balasan yang muncul kurang dari 5 detik setelah pesan pelanggan = balasan otomatis bawaan Instagram, bukan orang mengetik
const AUTO_MS = 5000;
const convs = {};
for (const it of $('Baca Percakapan Echo').all()) if (it.json && it.json.id) convs[it.json.conv_id + '|' + it.json.owner_id] = it.json;
const out = [];
for (const it of $('Echo Baru').all()) {
  const e = it.json;
  const book = chatBook();
  let media = [];
  try { media = JSON.parse(e.media || '[]'); } catch (err) { media = []; }
  book.add({ gid: e.owner_id, channel: e.channel, acc: e.account_id, contact: e.contact_id, dir: 'out', source: 'app', mid: e.mid, type: e.type, text: e.text, media, at: e.sent_ms });
  // conv_echo: hanya memperbarui percakapan bila belum ada pesan yang lebih baru (echo diproses terlambat)
  for (const x of book.items()) out.push(x.json.kind === 'conv_out' ? { json: Object.assign(x.json, { kind: 'conv_echo' }) } : x);
  // Akun ini menekan tombol di chat orang lain (mis. saat mencoba automasi toko lain): bukan admin yang membalas pelanggan
  if (e.tap) continue;
  const conv = convs[e.conv_id + '|' + e.owner_id];
  const lastIn = conv && conv.last_in_at ? new Date(conv.last_in_at).getTime() : 0;
  if (lastIn && e.sent_ms >= lastIn && e.sent_ms - lastIn < AUTO_MS) continue;
  const until = Number(e.sent_ms) + CHAT_PAUSE_MIN * 60000;
  if (until > Date.now()) out.push({ json: { kind: 'pause', account_id: e.account_id, ig_user_id: e.contact_id, paused_until: chatIso(until) } });
  out.push({ json: { kind: 'log', account_id: e.account_id, type: 'admin_reply', status: 'ok', rule_id: '', rule_name: '', ig_user_id: e.contact_id,
    username: (conv && conv.username) || '', ref_id: e.mid, media_id: '', text: chatLabel(e).slice(0, 1000), error: '' } });
}
return out;
