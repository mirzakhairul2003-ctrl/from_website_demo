# Workshop Claude Code — Halaman Pendaftaran

Halaman web untuk acara "Workshop Claude Code": info acara, form pendaftaran, dan tombol **Beli Tiket**.
Pendaftaran dikirim ke API milik proyek ini sendiri, disimpan, lalu pengguna langsung mendapat **e-tiket ber-QR code**.
Siap di-deploy ke **Vercel**. Tidak ada dependensi produksi (hanya modul bawaan Node.js).

## Struktur folder

```
Form_Website_Demo/
├── public/                  → SEMUA yang terlihat pengunjung (hanya folder ini yang dipublikasikan)
│   ├── index.html           → halaman utama: info acara & form pendaftaran
│   ├── tiket.html           → halaman e-tiket (nama, jumlah, kode tiket, QR code)
│   ├── favicon.svg          → ikon tab browser
│   ├── css/style.css        → tampilan umum
│   ├── css/tiket.css        → tampilan e-tiket (termasuk versi cetak)
│   ├── js/script.js         → logika form: hitung total, cek isian, kirim ke API
│   └── js/tiket.js          → logika e-tiket: ambil data tiket & tampilkan QR code
├── api/                     → fungsi server Vercel (satu file = satu alamat API)
│   ├── daftar.js            → POST /api/daftar
│   └── tiket/[kode].js      → GET  /api/tiket/<kode>
├── lib/                     → logika server, dipakai bersama oleh api/ dan server.js
│   ├── aturan.js            → harga, batas, pengecekan isian, kode tiket
│   ├── api.js               → penangan permintaan API
│   └── penyimpanan.js       → simpan data: file lokal atau Redis (Upstash)
├── scripts/build.js         → pemeriksaan rilis (npm run build)
├── server.js                → server untuk komputer sendiri (tidak dipakai di Vercel)
├── tests/                   → tes otomatis (npm test)
├── data/pendaftaran.json    → data pendaftaran saat dijalankan di komputer sendiri
├── vercel.json              → konfigurasi Vercel (folder public, build, header keamanan)
├── .vercelignore            → file yang tidak ikut diunggah ke Vercel (data, tes)
└── package.json             → perintah: npm start, npm run build, npm test
```

## Menjalankan di komputer sendiri

Butuh Node.js versi 22 atau lebih baru. Dari folder ini, di PowerShell:

```powershell
npm.cmd install
node server.js
```

Buka **http://localhost:5500**. Dari HP di Wi-Fi yang sama: `http://<alamat-IP-laptop>:5500` (cek dengan `ipconfig`).
Data tersimpan di `data/pendaftaran.json`. Hentikan server dengan `Ctrl+C`.

## Deploy ke Vercel

**Penting:** di Vercel, file tidak bisa disimpan permanen. Karena itu versi online menyimpan pendaftaran di
**Upstash Redis** (ada paket gratis). Tanpa Redis, situs tetap tampil, tapi pendaftaran ditolak dengan pesan
"Pendaftaran sedang tidak tersedia", supaya tidak ada data yang diam-diam hilang.

1. Unggah proyek ke Vercel: lewat GitHub (Import Project), atau lewat CLI: `npx vercel` lalu `npx vercel --prod`.
   Pengaturan sudah terbaca otomatis dari `vercel.json` (Framework: *Other*, Build: `npm run build`, Output: `public`).
2. Di dashboard Vercel, buka proyeknya → **Storage** → **Create / Connect** → pilih **Upstash (Redis)** → hubungkan ke proyek ini.
   Vercel otomatis mengisi variabel `KV_REST_API_URL` dan `KV_REST_API_TOKEN`
   (atau `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN`; keduanya dikenali).
3. **Deploy ulang** (Deployments → ⋯ → Redeploy) agar variabel tersebut terbaca.
4. Coba daftar di situs online. Jika muncul "Pendaftaran sedang tidak tersedia", berarti Redis belum terhubung.
   Lihat **Logs** di Vercel untuk petunjuknya.

Melihat semua pendaftaran online: buka database Upstash → **Data Browser**. Setiap tiket tersimpan di kunci
`tiket:WCC-XXXXXX`, dan daftar semua kode ada di kunci `pendaftaran`.

## API

**`POST /api/daftar`** menerima `{ "nama": "Budi Santoso", "email": "budi@email.com", "jumlah": 2 }` dan membalas `201`:
`{ "sukses": true, "kodeTiket": "WCC-7K3QX9", "nama": "...", "email": "...", "jumlah": 2, "totalHarga": 100000, "waktuDaftar": "..." }`.
Isian salah → `400` dengan pesan per kolom, mis. `{ "errors": { "email": "Masukkan alamat email yang valid." } }`.

**`GET /api/tiket/<kode>`** mengembalikan `kodeTiket`, `nama`, `jumlah`, `totalHarga`, `waktuDaftar` (email sengaja tidak dikirim).
Kode tidak ada → `404`, format salah → `400`.

Gambar QR code dibuat oleh [api.qrserver.com](https://goqr.me/api/) (gratis, tanpa API key). Yang dikirim ke layanan itu hanya kode tiket.

## Build & tes

```powershell
npm.cmd run build
npm.cmd test
```

`npm run build` memeriksa: semua file halaman ada, tidak ada file data/rahasia di `public/`, semua JavaScript bebas
kesalahan syntax, fungsi API bisa dimuat, dan harga di halaman sama dengan di server. Jika ada masalah, build gagal
dan Vercel tidak akan merilis versi yang rusak. Tes tidak menyentuh `data/pendaftaran.json`.

## Yang sering diubah

| Ingin mengubah… | Buka file |
|---|---|
| Harga tiket / batas jumlah tiket | `public/js/script.js` **dan** `lib/aturan.js` (`HARGA_TIKET`, `MAKS_TIKET`). Build & tes gagal jika keduanya berbeda. |
| Judul, deskripsi, hari, lokasi | `public/index.html` (bagian `2. HERO`) **dan** `public/tiket.html` (bagian atas e-tiket) |
| Warna | `public/css/style.css` (bagian `1. Pengaturan warna`) |

> `data/pendaftaran.json` berisi data pribadi peserta (nama & email). Folder `data/` dikecualikan di `.gitignore` dan `.vercelignore`.
