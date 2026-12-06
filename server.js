// =========================================================
// Workshop Claude Code — Server untuk dijalankan di komputer sendiri
//
//   - Menyajikan halaman web dari folder public/
//   - API yang sama persis dengan versi Vercel (logikanya di lib/api.js):
//       POST /api/daftar        GET /api/tiket/<kode>
//   - Header keamanan diambil dari vercel.json, jadi sama dengan versi online
//
// Data disimpan di data/pendaftaran.json (atau Redis, jika variabelnya diisi).
// Di Vercel file ini TIDAK dipakai; Vercel memakai folder public/ dan api/.
//
// Cara menjalankan (dari folder proyek):   node server.js   → http://localhost:5500
// =========================================================

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { tanganiDaftar, tanganiAmbilTiket, kirimJSON } = require("./lib/api");
const { penyimpananBawaan } = require("./lib/penyimpanan");
const { HARGA_TIKET, MAKS_TIKET, periksaPendaftaran } = require("./lib/aturan");
const konfigVercel = require("./vercel.json");

const PORT = Number(process.env.PORT) || 5500;
const FOLDER_PUBLIK = path.join(__dirname, "public");

// Jenis file yang boleh disajikan
const JENIS_FILE = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};


// Pasang header dari vercel.json yang berlaku untuk alamat ini
function pasangHeaderKeamanan(res, pathname) {
  for (const aturan of konfigVercel.headers || []) {
    const pola = new RegExp("^" + aturan.source.replace("(.*)", ".*") + "$");
    if (pola.test(pathname)) {
      for (const { key, value } of aturan.headers) res.setHeader(key, value);
    }
  }
}

// Sajikan file dari public/ (file di luar public/ tidak akan pernah bisa diakses)
async function sajikanFile(pathname, res) {
  let relatif;
  try { relatif = path.normalize(decodeURIComponent(pathname === "/" ? "/index.html" : pathname)); } catch { relatif = ""; }
  const lengkap = path.join(FOLDER_PUBLIK, relatif);
  const jenis = JENIS_FILE[path.extname(lengkap).toLowerCase()];

  if (!lengkap.startsWith(FOLDER_PUBLIK + path.sep) || !jenis) return kirim404(res);
  try {
    const isi = await fs.readFile(lengkap);
    res.writeHead(200, { "Content-Type": jenis, "Cache-Control": "no-cache" });
    res.end(isi);
  } catch {
    kirim404(res);
  }
}

function kirim404(res) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Halaman tidak ditemukan");
}


function buatServer({ penyimpanan = penyimpananBawaan() } = {}) {
  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      pasangHeaderKeamanan(res, pathname);

      if (pathname === "/api/daftar") return await tanganiDaftar(req, res, penyimpanan);
      if (pathname.startsWith("/api/tiket/")) return await tanganiAmbilTiket(req, res, penyimpanan);
      if (pathname.startsWith("/api/")) return kirimJSON(res, 404, { sukses: false, pesan: "Alamat API tidak dikenal." });

      if (req.method !== "GET" && req.method !== "HEAD") {
        return kirimJSON(res, 405, { sukses: false, pesan: "Metode tidak didukung." });
      }
      return await sajikanFile(pathname, res);
    } catch (err) {
      console.error("Kesalahan server:", err);
      if (!res.headersSent) kirimJSON(res, 500, { sukses: false, pesan: "Terjadi kesalahan di server." });
    }
  });
}


// Jalankan hanya jika file ini dijalankan langsung (bukan saat dites)
if (require.main === module) {
  const penyimpanan = penyimpananBawaan();
  buatServer({ penyimpanan }).listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
    console.log(`Penyimpanan data: ${penyimpanan.jenis} (${penyimpanan.keterangan})`);
    console.log("Tekan Ctrl+C untuk berhenti.");
  });
}

module.exports = { buatServer, periksaPendaftaran, HARGA_TIKET, MAKS_TIKET };
