// =========================================================
// Penangan API, dipakai bersama oleh:
//   - server lokal  : server.js
//   - Vercel        : api/daftar.js dan api/tiket/[kode].js
//
//   POST /api/daftar        → simpan pendaftaran, balas dengan kode tiket unik
//   GET  /api/tiket/<kode>  → data satu tiket untuk halaman e-tiket (tanpa email)
// =========================================================

const { periksaPendaftaran, rapikanKodeTiket } = require("./aturan");

const MAKS_UKURAN_DATA = 10 * 1024;   // tolak kiriman lebih dari 10 KB


// ---------- Alat bantu HTTP ----------

function kirimJSON(res, status, isi) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");   // data pendaftaran jangan disimpan di cache
  res.end(JSON.stringify(isi));
}

const galat = (status, pesan) => Object.assign(new Error(pesan), { status });

// Ubah teks JSON menjadi objek; tolak jika bukan objek biasa
function uraiJSON(teks) {
  try {
    const isi = JSON.parse(teks);
    if (isi !== null && typeof isi === "object" && !Array.isArray(isi)) return isi;
  } catch { /* lanjut ke galat di bawah */ }
  throw galat(400, "Format data tidak valid.");
}

// Baca isi kiriman JSON.
// Di Vercel, isi kiriman biasanya sudah dibaca menjadi req.body; di server lokal dibaca dari aliran data.
async function bacaBodyJSON(req) {
  if (Number(req.headers["content-length"]) > MAKS_UKURAN_DATA) throw galat(413, "Data terlalu besar.");

  if ("body" in req) {
    let body;
    try { body = req.body; } catch { throw galat(400, "Format data tidak valid."); }   // JSON rusak di Vercel
    if (typeof body === "string" || Buffer.isBuffer(body)) {
      if (body.length > MAKS_UKURAN_DATA) throw galat(413, "Data terlalu besar.");
      return uraiJSON(body.toString("utf8"));
    }
    if (body !== undefined) {
      if (JSON.stringify(body).length > MAKS_UKURAN_DATA) throw galat(413, "Data terlalu besar.");
      return uraiJSON(JSON.stringify(body));
    }
  }

  return new Promise((resolve, reject) => {
    let ukuran = 0;
    let kebesaran = false;
    const potongan = [];
    req.on("data", (chunk) => {
      if (kebesaran) return;   // sisa kiriman dibuang, tidak disimpan di memori
      ukuran += chunk.length;
      if (ukuran > MAKS_UKURAN_DATA) {
        kebesaran = true;
        reject(galat(413, "Data terlalu besar."));
        return;
      }
      potongan.push(chunk);
    });
    req.on("end", () => {
      if (kebesaran) return;
      try { resolve(uraiJSON(Buffer.concat(potongan).toString("utf8"))); } catch (err) { reject(err); }
    });
    req.on("error", reject);
  });
}

// Hanya izinkan satu metode HTTP; hasil false jika metode salah (balasan sudah dikirim)
function cekMetode(req, res, metode) {
  if (req.method === metode) return true;
  res.setHeader("Allow", metode);
  kirimJSON(res, 405, { sukses: false, pesan: `Gunakan metode ${metode}.` });
  return false;
}

// Balas kesalahan tak terduga dengan rapi, tanpa membocorkan detail ke pengguna
function tanganiGalat(res, err) {
  if (err.status) return kirimJSON(res, err.status, { sukses: false, pesan: err.message });
  console.error("Kesalahan server:", err);
  return kirimJSON(res, 500, { sukses: false, pesan: "Terjadi kesalahan di server. Silakan coba lagi." });
}


// ---------- POST /api/daftar ----------
async function tanganiDaftar(req, res, penyimpanan) {
  try {
    if (!cekMetode(req, res, "POST")) return;
    if (!(req.headers["content-type"] || "").includes("application/json")) {
      return kirimJSON(res, 415, { sukses: false, pesan: "Data harus dikirim dalam format JSON." });
    }

    let body;
    try {
      body = await bacaBodyJSON(req);
    } catch (err) {
      if (err.status === 413) res.setHeader("Connection", "close");
      throw err;
    }

    const { data, errors } = periksaPendaftaran(body);
    if (errors) {
      return kirimJSON(res, 400, { sukses: false, pesan: "Periksa kembali isian form.", errors });
    }

    const catatan = await penyimpanan.simpan(data);
    kirimJSON(res, 201, { sukses: true, pesan: "Pendaftaran berhasil.", ...catatan });
  } catch (err) {
    tanganiGalat(res, err);
  }
}


// ---------- GET /api/tiket/<kode> ----------
// Email sengaja TIDAK dikirim, karena siapa pun yang tahu kodenya bisa membuka halaman e-tiket.
async function tanganiAmbilTiket(req, res, penyimpanan) {
  try {
    if (!cekMetode(req, res, "GET")) return;

    const { pathname } = new URL(req.url, "http://localhost");
    const kode = rapikanKodeTiket(pathname.split("/").pop());
    if (!kode) return kirimJSON(res, 400, { sukses: false, pesan: "Format kode tiket tidak valid." });

    const tiket = await penyimpanan.ambil(kode);
    if (!tiket) return kirimJSON(res, 404, { sukses: false, pesan: "Tiket dengan kode ini tidak ditemukan." });

    const { kodeTiket, nama, jumlah, totalHarga, waktuDaftar } = tiket;
    kirimJSON(res, 200, { sukses: true, kodeTiket, nama, jumlah, totalHarga, waktuDaftar });
  } catch (err) {
    tanganiGalat(res, err);
  }
}

module.exports = { tanganiDaftar, tanganiAmbilTiket, kirimJSON };
