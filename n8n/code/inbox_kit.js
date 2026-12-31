// Label & balasan cepat milik akun ini: daftar, simpan (baru / ubah), hapus
const q = $('Cek Permintaan').first().json;
const rows = $('Baca Kit').all().map(i => i.json).filter(r => r && r.id && r.uid);
const view = (r) => ({ id: r.uid, kind: r.kind, name: r.name || '', color: r.color || '', body: r.body || '' });
const direct = (status, response) => [{ json: { route: 'direct', status, response } }];
if (q.op === 'list') return direct(200, { ok: true, items: rows.sort((a, b) => a.id - b.id).map(view) });
const MAX = { label: 30, reply: 100 };
const it = q.item;
const cur = rows.find(r => r.uid === it.uid && r.kind === it.kind);
if (it.uid && !cur) return direct(404, { ok: false, error: it.kind === 'label' ? 'Label tidak ditemukan.' : 'Balasan cepat tidak ditemukan.' });
if (q.op === 'del') return [{ json: { route: 'del', uid: it.uid, owner_id: q.gid, response: { ok: true } } }];
const same = rows.filter(r => r.kind === it.kind && r.uid !== it.uid);
if (!cur && same.length >= MAX[it.kind]) return direct(409, { ok: false, error: 'Maksimal ' + MAX[it.kind] + (it.kind === 'label' ? ' label.' : ' balasan cepat.') });
if (same.some(r => String(r.name).trim().toLowerCase() === it.name.toLowerCase())) return direct(409, { ok: false, error: 'Nama "' + it.name + '" sudah dipakai.' });
const row = Object.assign({}, it, { uid: it.uid || require('crypto').randomBytes(6).toString('hex'), owner_id: q.gid });
return [{ json: Object.assign({ route: 'save' }, row, { response: { ok: true, item: view(row) } }) }];
