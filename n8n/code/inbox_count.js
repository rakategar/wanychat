// Jumlah percakapan belum dibaca untuk angka di menu Inbox
const viewMs = (v) => { const t = v ? new Date(v).getTime() : 0; return isFinite(t) ? t : 0; };
const q = $('Cek Permintaan').first().json;
const n = $input.all().map(i => i.json).filter(c => c && c.id && q.accounts.some(a => a.channel === c.channel && a.id === String(c.account_id))
  && viewMs(c.last_in_at) && ((viewMs(c.last_in_at) > viewMs(c.read_at) && viewMs(c.last_in_at) > viewMs(c.done_at))
    || (viewMs(c.remind_at) > 0 && viewMs(c.remind_at) <= Date.now()))).length; // + pengingat yang sudah waktunya
return [{ json: { response: { ok: true, unread: n } } }];
