// ---- lib_chat.js (disisipkan build.py lewat //#include) ----
// Inbox: percakapan (wany_conversations) + isi pesan (wany_messages) Instagram & Messenger. Butuh objek `settings`.
// Setelan inbox_mode: off (bawaan) | test (hanya grup di inbox_groups) | on (semua). Saat off tidak ada pesan yang disimpan.
// Pemisahan penulis: kolom last_* ditulis pencatat pesan, kolom read_at / done_at ditulis Inbox API.
// Belum dibaca = last_in_at > read_at; selesai = done_at >= last_in_at (pesan baru otomatis membuka percakapan lagi).
const CHAT_PAUSE_MIN = 60; // lama bot diam setelah admin membalas (Inbox / aplikasi Instagram)
const CHAT_WINDOW_MS = 24 * 3600000; // Meta: pesan biasa hanya boleh dalam 24 jam sejak pesan terakhir pelanggan
const CHAT_TEXT_MAX = 1000;
const chatOn = (gid) => {
  const m = String(settings.inbox_mode || 'off');
  return !!gid && (m === 'on' || (m === 'test' && String(settings.inbox_groups || '').split(',').map(x => x.trim()).includes(String(gid))));
};
const chatConvId = (channel, acc, contact) => channel + ':' + acc + ':' + contact;
const chatIso = (ms) => { const n = Number(ms); return new Date(n > 0 ? n : Date.now()).toISOString(); };
const chatHttps = (u) => (/^https:\/\//.test(String(u || '')) ? String(u).slice(0, 2000) : '');

// Isi satu event pesan Meta -> { type, text, media: [{ t, u, n }] }. t: image | audio | video | file | share | story
const CHAT_FILES = ['image', 'audio', 'video', 'file']; // disalin ke bucket privat (URL CDN Meta kedaluwarsa)
function chatContent(msg, pb) {
  msg = msg || {};
  const text = String(msg.text || (pb && pb.title) || '').slice(0, 4000);
  if (pb || msg.quick_reply) return { type: 'button', text, media: [] };
  if (msg.is_unsupported) return { type: 'unsupported', text, media: [] };
  const media = [];
  let type = 'text';
  for (const a of (msg.attachments || []).slice(0, 10)) {
    if (!a) continue;
    const p = a.payload || {};
    const u = chatHttps(p.url);
    const raw = String(a.type || '');
    const t = CHAT_FILES.includes(raw) ? raw : raw === 'story_mention' ? 'story' : 'share';
    if (type === 'text') type = raw === 'story_mention' ? 'story_mention' : raw === 'template' ? 'template' : t;
    if (u) media.push({ t, u, n: String(p.title || a.title || '').slice(0, 200) });
  }
  // Balasan ke story: foto story hanya ditautkan (aturan Meta: isi story tidak boleh disimpan setelah kedaluwarsa)
  const story = msg.reply_to && msg.reply_to.story;
  if (story) {
    type = 'story_reply';
    const u = chatHttps(story.url);
    if (u) media.unshift({ t: 'story', u, n: '' });
  }
  return { type, text, media };
}
// Label singkat pesan tanpa teks (log Aktivitas & konteks AI)
const CHAT_LABEL = { image: '[gambar]', audio: '[pesan suara]', video: '[video]', file: '[file]', share: '[postingan dibagikan]', story_mention: '[menyebut di story]',
  story_reply: '[membalas story]', template: '[pesan bertombol]', unsupported: '[pesan tidak didukung]' };
const chatLabel = (c) => c.text || CHAT_LABEL[c.type] || '';

const CHAT_MSG_FIELDS = ['conv_id', 'owner_id', 'channel', 'account_id', 'contact_id', 'mid', 'dir', 'source', 'type', 'text', 'media', 'has_media', 'status',
  'error', 'sent_at', 'client_ref', 'rule_name'];
// Baris wany_messages lengkap (upsert menimpa semua kolom)
function chatMsg(m) {
  const failed = m.status === 'error';
  return {
    conv_id: chatConvId(m.channel, m.acc, m.contact), owner_id: String(m.gid), channel: m.channel, account_id: String(m.acc), contact_id: String(m.contact),
    mid: String(m.mid || 'x:' + require('crypto').randomBytes(12).toString('hex')), dir: m.dir, source: m.source, type: m.type || 'text',
    text: String(m.text || '').slice(0, 4000), media: m.media && m.media.length ? JSON.stringify(m.media) : '', has_media: false,
    status: failed ? 'error' : 'ok', error: failed ? String(m.error || '').slice(0, 500) : '', sent_at: chatIso(m.at), client_ref: String(m.ref || ''),
    rule_name: String(m.rule || '').slice(0, 120),
  };
}

// Buku catatan satu eksekusi: add() per pesan, items() -> item keluaran workflow.
//   msg      = baris wany_messages            media    = lampiran pelanggan yang perlu disalin ke bucket
//   conv_in  = percakapan + identitas kontak  conv_out = percakapan, hanya kolom last_* (tidak ada pesan masuk di eksekusi ini)
function chatBook() {
  const msgs = [];
  const files = [];
  const convs = {};
  return {
    add(m) {
      if (!chatOn(m.gid) || !m.contact || !m.acc) return;
      const row = chatMsg(m);
      msgs.push(row);
      const copy = m.dir === 'in' ? (m.media || []).map((x, i) => Object.assign({ i }, x)).filter(x => CHAT_FILES.includes(x.t)) : [];
      if (copy.length) files.push({ mid: row.mid, owner_id: row.owner_id, media: row.media });
      if (row.status === 'error') return; // pesan gagal tetap terlihat di chat, tapi bukan "pesan terakhir"
      const c = convs[row.conv_id + '|' + row.owner_id] = convs[row.conv_id + '|' + row.owner_id] || { conv_id: row.conv_id, owner_id: row.owner_id, channel: row.channel, account_id: row.account_id, contact_id: row.contact_id };
      Object.assign(c, { last_text: row.text.slice(0, 300), last_type: row.type, last_dir: row.dir, last_source: row.source, last_mid: row.mid, last_at: row.sent_at });
      if (m.dir === 'in') Object.assign(c, { last_in_at: row.sent_at, username: String(m.username || ''), name: String(m.name || ''), avatar: chatHttps(m.avatar) });
    },
    items() {
      return msgs.map(r => ({ json: Object.assign({ kind: 'msg' }, r) }))
        .concat(Object.values(convs).map(c => ({ json: Object.assign({ kind: c.last_in_at ? 'conv_in' : 'conv_out' }, c) })))
        .concat(files.map(f => ({ json: Object.assign({ kind: 'media' }, f) })));
    },
  };
}
// Kunci objek lampiran di bucket. Tidak bisa ditebak pelanggan (HMAC), dan bisa dihitung ulang saat pesan ditarik (unsend)
const chatMediaKey = (gid, mid, i) => 'inbox/' + gid + '/' + require('crypto').createHmac('sha256', String(settings.app_secret || 'wany')).update(String(mid)).digest('hex').slice(0, 40) + '-' + i;
const chatMediaList = (row) => { try { const l = JSON.parse((row && row.media) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
// ---- akhir lib_chat.js ----
