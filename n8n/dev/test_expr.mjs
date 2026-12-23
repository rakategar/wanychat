#!/usr/bin/env node
// Periksa semua ekspresi {{ ... }} di workflow hasil build.py: harus bisa diurai sebagai JavaScript. Ekspresi yang rusak baru
// ketahuan saat node-nya jalan di n8n ("invalid syntax"), jadi diperiksa di sini. Permintaan ke DeepSeek juga dirender dengan data
// contoh, dan pembaca jawabannya (lib_ai.js) diuji: jawaban yang terpotong batas token tidak boleh terkirim setengah kalimat.
//   TARGET=local python3 n8n/build.py && node n8n/dev/test_expr.mjs [folder dist]
import fs from 'node:fs'
import path from 'node:path'

const DIST = process.argv[2] || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'dist', process.env.TARGET || 'local')
let pass = 0, failN = 0
const check = (name, cond, info) => { if (cond) pass++; else failN++; console.log((cond ? '  OK   ' : '  GAGAL') + ' ' + name + (cond ? '' : '  -> ' + JSON.stringify(info).slice(0, 1500))) }

// Potongan teks & kode seperti n8n memisahkannya: kode = di antara "{{" dan "}}" terdekat
const split = (s) => s.split(/(\{\{[\s\S]*?\}\})/).filter(Boolean).map((x) => x.startsWith('{{') && x.endsWith('}}') ? { code: x.slice(2, -2).trim() } : { text: x })
const parse = (code) => new Function('$json', '$', '$now', '$input', '$execution', '$workflow', 'return (' + code + '\n)')
const render = (tpl, json) => split(tpl.slice(1)).map((p) => p.code === undefined ? p.text : String(parse(p.code)(json) ?? '')).join('')

const files = fs.readdirSync(DIST).filter((f) => f.endsWith('.json'))
check('workflow ditemukan di ' + DIST, files.length > 0, DIST)
const ai = []
for (const f of files) {
  const raw = JSON.parse(fs.readFileSync(path.join(DIST, f), 'utf8'))
  const bad = []
  let n = 0
  for (const node of (Array.isArray(raw) ? raw[0] : raw).nodes) {
    if (/deepseek/i.test(node.parameters.url || '') || /langchain/.test(node.type)) ai.push({ f, name: node.name, p: node.parameters, node })
    const walk = (v, at) => {
      if (v && typeof v === 'object') { for (const k of Object.keys(v)) walk(v[k], at + '.' + k); return }
      if (typeof v !== 'string' || !v.startsWith('=')) return
      for (const p of split(v.slice(1))) {
        if (p.code === undefined) continue
        n++
        try { parse(p.code) } catch (e) { bad.push(node.name + at + ': ' + e.message + ' di {{ ' + p.code.slice(0, 80) + ' }}') }
      }
    }
    walk(node.parameters, '')
  }
  check(f + ': ' + n + ' ekspresi bisa diurai', !bad.length, bad)
}

// Setiap node AI: badan permintaan JSON yang sah, tanpa mode berpikir, prompt utuh (juga bila teks pelanggan berisi kutip & baris baru)
check('node AI: komentar IG/FB, DM IG/Messenger, WhatsApp, TikTok', ai.length === 4, ai.map((a) => a.name))
for (const a of ai) for (const order of ['', 'ATURAN PESANAN\nTulis penanda.']) {
  const evil = 'halo "kak"\nada `ukuran` {L} \\ ?'
  let b = {}, err = ''
  try {
    b = JSON.parse(render(a.p.jsonBody, { persona: 'GAYA', ai_context: 'KONTEKS {nama}', history_text: 'Pelanggan: hai', username: 'budi', text: evil, comment_text: evil, platform: 'instagram', ai_reply_all: false, order_rules: order }))
  } catch (e) { err = e.message }
  const out = String(b.messages?.[0]?.content || '')
  check(a.f.replace('.json', '') + ' / ' + a.name + (order ? ' + pesanan' : ''),
    !err && b.model === 'deepseek-flash' && b.thinking?.type === 'disabled' && b.max_tokens >= 300 && a.node.onError === 'continueRegularOutput' && a.p.nodeCredentialType === 'deepSeekApi'
    && out.startsWith('GAYA\n') && out.includes(evil) && out.includes('SKIP') && !/\{\{|undefined|null/.test(out) && (!order || !/DM|WA/.test(a.name) || out.endsWith('\n\n' + order)), err || b)
}

// Pembaca jawaban
const CODE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'code')
const aiAnswer = new Function(fs.readFileSync(path.join(CODE, 'lib_ai.js'), 'utf8') + '\nreturn aiAnswer')()
const ans = (content, finish_reason = 'stop') => aiAnswer({ choices: [{ finish_reason, message: { content } }] })
check('jawaban utuh', ans(' Halo kak, harganya Rp 49.000 ').text === 'Halo kak, harganya Rp 49.000')
check('terpotong tanpa kalimat utuh: galat, tidak dikirim', ans('Caranya daftar di situs Wanychat pakai email atau', 'length').error === 'jawaban terpotong batas panjang' && !ans('Paket Kreator Rp 49.000 dan', 'length').text)
check('terpotong: berhenti di akhir kalimat terakhir', ans('Harganya Rp 49.000 per bulan. Caranya daftar di', 'length').text === 'Harganya Rp 49.000 per bulan.')
check('terpotong di tengah penanda pesanan: penanda dibuang', ans('Siap kak, dicatat ya.\n[[ORDER KP-01=', 'length').text === 'Siap kak, dicatat ya.' && ans('Siap.\n[[ORDER KP-01=2]]', 'length').text === 'Siap.\n[[ORDER KP-01=2]]')
check('jawaban kosong / galat API dilaporkan', ans('').error === 'DeepSeek mengirim jawaban kosong' && !!aiAnswer({}).error && aiAnswer({ error: { message: 'Insufficient Balance' } }).error === 'Insufficient Balance' && aiAnswer({ error: 'x' }).error === 'x')

console.log(failN ? `\n${failN} GAGAL, ${pass} lulus` : `\nSemua ${pass} pemeriksaan lulus`)
process.exit(failN ? 1 : 0)
