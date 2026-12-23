// ---- lib_loop.js (disisipkan build.py lewat //#include) ----
// Kenali lawan bicara yang bot atau AI (sesama akun Wanychat, atau balasan otomatis toko lain). Tanpa ini dua bot saling membalas
// tanpa henti, menghabiskan kuota, dan akunnya berisiko dibatasi Meta. Begitu dikenali, automasi ke kontak itu diam 1 jam.
// Semua tanda dibaca dari riwayat wany_events kontak itu. Ketukan tombol selalu dilayani: bot tidak menekan tombol.
const LOOP_PAUSE_MS = 60 * 60000;
const LOOP_MAX = 15, LOOP_WINDOW_MS = 5 * 60000; // batas keras: balasan otomatis ke satu kontak
const LOOP_SAME = 3, LOOP_SAME_MS = 10 * 60000;  // teks yang persis sama, keluar maupun masuk
const LOOP_FAST = 3, LOOP_CPS = 6;               // balasan panjang yang datang lebih cepat dari orang mengetik (huruf per detik)
const LOOP_KNOWN = 2;                            // pengirimnya akun yang juga terhubung ke Wanychat: cukup 2 tanda
const LOOP_LONG = 40;                            // teks pendek ("ya", "harga") wajar berulang dan cepat
const LOOP_MARK = 'Automasi ke kontak ini dijeda 1 jam: ';
const LOOP_OUT = ['dm_out', 'private_reply', 'followup'];
// text = pesan yang baru masuk; body = pesan automasi yang akan dikirim (kosong untuk AI). Hasil: teks log, atau '' bila boleh dibalas
function loopStop(events, { text, body, known, now }) {
  const t = now || Date.now();
  const rows = (events || []).filter(e => e && e.status !== 'error').map(e => ({ type: e.type, at: new Date(e.createdAt).getTime(), id: Number(e.id), text: String(e.text || '').trim() }))
    .sort((a, b) => a.id - b.id);
  if (rows.some(e => e.type === 'paused' && e.text.startsWith(LOOP_MARK) && t - e.at < LOOP_PAUSE_MS)) return 'Tidak dibalas: kontak ini masih dijeda karena sepertinya bot.';
  const stop = (why) => LOOP_MARK + why + '. Lawan bicara sepertinya bot atau AI juga.';
  const count = (types, ms, ok) => rows.filter(e => types.includes(e.type) && t - e.at < ms && ok(e)).length;
  const last = String(text || '').trim();

  if (count(['dm_out'], LOOP_WINDOW_MS, () => true) >= LOOP_MAX) return stop(LOOP_MAX + ' balasan otomatis dalam 5 menit');
  const same = known ? LOOP_KNOWN : LOOP_SAME;
  const key = String(body || '').trim().slice(0, 900);
  if (key && count(['dm_out'], LOOP_SAME_MS, e => e.text.startsWith(key)) >= same) return stop('pesan yang sama sudah terkirim ' + same + ' kali');
  if (last.length >= LOOP_LONG && count(['dm_in'], LOOP_SAME_MS, e => e.text === last.slice(0, 1000)) >= same) return stop('pesan masuknya selalu sama');

  // Berapa kali berturut-turut (sampai pesan ini) balasannya terlalu cepat; pesan biasa atau ketukan tombol mengulang hitungan
  let fast = 0;
  let sentAt = 0;
  for (const e of rows.concat({ type: 'dm_in', at: t, text: last })) {
    if (LOOP_OUT.includes(e.type)) sentAt = e.at;
    else if (e.type === 'dm_in' || e.type === 'button_tap') {
      const sec = Math.max(1, (e.at - sentAt) / 1000);
      fast = e.type === 'dm_in' && sentAt && e.text.length >= LOOP_LONG && e.text.length / sec > LOOP_CPS ? fast + 1 : 0;
      sentAt = 0;
    }
  }
  return fast >= (known ? LOOP_KNOWN : LOOP_FAST) ? stop('membalas lebih cepat dari orang mengetik') : '';
}
// ---- akhir lib_loop.js ----
