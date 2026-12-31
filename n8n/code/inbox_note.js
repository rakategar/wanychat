// Catatan internal: percakapannya sudah diperiksa di Cek Permintaan (akun tertaut); ref yang sama tidak dicatat dua kali
const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
const helpers = this.helpers;
//#include lib_s3.js
//#include lib_chat.js
//#include lib_chat_view.js
const dup = $input.all().map(i => i.json).find(r => r && r.id);
if (dup) return [{ json: { route: 'direct', status: 200, response: { ok: true, message: msgView(dup) } } }];
return [{ json: Object.assign({ route: 'save' }, $('Cek Permintaan').first().json.row) }];
