// ---- lib_loop.js (disisipkan build.py lewat //#include) ----
// Rem percakapan berulang: lawan bicara bisa juga bot (akun Wanychat lain, balasan otomatis toko lain). Tanpa rem ini dua bot
// saling membalas tanpa henti, menghabiskan kuota, dan akunnya berisiko dibatasi Meta. Ketukan tombol tidak ikut dihitung.
const LOOP_WINDOW_MS = 5 * 60000, LOOP_MAX = 15;     // semua balasan otomatis ke satu kontak
const REPEAT_WINDOW_MS = 10 * 60000, REPEAT_MAX = 3; // pesan automasi yang persis sama
// events = riwayat wany_events kontak ini; body = pesan automasi yang akan dikirim (kosong untuk AI) -> alasan berhenti atau ''
function loopStop(events, body, now) {
  const t = now || Date.now();
  const sent = (events || []).filter(e => e.type === 'dm_out' && e.status !== 'error').map(e => ({ age: t - new Date(e.createdAt).getTime(), text: String(e.text || '') }));
  if (sent.filter(e => e.age < LOOP_WINDOW_MS).length >= LOOP_MAX) return LOOP_MAX + ' balasan otomatis dalam 5 menit';
  const key = String(body || '').slice(0, 900);
  return key && sent.filter(e => e.age < REPEAT_WINDOW_MS && e.text.startsWith(key)).length >= REPEAT_MAX ? 'pesan yang sama sudah terkirim ' + REPEAT_MAX + ' kali dalam 10 menit' : '';
}
const loopText = (why) => 'Tidak dibalas: ' + why + '. Lawan bicara kemungkinan bot juga.';
// ---- akhir lib_loop.js ----
