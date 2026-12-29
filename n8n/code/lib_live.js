// ---- lib_live.js (disisipkan build.py lewat //#include) ----
// Menu Post: postingan yang sudah terbit (juga yang dibuat di luar Wanychat) + komentarnya, satu bentuk data untuk ketiga platform.
// Akun dipilih langsung per permintaan (type + id), jadi akun yang sedang dibuka di dasbor tidak perlu dipindah.
// Yang diizinkan API resmi (dok. Des 2026):
//   Facebook : ubah teks (hanya post yang dibuat lewat app ini), hapus post; komentar: balas, sembunyikan, hapus.
//   Instagram: caption tidak bisa diubah; hapus post hanya untuk login lewat Facebook (Wanychat memakai Instagram Login);
//              komentar bisa dinyalakan/dimatikan per post; komentar: balas, sembunyikan, hapus.
//   TikTok   : tidak ada endpoint ubah/hapus video; komentar: balas, sembunyikan, hapus balasan milik sendiri.
// Butuh dari post_route.js: helpers, settings, members, ttRows, fbRows, targets, igCall, ttFreshToken, fbCall.
const LIVE_PAGE = 24;
const LIVE_ID = { instagram: /^\d{5,30}$/, facebook: /^\d{3,30}_\d{3,30}$/, tiktok: /^\d{5,30}$/ };
const LIVE_COMMENT_ID = { instagram: /^\d{5,30}$/, facebook: /^\d{3,30}(_\d{3,30})?$/, tiktok: /^\d{5,30}$/ };
const REPLY_MAX = { instagram: 1000, facebook: 2000, tiktok: 150 };
const liveNum = (n) => Math.max(0, Number(n) || 0);
const liveErr = (error, extra) => Object.assign({ ok: false, error }, extra || {});
const isoOf = (t) => { const n = Number(t); const d = new Date(isFinite(n) && String(t).trim() !== '' ? n * 1000 : String(t || '')); return isNaN(d.getTime()) ? '' : d.toISOString(); };
const cursorOf = (c) => String(c || '').slice(0, 600);

function liveAccount(type, id) {
  if (type === 'instagram') return members.find(a => String(a.ig_user_id) === id) || null;
  if (type === 'tiktok') return ttRows.find(a => String(a.open_id) === id) || null;
  if (type === 'facebook') return fbRows.find(a => String(a.page_id) === id) || null;
  return null;
}
// Target posting Wanychat yang menghasilkan post ini (kalau dibuat lewat Wanychat)
const targetOf = (type, accId, postId) => targets.find(t => t.platform === type && String(t.account_id) === accId && String(t.media_id || '') === postId) || null;

// Galat platform -> pesan user. about: 'comment' | 'post'
function igLiveErr(e, about) {
  const code = Number(e && e.code), msg = String((e && (e.error_user_msg || e.message)) || '');
  if (code === 190) return liveErr('Koneksi Instagram terputus. Hubungkan ulang akun ini di menu Akun.');
  if (code === 10 || code === 200 || /permission|not authorized/i.test(msg)) return liveErr('Akun Instagram ini belum memberi izin ' + (about === 'comment' ? 'mengelola komentar' : 'mengelola postingan') + ' ke Wanychat. Hubungkan ulang akun, lalu setujui semua izin.');
  if ([4, 17, 32, 613].includes(code)) return liveErr('Instagram sedang membatasi permintaan. Coba lagi beberapa menit lagi.');
  if (code === 100 && /does not exist|cannot be loaded/i.test(msg)) return liveErr((about === 'comment' ? 'Komentar' : 'Postingan') + ' ini sudah tidak ada di Instagram. Muat ulang daftarnya.', { gone: true });
  return liveErr('Instagram: ' + (msg || 'tidak menjawab').slice(0, 300));
}
function fbLiveErr(r, about) {
  const e = (r.body && r.body.error) || {}, code = Number(e.code), msg = String(e.error_user_msg || e.message || r.error || '');
  if (!r.body) return liveErr('Facebook tidak menjawab. Cek Page kamu dulu sebelum mencoba lagi.');
  if (code === 190) return liveErr('Koneksi Page Facebook terputus. Hubungkan ulang Page ini di menu Akun.');
  if (code === 100 && Number(e.error_subcode) === 33) return liveErr((about === 'comment' ? 'Komentar' : 'Postingan') + ' ini sudah tidak ada di Facebook, atau tidak bisa diakses. Muat ulang daftarnya.', { gone: true });
  if (code === 10 || code === 200 || code === 283) return about === 'post'
    ? (/pages_manage_posts|permission/i.test(msg) ? liveErr(FB_NO_PERMISSION, { need_auth: true }) : liveErr('Facebook menolak: ' + msg.slice(0, 250)))
    : liveErr('Page ini belum memberi izin mengelola komentar ke Wanychat. Hubungkan ulang Page, lalu setujui semua izin.');
  if ([4, 17, 32, 613, 80001].includes(code)) return liveErr('Facebook sedang membatasi permintaan. Coba lagi beberapa menit lagi.');
  return liveErr('Facebook: ' + msg.slice(0, 300));
}
const ttLiveErr = (r) => liveErr(Number(r.code) === 40105 || /access token|unauthori[sz]ed/i.test(String(r.error)) ? 'Koneksi TikTok terputus. Hubungkan ulang akun ini di menu Akun.' : 'TikTok: ' + String(r.error || 'tidak menjawab').slice(0, 300));

// ---- postingan
function livePost(type, accId, x) {
  const t = targetOf(type, accId, x.id);
  return Object.assign({ platform: type, account_id: accId, caption: '', kind: 'image', thumb: '', permalink: '', created_at: '', likes: null, comments: null, views: null, comments_enabled: null,
    via: t ? t.post_id : '', can_edit: type === 'facebook' && !!t, can_delete: type === 'facebook' }, x);
}
async function liveList(type, a, cursor) {
  const id = String(type === 'instagram' ? a.ig_user_id : type === 'facebook' ? a.page_id : a.open_id);
  if (type === 'instagram') {
    const base = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,comments_count,like_count';
    const q = Object.assign({ limit: LIVE_PAGE }, cursor ? { after: cursor } : {});
    let r = await igCall('GET', '/me/media', a.access_token, Object.assign({ fields: base + ',is_comment_enabled' }, q));
    if (!r.ok && Number(r.err.code) === 100) r = await igCall('GET', '/me/media', a.access_token, Object.assign({ fields: base }, q));
    if (!r.ok) return igLiveErr(r.err, 'post');
    const pg = r.body.paging || {};
    return { ok: true, cursor: pg.next && pg.cursors ? pg.cursors.after || '' : '', posts: (r.body.data || []).map(m => livePost(type, id, {
      id: String(m.id), caption: m.caption || '', kind: m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : m.media_type === 'VIDEO' ? 'video' : 'image',
      thumb: m.thumbnail_url || (m.media_type === 'VIDEO' ? '' : m.media_url) || '', permalink: m.permalink || '', created_at: isoOf(m.timestamp),
      likes: m.like_count === undefined ? null : liveNum(m.like_count), comments: m.comments_count === undefined ? null : liveNum(m.comments_count),
      comments_enabled: typeof m.is_comment_enabled === 'boolean' ? m.is_comment_enabled : null })) };
  }
  if (type === 'facebook') {
    const base = 'id,message,full_picture,permalink_url,created_time,status_type';
    const qs = Object.assign({ limit: LIVE_PAGE }, cursor ? { after: cursor } : {});
    let r = await fbCall(helpers, 'GET', '/' + id + '/posts', a.access_token, { qs: Object.assign({ fields: base + ',comments.limit(0).summary(true),reactions.limit(0).summary(total_count)' }, qs) });
    // Jumlah komentar/reaksi butuh izin tambahan: tanpa itu daftar tetap tampil
    if (!r.ok && !fbTokenDead(r)) r = await fbCall(helpers, 'GET', '/' + id + '/posts', a.access_token, { qs: Object.assign({ fields: base }, qs) });
    if (!r.ok) return fbLiveErr(r, 'post');
    const pg = r.body.paging || {}, total = (e) => e && e.summary && e.summary.total_count !== undefined ? liveNum(e.summary.total_count) : null;
    return { ok: true, cursor: pg.next && pg.cursors ? pg.cursors.after || '' : '', posts: (r.body.data || []).map(m => livePost(type, id, {
      id: String(m.id), caption: m.message || '', kind: m.status_type === 'added_video' ? 'video' : m.full_picture ? 'image' : 'text', thumb: m.full_picture || '',
      permalink: m.permalink_url || '', created_at: isoOf(m.created_time), likes: total(m.reactions), comments: total(m.comments) })) };
  }
  const r = await ttCall('GET', '/business/video/list/', { token: await ttFreshToken(a), qs: Object.assign({ business_id: id, max_count: 20,
    fields: JSON.stringify(['item_id', 'create_time', 'thumbnail_url', 'share_url', 'caption', 'video_views', 'likes', 'comments']) }, cursor ? { cursor } : {}) });
  if (!r.ok) return ttLiveErr(r);
  return { ok: true, cursor: r.data.has_more ? String(r.data.cursor || '') : '', posts: (r.data.videos || []).map(v => livePost(type, id, {
    id: String(v.item_id), caption: v.caption || '', kind: 'video', thumb: v.thumbnail_url || '', permalink: v.share_url || '', created_at: isoOf(v.create_time),
    likes: liveNum(v.likes), comments: liveNum(v.comments), views: liveNum(v.video_views) })) };
}
// Post di Page harus milik Page itu sendiri (ID post = <page>_<post>)
const liveOwn = (type, a, postId) => LIVE_ID[type].test(postId) && (type !== 'facebook' || postId.startsWith(String(a.page_id) + '_'));

async function liveEdit(type, a, postId, message) {
  if (type === 'instagram') return liveErr('Instagram tidak mengizinkan aplikasi lain mengubah caption. Ubah di aplikasi Instagram.');
  if (type === 'tiktok') return liveErr('TikTok tidak mengizinkan aplikasi lain mengubah postingan. Ubah di aplikasi TikTok.');
  const t = targetOf(type, String(a.page_id), postId);
  if (!t) return liveErr('Facebook hanya mengizinkan Wanychat mengubah post yang dibuat lewat Wanychat. Ubah post ini di Facebook.');
  const text = String(message || '').replace(/\r\n/g, '\n').trim();
  if (!text) return liveErr('Tulis caption dulu.');
  if (text.length > POST_RULES.fb_caption_max) return liveErr('Caption Facebook maksimal ' + POST_RULES.fb_caption_max + ' karakter.');
  const isVideo = ['video', 'reels'].includes(t.kind) && t.container_id;
  const viaPost = () => fbCall(helpers, 'POST', '/' + postId, a.access_token, { body: { message: text } });
  // Teks video/Reels = deskripsi video; kalau ditolak, dicoba lewat post-nya
  let r = isVideo ? await fbCall(helpers, 'POST', '/' + t.container_id, a.access_token, { body: { description: text } }) : await viaPost();
  if (!r.ok && isVideo && r.body && !fbTokenDead(r)) r = await viaPost();
  if (!r.ok) return fbLiveErr(r, 'post');
  return { ok: true, caption: text, target: targetUpdate(t, { note: 'Caption di akun ini sudah diubah.' }) };
}
async function liveCommentsSwitch(type, a, postId, on) {
  if (type !== 'instagram') return liveErr('Menyalakan atau mematikan komentar hanya tersedia untuk Instagram.');
  const r = await igCall('POST', '/' + postId, a.access_token, { comment_enabled: on ? 'true' : 'false' });
  return r.ok ? { ok: true, comments_enabled: on } : igLiveErr(r.err, 'comment');
}
async function liveDelete(type, a, postId) {
  if (type === 'instagram') return liveErr('Instagram belum mengizinkan Wanychat menghapus postingan. Hapus di aplikasi Instagram.');
  if (type === 'tiktok') return liveErr('TikTok tidak mengizinkan aplikasi lain menghapus postingan. Hapus di aplikasi TikTok.');
  const t = targetOf(type, String(a.page_id), postId);
  let r = await fbCall(helpers, 'DELETE', '/' + postId, a.access_token);
  if (!r.ok && r.body && !fbTokenDead(r) && t && t.container_id && ['video', 'reels'].includes(t.kind)) {
    const v = await fbCall(helpers, 'DELETE', '/' + t.container_id, a.access_token);
    if (v.ok) r = v;
  }
  const res = r.ok ? { ok: true } : fbLiveErr(r, 'post');
  // Sudah tidak ada di Facebook = tujuan tercapai, riwayat ikut ditandai
  if (t && (res.ok || res.gone)) res.target = targetUpdate(t, { status: 'deleted', permalink: '', note: 'Dihapus dari Facebook.' });
  return res;
}

// ---- komentar (bentuk seragam; replies = beberapa balasan pertama, sisanya lewat comments.replies)
const liveComment = (x) => Object.assign({ id: '', text: '', name: '', username: '', avatar: '', image: '', created_at: '', likes: 0, hidden: false, own: false, can_hide: true, can_delete: true, reply_count: 0, replies: [] }, x);
const IG_C = 'id,text,timestamp,username,from,like_count,hidden';
const FB_C = 'id,message,from{id,name},created_time,like_count,comment_count,is_hidden,can_hide,can_remove,attachment{type,media}';
const igComment = (a) => (c) => {
  const username = c.username || (c.from && c.from.username) || '';
  const own = (!!username && username === a.username) || (!!c.from && String(c.from.id) === String(a.ig_user_id));
  const replies = ((c.replies && c.replies.data) || []).map(igComment(a)).sort((x, y) => (x.created_at < y.created_at ? -1 : 1));
  return liveComment({ id: String(c.id), text: c.text || '', username, name: username, created_at: isoOf(c.timestamp), likes: liveNum(c.like_count), hidden: c.hidden === true, own, can_hide: !own,
    replies, reply_count: replies.length, more_replies: !!(c.replies && c.replies.paging && c.replies.paging.next) });
};
const fbComment = (a) => (c) => {
  const own = !!c.from && String(c.from.id) === String(a.page_id);
  const media = c.attachment && c.attachment.media && c.attachment.media.image;
  const count = liveNum(c.comment_count);
  return liveComment({ id: String(c.id), text: c.message || '', name: (c.from && c.from.name) || '', created_at: isoOf(c.created_time), likes: liveNum(c.like_count), hidden: c.is_hidden === true, own,
    image: (media && media.src) || '', can_hide: !own && c.can_hide !== false, can_delete: c.can_remove !== false, reply_count: count, more_replies: count > 0 });
};
const ttComment = (c) => {
  const replies = (c.reply_list || []).map(ttComment), count = Math.max(liveNum(c.replies), replies.length), own = c.owner === true;
  return liveComment({ id: String(c.comment_id), text: c.text || '', name: c.display_name || c.username || '', username: c.username || '', avatar: c.profile_image || '', image: c.image_url || '', created_at: isoOf(c.create_time),
    likes: liveNum(c.likes), hidden: String(c.status || '').toUpperCase() === 'HIDDEN', own, can_hide: !own, can_delete: own, reply_count: count, replies, more_replies: count > replies.length });
};
// Instagram mengirim balasan dua kali: sekali di dalam `replies` (tanpa nama pengirim) dan sekali lagi di daftar utama (lengkap).
// Yang di daftar utama dibuang, datanya dipakai untuk melengkapi yang di dalam `replies`.
const igThread = (rows) => {
  const byId = new Map(rows.map((c) => [String(c.id), c]));
  const nested = new Set(rows.flatMap((c) => ((c.replies && c.replies.data) || []).map((x) => String(x.id))));
  return rows.filter((c) => !c.parent_id && !nested.has(String(c.id)))
    .map((c) => (c.replies && c.replies.data ? Object.assign({}, c, { replies: Object.assign({}, c.replies, { data: c.replies.data.map((x) => Object.assign({}, x, byId.get(String(x.id)))) }) }) : c));
};
async function commentList(type, a, postId, cursor) {
  if (type === 'instagram') {
    const get = (extra) => igCall('GET', '/' + postId + '/comments', a.access_token, Object.assign({ fields: IG_C + extra + ',replies.limit(10){' + IG_C + '}', limit: 30 }, cursor ? { after: cursor } : {}));
    let r = await get(',parent_id');
    if (!r.ok && r.err && r.err.code === 100) r = await get('');
    if (!r.ok) return igLiveErr(r.err, 'comment');
    const pg = r.body.paging || {}, rows = r.body.data || [];
    return { ok: true, comments: igThread(rows).map(igComment(a)), cursor: pg.next && pg.cursors ? pg.cursors.after || '' : '' };
  }
  if (type === 'facebook') {
    const r = await fbCall(helpers, 'GET', '/' + postId + '/comments', a.access_token, { qs: Object.assign({ fields: FB_C, filter: 'toplevel', order: 'reverse_chronological', limit: 30 }, cursor ? { after: cursor } : {}) });
    if (!r.ok) return fbLiveErr(r, 'comment');
    const pg = r.body.paging || {};
    return { ok: true, comments: (r.body.data || []).map(fbComment(a)), cursor: pg.next && pg.cursors ? pg.cursors.after || '' : '' };
  }
  const r = await ttCall('GET', '/business/comment/list/', { token: await ttFreshToken(a), qs: Object.assign({ business_id: a.open_id, video_id: postId, max_count: 30, include_replies: true,
    sort_field: 'create_time', sort_order: 'desc', status: 'ALL' }, cursor ? { cursor } : {}) });
  if (!r.ok) return ttLiveErr(r);
  return { ok: true, comments: (r.data.comments || []).filter(c => !c.parent_comment_id || String(c.parent_comment_id) === '0').map(ttComment), cursor: r.data.has_more ? String(r.data.cursor || '') : '' };
}
async function commentReplies(type, a, postId, commentId, cursor) {
  if (type === 'instagram') {
    const r = await igCall('GET', '/' + commentId + '/replies', a.access_token, Object.assign({ fields: IG_C, limit: 50 }, cursor ? { after: cursor } : {}));
    if (!r.ok) return igLiveErr(r.err, 'comment');
    const pg = r.body.paging || {};
    return { ok: true, replies: (r.body.data || []).map(igComment(a)).sort((x, y) => (x.created_at < y.created_at ? -1 : 1)), cursor: pg.next && pg.cursors ? pg.cursors.after || '' : '' };
  }
  if (type === 'facebook') {
    const r = await fbCall(helpers, 'GET', '/' + commentId + '/comments', a.access_token, { qs: Object.assign({ fields: FB_C, order: 'chronological', limit: 50 }, cursor ? { after: cursor } : {}) });
    if (!r.ok) return fbLiveErr(r, 'comment');
    const pg = r.body.paging || {};
    return { ok: true, replies: (r.body.data || []).map(fbComment(a)), cursor: pg.next && pg.cursors ? pg.cursors.after || '' : '' };
  }
  const r = await ttCall('GET', '/business/comment/reply/list/', { token: await ttFreshToken(a), qs: Object.assign({ business_id: a.open_id, video_id: postId, comment_id: commentId, max_count: 30,
    sort_field: 'create_time', sort_order: 'asc', status: 'ALL' }, cursor ? { cursor } : {}) });
  if (!r.ok) return ttLiveErr(r);
  return { ok: true, replies: (r.data.comments || []).map(ttComment), cursor: r.data.has_more ? String(r.data.cursor || '') : '' };
}
async function commentReply(type, a, postId, commentId, message) {
  const text = String(message || '').trim();
  if (!text) return liveErr('Tulis balasan dulu.');
  if (text.length > REPLY_MAX[type]) return liveErr('Balasan ' + PLATFORM_LABEL[type] + ' maksimal ' + REPLY_MAX[type] + ' karakter.');
  if (type === 'instagram') {
    const r = await igCall('POST', '/' + commentId + '/replies', a.access_token, { message: text });
    return r.ok ? { ok: true, id: String(r.body.id || '') } : igLiveErr(r.err, 'comment');
  }
  if (type === 'facebook') {
    const r = await fbCall(helpers, 'POST', '/' + commentId + '/comments', a.access_token, { body: { message: text } });
    return r.ok ? { ok: true, id: String(r.body.id || '') } : fbLiveErr(r, 'comment');
  }
  const r = await ttReplyComment(a.open_id, await ttFreshToken(a), postId, commentId, text);
  return r.ok ? { ok: true, id: String(r.data.comment_id || '') } : ttLiveErr(r);
}
async function commentHide(type, a, postId, commentId, hide) {
  if (type === 'instagram') { const r = await igCall('POST', '/' + commentId, a.access_token, { hide: hide ? 'true' : 'false' }); return r.ok ? { ok: true } : igLiveErr(r.err, 'comment'); }
  if (type === 'facebook') { const r = await fbCall(helpers, 'POST', '/' + commentId, a.access_token, { body: { is_hidden: hide } }); return r.ok ? { ok: true } : fbLiveErr(r, 'comment'); }
  const r = await ttHide(a.open_id, await ttFreshToken(a), postId, commentId, hide);
  return r.ok ? { ok: true } : ttLiveErr(r);
}
async function commentDelete(type, a, commentId) {
  if (type === 'instagram') { const r = await igCall('DELETE', '/' + commentId, a.access_token); return r.ok ? { ok: true } : igLiveErr(r.err, 'comment'); }
  if (type === 'facebook') { const r = await fbCall(helpers, 'DELETE', '/' + commentId, a.access_token); return r.ok ? { ok: true } : fbLiveErr(r, 'comment'); }
  // TikTok menolak menghapus komentar orang lain; pesan TikTok diteruskan apa adanya
  const r = await ttCall('POST', '/business/comment/delete/', { token: await ttFreshToken(a), body: { business_id: a.open_id, comment_id: commentId } });
  return r.ok ? { ok: true } : ttLiveErr(r);
}

// Satu pintu untuk aksi live.* dan comments.*; hasil { ok, ... , target? } (target = baris wany_post_targets yang ikut berubah)
async function liveAction(action, p) {
  const type = ['instagram', 'facebook', 'tiktok'].includes(p.type) ? p.type : '';
  const a = type ? liveAccount(type, String(p.id || '')) : null;
  if (!a) return liveErr('Akun tidak ditemukan. Muat ulang halaman.', { status: 404 });
  if (action === 'live.list') return liveList(type, a, cursorOf(p.cursor));
  const postId = String(p.post_id || '');
  if (!liveOwn(type, a, postId)) return liveErr('Postingan tidak valid.');
  if (action === 'live.edit') return liveEdit(type, a, postId, p.caption);
  if (action === 'live.comments') return liveCommentsSwitch(type, a, postId, p.enabled === true);
  if (action === 'live.delete') return liveDelete(type, a, postId);
  if (action === 'comments.list') return commentList(type, a, postId, cursorOf(p.cursor));
  const commentId = String(p.comment_id || '');
  if (!LIVE_COMMENT_ID[type].test(commentId)) return liveErr('Komentar tidak valid.');
  if (action === 'comments.replies') return commentReplies(type, a, postId, commentId, cursorOf(p.cursor));
  if (action === 'comments.reply') return commentReply(type, a, postId, commentId, p.text);
  if (action === 'comments.hide') return commentHide(type, a, postId, commentId, p.hide !== false);
  if (action === 'comments.delete') return commentDelete(type, a, commentId);
  return liveErr('Aksi tidak dikenal: ' + action);
}
// ---- akhir lib_live.js ----
