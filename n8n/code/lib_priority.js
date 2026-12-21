// Prioritas automasi komentar (Instagram, Facebook, TikTok). Automasi untuk post/video tertentu selalu didahulukan
// di atas automasi "semua post": komentar di post A ditangani automasi post A dulu (keyword-nya, lalu balasan AI-nya);
// automasi "semua post" baru dipakai bila automasi post A tidak menjawab komentar itu. Di dalam satu tingkat:
// keyword "sama persis", lalu "mengandung", lalu "semua komentar". Rule "sembunyikan" dipilih terpisah oleh pemanggil.
// Butuh kwMatch(rule, text) dari file pemanggil dan isTrue dari lib_plans.js.
// aiOk(rule) = balasan AI rule itu bisa jalan sekarang (AI aktif, teks tidak kosong, kuota/kredit masih ada).
const allPostsRule = (r) => { const ids = String(r.post_ids || '*').split(/[,\s]+/).filter(Boolean); return !ids.length || ids.includes('*'); };
const MATCH_RANK = { exact: 0, contains: 1, any: 2 };
function pickCommentRule(rules, text, aiOk) {
  const rank = (r) => MATCH_RANK[r.match_mode || 'contains'] ?? 1;
  for (const tier of [rules.filter(r => !allPostsRule(r)), rules.filter(allPostsRule)]) {
    const rule = tier.slice().sort((a, b) => rank(a) - rank(b)).find(r => kwMatch(r, text));
    if (rule) return { rule, aiRule: null };
    const aiRule = tier.find(r => isTrue(r.ai_fallback) && aiOk(r));
    if (aiRule) return { rule: null, aiRule };
  }
  return { rule: null, aiRule: null };
}
