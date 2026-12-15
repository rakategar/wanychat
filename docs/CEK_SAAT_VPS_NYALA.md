# Cek saat VPS Biznet (n8n.remot.in) sudah nyala lagi

Dibuat 15 Desember 2026, saat VPS Biznet sedang down. Perubahan di bawah sudah ada di repo
(branch `claude/project-thread-e6afwl`), tapi bagian **n8n** belum bisa di-deploy dan belum bisa dites
ke data produksi. Kerjakan berurutan.

## 0. Sebelum mulai

- [ ] Pastikan `https://n8n.remot.in` bisa dibuka dan workflow lama masih jalan (eksekusi terakhir Engine/WhatsApp/Billing normal).
- [ ] Backup workflow live: `cd n8n && python3 backup_cloud.py` (hasil di `n8n/backup/<tanggal>/`, tidak di-commit).
- [ ] Tes unit lokal lulus: `node n8n/dev/test_trial.mjs && node n8n/dev/test_wa.mjs && node n8n/dev/test_orders.mjs`.
  (`test_tt_auto.mjs` punya 2 tes gagal yang sudah ada sebelum perubahan ini, bukan regresi.)

## 1. Deploy n8n

```bash
cd n8n
TARGET=cloud python3 build.py      # tidak boleh ada MISSING
python3 deploy_cloud.py            # semua workflow; atau per workflow: Admin API, WhatsApp, Billing, Paket publik, Superadmin
```

Workflow yang berubah:

| File | Isi perubahan |
|---|---|
| `lib_plans.js` | field paket `wa` (jumlah nomor WhatsApp; bawaan hanya Bisnis = 5), `waLimit()`, trial bawaan pindah ke **Kreator** |
| `lib_wa.js` | `waActiveInGroup()` memakai `plan.wa`, bukan `plan.accounts` |
| `api_route.js` | `wa.connect` / `wa.signup` ditolak bila paket tanpa WhatsApp; `billing.wa_limit`, `billing.wa_plan`; kunci trial `wn:<nomor>` |
| `lib_trial.js` | kunci nomor WhatsApp ternormalisasi, pesan error trial lebih jelas |
| `billing_sync.js` + `build.py` | "Baca Trial Sync" membaca **seluruh** ledger; trial dihentikan bila akun sosial yang sudah pernah trial ditautkan ke grup lain yang sedang trial |
| `plans_public.js` | `/plans.json` ikut mengirim `wa` |
| `sa_auth.js` | simpan paket dari superadmin tidak lagi membuang `wa` dan `products` |

## 2. Setelan yang perlu dicek di `wany_settings`

- [ ] Key **`trial`**: trial sekarang bisa **Kreator atau Pro** (pengguna memilih). Bawaan `{"plans":["kreator","pro"]}`, 14 hari, 1.000 DM, AI maks 100 (Kreator tetap 50).
  Setting lama yang hanya berisi `"plan":"pro"` tetap menawarkan keduanya. Isi `"plans"` sendiri hanya kalau mau membatasi (mis. `["pro"]`).
- [ ] Key **`plans`**: **Pro sekarang punya dasbor analitik** (`analytics: true`). Kalau setting `plans` di Superadmin masih menyimpan `analytics: false` untuk Pro, centang Analitik untuk Pro lalu simpan.
- [ ] Key **`plans`**: buka Superadmin → Paket. Pastikan kolom **Nomor WhatsApp** = 5 untuk Bisnis dan 0 untuk paket lain, lalu **Simpan paket** sekali supaya nilai `wa` tersimpan eksplisit.

## 3. Dampak ke pengguna WhatsApp yang sudah ada (PENTING)

Begitu n8n baru jalan, nomor WhatsApp di grup yang **bukan paket Bisnis** (Gratis, Kreator, Pro, juga trial Kreator)
berhenti dibalas otomatis. Pesan masuk tetap tercatat, panel menampilkan banner "WhatsApp hanya tersedia di paket Bisnis".

- [ ] Sebelum deploy, cek siapa saja yang sudah punya nomor di `wany_wa_accounts` (`owner_id` ≠ `unlinked`, `access_token` terisi) dan paketnya di `wany_billing`.
- [ ] Untuk akun internal / tester / nomor milik Remotin sendiri: set paket Bisnis lewat Superadmin → Pengguna → Kelola (sumber `manual`) **sebelum** deploy, supaya tidak putus.
- [ ] Kalau ada pelanggan berbayar non-Bisnis yang sudah memakai WhatsApp: tanyakan ke owner apakah diberi masa transisi (mis. Bisnis gratis 1 bulan via superadmin) atau langsung diberi tahu.

## 4. Tes setelah deploy

- [ ] `https://wanychat.remot.in/plans.json` → paket `bisnis` punya `"wa":5`, paket lain `"wa":0`, `trial.plans` = `["kreator","pro"]`, paket `pro` punya `"analytics":true`.
- [ ] Akun tes paket Gratis/Kreator: buka `#/whatsapp` → muncul kartu "WhatsApp tersedia di paket Bisnis" + tombol Upgrade. Panggilan `wa.connect` manual ditolak dengan pesan yang sama (HTTP 402).
- [ ] Akun tes paket Bisnis: hubungkan nomor tes (Embedded Signup atau manual) → berhasil; kirim "harga" ke nomor itu → dibalas.
- [ ] Turunkan akun tes ke Kreator lewat superadmin → kirim pesan lagi → tidak dibalas, log `dm_in` tetap ada, panel menampilkan banner.
- [ ] Free trial:
  - [ ] akun baru (email A) + IG tes → Beranda menampilkan "Coba paket Kreator atau Pro gratis 14 hari" dengan tombol "Coba Kreator" dan "Coba Pro" → pilih Pro → paket Pro (trial), menu Analitik terbuka.
  - [ ] akun baru (email B, Gmail lain) + IG tes yang sama → ditolak "sudah pernah memakai free trial".
  - [ ] akun baru (email C) + IG baru → mulai trial → tautkan IG tes yang lama → jalankan Billing sync manual (workflow Billing, trigger 04.00 → "Execute workflow") → trial C berakhir, audit `trial_revoked`.
  - [ ] cek `wany_trials.social_ids` grup yang punya WhatsApp berisi `wa:<id>` **dan** `wn:62…`.
- [ ] Superadmin → Paket → ubah angka lalu simpan → `wa` dan `products` tidak hilang dari setting `plans`.

## 5. Landing & SEO (sudah bisa dicek di preview Vercel, tidak butuh VPS)

- [ ] Banner cookie muncul sekali, pilihan tersimpan (`localStorage` `wany-consent`, cookie `wany_consent`), bisa dibuka lagi lewat footer "Pengaturan cookie".
- [ ] Google Search Console: minta indeks ulang `https://wanychat.remot.in/` dan sitemap setelah merge (judul/deskripsi baru menyebut WhatsApp dan trial Kreator/Pro).
- [ ] Bila nanti memasang Meta Pixel / TikTok Pixel: pasang hanya lewat `onConsent()` di `web/src/consent.ts` dan hanya bila `consent().marketing === true`, lalu tambahkan domainnya ke CSP di `web/vercel.json`.
