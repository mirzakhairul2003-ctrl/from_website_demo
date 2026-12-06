// =========================================================
// Perintah build:  npm run build   (juga dijalankan otomatis oleh Vercel)
//
// Situs ini HTML/CSS/JS biasa, jadi tidak ada yang perlu "dikompilasi".
// Build ini memeriksa bahwa proyek siap rilis, dan GAGAL (menghentikan deploy)
// jika ada yang salah, supaya versi rusak tidak sampai ke pengunjung:
//   1. Semua file halaman yang dibutuhkan ada di public/
//   2. Tidak ada file rahasia/data pribadi di public/ (karena isinya terbuka untuk umum)
//   3. Semua kode JavaScript bebas dari kesalahan penulisan (syntax)
//   4. Fungsi API Vercel bisa dimuat
//   5. Harga & batas tiket di halaman sama dengan di server
// =========================================================

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const PUBLIK = path.join(ROOT, "public");
const masalah = [];
const cek = (lolos, pesan) => { if (!lolos) masalah.push(pesan); };

// Semua file di dalam sebuah folder (rekursif)
function daftarFile(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((f) => {
    const lengkap = path.join(folder, f.name);
    return f.isDirectory() ? daftarFile(lengkap) : [lengkap];
  });
}

// 1. File halaman wajib
for (const file of ["index.html", "tiket.html", "css/style.css", "css/tiket.css", "js/script.js", "js/tiket.js"]) {
  cek(fs.existsSync(path.join(PUBLIK, file)), `File wajib tidak ada: public/${file}`);
}

// 2. Hanya jenis file halaman web yang boleh ada di public/
const JENIS_BOLEH = new Set([".html", ".css", ".js", ".png", ".jpg", ".jpeg", ".svg", ".ico", ".webp", ".txt"]);
const filePublik = daftarFile(PUBLIK);
for (const file of filePublik) {
  const relatif = path.relative(ROOT, file);
  cek(JENIS_BOLEH.has(path.extname(file).toLowerCase()), `File tidak boleh ada di public/ (bisa dibaca umum): ${relatif}`);
}

// 3. Cek syntax semua file JavaScript
const fileJs = [
  ...filePublik.filter((f) => f.endsWith(".js")),
  ...daftarFile(path.join(ROOT, "api")),
  ...daftarFile(path.join(ROOT, "lib")),
  path.join(ROOT, "server.js"),
];
for (const file of fileJs) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (err) {
    masalah.push(`Kesalahan syntax di ${path.relative(ROOT, file)}:\n${err.stderr}`);
  }
}

// 4. Fungsi API Vercel bisa dimuat dan berupa fungsi
for (const file of daftarFile(path.join(ROOT, "api"))) {
  try {
    cek(typeof require(file) === "function", `${path.relative(ROOT, file)} harus mengekspor sebuah fungsi`);
  } catch (err) {
    masalah.push(`Gagal memuat ${path.relative(ROOT, file)}: ${err.message}`);
  }
}

// 5. Pengaturan halaman & server harus sama
const { HARGA_TIKET, MAKS_TIKET } = require("../lib/aturan");
const scriptHalaman = fs.readFileSync(path.join(PUBLIK, "js", "script.js"), "utf8");
cek(Number(scriptHalaman.match(/const HARGA_TIKET = (\d+)/)?.[1]) === HARGA_TIKET,
  "HARGA_TIKET di public/js/script.js berbeda dengan lib/aturan.js");
cek(Number(scriptHalaman.match(/const MAKS_TIKET = (\d+)/)?.[1]) === MAKS_TIKET,
  "MAKS_TIKET di public/js/script.js berbeda dengan lib/aturan.js");


// Hasil
if (masalah.length > 0) {
  console.error(`\n✖ Build GAGAL, ${masalah.length} masalah ditemukan:\n`);
  for (const m of masalah) console.error("  - " + m);
  process.exit(1);
}
console.log(`✔ Build berhasil: ${filePublik.length} file halaman di public/, ${fileJs.length} file JavaScript lolos pemeriksaan.`);
