// ---- lib_ai.js (disisipkan build.py lewat //#include) ----
// Jawaban DeepSeek dari node HTTP Request (POST /chat/completions) -> { text, error }. Dipakai semua node "Kirim Balasan ...".
function aiAnswer(json) {
  const j = json || {};
  if (j.error) {
    const e = j.error;
    return { text: '', error: String((typeof e === 'object' && (e.description || e.message)) || (typeof e === 'string' ? e : JSON.stringify(e))).slice(0, 400) };
  }
  const c = Array.isArray(j.choices) ? j.choices[0] : null;
  let text = String((c && c.message && c.message.content) || '').trim();
  // Kena batas max_tokens: jangan kirim kalimat setengah jadi. Penanda [[...]] yang belum tertutup dibuang, lalu dipotong di akhir kalimat terakhir
  if (c && c.finish_reason === 'length') {
    const whole = text.replace(/\[\[(?![\s\S]*\]\])[\s\S]*$/, '').match(/^[\s\S]*[.!?…)\]](?=\s|$)/);
    text = whole ? whole[0].trim() : '';
    if (!text) return { text: '', error: 'jawaban terpotong batas panjang' };
  }
  return text ? { text, error: '' } : { text: '', error: 'DeepSeek mengirim jawaban kosong' };
}
// ---- akhir lib_ai.js ----
