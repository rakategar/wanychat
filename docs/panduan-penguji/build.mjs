#!/usr/bin/env node
// Membuat 2 PDF panduan undangan penguji (early access) dari HTML di folder ini.
//   node docs/panduan-penguji/build.mjs     (butuh paket `playwright` + Chromium)
// Hasil: web/public/panduan/*.pdf, dilampirkan ke email persetujuan (n8n/code/beta_guides.js) dan tampil di superadmin.
import path from 'node:path'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const DIR = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(DIR, '../../web/public/panduan')
fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage()
for (const name of ['undangan-penguji-instagram', 'undangan-penguji-facebook']) {
  await page.goto(pathToFileURL(path.join(DIR, name + '.html')).href, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  const over = await page.$$eval('.page', (els) => els.map((e) => {
    const foot = e.querySelector('.foot').getBoundingClientRect().top
    return Math.round(foot - Math.max(...[...e.children].filter((c) => !c.matches('.foot')).map((c) => c.getBoundingClientRect().bottom)))
  }))
  const font = await page.evaluate(() => document.fonts.check("800 20px 'Nunito'") && [...document.fonts].some((f) => f.status === 'loaded'))
  const file = path.join(OUT, name + '.pdf')
  await page.pdf({ path: file, format: 'A4', printBackground: true, preferCSSPageSize: true, tagged: true })
  console.log(name, Math.round(fs.statSync(file).size / 1024) + ' KB', 'sisa ruang per halaman (px):', over.join(', '), 'font brand:', font)
  if (over.some((x) => x < 0)) { console.error('Isi halaman melewati footer'); process.exitCode = 1 }
}
await browser.close()
