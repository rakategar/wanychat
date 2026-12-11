# Setup manual: WhatsApp, Katalog, Pembayaran, Pesanan

Panduan ini untuk **Claude Code di laptop** yang bisa membuka browser (panel browser) dan menjalankan terminal.
Kodenya sudah selesai dan diaudit di branch `claude/loving-brown-sy904a`. Yang tersisa adalah langkah yang butuh login,
dasbor pihak ketiga, dan deploy ke produksi.

---

## 0. Aturan main untuk Claude di laptop

1. **Rahasia tidak boleh ditulis di chat, commit, atau file repo.** Ini termasuk token, App Secret, dan kunci R2.
   Kalau perlu memasukkan rahasia ke form, salin langsung dari dasbor ke form lewat browser.
   Kalau tidak bisa, minta user yang mengetik.
2. **Berhenti dan tanya user** sebelum:
   - login atau 2FA;
   - menambah metode pembayaran di Meta;
   - mendaftarkan nomor HP asli ke WhatsApp Business Platform (nomor itu jadi tidak bisa dipakai di aplikasi WhatsApp biasa);
   - merge ke `main` atau promote ke production di Vercel;
   - mengubah mode app Meta ke Live.
3. Kerjakan **berurutan**. Tabel n8n harus ada sebelum workflow di-deploy.
   Workflow harus aktif sebelum webhook Meta diverifikasi.
4. Setelah tiap bagian, catat hasilnya (✅/❌ + catatan singkat). Di akhir, laporkan ke user dengan format di bagian 9.

Alamat penting:

| Apa | Nilai |
|---|---|
| Panel | `https://wanychat.remot.in` |
| Superadmin | `https://wanychat.remot.in/#/admin` |
| Webhook WhatsApp | `https://wanychat.remot.in/webhook/wany-wa` |
| Webhook IG/Page (sudah ada) | `https://wanychat.remot.in/webhook/wany-ig` |
| App Meta | `4227152544202744` (developers.facebook.com/apps/4227152544202744) |
| Kebijakan privasi | `https://wanychat.remot.in/privacy.html` |
| n8n (self-hosted Biznet) | `https://n8n.remot.in`, diakses lewat MCP **n8n-biznet** |

---

## 1. Persiapan repo

```bash
cd <folder repo wanychat>
git fetch origin claude/loving-brown-sy904a
git checkout claude/loving-brown-sy904a
git pull
```

Periksa config MCP n8n Biznet. Isinya `{"url": ".../mcp-server/http", "token": "..."}` dengan chmod 600.
Jangan tampilkan isinya.

```bash
test -f ~/.config/wanychat/n8n-biznet.json && echo ADA || echo TIDAK_ADA
cd n8n && python3 mcp.py n8n-biznet tools | head
```

Kalau `TIDAK_ADA` atau error 401, minta user membuat token MCP di n8n (Settings → MCP / API) lalu mengisi file itu sendiri.

Jalankan tes lokal sebagai sanity check. Semua harus OK:

```bash
cd n8n/dev
node test_orders.mjs && node test_wa.mjs && node test_fb.mjs && node test_catalog.mjs
```

Ada dua kegagalan **lama** yang tidak perlu diperbaiki di sini:
- 2 tes di `test_tt_auto.mjs`;
- tes "video diputar 90°" di `test_posting.mjs` (tergantung ffmpeg).

---

## 2. Deploy n8n (lewat MCP n8n-biznet)

```bash
cd n8n
python3 backup_cloud.py            # cadangan workflow live ke n8n/backup/<tanggal>/ (lokal, gitignored)
python3 tables.py cloud            # buat tabel/kolom yang belum ada
TARGET=cloud python3 build.py      # tidak boleh ada tulisan MISSING di output
python3 deploy_cloud.py            # ganti graph tiap workflow lalu publish
```

`tables.py cloud` akan membuat atau menambah:
- tabel `wany_products`, `wany_pay_methods`, `wany_wa_accounts` (dengan kolom `app_id`, `app_secret`), `wany_orders`;
- kolom `rules.ai_orders` dan `sessions.wa_phone_id`.

Output yang diharapkan:
- `deploy_cloud.py` mencetak `diperbarui … dipublish` untuk tiap workflow lama;
- `dibuat … Wanychat · WhatsApp` untuk workflow baru, karena ID-nya otomatis ditulis ke `targets.json`.

Verifikasi lewat MCP n8n-biznet (tool `search_workflows` / `get_workflow_details`, atau UI `https://n8n.remot.in`):
- [ ] Semua workflow Wanychat **aktif/published**, termasuk **Wanychat · WhatsApp** yang baru.
- [ ] Di Wanychat · WhatsApp dan Engine, node **DeepSeek Model** memakai kredensial `DeepSeek account`.
      Kalau kosong, tautkan di UI ke kredensial DeepSeek yang sama lalu publish.
- [ ] Scheduler punya node **Tutup Pesanan Kedaluwarsa** yang tersambung dari "Setiap Hari 03.00".
- [ ] Cek endpoint verifikasi webhook WA. Ambil `<VERIFY_TOKEN>` dari Superadmin → Teknis → Instagram/Meta → "Verify token webhook":

  ```bash
  curl -s "https://wanychat.remot.in/webhook/wany-wa?hub.mode=subscribe&hub.verify_token=<VERIFY_TOKEN>&hub.challenge=12345"
  # harus mencetak: 12345
  ```

Simpan perubahan `targets.json` (berisi ID tabel/workflow baru, bukan rahasia):

```bash
git add n8n/targets.json
git commit -m "targets: ID tabel & workflow WhatsApp di n8n Biznet"
git push origin claude/loving-brown-sy904a
```

Kalau deploy gagal di tengah jalan: workflow lama tetap melayani sampai publish berhasil.
Jalankan ulang `python3 deploy_cloud.py <KEY>` untuk workflow yang gagal (key ada di `dist/cloud/*.json`, mis. `WanyWhatsApp0001`).

---

## 3. Setelan Superadmin

Buka `https://wanychat.remot.in/#/admin` → **Teknis**. Login dan 2FA dikerjakan user.

Field ini sudah ada sejak IG/FB. Cukup pastikan terisi:
- [ ] **Facebook Page / Messenger → Meta App ID** = `4227152544202744`.
- [ ] **Meta App Secret** berstatus terisi (••••).
      Nilainya harus App Secret dari developers.facebook.com → App settings → Basic, **bukan** secret Instagram Login.
      Secret ini memverifikasi tanda tangan webhook WhatsApp.
- [ ] **Instagram / Meta → Verify token webhook** terisi. Token ini dipakai juga untuk WhatsApp.
- [ ] **Media posting (R2)**: endpoint, region `auto`, bucket, access key, dan secret key terisi.
      Bukti bayar disimpan di bucket yang sama dengan prefix `proofs/`. Tanpa R2, bukti bayar tidak bisa disimpan.
- [ ] **AI (DeepSeek) → Balasan AI aktif (global)** = on.

Grup baru **WhatsApp & pesanan** baru muncul setelah panel versi baru di-deploy (bagian 6):
- [ ] Field ini menampilkan **Callback URL webhook WhatsApp**, yang harus sama dengan `https://wanychat.remot.in/webhook/wany-wa`.
- [ ] `wa_graph_version`: biarkan kosong (ikut versi Facebook, lalu `v23.0`).
- [ ] `order_expiry_hours`: kosong = 24 jam. Untuk tes kedaluwarsa, sementara isi `1` lalu kosongkan lagi.

---

## 4. Meta dashboard: WhatsApp

### 4a. Tambah use case WhatsApp ke app 4227152544202744
1. developers.facebook.com → My Apps → app **4227152544202744** → **Use cases** → **Add use case**.
   Pilih **"Connect with customers through WhatsApp"** (namanya bisa sedikit berbeda) → Add.
2. Hubungkan ke **business portfolio** milik user. Pilih yang sama dengan portfolio Page/IG Wanychat.
   Kalau diminta membuat WhatsApp Business Account baru, buat dengan nama toko user.
3. Buka **WhatsApp → API Setup**. Catat ke user (bukan ke repo):
   - **Phone number ID** dan **WhatsApp Business Account ID** dari nomor tes gratis Meta;
   - tambahkan nomor HP user di bagian **"To"** / *Manage phone number list* sebagai penerima tes.
     Nomor tes hanya bisa mengirim ke maksimal 5 nomor terdaftar. Kode verifikasi masuk ke HP user, jadi minta user mengetiknya.

### 4b. Webhook
1. **WhatsApp → Configuration → Webhook → Edit**:
   - Callback URL: `https://wanychat.remot.in/webhook/wany-wa`
   - Verify token: nilai **Verify token webhook** dari Superadmin (bagian 3).
   - Klik **Verify and save**. Harus sukses. Kalau gagal, ulangi cek `curl` di bagian 2 dan pastikan workflow WhatsApp aktif.
2. **Webhook fields → Manage** → **Subscribe** field **`messages`**. Field lain tidak perlu.
3. (Opsional) Klik **Test** pada field `messages`. Di n8n, eksekusi "Wanychat · WhatsApp" harus muncul tanpa error.
   Payload tes memakai nomor palsu, jadi wajar tidak ada balasan.

### 4c. Token permanen (System User)
1. business.facebook.com → **Settings** (Business settings) → **Users → System users** → **Add**.
   Nama `wanychat-wa`, role **Admin**. Kalau sudah ada system user Wanychat, pakai yang itu.
2. **Assign assets**:
   - Apps → app 4227152544202744 → **Full control (Manage app)**;
   - WhatsApp accounts → WABA dari 4a → **Full control**.
3. **Generate new token**:
   - App: 4227152544202744;
   - **Token expiration: Never**;
   - permissions: `whatsapp_business_messaging`, `whatsapp_business_management` (tambah `business_management` bila ditawarkan).
4. Token hanya muncul sekali. **Jangan disalin ke chat.** Biarkan tab terbuka untuk dipakai di bagian 5, atau minta user menyimpannya di password manager.

### 4d. Mode app & kebijakan
- [ ] App settings → Basic: **Privacy policy URL** = `https://wanychat.remot.in/privacy.html`.
      **User data deletion** = `https://wanychat.remot.in/privacy.html#hapus-data`. Pastikan juga ada ikon app dan kategori.
- [ ] Cek **App mode**. Kalau masih *Development* dan pesan dari pelanggan nyata tidak masuk ke webhook, ubah ke **Live**.
      Tanya user dulu, karena ini berlaku untuk IG/FB juga.
- [ ] Untuk Messenger tidak ada setelan baru. Notifikasi pesanan di luar jendela 24 jam memakai message tag `POST_PURCHASE_UPDATE`,
      yang sudah tercakup izin `pages_messaging`.

### 4e. Nomor asli (nanti, setelah tes lolos; tanya user)
- WhatsApp Manager → **Phone numbers → Add phone number**.
  Nomor yang sudah aktif di aplikasi WhatsApp/WA Business harus dihapus akunnya dulu dari HP.
- **Display name** perlu disetujui Meta. Verifikasi lewat SMS/telepon dikerjakan user.
- Percakapan yang dimulai pelanggan (service) gratis. Metode pembayaran Meta baru perlu bila nanti mengirim template/marketing.
- Setelah nomor asli aktif, hubungkan lagi di panel (bagian 5) memakai Phone number ID yang baru.

### 4f. Untuk penjual lain ("App Meta sendiri") — dokumentasi saja, tidak perlu dikerjakan sekarang
Penjual lain menyiapkan sendiri:
- app Meta mereka dengan use case WhatsApp;
- app harus **Live**: wajib privacy policy;
- webhook ke URL yang sama, dengan **verify token yang ditampilkan panel** (berbeda per mode);
- field `messages`;
- System User token untuk app mereka;
- **App Secret** mereka, dimasukkan di form panel.

Self-serve Embedded Signup (Tech Provider, App Review dua izin di atas, Business Verification) adalah tahap berikutnya dan belum dibangun.

---

## 5. Hubungkan nomor di panel Wanychat

1. Login ke panel dengan akun user yang **punya AI**: paket Kreator ke atas, atau ada kredit AI.
2. Menu kanal **WhatsApp** → **Hubungkan WhatsApp Business** → pilih mode **App Wanychat**.
   Mode ini hanya aktif bila Superadmin sudah lengkap (bagian 3).
3. Isi **Phone number ID**, **WhatsApp Business Account ID**, dan **Access token permanen** (dari 4c, tempel langsung).
   Lalu **Hubungkan**.
4. Yang diharapkan:
   - toast "WhatsApp +62… terhubung";
   - kartu status menunjukkan nama terverifikasi dan nomor;
   - status langganan webhook OK. Panel otomatis memanggil `subscribed_apps` ke WABA.
5. Di menu **Automasi** WhatsApp, buat satu automasi:
   - keyword `harga`, balasan teks;
   - satu automasi AI: centang **Balasan AI untuk pesan yang tidak cocok keyword** dan **AI boleh mencatat pesanan**.

---

## 6. Deploy panel web (Vercel)

Perubahan penting di `web/vercel.json`:
- CSP `img-src` sekarang mengizinkan `https://*.r2.cloudflarestorage.com`. Ini perlu agar foto bukti bayar (URL R2 bertanda tangan, 1 jam) tampil di halaman Pesanan.

Langkah:
1. Cek cara deploy proyek di Vercel (Git integration ke `main` atau CLI).
   **Tanya user** apakah branch ini di-merge ke `main` atau dideploy sebagai preview dulu.
2. Deploy **setelah** n8n (bagian 2). Kalau urutannya terbalik, panel baru memanggil aksi `orders.*` yang belum dikenal workflow lama.
3. Setelah live, cek:
   - menu **Pesanan**, **Katalog**, dan **Pembayaran** muncul;
   - Superadmin → Teknis menampilkan grup **WhatsApp & pesanan**;
   - DevTools Console tidak menunjukkan error CSP.

---

## 7. Cloudflare R2 (bukti bayar)

Bukti bayar disimpan di bucket media dengan key `proofs/<owner>/<order>-<hash>-<acak>.<ext>`.
Panel melihatnya lewat URL bertanda tangan pada endpoint S3 (`*.r2.cloudflarestorage.com`), **bukan** lewat domain publik.
Tapi bucket ini juga dibuka lewat custom domain `media.remot.in` (`media_public_base`).
Agar bukti bayar tidak bisa diambil dari domain publik walaupun key-nya acak:

- [ ] Cloudflare dashboard → zone **remot.in** → Security → WAF → **Custom rules** → Create:
  - Name: `Blokir bukti bayar publik`
  - Expression: `(http.host eq "media.remot.in" and starts_with(http.request.uri.path, "/proofs/"))`
  - Action: **Block**
- [ ] R2 → bucket media → Settings: pastikan **r2.dev public URL = Disabled**. Hanya custom domain yang dipakai.
- [ ] CORS bucket tidak perlu diubah. Bukti diunggah oleh n8n, bukan browser, dan `<img>` tidak butuh CORS.
- Tes: buka `https://media.remot.in/proofs/tes.jpg`. Hasilnya harus halaman blokir Cloudflare (403), bukan 404 dari R2.

---

## 8. Tes end-to-end

Persiapan di panel:
- **Katalog**: tambah produk "Kaos Hitam", SKU `KH01`, harga 75000, stok 2.
- **Pembayaran**: tambah 1 rekening bank dan 1 gambar QRIS.

Dari HP user (nomor penerima tes di 4a), kirim pesan ke nomor tes WhatsApp:

| # | Kirim / lakukan | Harus terjadi |
|---|---|---|
| 1 | `harga` | Balasan automasi keyword. Pesan ditandai dibaca. |
| 2 | `kaos hitam ready kak?` | AI menjawab dengan stok **2** dan harga Rp75.000 dari katalog. |
| 3 | `mau 1 ya kak, jadi` | AI mengirim ringkasan pesanan (item, kode unik, **total tebal**, batas bayar WIB, rekening), lalu gambar QRIS. Di panel → Pesanan → "Belum bayar" ada pesanan `W…`. |
| 4 | Tanya lagi `stok kaos hitam?` | AI menyebut stok tersedia **1** (satu ditahan pesanan). Katalog menampilkan "1 dipesan, belum lunas". |
| 5 | Ulangi `jadi` dalam 30 menit | Tidak ada pesanan kedua dan ringkasan tidak dikirim ulang. Menu Aktivitas mencatat "Pesanan sama sudah tercatat #W…". |
| 6 | Kirim **foto** (JPEG/PNG) sebagai bukti | Balasan "bukti diterima, kami cek dulu". Pesanan pindah ke **Perlu dicek** dengan thumbnail bukti. Menu Pesanan menampilkan badge angka, Beranda menampilkan callout. |
| 7 | Panel → **Tolak bukti** (dengan catatan, "Kabari pelanggan" dicentang) | Pelanggan menerima pesan penolakan. Status kembali **Belum bayar** dengan batas waktu baru. |
| 8 | Kirim foto yang **sama** lagi | Masuk "Perlu dicek" dengan badge **bukti duplikat**. |
| 9 | Panel → **Konfirmasi lunas** | Pelanggan menerima konfirmasi. Status **Lunas**. Stok katalog turun dari 2 ke **1**. |
| 10 | Buat pesanan baru lalu **Batalkan** | Status **Batal**. Stok tersedia kembali penuh. |
| 11 | (Opsional) `order_expiry_hours=1`, buat pesanan, tunggu >1 jam | Pesanan tampil kedaluwarsa dan stok tidak lagi ditahan. Kembalikan setelan ke kosong. |
| 12 | Instagram DM & Messenger: ulangi #2, #3, #6, #9 dari akun pelanggan lain | Perilaku sama. QRIS terkirim sebagai gambar. Bukti foto masuk ke Pesanan. |
| 13 | Komentar IG/FB/TikTok `ready kak?` | AI menjawab memakai data katalog. |

Kalau ada yang gagal, cek eksekusi terakhir workflow terkait di n8n (MCP n8n-biznet → executions):
- WhatsApp → "Wanychat · WhatsApp";
- IG/FB → "Engine";
- aksi panel → "Admin API".

Laporkan nama node yang error beserta pesannya. **Jangan** sertakan token atau isi header.

---

## 9. Batasan yang sudah diketahui (bukan bug)

- Bot **tidak pernah** menyatakan pembayaran lunas. Validasi sengaja sekadarnya: cek jenis file (magic byte), bukti duplikat (SHA-256), kode unik di total, lalu konfirmasi manual penjual. Tidak ada OCR atau cek mutasi bank.
- Stok baru dikurangi saat **Konfirmasi lunas**. Kalau dua pelanggan memesan bersamaan, bisa terjadi kelebihan pesan 1 unit. Penjual akan melihat peringatan stok kurang saat konfirmasi.
- WhatsApp dan IG hanya bisa membalas dalam **24 jam** sejak pesan terakhir pelanggan. Di luar itu, notifikasi konfirmasi/penolakan gagal, dan panel memberi tahu penjual agar menghubungi manual. Template WA belum dibuat.
- TikTok Auto memakai stok katalog, tapi belum mengurangkan stok yang ditahan pesanan.
- Belum ada antrean ulang untuk webhook WA yang gagal diproses. Satu pesan bisa terlewat bila n8n down saat Meta mengirim.
- Mode "App Meta sendiri" mewajibkan app penjual dalam mode **Live**.

---

## 10. Format laporan ke user

```
Bagian 1 Persiapan        : ✅/❌ catatan
Bagian 2 Deploy n8n       : ✅/❌ (workflow dibuat/diperbarui, commit targets.json: <hash>)
Bagian 3 Superadmin       : ✅/❌
Bagian 4 Meta WhatsApp    : ✅/❌ (use case, webhook terverifikasi, field messages, token System User)
Bagian 5 Hubungkan nomor  : ✅/❌
Bagian 6 Vercel           : ✅/❌ (preview/production, URL)
Bagian 7 R2/WAF           : ✅/❌
Bagian 8 Tes E2E          : nomor tes yang lolos / gagal + node error
Perlu tindakan user       : …
```
