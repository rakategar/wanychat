// Jadwal yang berstatus "sending" lebih dari 5 menit = eksekusinya terputus (mis. n8n dimulai ulang). Bisa jadi sudah terkirim, jadi tidak
// dikirim ulang otomatis; admin diberi tahu lewat pesan gagal di percakapannya.
const settings = {};
//#include lib_chat.js
return $input.all().map(i => i.json).filter(j => j && j.id && j.ref).map(j => {
  const media = chatMediaList(j);
  return { json: Object.assign(chatMsg({ gid: j.owner_id, channel: j.channel, acc: j.account_id, contact: j.contact_id, dir: 'out', source: 'admin', type: media.length ? media[0].t : 'text', text: j.text, media,
    mid: 'send:' + j.ref, ref: j.ref, status: 'error', error: 'Status kiriman terjadwal ini tidak pasti. Cek di aplikasi sebelum mengirim ulang.', at: Date.now(), rule: 'Terjadwal' }), { has_media: media.length > 0 }) };
});
