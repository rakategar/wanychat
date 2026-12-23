// Admin API panel: user dikenali dari cookie sesi (akun Wanychat email/Google), semua data dibatasi ke grup miliknya.
// Satu akun Wanychat = satu grup langganan (users.group_id) berisi akun Instagram + TikTok + Page Facebook. Billing, kuota, kredit AI milik grup.
//#include lib_plans.js
//#include lib_user.js
//#include lib_trial.js
//#include lib_catalog.js
const helpers = this.helpers;
const req = $('Webhook API').first().json;
const body = req.body || {};
const action = String(body.action || '');
const p = body.payload || {};

const settings = {};
for (const it of $('Baca Settings').all()) if (it.json.key) settings[it.json.key] = it.json.value ?? '';
const G = 'https://graph.instagram.com/' + (settings.graph_version || 'v23.0');
const base = String(settings.public_url || '').replace(/\/$/, '');
//#include lib_tiktok.js
//#include lib_fb.js
//#include lib_wa.js
//#include lib_s3.js
//#include lib_orders.js
//#include lib_beta.js
//#include lib_mail.js
//#include lib_chat.js

const session = $('Cari Sesi').first().json;
const sessionValid = !!(session && session.token && session.user_id && (!session.expires_at || new Date(session.expires_at) > new Date()));
const user = sessionValid ? latestRow($('Baca User').all().map(i => i.json), 'uid', session.user_id) : null;
const gid = user ? String(user.group_id || user.uid) : '';
// Mode beta (early access): akun baru ditahan sampai disetujui superadmin (lib_beta.js)
const betaRow = user ? betaRowOf($('Baca Beta').all().map(i => i.json), user.uid) : null;
const beta = betaState(settings, user, betaRow, user ? userCreatedMs($('Baca User').all().map(i => i.json), user.uid) : 0);

// Tolak permintaan lintas situs (CSRF): browser selalu mengirim Origin untuk POST fetch
const origin = String((req.headers || {}).origin || '');
// extra_origins: domain tambahan yang boleh memanggil API (mis. preview Vercel), dipisah koma
const extraOrigins = String(settings.extra_origins || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
const sameOrigin = !origin || (base && origin === base) || extraOrigins.includes(origin);

// Akun Instagram grup (urutan baris tabel = urutan yang sama dengan ekspresi node "Baca Rules Akun")
const igRows = user ? $('Baca Akun Grup').all().map(i => i.json).filter(a => a && a.ig_user_id && a.access_token && groupOf(a) === gid) : [];
const acc = igRows.find(a => String(a.ig_user_id) === String(session.ig_user_id)) || igRows[0] || null;
const ttRows = user ? $('Baca TikTok Grup').all().map(i => i.json).filter(a => a && a.open_id && a.access_token && String(a.owner_id) === gid) : [];
const tt = ttRows.find(a => String(a.open_id) === String(session.tt_open_id)) || ttRows[0] || null;
const fbRows = user ? $('Baca Halaman FB Grup').all().map(i => i.json).filter(a => a && a.page_id && a.access_token && String(a.owner_id) === gid) : [];
const fb = fbRows.find(a => String(a.page_id) === String(session.fb_page_id)) || fbRows[0] || null;
const waRows = user ? $('Baca WhatsApp Grup').all().map(i => i.json).filter(a => a && a.phone_number_id && a.access_token && String(a.owner_id) === gid) : [];
const wa = waRows.find(a => String(a.phone_number_id) === String(session.wa_phone_id)) || waRows[0] || null;

const plans = loadPlans(settings);
const month = monthKey();
const members = groupMembers(igRows, gid);
const billing = user ? latestBy($('Baca Billing Akun').all().map(i => i.json), 'account_id')[gid] || null : null;
const usage = user ? groupUsage($('Baca Usage Akun').all().map(i => i.json).filter(u => u.month === month), members.concat(ttRows, fbRows), gid) : { dm: 0, ai: 0 };
const credit = user ? latestBy($('Baca Kredit').all().map(i => i.json), 'account_id')[gid] || {} : {};
const credits = creditBalance(credit);
const trialCfg = loadTrial(settings);
const plan = effectivePlan(billing, plans, trialCfg);
// Baris wany_trials milik grup ini (kalau pernah trial)
const trialRow = user ? latestRow($('Baca Trial Grup').all().map(i => i.json).filter(r => r && r.id), 'group_id', gid) : null;
const topups = loadTopups(settings);
const ruleRows = $('Baca Rules Akun').all().map(i => i.json).filter(r => r && r.id);
const myRules = ruleRows.filter(r => acc && String(r.account_id) === String(acc.ig_user_id) && r.channel !== 'tiktok');
const ttRules = ruleRows.filter(r => tt && String(r.account_id) === String(tt.open_id) && r.channel === 'tiktok');
const fbRules = ruleRows.filter(r => fb && String(r.account_id) === String(fb.page_id) && r.channel !== 'tiktok');
const waRules = ruleRows.filter(r => wa && String(r.account_id) === String(wa.phone_number_id) && r.channel === 'dm');
// Katalog & metode bayar grup (milik grup saja), gambar yang diunggah lewat /post-api (media.start/finish)
const prodRows = user ? $('Baca Produk').all().map(i => i.json).filter(r => r && r.id && String(r.owner_id) === gid) : [];
const payRows = user ? $('Baca Metode Bayar').all().map(i => i.json).filter(r => r && r.id && String(r.owner_id) === gid) : [];
const mediaRows = user ? $('Baca Media Grup').all().map(i => i.json).filter(r => r && r.media_id && String(r.owner_id) === gid) : [];
const mediaBase = String(settings.media_public_base || '').replace(/\/$/, '');
// Pesanan grup (300 terbaru) untuk halaman Pesanan, stok yang sedang dipesan, dan badge "perlu dicek"
const orderRows = user ? $('Baca Pesanan Grup').all().map(i => i.json).filter(o => o && o.order_id && String(o.owner_id) === gid) : [];
const isTt = p.type === 'tiktok';
const isFb = p.type === 'facebook';
const isWa = p.type === 'whatsapp';
const publicPlan = (x) => ({ id: x.id, name: x.name, price: Number(x.price) || 0, dm: Number(x.dm) || 0, ai: Number(x.ai) || 0, rules: Number(x.rules) || 0,
  followup: !!x.followup, persona: !!x.persona, accounts: Number(x.accounts) || 1, analytics: !!x.analytics, watermark: !!x.watermark, posts: Number(x.posts ?? 10), products: Number(x.products ?? 10), wa: waLimit(x) });
// WhatsApp hanya untuk paket yang mengaktifkannya (bawaan Bisnis)
const waPaidPlan = () => plans.filter(x => waLimit(x) > 0 && Number(x.price) > 0).sort((a, b) => Number(a.price) - Number(b.price))[0];
const waPlanMsg = () => { const w = waPaidPlan(); return 'WhatsApp Business tersedia di paket ' + (w ? w.name : 'Bisnis') + '. Upgrade di menu Langganan untuk menghubungkan nomor.'; };
const accountsLimit = Math.max(1, Number(plan.accounts) || 1);
const billingView = () => ({
  plan: publicPlan(plan),
  subscribed_plan: billing && billing.plan ? billing.plan : 'free',
  status: billing ? billing.status || '' : 'free',
  period_end: billing && billing.plan !== 'free' ? billing.period_end || '' : '',
  auto_renew: !!(billing && billing.subscription_id && !isTrue(billing.cancel_at_period_end)),
  cancel_at_period_end: !!(billing && isTrue(billing.cancel_at_period_end)),
  card_hint: billing ? billing.card_hint || '' : '',
  source: billing ? billing.source || '' : '',
  usage, month, rules_used: myRules.length,
  credits, accounts_limit: accountsLimit, accounts_used: members.length, tt_used: ttRows.length, fb_used: fbRows.length, wa_used: waRows.length, wa_limit: waLimit(plan), wa_plan: waPaidPlan() ? waPaidPlan().id : '',
  group_inactive: !!acc && !activeInGroup(acc, members, plan), is_owner: true, owner_username: '',
  trial: trialView(),
});
// Status trial untuk panel. offer = tombol "Mulai free trial" ditampilkan (cek kelayakan lengkap saat trial.start)
function trialView() {
  const ch = trialChoices(plans, trialCfg);
  const active = !!(billing && billing.status === 'trial' && billing.period_end && new Date(billing.period_end) > new Date());
  // Saat trial berjalan, tampilkan paket yang sedang dicoba; kalau belum, pilihan pertama
  const tp = (active && plans.find(x => x.id === billing.plan)) || ch[0];
  const paidBefore = !!(billing && (billing.last_order_id || ['doku', 'midtrans', 'admin', 'beta'].includes(String(billing.source || ''))));
  return {
    active, ends_at: active ? billing.period_end : '', used: !!trialRow || (!!billing && billing.source === 'trial'),
    offer: !!tp && trialCfg.enabled && !trialRow && !active && plan.id === 'free' && !paidBefore,
    days: trialCfg.days, plan: tp ? tp.id : '', plan_name: tp ? tp.name : '', dm: trialCfg.dm, ai: trialCfg.ai, posts: trialCfg.posts,
    choices: ch.map(x => { const q = trialPlan(x, trialCfg); return { id: x.id, name: x.name, dm: q.dm, ai: q.ai }; }),
  };
}
// ID akun sosial grup saat ini, format "ig:<id>" / "tt:<open_id>" (kunci utama anti-farming trial)
// WhatsApp dikunci dua kali: phone_number_id (bisa berganti bila nomor didaftarkan ulang di WABA lain) dan nomor teleponnya sendiri ("wn:628...")
const groupSocial = () => members.map(a => socialKey('ig', a.ig_user_id)).concat(ttRows.map(t => socialKey('tt', t.open_id)), fbRows.map(f => socialKey('fb', f.page_id)),
  waRows.map(w => socialKey('wa', w.phone_number_id)), waRows.map(w => waPhoneKey(w.display_phone)).filter(Boolean));

//#include lib_pay.js
//#include lib_doku.js
//#include lib_midtrans.js
const fmtNum = (n) => Math.round(n).toLocaleString('id-ID');

// Kabari pelanggan lewat kanal asal pesanan. Di luar jendela 24 jam Instagram / WhatsApp menolak pesan bebas;
// Messenger memakai tag POST_PURCHASE_UPDATE (update pembelian) bila balasan biasa ditolak.
async function notifyCustomer(o, text) {
  const r = await notifySend(o, text);
  if (['instagram', 'facebook'].includes(o.channel) && r.ok) {
    chat.add({ gid, channel: o.channel, acc: o.account_id, contact: o.contact_id, dir: 'out', source: 'bot', mid: r.id, text: String(text).slice(0, 1000), rule: 'Pesanan' });
  }
  return r;
}
const chat = chatBook(); // pesan ke pelanggan dari sini ikut tercatat di Inbox (route order_save -> node "Pecah Chat Pesanan")
async function notifySend(o, text) {
  try {
    if (o.channel === 'whatsapp') {
      const w = waRows.find(x => String(x.phone_number_id) === String(o.account_id));
      if (!w) return { ok: false, error: 'nomor WhatsApp sudah dilepas' };
      const r = await waCall(helpers, 'POST', '/' + w.phone_number_id + '/messages', w.access_token,
        { secret: waOwnSecret(w), body: Object.assign({ messaging_product: 'whatsapp', recipient_type: 'individual', type: 'text', text: { body: text, preview_url: false } }, waTo(o.contact_id)) });
      return r.ok ? { ok: true } : { ok: false, error: r.error };
    }
    const isFbO = o.channel === 'facebook';
    const a = isFbO ? fbRows.find(x => String(x.page_id) === String(o.account_id)) : igRows.find(x => String(x.ig_user_id) === String(o.account_id));
    if (!a) return { ok: false, error: 'akun sudah dilepas' };
    const url = (isFbO ? 'https://graph.facebook.com/' + (settings.fb_graph_version || settings.graph_version || 'v23.0') : G) + '/' + o.account_id + '/messages';
    const post = async (extra) => {
      const res = await helpers.httpRequest({ method: 'POST', url, qs: { access_token: a.access_token },
        body: Object.assign({ recipient: { id: String(o.contact_id) }, message: { text: text.slice(0, 1000) } }, extra),
        json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 20000 });
      const b = res.body || {};
      return res.statusCode < 400 && !b.error ? { ok: true, id: b.message_id || '' } : { ok: false, error: (b.error && b.error.message) || ('HTTP ' + res.statusCode) };
    };
    if (!isFbO) return await post({});
    const r = await post({ messaging_type: 'RESPONSE' });
    return r.ok ? r : await post({ messaging_type: 'MESSAGE_TAG', tag: 'POST_PURCHASE_UPDATE' });
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

const reply = (route, response, extra) => [{ json: Object.assign({ route, response, account_id: acc ? String(acc.ig_user_id) : '', group_id: gid }, extra || {}) }];
const fail = (error, status) => reply('direct', { ok: false, error }, { status: status || 400 });
const updateAccount = (fields, response) => reply('account_update', response, { fields: Object.assign({
  ig_user_id: acc.ig_user_id, username: acc.username, name: acc.name, avatar: acc.avatar, access_token: acc.access_token,
  token_expires_at: acc.token_expires_at || null, token_refresh_error: acc.token_refresh_error || '',
  ai_enabled: acc.ai_enabled !== false, ai_persona: acc.ai_persona || '', owner_id: acc.owner_id || '',
}, fields) });

async function ig(method, path, qs) {
  try {
    const res = await helpers.httpRequest({
      method, url: path.startsWith('http') ? path : G + path, qs: Object.assign({}, qs || {}, { access_token: acc.access_token }),
      json: true, ignoreHttpStatusErrors: true, returnFullResponse: true, timeout: 20000,
    });
    const b = res.body || {};
    if (res.statusCode >= 400 || b.error) return { ok: false, error: (b.error && b.error.message) || ('HTTP ' + res.statusCode) };
    return { ok: true, body: b };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

const publicAccount = () => ({
  ig_user_id: String(acc.ig_user_id),
  username: acc.username || '',
  name: acc.name || '',
  avatar: acc.avatar || '',
  token_expires_at: acc.token_expires_at || '',
  token_refresh_error: acc.token_refresh_error || '',
  ai_enabled: acc.ai_enabled !== false,
  ai_persona: acc.ai_persona || '',
  connected_at: acc.connected_at || '',
  owner_id: acc.owner_id || '',
});
// Semua akun sosial grup (Instagram + TikTok) untuk pemilih akun & menu Akun
const listAccounts = () => members.map((a, i) => ({
  type: 'instagram', id: String(a.ig_user_id), username: a.username || '', name: a.name || '', avatar: a.avatar || '',
  current: !!acc && String(a.ig_user_id) === String(acc.ig_user_id), active: i < accountsLimit, connected_at: a.connected_at || '',
  token_refresh_error: a.token_refresh_error || '',
})).concat(ttRows.map(a => Object.assign(ttPublic(a), {
  type: 'tiktok', id: String(a.open_id), name: a.display_name || '', current: !!tt && String(a.open_id) === String(tt.open_id),
  active: ttActiveInGroup(a, members, ttRows, plan),
}))).concat(fbRows.map(a => ({
  type: 'facebook', id: String(a.page_id), username: a.name || '', name: a.name || '', avatar: a.avatar || '',
  current: !!fb && String(a.page_id) === String(fb.page_id), active: fbActiveInGroup(a, fbRows, plan), connected_at: a.connected_at || '',
  token_refresh_error: a.token_error || '',
}))).concat(waRows.map(a => ({
  type: 'whatsapp', id: String(a.phone_number_id), username: a.display_phone || '', name: a.verified_name || a.display_phone || '', avatar: '/brand/whatsapp.png',
  current: !!wa && String(a.phone_number_id) === String(wa.phone_number_id), active: waActiveInGroup(a, waRows, plan), connected_at: a.connected_at || '',
  token_refresh_error: a.token_error || '',
})));
// Sesi menunjuk akun yang sedang dibuka; disejajarkan bila akun lama sudah dilepas / belum dipilih
const sessionStale = () => user && (String(session.ig_user_id || '') !== (acc ? String(acc.ig_user_id) : '') || String(session.tt_open_id || '') !== (tt ? String(tt.open_id) : '')
  || String(session.fb_page_id || '') !== (fb ? String(fb.page_id) : '') || String(session.wa_phone_id || '') !== (wa ? String(wa.phone_number_id) : ''));
// Sesi menyimpan akun yang sedang dibuka per platform; argumen yang tidak diubah memakai akun saat ini
const switchSession = (response, ig, ttId, fbId, waId) => reply('session_switch', response, {
  ig: ig === undefined ? (acc ? String(acc.ig_user_id) : '') : ig || '',
  tt: ttId === undefined ? (tt ? String(tt.open_id) : '') : ttId || '',
  fb: fbId === undefined ? (fb ? String(fb.page_id) : '') : fbId || '',
  wa: waId === undefined ? (wa ? String(wa.phone_number_id) : '') : waId || '' });
const needWa = () => fail('Hubungkan nomor WhatsApp Business dulu.', 409);
// Nomor yang sedang dibuka disimpan di sesi, jadi bisa berganti dari tab lain. Aksi yang mengubah identitas nomor menyebut nomornya
// supaya profil satu nomor tidak tersimpan ke nomor lain.
const waOther = () => (p.phone_number_id && String(p.phone_number_id) !== String(wa.phone_number_id)
  ? fail('Nomor WhatsApp yang dibuka sudah berganti di tab lain. Muat ulang halaman ini.', 409) : null);
const waApi = (method, path, opts) => waCall(helpers, method, path, wa.access_token, Object.assign({ secret: waOwnSecret(wa) }, opts || {}));
const waRespondErr = (r) => fail(waTokenDead(r) ? 'Token WhatsApp tidak berlaku lagi. Hubungkan ulang nomor di menu WhatsApp.' : 'WhatsApp: ' + r.error);
// Slot paket untuk nomor ini: nomor yang sudah milik grup selalu boleh ditautkan ulang
const waMine = (pnid) => waRows.find(a => String(a.phone_number_id) === pnid) || null;
const waFull = (pnid) => {
  const wl = waLimit(plan);
  if ((pnid && waMine(pnid)) || waRows.length < wl) return null;
  return fail(wl ? 'Paket ' + plan.name + ' maksimal ' + wl + ' nomor WhatsApp. Upgrade di menu Langganan.' : waPlanMsg(), 402);
};
// Boleh menautkan nomor ini ke grup? Dipanggil setelah token terbukti punya akses ke nomor itu (petunjuk email tidak boleh terlihat orang lain).
// Nomor milik grup lain ditolak, kecuali koneksi lamanya sudah mati (token dicabut): boleh diambil alih, rule & log pemilik lama dihapus di workflow.
async function waClaim(pnid) {
  const existing = $('Cari WhatsApp').all().map(i => i.json).find(a => a && String(a.phone_number_id) === pnid) || null;
  const other = !!existing && !!existing.owner_id && existing.owner_id !== 'unlinked' && !!existing.access_token && String(existing.owner_id) !== gid;
  if (other) {
    const dead = !!existing.token_error || waTokenDead(await waCall(helpers, 'GET', '/' + pnid, String(existing.access_token),
      { secret: waOwnSecret(existing), qs: { fields: 'id' }, timeout: 10000 }));
    if (!dead) {
      const u = $('Pemilik WhatsApp').all().map(i => i.json).find(x => x && x.uid && String(x.group_id || x.uid) === String(existing.owner_id));
      const m = u ? /^([^@]+)@(.+)$/.exec(String(u.email || '')) : null;
      // ap***@domain.com: cukup untuk mengenali akun sendiri
      const hint = m ? ' (' + m[1].slice(0, Math.min(2, Math.max(1, m[1].length - 1))) + '***@' + m[2] + ')' : '';
      return { error: fail('Nomor ini sudah terhubung ke akun Wanychat lain' + hint + '. Masuk ke akun itu, lepas nomornya di menu Pengaturan, lalu hubungkan lagi di sini.', 409) };
    }
  }
  return { already: waMine(pnid), existing, route: other ? 'wa_takeover' : 'wa_update' };
}
const needFb = () => fail('Hubungkan Page Facebook dulu.', 409);
const fbApi = (method, path, opts) => fbCall(helpers, method, path, fb.access_token, opts);
const fbRespondErr = (r) => fail(fbTokenDead(r) ? 'Izin Facebook tidak berlaku lagi. Hubungkan ulang Page di menu Akun.' : 'Facebook: ' + r.error);
const needIg = () => fail('Hubungkan akun Instagram dulu di menu Akun.', 409);
const saveUser = (fields, response) => reply('user_update', response, { user: userRow(user, fields) });

// Token TikTok 24 jam: diperbarui otomatis sebelum dipakai; baris baru disimpan lewat route tt_update
let ttUpdate = null;
async function ttToken() {
  if (!tt) return '';
  const exp = tt.token_expires_at ? new Date(tt.token_expires_at).getTime() : 0;
  if (exp > Date.now() + 5 * 60000) return tt.access_token;
  const r = await ttRefresh(tt.refresh_token);
  if (!r.ok || !r.data.access_token) {
    ttUpdate = ttRow(tt, { token_refresh_error: 'Refresh gagal: ' + r.error });
    return tt.access_token;
  }
  ttUpdate = ttRow(tt, ttTokenFields(r.data));
  return ttUpdate.access_token;
}
const ttRespond = (response) => ttUpdate ? reply('tt_update', response, { tt: ttUpdate }) : reply('direct', response);
const ttFail = (r) => ttRespond({ ok: false, error: r.code === 40105 || /token/i.test(r.error) ? 'Izin TikTok kedaluwarsa. Hubungkan ulang akun TikTok di menu Akun.' : 'TikTok: ' + r.error });

// Rule automasi komentar TikTok: keyword -> balas publik (maks 150 karakter) / sembunyikan, atau balasan AI bila tidak cocok
function saveTtRule(r) {
  if (!tt) return fail('Hubungkan akun TikTok dulu.', 409);
  if (!String(r.name || '').trim()) return fail('Nama automasi wajib diisi');
  const match = ['contains', 'exact', 'any'].includes(r.match_mode) ? r.match_mode : 'contains';
  const hide = !!r.hide_comment;
  if (hide && match === 'any') return fail('Automasi sembunyikan komentar wajib memakai keyword (supaya tidak menyembunyikan semua komentar).');
  if (match !== 'any' && !String(r.keywords || '').trim()) return fail('Isi minimal satu keyword, atau pilih "Semua"');
  const replies = hide ? '' : String(r.comment_replies || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 20);
  if (!hide && replies.some(x => x.length > 150)) return fail('Balasan TikTok maksimal 150 karakter per baris.');
  const ai = !hide && !!r.ai_fallback;
  if (!hide && !replies.length && !ai) return fail('Isi minimal satu variasi balasan, nyalakan balasan AI, atau pilih "Sembunyikan komentar".');
  const rowId = Number(r.id) > 0 ? Number(r.id) : -1;
  if (rowId > 0 && !ttRules.some(x => Number(x.id) === rowId)) return fail('Automasi tidak ditemukan', 404);
  if (rowId < 0 && Number(plan.rules) > 0 && ttRules.length >= Number(plan.rules)) return fail('Paket ' + plan.name + ' maksimal ' + plan.rules + ' automasi per akun. Upgrade di menu Langganan.');
  if (ai && !(Number(plan.ai) > 0) && !(credits > 0)) return fail('Balasan AI butuh paket Kreator ke atas atau kredit AI. Beli top-up di menu Langganan.');
  const videos = String(r.post_ids || '*').split(/[,\s]+/).filter(x => x === '*' || /^\d{5,30}$/.test(x));
  return [{ json: {
    route: 'rules_save', account_id: String(tt.open_id), row_id: rowId,
    name: String(r.name).trim().slice(0, 120), active: r.active !== false, channel: 'tiktok',
    post_ids: (videos.includes('*') || !videos.length ? '*' : videos.slice(0, 30).join(',')),
    keywords: String(r.keywords || '').trim().slice(0, 1000), match_mode: match,
    comment_replies: hide ? '' : replies.join('\n'), dm_message: '', dm_button_title: '', dm_content: '',
    followup_enabled: false, followup_delay_min: 60, followup_message: '',
    ai_fallback: ai, ai_context: ai ? String(r.ai_context || '').trim().slice(0, 4000) : '', ai_reply_all: ai && !!r.ai_reply_all, hide_comment: hide,
    like_comment: false, dm_link_title: '', dm_link_url: '', ai_orders: false,
  } }];
}

// Rule automasi Page Facebook. channel:
//  comment = keyword komentar -> sukai / balas publik / private reply Messenger (+ tombol, follow-up), sembunyikan (moderasi), AI
//  dm      = keyword di DM Messenger -> balasan (+ tombol quick reply, follow-up)
//  ref     = link m.me/<page>?ref=<kode> (juga QR) -> pesan pembuka (+ tombol, follow-up)
// Tombol link (dm_link_title + dm_link_url) ditempel ke pesan berisi konten: pesan setelah tombol ditekan, atau pesan pertama bila tanpa tombol.
const REF_RE = /^[a-z0-9][a-z0-9_-]{1,39}$/;
function saveFbRule(r) {
  if (!fb) return needFb();
  if (!String(r.name || '').trim()) return fail('Nama automasi wajib diisi');
  const channel = ['dm', 'ref'].includes(r.channel) ? r.channel : 'comment';
  const rowId = Number(r.id) > 0 ? Number(r.id) : -1;
  if (rowId > 0 && !fbRules.some(x => Number(x.id) === rowId)) return fail('Automasi tidak ditemukan', 404);
  if (rowId < 0 && Number(plan.rules) > 0 && fbRules.length >= Number(plan.rules)) return fail('Paket ' + plan.name + ' maksimal ' + plan.rules + ' automasi per akun. Upgrade di menu Langganan.');
  const isComment = channel === 'comment';
  const hide = isComment && !!r.hide_comment;
  let match = ['contains', 'exact', 'any'].includes(r.match_mode) ? r.match_mode : 'contains';
  let keywords = String(r.keywords || '').trim().slice(0, 1000);
  if (channel === 'ref') {
    keywords = keywords.toLowerCase();
    if (!REF_RE.test(keywords)) return fail('Kode link 2-40 karakter: huruf kecil, angka, - atau _ (contoh: promo-desember).');
    if (fbRules.some(x => x.channel === 'ref' && String(x.keywords).toLowerCase() === keywords && Number(x.id) !== rowId)) return fail('Kode link "' + keywords + '" sudah dipakai automasi lain di Page ini.');
    match = 'exact';
  } else {
    // DM: "Semua" tidak diizinkan supaya bot tidak membalas setiap pesan (termasuk obrolan dengan admin)
    if (channel === 'dm' && match === 'any') return fail('Automasi DM wajib memakai keyword.');
    if (hide && match === 'any') return fail('Automasi sembunyikan komentar wajib memakai keyword (supaya tidak menyembunyikan semua komentar).');
    // Automasi DM khusus AI (tanpa pesan tetap) tidak butuh keyword: AI menjawab DM yang tidak cocok automasi lain
    const aiOnlyDm = channel === 'dm' && !!r.ai_fallback && !String(r.dm_message || '').trim();
    if (match !== 'any' && !keywords && !aiOnlyDm) return fail('Isi minimal satu keyword, atau pilih "Semua"');
  }
  const like = isComment && !hide && !!r.like_comment;
  const replies = isComment && !hide ? String(r.comment_replies || '').trim().slice(0, 3000) : '';
  const dm = hide ? '' : String(r.dm_message || '').trim().slice(0, 1000);
  const ai = ((isComment && !hide) || channel === 'dm') && !!r.ai_fallback;
  if (isComment && !hide && !replies && !dm && !ai && !like) return fail('Isi balasan komentar atau DM, nyalakan balasan AI / sukai komentar, atau pilih "Sembunyikan komentar".');
  if (!isComment && !dm && !(channel === 'dm' && ai)) return fail('Isi pesan balasan, atau nyalakan balasan AI.');
  if (!hide && r.followup_enabled && !plan.followup) return fail('Follow-up tersedia mulai paket Kreator. Matikan follow-up atau upgrade.');
  if (ai && !(Number(plan.ai) > 0) && !(credits > 0)) return fail('Balasan AI butuh paket Kreator ke atas atau kredit AI. Beli top-up di menu Langganan.');
  const buttonTitle = hide ? '' : String(r.dm_button_title || '').trim().slice(0, 20);
  const content = hide ? '' : String(r.dm_content || '').trim().slice(0, 1000);
  if (buttonTitle && !content) return fail('Isi "Pesan setelah tombol ditekan" atau kosongkan judul tombol.');
  const linkTitle = hide ? '' : String(r.dm_link_title || '').trim().slice(0, 20);
  const linkUrl = hide ? '' : String(r.dm_link_url || '').trim().slice(0, 1000);
  if (!!linkTitle !== !!linkUrl) return fail('Tombol link butuh judul dan alamat (URL) sekaligus, atau kosongkan keduanya.');
  if (linkUrl && !/^https:\/\/[^\s/$.?#][^\s]*$/i.test(linkUrl)) return fail('Alamat tombol link harus diawali https://');
  // ID post Page Facebook = "<pageid>_<postid>"
  const posts = String(r.post_ids || '*').split(/[,\s]+/).filter(x => x === '*' || /^\d{5,30}(_\d{5,30})?$/.test(x));
  return [{ json: {
    route: 'rules_save', account_id: String(fb.page_id), row_id: rowId,
    name: String(r.name).trim().slice(0, 120), active: r.active !== false, channel,
    post_ids: !isComment || posts.includes('*') || !posts.length ? '*' : posts.slice(0, 50).join(','),
    keywords, match_mode: match,
    comment_replies: replies, dm_message: dm, dm_button_title: buttonTitle, dm_content: buttonTitle ? content : '',
    followup_enabled: !hide && !!r.followup_enabled && !!dm,
    followup_delay_min: Math.max(1, Math.min(1380, Number(r.followup_delay_min) || 60)),
    followup_message: hide ? '' : String(r.followup_message || '').trim().slice(0, 1000),
    ai_fallback: ai, ai_context: ai ? String(r.ai_context || '').trim().slice(0, 4000) : '', ai_reply_all: ai && !!r.ai_reply_all,
    hide_comment: hide, like_comment: like, dm_link_title: linkTitle, dm_link_url: linkUrl,
    ai_orders: channel === 'dm' && ai && !!r.ai_orders,
  } }];
}

// Rule WhatsApp: hanya channel dm (keyword -> balasan teks, + tombol balasan cepat), atau AI-only (menjawab pesan yang tidak cocok
// automasi lain). Follow-up belum didukung: pesan bebas di luar jendela 24 jam butuh template WhatsApp yang disetujui Meta.
function saveWaRule(r) {
  if (!wa) return needWa();
  if (!String(r.name || '').trim()) return fail('Nama automasi wajib diisi');
  const rowId = Number(r.id) > 0 ? Number(r.id) : -1;
  if (rowId > 0 && !waRules.some(x => Number(x.id) === rowId)) return fail('Automasi tidak ditemukan', 404);
  if (rowId < 0 && Number(plan.rules) > 0 && waRules.length >= Number(plan.rules)) return fail('Paket ' + plan.name + ' maksimal ' + plan.rules + ' automasi per akun. Upgrade di menu Langganan.');
  const match = r.match_mode === 'exact' ? 'exact' : 'contains';
  const keywords = String(r.keywords || '').trim().slice(0, 1000);
  const dm = String(r.dm_message || '').trim().slice(0, 1000);
  const ai = !!r.ai_fallback;
  if (!keywords && !(ai && !dm)) return fail('Isi minimal satu keyword (automasi WhatsApp tanpa keyword hanya untuk balasan AI).');
  if (!dm && !ai) return fail('Isi pesan balasan, atau nyalakan balasan AI.');
  if (ai && !(Number(plan.ai) > 0) && !(credits > 0)) return fail('Balasan AI butuh paket Kreator ke atas atau kredit AI. Beli top-up di menu Langganan.');
  const buttonTitle = dm ? String(r.dm_button_title || '').trim().slice(0, 20) : '';
  const content = String(r.dm_content || '').trim().slice(0, 1000);
  if (buttonTitle && !content) return fail('Isi "Pesan setelah tombol ditekan" atau kosongkan judul tombol.');
  return [{ json: {
    route: 'rules_save', account_id: String(wa.phone_number_id), row_id: rowId,
    name: String(r.name).trim().slice(0, 120), active: r.active !== false, channel: 'dm', post_ids: '*',
    keywords, match_mode: match, comment_replies: '', dm_message: dm, dm_button_title: buttonTitle, dm_content: buttonTitle ? content : '',
    followup_enabled: false, followup_delay_min: 60, followup_message: '',
    ai_fallback: ai, ai_context: ai ? String(r.ai_context || '').trim().slice(0, 4000) : '', ai_reply_all: false,
    hide_comment: false, like_comment: false, dm_link_title: '', dm_link_url: '', ai_orders: ai && !!r.ai_orders,
  } }];
}

// Profil Messenger Page: sapaan (sebelum chat dimulai), tombol Mulai + pesan selamat datang, ice breaker (maks 4),
// menu tetap (maks 5: balas teks / buka link), lama jeda automasi saat admin membalas manual.
// Disimpan sebagai JSON di wany_fb_pages.messenger dan dikirim ke Messenger Profile API.
// ID item (bukan rahasia): 8 karakter hex
const rid = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
function cleanMessenger(c) {
  c = c && typeof c === 'object' ? c : {};
  const str = (v, n) => String(v || '').trim().slice(0, n);
  const out = {
    greeting: '', welcome: str(c.welcome, 1000),
    ice: (Array.isArray(c.ice) ? c.ice : []).slice(0, 4).map(x => ({ id: /^[a-f0-9]{8}$/.test(String(x && x.id)) ? x.id : rid(), q: str(x && x.q, 80), reply: str(x && x.reply, 1000) }))
      .filter(x => x.q || x.reply),
    menu: (Array.isArray(c.menu) ? c.menu : []).slice(0, 5).map(x => ({ id: /^[a-f0-9]{8}$/.test(String(x && x.id)) ? x.id : rid(), title: str(x && x.title, 30),
      type: x && x.type === 'url' ? 'url' : 'reply', reply: str(x && x.reply, 1000), url: str(x && x.url, 1000) })).filter(x => x.title || x.reply || x.url),
    pause_min: [0, 30, 60, 360, 1440].includes(Number(c.pause_min)) ? Number(c.pause_min) : 60,
  };
  for (const x of out.ice) if (!x.q || !x.reply) return { error: 'Setiap ice breaker butuh pertanyaan dan balasan.' };
  for (const x of out.menu) {
    if (!x.title) return { error: 'Setiap item menu butuh judul.' };
    if (x.type === 'url' ? !/^https:\/\/[^\s/$.?#][^\s]*$/i.test(x.url) : !x.reply) return { error: 'Menu "' + x.title + '": ' + (x.type === 'url' ? 'alamat harus diawali https://' : 'isi balasannya.') };
    if (x.type === 'url') x.reply = ''; else x.url = '';
  }
  return { cfg: out };
}

if (!sameOrigin) return reply('deny', { ok: false, error: 'Permintaan ditolak' });
if (!user) return reply('deny', { ok: false, error: 'Silakan masuk' });
if (billing && isTrue(billing.suspended)) return reply('deny', { ok: false, error: 'Akun ini dinonaktifkan. Hubungi admin Wanychat.' });
// Akun yang menunggu aktivasi early access hanya boleh membaca statusnya, mengirim form, dan keluar
if (!beta.access && !['auth.me', 'auth.logout', 'beta.apply'].includes(action)) {
  return reply('direct', { ok: false, beta_hold: true, error: 'Akun kamu sedang menunggu aktivasi early access dari tim Wanychat.' }, { status: 403 });
}

switch (action) {
  case 'auth.me': {
    const res = { ok: true, user: publicUser(user), account: acc ? publicAccount() : null, tiktok: tt ? ttPublic(tt) : null, facebook: fb ? fbPublic(fb) : null,
      whatsapp: wa ? waPublic(wa) : null, accounts: listAccounts(), billing: billingView(), announcement: settings.announcement || '',
      orders_pending: orderRows.filter(o => o.status === 'menunggu_verifikasi').length, inbox: chatOn(gid), beta: publicBeta(beta, betaRow, settings) };
    if (sessionStale()) return switchSession(res);
    // Akun yang ditautkan selama trial ikut dicatat di ledger, jadi tidak bisa dipakai untuk trial berikutnya
    if (trialRow && billing && billing.status === 'trial') {
      const have = socialList(trialRow.social_ids);
      const add = groupSocial().filter(x => !have.includes(x));
      if (add.length) return reply('trial_sync', res, { trial_update: { id: Number(trialRow.id), social_ids: joinSocial(have.concat(add)) } });
    }
    return reply('direct', res);
  }

  // Form early access (mode beta): disimpan sebagai pending, tim dikabari lewat email (hanya saat pertama kali dikirim)
  case 'beta.apply': {
    if (!beta.mode) return fail('Early access sudah dibuka untuk semua. Muat ulang halaman ini.', 409);
    if (beta.access) return fail('Akun kamu sudah aktif. Muat ulang halaman ini.', 409);
    if (beta.status === 'rejected') return fail('Pendaftaran early access kamu belum bisa kami terima. Hubungi contact@remot.in untuk info lebih lanjut.', 409);
    const r = betaApplication(p, user);
    if (r.error) return fail(r.error);
    const first = !(betaRow && betaRow.applied_at);
    const nowIso = new Date().toISOString();
    const row = betaRecord(user, betaRow, Object.assign({}, r.app, { status: 'pending', applied_at: first ? nowIso : betaRow.applied_at }));
    const created = userCreatedMs($('Baca User').all().map(i => i.json), user.uid);
    const to = String(settings.contact_to || 'contact@remot.in').replace(/[\s<>"]/g, '');
    const state = betaState(settings, user, row, created);
    return reply('beta_apply', { ok: true, beta: publicBeta(state, row, settings) }, {
      beta: row, notify: first,
      mail: first ? mailBetaApplied(to, Object.assign({ email: user.email, registered_at: created ? new Date(created).toISOString() : '' }, r.app)) : null,
    });
  }

  case 'user.update': {
    const fields = {};
    if (typeof p.name === 'string') {
      const name = p.name.trim().replace(/\s+/g, ' ').slice(0, 80);
      if (!name) return fail('Nama wajib diisi');
      fields.name = name;
    }
    if (typeof p.marketing_opt_in === 'boolean') fields.marketing_opt_in = p.marketing_opt_in;
    if (!Object.keys(fields).length) return fail('Tidak ada yang diubah');
    return saveUser(fields, { ok: true, user: publicUser(userRow(user, fields)) });
  }

  case 'user.password': {
    if (user.password_hash && !verifyPw(String(p.current || '').slice(0, 256), user.password_hash)) return fail('Password lama salah');
    const bad = pwProblem(p.next);
    if (bad) return fail(bad);
    return saveUser({ password_hash: hashPw(String(p.next)) }, { ok: true });
  }

  case 'onboarding.save': {
    const cur = readOnboarding(user);
    const pick = (v, list) => (list.includes(String(v)) ? String(v) : undefined);
    const next = Object.assign({}, cur, {
      channel: pick(p.channel, ['instagram', 'tiktok', 'facebook', 'explore']) ?? cur.channel,
      for_whom: pick(p.for_whom, ['employer', 'myself', 'client']) ?? cur.for_whom,
      heard_from: Array.isArray(p.heard_from) ? p.heard_from.map(String).filter(x => /^[a-z_]{2,20}$/.test(x)).slice(0, 8) : cur.heard_from,
      step: pick(p.step, ['channel', 'about', 'source', 'plan', 'done']) ?? cur.step,
    });
    if (p.done === true) { next.done = true; next.step = 'done'; next.done_at = new Date().toISOString(); }
    const fields = { onboarding: JSON.stringify(next) };
    return saveUser(fields, { ok: true, user: publicUser(userRow(user, fields)) });
  }

  case 'billing.get':
    return reply('direct', {
      ok: true, billing: billingView(), plans: plans.map(publicPlan), topups, payments_enabled: payReady(), gateway: PAY_NAMES[PAY_GATEWAY],
      // Total per metode bayar per paket/top-up: fee gateway + PPN-nya sudah ditambahkan supaya diterima bersih = harga
      methods: payMethods().map(id => ({
        id, label: payLabel(id),
        totals: Object.fromEntries(plans.filter(x => Number(x.price) > 0).map(x => [x.id, payCharge(x.price, id).total])
          .concat(topups.map(t => [t.id, payCharge(t.price, id).total]))),
      })),
    });

  case 'trial.start': {
    // Cek kelayakan lengkap (butuh seluruh ledger) dikerjakan node "Proses Trial" (trial_start.js)
    // Pengguna memilih paket trial (Kreator atau Pro); tanpa pilihan = paket pertama
    const ch = trialChoices(plans, trialCfg);
    const tp = ch.find(x => x.id === String(p.plan || '')) || ch[0];
    if (!tp || !trialCfg.enabled) return fail('Free trial sedang tidak tersedia.');
    return reply('trial_check', null, { trial_req: {
      gid, uid: String(user.uid), user: { uid: user.uid, email: user.email, email_verified: user.email_verified, google_sub: user.google_sub ? '1' : '', group_id: gid },
      billing: billing ? billingRow(billing, gid) : null, social: groupSocial(), plan: tp.id, plan_name: tp.name, cfg: trialCfg,
      emailKey: trialEmailKey(user.email), deviceKey: trialDeviceKey(p.device), ipKey: trialIpKey(clientIp(req.headers)),
    } });
  }

  case 'billing.payments':
    return reply('payments_list', null);

  case 'billing.checkout': {
    // Paket langganan (p.plan) atau top-up kredit AI (p.topup); dibukukan ke akun pemilik grup
    const pack = p.topup ? topups.find(x => x.id === String(p.topup)) : null;
    if (p.topup && !pack) return fail('Paket top-up tidak ditemukan');
    const target = pack ? { id: pack.id, name: fmtNum(pack.credits) + ' kredit AI', price: pack.price }
      : plans.find(x => x.id === String(p.plan || '') && Number(x.price) > 0);
    if (!target) return fail('Paket tidak ditemukan');
    if (!payReady()) return fail('Pembayaran belum dibuka. Hubungi admin Wanychat.');
    if (!base) return fail('public_url belum disetel admin');
    const method = String(p.method || '');
    if (!payMethods().includes(method)) return fail('Pilih metode pembayaran');
    const price = Math.round(Number(target.price));
    const charge = payCharge(price, method);
    // Maks 30 karakter tanpa simbol (syarat kartu kredit & KKI di DOKU; aman juga untuk order_id Midtrans)
    const orderId = ('WNY' + Date.now().toString(36) + dokuCrypto.randomBytes(4).toString('hex')).toUpperCase().slice(0, 30);
    const items = [{ id: target.id, name: ('Wanychat ' + target.name + (pack ? '' : ' 1 bulan')).slice(0, 50), price, quantity: 1 }];
    if (charge.surcharge > 0) items.push({ id: 'fee', name: 'Biaya layanan pembayaran', price: charge.surcharge, quantity: 1 });
    const r = await payCheckout({
      orderId, total: charge.total, items, method, base,
      customerId: 'W' + gid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 40), customerName: String(user.name || user.email || 'Pelanggan').slice(0, 50),
    });
    if (!r.ok) return fail('Gagal membuat pembayaran: ' + r.error);
    return reply('payment_insert', { ok: true, redirect_url: r.url }, { payment: {
      order_id: orderId, account_id: gid, plan: target.id, amount: charge.total, status: 'pending',
      payment_type: method, kind: pack ? 'topup' : 'checkout', credits: pack ? pack.credits : 0, gateway: PAY_GATEWAY,
      transaction_id: r.session, pay_url: r.url, // disimpan agar pembayaran pending bisa dilanjutkan dari riwayat
      paid_at: null, fee: 0, note: (charge.surcharge ? 'harga ' + price + ' + biaya ' + charge.surcharge : ''),
    } });
  }

  case 'auth.logout':
    return reply('logout', { ok: true }, { token: session.token });

  case 'settings.save': {
    if (isWa) {
      if (!wa) return needWa();
      const f = {};
      if (typeof p.ai_enabled === 'boolean') f.ai_enabled = p.ai_enabled;
      if (typeof p.ai_persona === 'string') {
        if (p.ai_persona.trim() && p.ai_persona.trim() !== (wa.ai_persona || '') && !plan.persona) return fail('Persona AI sendiri tersedia mulai paket Pro');
        f.ai_persona = p.ai_persona.trim().slice(0, 2000);
      }
      const row = waRow(wa, f);
      return reply('wa_update', { ok: true, whatsapp: waPublic(row) }, { wa: row });
    }
    if (isFb) {
      if (!fb) return needFb();
      const f = {};
      if (typeof p.ai_enabled === 'boolean') f.ai_enabled = p.ai_enabled;
      if (typeof p.ai_persona === 'string') {
        if (p.ai_persona.trim() && p.ai_persona.trim() !== (fb.ai_persona || '') && !plan.persona) return fail('Persona AI sendiri tersedia mulai paket Pro');
        f.ai_persona = p.ai_persona.trim().slice(0, 2000);
      }
      if (!Object.keys(f).length) return fail('Tidak ada yang diubah');
      return reply('fb_update', { ok: true, page: fbPublic(fbRow(fb, f)) }, { fb: fbRow(fb, f) });
    }
    if (!acc) return needIg();
    const fields = {};
    if (typeof p.ai_enabled === 'boolean') fields.ai_enabled = p.ai_enabled;
    if (typeof p.ai_persona === 'string') {
      if (p.ai_persona.trim() && p.ai_persona.trim() !== (acc.ai_persona || '') && !plan.persona) return fail('Persona AI sendiri tersedia mulai paket Pro');
      fields.ai_persona = p.ai_persona.trim().slice(0, 2000);
    }
    if (!Object.keys(fields).length) return fail('Tidak ada yang diubah');
    return updateAccount(fields, { ok: true });
  }

  case 'ig.test': {
    if (!acc) return needIg();
    const me = await ig('GET', '/me', { fields: 'user_id,username,name,profile_picture_url,followers_count,media_count' });
    if (!me.ok) return fail('Koneksi Instagram bermasalah: ' + me.error + '. Coba masuk ulang dengan Instagram.');
    const subs = await ig('GET', '/me/subscribed_apps');
    return updateAccount(
      { username: me.body.username || acc.username, name: me.body.name || acc.name, avatar: me.body.profile_picture_url || acc.avatar },
      { ok: true, profile: me.body, subscriptions: subs.ok ? subs.body.data || [] : null },
    );
  }

  case 'ig.media': {
    if (!acc) return needIg();
    const r = await ig('GET', '/me/media', {
      fields: 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,comments_count,like_count',
      limit: Math.min(Number(p.limit) || 30, 50),
    });
    if (!r.ok) return fail(r.error);
    return reply('direct', { ok: true, media: r.body.data || [] });
  }

  case 'ig.subscribe': {
    if (!acc) return needIg();
    const r = await ig('POST', '/me/subscribed_apps', { subscribed_fields: 'comments,messages,messaging_postbacks' });
    if (!r.ok) return fail(r.error);
    return reply('direct', { ok: true });
  }

  case 'rules.list':
    return reply('direct', { ok: true, rules: isTt ? ttRules : isFb ? fbRules : isWa ? waRules : myRules });

  case 'rules.save': {
    if (isTt) return saveTtRule(p.rule || {});
    if (isWa) return saveWaRule(p.rule || {});
    if (isFb) {
      const res = saveFbRule(p.rule || {});
      // Link m.me untuk orang yang belum pernah chat butuh tombol Mulai (Get Started) di profil Messenger Page
      if (fb && res[0] && res[0].json && res[0].json.route === 'rules_save' && res[0].json.channel === 'ref') {
        const g = await fbApi('POST', '/me/messenger_profile', { body: { get_started: { payload: 'WANY:start' } } });
        if (!g.ok) return fbRespondErr(g);
      }
      return res;
    }
    if (!acc) return needIg();
    const r = p.rule || {};
    if (!String(r.name || '').trim()) return fail('Nama automasi wajib diisi');
    const channel = r.channel === 'dm' ? 'dm' : 'comment';
    const match = ['contains', 'exact', 'any'].includes(r.match_mode) ? r.match_mode : 'contains';
    const aiOnlyDm = channel === 'dm' && !!r.ai_fallback && !String(r.dm_message || '').trim();
    if (match !== 'any' && !String(r.keywords || '').trim() && !aiOnlyDm) return fail('Isi minimal satu keyword, atau pilih "Semua"');
    if (channel === 'dm' && !r.ai_fallback && !String(r.dm_message || '').trim()) return fail('Isi pesan balasan, atau nyalakan balasan AI.');
    const rowId = Number(r.id) > 0 ? Number(r.id) : -1;
    if (rowId > 0 && !myRules.some(x => Number(x.id) === rowId)) return fail('Automasi tidak ditemukan', 404);
    if (rowId < 0 && Number(plan.rules) > 0 && myRules.length >= Number(plan.rules)) return fail('Paket ' + plan.name + ' maksimal ' + plan.rules + ' automasi. Upgrade di menu Langganan.');
    if (r.followup_enabled && !plan.followup) return fail('Follow-up tersedia mulai paket Kreator. Matikan follow-up atau upgrade.');
    if (r.ai_fallback && !(Number(plan.ai) > 0) && !(credits > 0)) return fail('Balasan AI butuh paket Kreator ke atas atau kredit AI. Beli top-up di menu Langganan.');
    return [{ json: {
      route: 'rules_save',
      account_id: String(acc.ig_user_id),
      row_id: rowId,
      name: String(r.name).trim().slice(0, 120),
      active: r.active !== false,
      channel,
      post_ids: String(r.post_ids || '*').replace(/[^0-9,*]/g, '').slice(0, 2000) || '*',
      keywords: String(r.keywords || '').trim().slice(0, 1000),
      match_mode: match,
      comment_replies: String(r.comment_replies || '').trim().slice(0, 3000),
      dm_message: String(r.dm_message || '').trim().slice(0, 1000),
      dm_button_title: String(r.dm_button_title || '').trim().slice(0, 20),
      dm_content: String(r.dm_content || '').trim().slice(0, 1000),
      followup_enabled: !!r.followup_enabled,
      followup_delay_min: Math.max(1, Math.min(1380, Number(r.followup_delay_min) || 60)),
      followup_message: String(r.followup_message || '').trim().slice(0, 1000),
      ai_fallback: !!r.ai_fallback,
      ai_context: String(r.ai_context || '').trim().slice(0, 4000),
      ai_reply_all: !!r.ai_fallback && !!r.ai_reply_all,
      hide_comment: false, like_comment: false, dm_link_title: '', dm_link_url: '',
      ai_orders: channel === 'dm' && !!r.ai_fallback && !!r.ai_orders,
    } }];
  }

  case 'rules.delete':
    if (!(Number(p.id) > 0)) return fail('id tidak valid');
    if (isTt) {
      if (!tt) return fail('Hubungkan akun TikTok dulu.', 409);
      return reply('rules_delete', null, { row_id: Number(p.id), account_id: String(tt.open_id) });
    }
    if (isFb) {
      if (!fb) return needFb();
      return reply('rules_delete', null, { row_id: Number(p.id), account_id: String(fb.page_id) });
    }
    if (isWa) {
      if (!wa) return needWa();
      return reply('rules_delete', null, { row_id: Number(p.id), account_id: String(wa.phone_number_id) });
    }
    if (!acc) return needIg();
    return reply('rules_delete', null, { row_id: Number(p.id) });

  case 'accounts.list':
    return reply('direct', { ok: true, accounts: listAccounts(), limit: accountsLimit, plan: plan.name });

  case 'accounts.switch': {
    // Pindah dasbor ke akun sosial lain milik user (sesi tetap; ig_user_id / tt_open_id / fb_page_id sesi diganti)
    const id = String(p.id || p.ig_user_id || '');
    if (p.type === 'whatsapp') {
      const w = waRows.find(a => String(a.phone_number_id) === id);
      if (!w) return fail('Nomor WhatsApp tidak ditemukan', 404);
      return switchSession({ ok: true }, undefined, undefined, undefined, w.phone_number_id);
    }
    if (p.type === 'facebook') {
      const f = fbRows.find(a => String(a.page_id) === id);
      if (!f) return fail('Page Facebook tidak ditemukan', 404);
      return switchSession({ ok: true }, undefined, undefined, f.page_id);
    }
    if (p.type === 'tiktok') {
      const t = ttRows.find(a => String(a.open_id) === id);
      if (!t) return fail('Akun TikTok tidak ditemukan', 404);
      return switchSession({ ok: true }, undefined, t.open_id);
    }
    const target = members.find(a => String(a.ig_user_id) === id);
    if (!target) return fail('Akun Instagram tidak ditemukan', 404);
    return switchSession({ ok: true }, target.ig_user_id);
  }

  case 'accounts.unlink': {
    // Lepas akun sosial dari akun Wanychat: token dihapus (automasi berhenti), owner_id "unlinked" = bisa ditautkan lagi
    const id = String(p.id || p.ig_user_id || '');
    if (p.type === 'whatsapp') {
      const w = waRows.find(a => String(a.phone_number_id) === id);
      if (!w) return fail('Nomor WhatsApp tidak ditemukan', 404);
      // Berhenti berlangganan webhook WABA hanya bila grup tidak punya nomor lain di WABA yang sama.
      // Gagal tetap dilepas: akses bisa dicabut dari Meta Business Suite.
      if (!waRows.some(a => a !== w && String(a.waba_id) === String(w.waba_id))) await waCall(helpers, 'DELETE', '/' + w.waba_id + '/subscribed_apps', w.access_token, { timeout: 15000, secret: waOwnSecret(w) });
      return reply('wa_unlink', { ok: true }, { wa: waRow(w, { owner_id: 'unlinked', access_token: '', token_error: '', app_secret: '', app_id: '' }) });
    }
    if (p.type === 'facebook') {
      const f = fbRows.find(a => String(a.page_id) === id);
      if (!f) return fail('Page Facebook tidak ditemukan', 404);
      // Berhenti menerima webhook Page ini; gagal tetap dilepas (izin bisa dicabut dari pengaturan Facebook)
      await fbCall(helpers, 'DELETE', '/' + f.page_id + '/subscribed_apps', f.access_token, { timeout: 15000 });
      // Rule, log & follow-up Page ini ikut dihapus: bila nanti ditautkan akun Wanychat lain, data pemilik lama tidak terbawa
      return reply('fb_unlink', { ok: true }, { fb: fbRow(f, { owner_id: 'unlinked', access_token: '', token_error: '' }) });
    }
    if (p.type === 'tiktok') {
      const t = ttRows.find(a => String(a.open_id) === id);
      if (!t) return fail('Akun TikTok tidak ditemukan', 404);
      await ttRevoke(t.access_token); // gagal revoke tetap dilepas; izin bisa dicabut user dari aplikasi TikTok
      // Rule & log akun ini ikut dihapus: bila akun TikTok ini nanti ditautkan akun Wanychat lain, data pemilik lama tidak terbawa
      return reply('tt_unlink', { ok: true }, { tt: ttRow(t, { owner_id: 'unlinked', access_token: '', refresh_token: '', token_refresh_error: '' }) });
    }
    const target = members.find(a => String(a.ig_user_id) === id);
    if (!target) return fail('Akun Instagram tidak ditemukan', 404);
    try {
      await helpers.httpRequest({ method: 'DELETE', url: G + '/me/subscribed_apps', qs: { access_token: target.access_token }, json: true, ignoreHttpStatusErrors: true, timeout: 15000 });
    } catch (e) { /* tetap dilepas */ }
    return reply('account_unlink', { ok: true }, { target: id });
  }

  case 'fb.status': {
    // Status Page yang sedang dibuka + cek token & langganan webhook langsung ke Graph API
    if (!fb) return reply('direct', { ok: true, connected: false, ready: fbReady() });
    const me = await fbApi('GET', '/' + fb.page_id, { qs: { fields: 'id,name,category,followers_count,link,picture{url}' } });
    const subs = me.ok ? await fbApi('GET', '/' + fb.page_id + '/subscribed_apps') : null;
    const res = { ok: true, connected: true, ready: true, page: fbPublic(fb), profile: me.ok ? me.body : null,
      error: me.ok ? '' : (fbTokenDead(me) ? 'Izin Facebook tidak berlaku lagi. Hubungkan ulang Page.' : me.error),
      subscribed: subs && subs.ok ? (() => {
        // Aktif = app Wanychat berlangganan SEMUA field yang dibutuhkan (Page lama perlu diperbarui setelah field baru ditambah)
        const mine = (subs.body.data || []).find(a => String(a.id) === String(settings.fb_app_id));
        const got = (mine && mine.subscribed_fields) || [];
        return !!mine && FB_SUB_FIELDS.split(',').every(f => got.includes(f));
      })() : null,
      active: fbActiveInGroup(fb, fbRows, plan), rules_used: fbRules.length };
    // Perbarui nama/foto & status token yang tersimpan bila berubah
    const fields = me.ok ? { name: me.body.name || fb.name, category: me.body.category || fb.category,
      avatar: (me.body.picture && me.body.picture.data && me.body.picture.data.url) || fb.avatar, token_error: '' }
      : fbTokenDead(me) ? { token_error: 'Izin Facebook tidak berlaku lagi: ' + String(me.error).slice(0, 200) } : null;
    if (fields && Object.keys(fields).some(k => String(fields[k] || '') !== String(fb[k] || ''))) {
      res.page = fbPublic(fbRow(fb, fields));
      return reply('fb_update', res, { fb: fbRow(fb, fields) });
    }
    return reply('direct', res);
  }

  // ---------- WhatsApp Business Platform (Cloud API resmi) ----------
  case 'wa.setup':
    // Data untuk formulir hubungkan: URL webhook + verify token (mode app Meta milik penjual)
    return reply('direct', { ok: true, ready: waReady(), webhook_url: base ? base + '/webhook/wany-wa' : '', verify_token: waVerifyToken(),
      wanychat_app_id: String(settings.fb_app_id || ''),
      // Embedded Signup: popup Facebook memakai app Wanychat (penjual tidak membuka Meta for Developers)
      // open = sudah boleh dipakai penjual umum (setelan wa_signup_mode); selain itu panel mengutamakan cara manual
      signup: waSignupReady() ? { app_id: String(settings.fb_app_id), config_id: String(settings.wa_config_id), version: waVersion(), open: waSignupOpen() } : null });

  case 'wa.report':
    // Popup Facebook gagal sebelum sampai ke server. Tidak disimpan ke tabel: payload-nya (langkah, pesan galat, session_id untuk
    // dukungan Meta) terlihat di riwayat eksekusi n8n.
    return reply('direct', { ok: true });

  case 'wa.signup': {
    // Hasil Embedded Signup dari browser: kode OAuth (berlaku 5 menit) + phone_number_id & waba_id dari event WA_EMBEDDED_SIGNUP.
    // Kode ditukar server-ke-server menjadi token bisnis pelanggan untuk app Wanychat, lalu: cek nomor milik WABA,
    // langganan webhook WABA, dan daftarkan nomor ke Cloud API (PIN dua langkah dibuat & disimpan Wanychat).
    // ID boleh kosong: mode coexistence hanya mengirim waba_id, dan event-nya bisa tidak sampai ke browser. Sisanya dicari dari token.
    if (!waSignupReady()) return fail('Hubungkan otomatis belum disiapkan admin Wanychat. Pakai cara manual.', 503);
    const digits = (x) => { const d = String(x || '').replace(/\D/g, ''); return /^\d{8,25}$/.test(d) ? d : ''; };
    const asked = digits(p.phone_number_id);
    const askedWaba = digits(p.waba_id);
    const code = String(p.code || '').trim();
    if (!/^[\w.#=-]{20,2000}$/.test(code)) return fail('Kode dari Facebook tidak valid. Ulangi hubungkan.');
    // Dicek sebelum kode dipakai (kode hanya bisa ditukar sekali)
    if (asked && waFull(asked)) return waFull(asked);
    const secret = String(settings.fb_app_secret);
    const ex = await waCall(helpers, 'GET', '/oauth/access_token', '', { qs: { client_id: String(settings.fb_app_id), client_secret: secret, code } });
    const token = ex.ok ? String(ex.body.access_token || '') : '';
    if (!token) return fail('Kode dari Facebook tidak bisa ditukar (berlaku 5 menit). Ulangi hubungkan. ' + (ex.error ? '(' + ex.error + ')' : ''));
    const call = (method, path, opts) => waCall(helpers, method, path, token, Object.assign({ secret }, opts || {}));
    let wabas = askedWaba ? [askedWaba] : [];
    if (!wabas.length) {
      // Akun WhatsApp yang baru saja dibagikan ke app Wanychat tercatat di izin token
      const dbg = await waCall(helpers, 'GET', '/debug_token', String(settings.fb_app_id) + '|' + secret, { qs: { input_token: token } });
      const gs = dbg.ok ? ((dbg.body.data || {}).granular_scopes || []) : [];
      wabas = [...new Set(gs.filter(g => g && g.scope === 'whatsapp_business_management').flatMap(g => g.target_ids || []).map(digits).filter(Boolean))].slice(0, 10);
      if (!wabas.length) return fail('Facebook tidak mengirim akun WhatsApp Business yang dipilih. Ulangi, pilih akun dan nomor WhatsApp, lalu klik Selesai di langkah terakhir.');
    }
    const nums = [];
    for (const id of wabas) {
      const list = await call('GET', '/' + id + '/phone_numbers', { qs: { fields: 'id,display_phone_number,last_onboarded_time', limit: 100 } });
      if (!list.ok) return fail('Akun WhatsApp Business tidak bisa dibaca: ' + list.error);
      for (const x of list.body.data || []) if (x && x.id) nums.push({ waba: id, id: String(x.id), phone: String(x.display_phone_number || ''), at: String(x.last_onboarded_time || '') });
    }
    let num = asked ? nums.find(x => x.id === asked) : null;
    if (asked && !num) return fail('Nomor yang dipilih bukan milik akun WhatsApp Business tersebut. Ulangi hubungkan.');
    if (!num) {
      if (!nums.length) return fail('Akun WhatsApp Business ini belum punya nomor. Ulangi dan masukkan nomor HP toko sampai kode verifikasinya diterima.');
      const fresh = nums.filter(x => !waRows.some(w => String(w.phone_number_id) === x.id));
      const dated = nums.filter(x => x.at).sort((x, y) => y.at.localeCompare(x.at));
      num = nums.length === 1 ? nums[0] : fresh.length === 1 ? fresh[0] : dated[0] || null;
      if (!num) return fail('Akun WhatsApp Business ini punya ' + nums.length + ' nomor (' + nums.map(x => x.phone || x.id).slice(0, 5).join(', ') + '). Ulangi dan pilih satu nomor di popup Facebook.');
      if (waFull(num.id)) return waFull(num.id);
    }
    const pnid = num.id;
    const claim = await waClaim(pnid);
    if (claim.error) return claim.error;
    const waba = num.waba;
    const already = claim.already;
    const sub = await call('POST', '/' + waba + '/subscribed_apps');
    if (!sub.ok) return fail('Gagal berlangganan webhook WhatsApp: ' + sub.error);
    const info = await call('GET', '/' + pnid, { qs: { fields: 'display_phone_number,verified_name,quality_rating,' + WA_REG_FIELDS } });
    const pi = info.ok ? info.body : {};
    let pin = String((already && already.pin) || '');
    let reg = { ok: true };
    if (!waRegistered(pi)) {
      pin = waPin(already || claim.existing);
      reg = await call('POST', '/' + pnid + '/register', { body: { messaging_product: 'whatsapp', pin } });
    }
    const row = waRow(already || {}, {
      phone_number_id: pnid, waba_id: waba, access_token: token, token_error: '', owner_id: gid,
      display_phone: pi.display_phone_number || num.phone || '', verified_name: pi.verified_name || '', quality: pi.quality_rating || '',
      connected_at: (already && already.connected_at) || new Date().toISOString(),
      app_id: String(settings.fb_app_id), app_secret: '', pin,
    });
    return reply(claim.route, { ok: true, whatsapp: waPublic(row),
      warning: reg.ok ? '' : 'Nomor tersambung, tapi belum bisa mengirim pesan. ' + waRegError(reg) + ' Setelah itu klik "Daftarkan nomor" di dasbor WhatsApp.' }, { wa: row });
  }

  case 'wa.register': {
    // Daftarkan (ulang) nomor ke Cloud API (status belum CONNECTED, atau memasang nama tampilan yang baru disetujui) dengan PIN dua
    // langkah milik Wanychat, atau PIN lama yang diisi penjual
    if (!wa) return needWa();
    if (waOther()) return waOther();
    const given = String(p.pin || '').trim();
    if (given && !/^\d{6}$/.test(given)) return fail('PIN verifikasi dua langkah harus 6 angka.');
    const pin = given || waPin(wa);
    const r = await waApi('POST', '/' + wa.phone_number_id + '/register', { body: { messaging_product: 'whatsapp', pin } });
    if (!r.ok) return waTokenDead(r) ? waRespondErr(r) : reply('direct', { ok: false, error: waRegError(r), need_pin: Number(r.code) === 133005 }, { status: 400 });
    if (String(wa.pin || '') === pin) return reply('direct', { ok: true });
    const row = waRow(wa, { pin });
    return reply('wa_update', { ok: true, whatsapp: waPublic(row) }, { wa: row });
  }

  case 'wa.connect': {
    // Tautkan nomor lewat token System User permanen. Dua mode:
    //  - app Wanychat: token dibuat untuk app Wanychat (hanya bisnis pemilik app / partner), webhook sudah diatur admin
    //  - app Meta sendiri: penjual mengisi App Secret app-nya; webhook app itu diarahkan penjual ke /webhook/wany-wa
    // App pemilik token dibuktikan lewat appsecret_proof (Graph menolak bila secret bukan milik app token tsb).
    const pnid = String(p.phone_number_id || '').replace(/\D/g, '');
    const waba = String(p.waba_id || '').replace(/\D/g, '');
    const token = String(p.access_token || '').trim();
    const appSecret = String(p.app_secret || '').trim().toLowerCase();
    if (!/^\d{8,25}$/.test(pnid)) return fail('Phone number ID tidak valid (angka dari menu WhatsApp > API Setup di Meta for Developers).');
    if (!/^\d{8,25}$/.test(waba)) return fail('WhatsApp Business Account ID tidak valid.');
    if (!/^[A-Za-z0-9_-]{40,1000}$/.test(token)) return fail('Access token tidak valid. Pakai token permanen System User, bukan token sementara 24 jam.');
    if (appSecret && !WA_SECRET_RE.test(appSecret)) return fail('App Secret harus 32 karakter (Meta for Developers > App settings > Basic).');
    const ownSecret = appSecret && appSecret !== String(settings.fb_app_secret || '') ? appSecret : '';
    if (!ownSecret && !settings.fb_app_secret) return fail('Mode app Wanychat belum disiapkan admin. Pilih "App Meta sendiri" dan isi App Secret app kamu.', 503);
    const proofSecret = ownSecret || String(settings.fb_app_secret);
    const givenPin = String(p.pin || '').trim();
    if (givenPin && !/^\d{6}$/.test(givenPin)) return fail('PIN verifikasi dua langkah harus 6 angka.');
    if (waFull(pnid)) return waFull(pnid);
    const call = (method, path, opts) => waCall(helpers, method, path, token, Object.assign({ secret: proofSecret }, opts || {}));
    const info = await call('GET', '/' + pnid, { qs: { fields: 'display_phone_number,verified_name,quality_rating,' + WA_REG_FIELDS } });
    if (!info.ok) {
      if (/appsecret_proof/i.test(String(info.error))) return fail(ownSecret ? 'App Secret tidak cocok dengan app Meta pemilik token ini.'
        : 'Token ini dibuat untuk app Meta lain, bukan app Wanychat. Pilih "App Meta sendiri" dan isi App Secret app tersebut.');
      return fail(waTokenDead(info) ? 'Token tidak valid atau sudah dicabut.' : 'Nomor tidak bisa dibaca dengan token ini: ' + info.error);
    }
    // Nomor harus terdaftar di WABA yang diisi (mencegah salah tempel ID)
    const list = await call('GET', '/' + waba + '/phone_numbers', { qs: { fields: 'id', limit: 100 } });
    if (!list.ok) return fail('WABA tidak bisa dibaca dengan token ini: ' + list.error);
    if (!(list.body.data || []).some(x => String(x.id) === pnid)) return fail('Phone number ID itu bukan milik WhatsApp Business Account ' + waba + '.');
    const claim = await waClaim(pnid);
    if (claim.error) return claim.error;
    const already = claim.already;
    // Langganan webhook WABA ke app pemilik token (app Wanychat, atau app penjual yang webhook-nya diarahkan ke Wanychat)
    const sub = await call('POST', '/' + waba + '/subscribed_apps');
    if (!sub.ok) return fail('Gagal berlangganan webhook WhatsApp: ' + sub.error);
    const app = await call('GET', '/app', { qs: { fields: 'id,name' } });
    // Nomor yang belum terdaftar di Cloud API (mis. baru ditambahkan di WhatsApp Manager) tidak bisa mengirim / menerima: daftarkan sekalian
    let pin = String((already && already.pin) || '');
    let reg = { ok: true };
    if (info.body.status && !waRegistered(info.body)) {
      pin = givenPin || waPin(already || claim.existing);
      reg = await call('POST', '/' + pnid + '/register', { body: { messaging_product: 'whatsapp', pin } });
    }
    const row = waRow(already || {}, {
      phone_number_id: pnid, waba_id: waba, access_token: token, token_error: '', owner_id: gid,
      display_phone: info.body.display_phone_number || '', verified_name: info.body.verified_name || '', quality: info.body.quality_rating || '',
      connected_at: (already && already.connected_at) || new Date().toISOString(),
      app_id: app.ok && app.body.id ? String(app.body.id) : (ownSecret ? '' : String(settings.fb_app_id || '')), app_secret: ownSecret, pin,
    });
    return reply(claim.route, { ok: true, whatsapp: waPublic(row),
      warning: reg.ok ? '' : 'Nomor tersambung, tapi belum bisa mengirim pesan. ' + waRegError(reg) + ' Setelah itu klik "Daftarkan nomor" di dasbor WhatsApp.' }, { wa: row });
  }

  case 'wa.status': {
    if (!wa) return reply('direct', { ok: true, connected: false, ready: waReady() });
    const baseFields = 'display_phone_number,verified_name,quality_rating,code_verification_status,name_status,messaging_limit_tier,status';
    let info = await waApi('GET', '/' + wa.phone_number_id, { qs: { fields: baseFields + ',is_on_biz_app,platform_type,health_status' } });
    // Field tambahan tidak dikenal versi Graph ini: baca data dasarnya saja
    if (!info.ok && Number(info.code) === 100) info = await waApi('GET', '/' + wa.phone_number_id, { qs: { fields: baseFields } });
    const subs = info.ok ? await waApi('GET', '/' + wa.waba_id + '/subscribed_apps') : null;
    const appId = String(wa.app_id || (waOwnSecret(wa) ? '' : settings.fb_app_id) || '');
    const res = { ok: true, connected: true, ready: waReady(), own_app: !!waOwnSecret(wa), verify_token: waOwnSecret(wa) ? waVerifyToken() : '', whatsapp: waPublic(wa), profile: info.ok ? info.body : null,
      error: info.ok ? '' : (waTokenDead(info) ? 'Token WhatsApp tidak berlaku lagi. Hubungkan ulang nomor.' : info.error),
      subscribed: subs && subs.ok ? (subs.body.data || []).some(a => { const d = a.whatsapp_business_api_data || a; return !appId || String(d.id) === appId; }) : null,
      registered: info.ok && info.body.status ? waRegistered(info.body) : null, health: info.ok ? waHealth(info.body) : [],
      active: waActiveInGroup(wa, waRows, plan), rules_used: waRules.length,
      webhook_url: base ? base + '/webhook/wany-wa' : '' };
    const fields = info.ok ? { display_phone: info.body.display_phone_number || wa.display_phone, verified_name: info.body.verified_name || wa.verified_name,
      quality: info.body.quality_rating || wa.quality, token_error: '' }
      : waTokenDead(info) ? { token_error: 'Token WhatsApp tidak berlaku lagi: ' + String(info.error).slice(0, 200) } : null;
    if (fields && Object.keys(fields).some(k => String(fields[k] || '') !== String(wa[k] || ''))) {
      const row = waRow(wa, fields);
      res.whatsapp = waPublic(row);
      return reply('wa_update', res, { wa: row });
    }
    return reply('direct', res);
  }

  case 'wa.subscribe': {
    if (!wa) return needWa();
    const r = await waApi('POST', '/' + wa.waba_id + '/subscribed_apps');
    if (!r.ok) return waRespondErr(r);
    return reply('direct', { ok: true });
  }

  case 'wa.profile': {
    // Profil yang dilihat pelanggan + status nama tampilan, langsung dari Meta (tidak disimpan di tabel)
    if (!wa) return needWa();
    if (waOther()) return waOther();
    const [prof, name] = await Promise.all([waProfileRead(waApi, wa.phone_number_id), waNameRead(waApi, wa.phone_number_id)]);
    if (!prof.ok) return waRespondErr(prof);
    return reply('direct', { ok: true, profile: prof.profile, name: name.ok ? name.name : null });
  }

  case 'wa.profile.save': {
    if (!wa) return needWa();
    if (waOther()) return waOther();
    const c = waProfileClean(p);
    if (c.error) return fail(c.error);
    if (!p.photo) {
      if (!Object.keys(c.fields).length) return fail('Tidak ada yang diubah.');
      const r = await waProfileWrite(waApi, wa.phone_number_id, c.fields);
      return r.ok ? reply('direct', r) : waRespondErr(r);
    }
    // Foto: sesi unggah Resumable Upload dibuka di sini, isinya dikirim node "Unggah Foto WA" (helpers.httpRequest di Code node tidak
    // bisa diandalkan untuk isi biner bila n8n memakai task runner), lalu wa_profile_save.js menyimpan handle foto + field lainnya
    const ph = waPhoto(p.photo);
    if (ph.error) return fail(ph.error);
    let appId = String(wa.app_id || (waOwnSecret(wa) ? '' : settings.fb_app_id) || '');
    if (!appId) { const app = await waApi('GET', '/app', { qs: { fields: 'id' } }); appId = app.ok ? String(app.body.id || '') : ''; }
    if (!/^\d+$/.test(appId)) return fail('App Meta pemilik token nomor ini tidak ditemukan. Hubungkan ulang nomor di menu WhatsApp.');
    const up = await waApi('POST', '/' + appId + '/uploads', { qs: { file_name: 'profil.' + ph.ext, file_length: ph.size, file_type: ph.mime } });
    if (!up.ok) return waRespondErr(up);
    const id = String(up.body.id || '');
    if (!id.startsWith('upload:')) return fail('WhatsApp tidak membuka sesi unggah foto. Coba lagi.');
    const proof = waOwnSecret(wa) ? (id.includes('?') ? '&' : '?') + 'appsecret_proof=' + waProof(wa.access_token, waOwnSecret(wa)) : '';
    const out = reply('wa_photo', { ok: true }, { phone_number_id: String(wa.phone_number_id), fields: c.fields,
      upload: { url: WAG() + '/' + id + proof, auth: 'OAuth ' + wa.access_token } });
    out[0].binary = { photo: { data: ph.base64, mimeType: ph.mime, fileName: 'profil.' + ph.ext, fileExtension: ph.ext } };
    return out;
  }

  case 'wa.name.save': {
    // Ajukan nama tampilan baru: ditinjau Meta, nama lama tetap dipakai sampai disetujui (Meta: maks. 10 kali per 30 hari)
    if (!wa) return needWa();
    if (waOther()) return waOther();
    const name = String(p.name || '').replace(/\s+/g, ' ').trim();
    if (name.length < 3 || name.length > 100) return fail('Nama tampilan harus 3 sampai 100 karakter.');
    const r = await waApi('POST', '/' + wa.phone_number_id, { qs: { new_display_name: name } });
    if (!r.ok) return waRespondErr(r);
    const now = await waNameRead(waApi, wa.phone_number_id);
    return reply('direct', { ok: true, name: now.ok ? now.name : null });
  }

  case 'fb.posts': {
    // Post Page untuk pemilih post automasi; bentuknya disamakan dengan media Instagram (ig.media)
    if (!fb) return needFb();
    const r = await fbApi('GET', '/' + fb.page_id + '/posts', { qs: {
      fields: 'id,message,full_picture,permalink_url,created_time,status_type', limit: Math.min(Number(p.limit) || 30, 50) } });
    if (!r.ok) return fbRespondErr(r);
    return reply('direct', { ok: true, media: (r.body.data || []).map(x => ({
      id: String(x.id), caption: x.message || '', media_type: x.full_picture ? 'IMAGE' : 'TEXT', media_url: x.full_picture || '',
      thumbnail_url: x.full_picture || '', permalink: x.permalink_url || '', timestamp: x.created_time || '' })) });
  }

  case 'fb.messenger.save': {
    if (!fb) return needFb();
    const c = cleanMessenger(p.messenger);
    if (c.error) return fail(c.error);
    const cfg = c.cfg;
    // 1. Tombol Mulai selalu dipasang dulu (syarat menu tetap & link m.me untuk percakapan baru).
    //    Sapaan (greeting) tidak dipasang: fitur itu sudah dihentikan Meta dan tidak tampil di aplikasi Messenger.
    const first = { get_started: { payload: 'WANY:start' } };
    const r1 = await fbApi('POST', '/me/messenger_profile', { body: first });
    if (!r1.ok) return fbRespondErr(r1);
    // 2. Ice breaker & menu tetap; field yang dikosongkan dihapus dari profil
    const second = {};
    const del = [];
    if (cfg.ice.length) second.ice_breakers = [{ locale: 'default', call_to_actions: cfg.ice.map(x => ({ question: x.q, payload: 'WANY:ib:' + x.id })) }];
    else del.push('ice_breakers');
    if (cfg.menu.length) second.persistent_menu = [{ locale: 'default', composer_input_disabled: false, call_to_actions: cfg.menu.map(x => x.type === 'url'
      ? { type: 'web_url', title: x.title, url: x.url, webview_height_ratio: 'full' } : { type: 'postback', title: x.title, payload: 'WANY:mn:' + x.id }) }];
    else del.push('persistent_menu');
    if (Object.keys(second).length) {
      const r2 = await fbApi('POST', '/me/messenger_profile', { body: second });
      if (!r2.ok) return fbRespondErr(r2);
    }
    if (del.length) {
      const r3 = await fbApi('DELETE', '/me/messenger_profile', { body: { fields: del } });
      if (!r3.ok) return fbRespondErr(r3);
    }
    const row = fbRow(fb, { messenger: JSON.stringify(cfg) });
    return reply('fb_update', { ok: true, page: fbPublic(row) }, { fb: row });
  }

  case 'fb.subscribe': {
    if (!fb) return needFb();
    const r = await fbApi('POST', '/' + fb.page_id + '/subscribed_apps', { qs: { subscribed_fields: FB_SUB_FIELDS } });
    if (!r.ok) return fbRespondErr(r);
    return reply('direct', { ok: true });
  }

  case 'tiktok.status': {
    if (!tt) return reply('direct', { ok: true, connected: false, ready: ttReady() });
    const token = await ttToken();
    const r = await ttProfile(tt.open_id, token);
    return ttRespond({ ok: true, connected: true, ready: true, account: ttPublic(ttUpdate || tt), profile: r.ok ? r.data : null, profile_error: r.ok ? '' : r.error,
      active: ttActiveInGroup(tt, members, ttRows, plan), rules_used: ttRules.length });
  }

  case 'tiktok.videos': {
    if (!tt) return fail('Hubungkan akun TikTok dulu.', 409);
    const r = await ttVideos(tt.open_id, await ttToken(), p.cursor ? String(p.cursor) : '');
    if (!r.ok) return ttFail(r);
    return ttRespond({ ok: true, videos: r.data.videos || [], cursor: r.data.cursor || '', has_more: !!r.data.has_more });
  }

  case 'tiktok.comments': {
    if (!tt) return fail('Hubungkan akun TikTok dulu.', 409);
    const vid = String(p.video_id || '');
    if (!/^\d{5,30}$/.test(vid)) return fail('video_id tidak valid');
    const r = await ttComments(tt.open_id, await ttToken(), vid, p.cursor ? String(p.cursor) : '');
    if (!r.ok) return ttFail(r);
    return ttRespond({ ok: true, comments: r.data.comments || [], cursor: r.data.cursor || '', has_more: !!r.data.has_more });
  }

  case 'tiktok.reply': {
    if (!tt) return fail('Hubungkan akun TikTok dulu.', 409);
    const text = String(p.text || '').trim().slice(0, 150);
    if (!text) return fail('Tulis balasan dulu');
    if (!/^\d{5,30}$/.test(String(p.video_id || '')) || !/^\d{5,30}$/.test(String(p.comment_id || ''))) return fail('Komentar tidak valid');
    const r = await ttReplyComment(tt.open_id, await ttToken(), String(p.video_id), String(p.comment_id), text);
    if (!r.ok) return ttFail(r);
    return ttRespond({ ok: true, reply: r.data });
  }

  case 'tiktok.hide': {
    if (!tt) return fail('Hubungkan akun TikTok dulu.', 409);
    if (!/^\d{5,30}$/.test(String(p.video_id || '')) || !/^\d{5,30}$/.test(String(p.comment_id || ''))) return fail('Komentar tidak valid');
    const r = await ttHide(tt.open_id, await ttToken(), String(p.video_id), String(p.comment_id), p.hide !== false);
    if (!r.ok) return ttFail(r);
    return ttRespond({ ok: true });
  }

  case 'analytics.get': {
    if (isWa ? !wa : isFb ? !fb : !acc) return isWa ? needWa() : isFb ? needFb() : needIg();
    if (!plan.analytics) return fail('Dasbor analitik tersedia di paket Pro dan Bisnis. Upgrade di menu Langganan.', 403);
    const days = [7, 30, 90].includes(Number(p.days)) ? Number(p.days) : 30;
    return reply('analytics', null, isWa ? { days, account_id: String(wa.phone_number_id) } : isFb ? { days, account_id: String(fb.page_id) } : { days });
  }

  case 'events.list':
    if (isWa) return wa ? reply('events_list', null, { limit: Math.min(Number(p.limit) || 200, 500), account_id: String(wa.phone_number_id) })
      : reply('direct', { ok: true, events: [] });
    if (isFb) return fb ? reply('events_list', null, { limit: Math.min(Number(p.limit) || 200, 500), account_id: String(fb.page_id) })
      : reply('direct', { ok: true, events: [] });
    if (isTt) return tt ? reply('events_list', null, { limit: Math.min(Number(p.limit) || 200, 500), account_id: String(tt.open_id) })
      : reply('direct', { ok: true, events: [] });
    if (!acc) return reply('direct', { ok: true, events: [] });
    return reply('events_list', null, { limit: Math.min(Number(p.limit) || 200, 500) });

  case 'followups.list':
    if (isWa) return reply('direct', { ok: true, followups: [] });
    if (isFb) return fb ? reply('followups_list', null, { account_id: String(fb.page_id) }) : reply('direct', { ok: true, followups: [] });
    if (!acc) return reply('direct', { ok: true, followups: [] });
    return reply('followups_list', null);

  // ---------- Katalog produk (dipakai AI semua kanal untuk menjawab stok & harga) ----------
  case 'products.list': {
    const held = reservedBy(orderRows, gid);
    return reply('direct', { ok: true, products: prodRows.sort((a, b) => Number(a.id) - Number(b.id))
      .map(r => Object.assign(productView(r, mediaBase), { reserved: held[String(r.id)] || 0, code: productCode(r) })),
      limit: Number(plan.products) || 0, plan: plan.name });
  }

  case 'products.save': {
    const c = cleanProduct(p.product, mediaRows);
    if (c.error) return fail(c.error);
    const rowId = Number((p.product || {}).id) > 0 ? Number(p.product.id) : -1;
    const old = rowId > 0 ? prodRows.find(x => Number(x.id) === rowId) : null;
    if (rowId > 0 && !old) return fail('Produk tidak ditemukan', 404);
    if (rowId < 0) {
      const lim = Number(plan.products) || 0;
      if (lim > 0 && prodRows.length >= lim) return fail('Paket ' + plan.name + ' maksimal ' + lim + ' produk. Hapus produk lama atau upgrade di menu Langganan.');
      if (prodRows.length >= CAT_MAX_ACTIVE) return fail('Jumlah produk sudah mencapai batas.');
    }
    // SKU unik per grup (kosong boleh)
    if (c.row.sku && prodRows.some(x => Number(x.id) !== rowId && String(x.sku || '').toLowerCase() === c.row.sku.toLowerCase())) return fail('SKU "' + c.row.sku + '" sudah dipakai produk lain.');
    return [{ json: { route: 'product_save', row_id: rowId, owner_id: gid, product: Object.assign({ owner_id: gid }, c.row) } }];
  }

  // Ubah stok cepat: delta (+/-) atau nilai pasti. Tidak boleh di bawah 0.
  case 'products.stock': {
    const old = prodRows.find(x => Number(x.id) === Number(p.id));
    if (!old) return fail('Produk tidak ditemukan', 404);
    let next;
    if (p.set !== undefined && p.set !== null && p.set !== '') next = Number(p.set);
    else next = (Number(old.stock) || 0) + Number(p.delta);
    if (!Number.isInteger(next) || next < 0 || next > 1e7) return fail('Stok harus bilangan bulat 0 atau lebih.');
    const row = Object.assign({}, old, { stock: next });
    return [{ json: { route: 'product_save', row_id: Number(old.id), owner_id: gid, product: {
      owner_id: gid, sku: row.sku || '', name: row.name, aliases: row.aliases || '', description: row.description || '', price: Number(row.price) || 0, stock: next,
      unit: row.unit || '', image: row.image || '', image_key: row.image_key || '', active: row.active !== false && row.active !== 'false', low_stock: Number(row.low_stock) || 0 } } }];
  }

  case 'products.delete':
    if (!prodRows.some(x => Number(x.id) === Number(p.id))) return fail('Produk tidak ditemukan', 404);
    return reply('product_delete', null, { row_id: Number(p.id), owner_id: gid });

  // ---------- Metode pembayaran penjual: bank / e-wallet / QRIS ----------
  case 'pay.list':
    return reply('direct', { ok: true, methods: payRows.sort((a, b) => Number(a.id) - Number(b.id)).map(r => payView(r, mediaBase)) });

  case 'pay.save': {
    const c = cleanPay(p.method, mediaRows);
    if (c.error) return fail(c.error);
    const rowId = Number((p.method || {}).id) > 0 ? Number(p.method.id) : -1;
    if (rowId > 0 && !payRows.some(x => Number(x.id) === rowId)) return fail('Metode pembayaran tidak ditemukan', 404);
    if (rowId < 0 && payRows.length >= 12) return fail('Maksimal 12 metode pembayaran.');
    return [{ json: { route: 'pay_save', row_id: rowId, owner_id: gid, method: Object.assign({ owner_id: gid }, c.row) } }];
  }

  case 'pay.delete':
    if (!payRows.some(x => Number(x.id) === Number(p.id))) return fail('Metode pembayaran tidak ditemukan', 404);
    return reply('pay_delete', null, { row_id: Number(p.id), owner_id: gid });

  // ---------- Pesanan dari chat: konfirmasi lunas / tolak bukti / batalkan ----------
  case 'orders.list': {
    const now = Date.now();
    // Bukti duplikat: hash sama dengan bukti pesanan lain, atau dengan bukti pesanan ini yang pernah ditolak
    const hashes = {};
    for (const o of orderRows) for (const h of new Set([o.proof_hash].concat(proofPrev(o)).filter(Boolean))) hashes[h] = (hashes[h] || 0) + 1;
    const accName = (o) => {
      if (o.channel === 'whatsapp') { const w = waRows.find(x => String(x.phone_number_id) === String(o.account_id)); return w ? w.display_phone || w.verified_name || '' : ''; }
      if (o.channel === 'facebook') { const f = fbRows.find(x => String(x.page_id) === String(o.account_id)); return f ? f.name || '' : ''; }
      const a = igRows.find(x => String(x.ig_user_id) === String(o.account_id)); return a ? '@' + (a.username || '') : '';
    };
    return reply('direct', { ok: true, storage: s3CanWrite(), orders: orderRows.slice().sort((a, b) => orderTime(b.created_at) - orderTime(a.created_at)).map(o => ({
      order_id: o.order_id, channel: o.channel, account_id: o.account_id, account_name: accName(o), contact_id: o.contact_id, contact_name: o.contact_name || '',
      items: orderItems(o), subtotal: Number(o.subtotal) || 0, unique_code: Number(o.unique_code) || 0, total: Number(o.total) || 0,
      status: orderStatus(o, now), note: o.note || '', created_at: o.created_at || o.createdAt || '', expires_at: o.expires_at || '', paid_at: o.paid_at || '',
      proof_at: o.proof_at || '', proof_url: o.proof_key && s3CanWrite() ? s3PresignGet(o.proof_key, 3600) : '',
      proof_duplicate: !!(o.proof_hash && (hashes[o.proof_hash] > 1 || proofPrev(o).includes(o.proof_hash))),
    })) });
  }

  case 'orders.confirm':
  case 'orders.reject':
  case 'orders.cancel': {
    const o = orderRows.find(x => String(x.order_id) === String(p.order_id || ''));
    if (!o) return fail('Pesanan tidak ditemukan', 404);
    const note = cleanText(p.note, 300);
    const now = new Date().toISOString();
    let row;
    let stock = [];
    let warning = '';
    let msg = '';
    if (action === 'orders.confirm') {
      if (!ORDER_OPEN.includes(o.status)) return fail('Pesanan ini sudah ' + (ORDER_LABEL[orderStatus(o)] || o.status) + '.', 409);
      // Stok katalog dikurangi sekarang (selama menunggu, stok hanya "ditahan"). Tidak pernah di bawah 0.
      const short = [];
      for (const it of orderItems(o)) {
        const pr = prodRows.find(x => Number(x.id) === Number(it.product_id));
        if (!pr) { short.push(it.name + ' (produk sudah dihapus)'); continue; }
        const have = (stock.find(x => x.id === Number(pr.id)) || { stock: Number(pr.stock) || 0 }).stock;
        if (have < it.qty) short.push(it.name + ' (stok ' + have + ', dipesan ' + it.qty + ')');
        stock = stock.filter(x => x.id !== Number(pr.id)).concat({ id: Number(pr.id), owner_id: gid, stock: Math.max(0, have - it.qty) });
      }
      if (short.length) warning = 'Stok tidak cukup, dijadikan 0: ' + short.join(', ') + '. Cek katalog.';
      row = orderRow(Object.assign({}, o, { status: 'lunas', paid_at: now, note: note || o.note || '' }));
      msg = 'Pembayaran pesanan #' + o.order_id + ' sudah dikonfirmasi ✅ Terima kasih kak, pesanan segera kami proses.';
    } else if (action === 'orders.reject') {
      if (o.status !== 'menunggu_verifikasi') return fail('Hanya bukti yang sedang menunggu dicek yang bisa ditolak.', 409);
      // Kembali menunggu pembayaran dengan batas waktu baru supaya pelanggan bisa mengirim bukti yang benar
      // Bukti lama dilepas dari pesanan (hash-nya disimpan di proof_prev untuk deteksi duplikat)
      row = orderRow(Object.assign({}, o, { status: 'menunggu_bayar', note, proof_key: '', proof_hash: '', proof_at: null,
        proof_prev: proofPrev(o).concat(o.proof_hash ? [o.proof_hash] : []).slice(-10).join(','),
        expires_at: new Date(Date.now() + orderHours(settings) * 3600000).toISOString() }));
      msg = 'Maaf kak, bukti pembayaran pesanan #' + o.order_id + ' belum bisa kami terima' + (note ? ': ' + note : '.') +
        ' Total yang perlu dibayar ' + catRp(o.total) + '. Silakan kirim ulang bukti transfer yang benar di chat ini ya.';
    } else {
      if (!ORDER_OPEN.includes(o.status)) return fail('Pesanan ini sudah ' + (ORDER_LABEL[orderStatus(o)] || o.status) + '.', 409);
      row = orderRow(Object.assign({}, o, { status: 'batal', note }));
      msg = 'Pesanan #' + o.order_id + ' dibatalkan' + (note ? ': ' + note : '.') + ' Hubungi kami di chat ini kalau ada pertanyaan ya.';
    }
    const n = p.notify === false ? { ok: false, skipped: true } : await notifyCustomer(o, msg);
    return reply('order_save', { ok: true, status: row.status, warning, notified: !!n.ok,
      notify_error: n.ok || n.skipped ? '' : 'Pelanggan tidak bisa dikabari otomatis (' + n.error + '). Kabari manual lewat aplikasi chat.' }, { order: row, stock, chat: chat.items().map(i => i.json) });
  }

  case 'logs.clear':
    if (isWa) return wa ? reply('logs_clear', null, { account_id: String(wa.phone_number_id) }) : reply('direct', { ok: true });
    if (isFb) return fb ? reply('logs_clear', null, { account_id: String(fb.page_id) }) : reply('direct', { ok: true });
    if (isTt) return tt ? reply('logs_clear', null, { account_id: String(tt.open_id) }) : reply('direct', { ok: true });
    if (!acc) return reply('direct', { ok: true });
    return reply('logs_clear', null);

  default:
    return fail('Aksi tidak dikenal: ' + action);
}
