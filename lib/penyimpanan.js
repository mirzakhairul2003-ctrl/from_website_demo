// =========================================================
// Penyimpanan pendaftaran. Dipilih otomatis:
//
//   1. Redis (Upstash) : jika variabel KV_REST_API_URL + KV_REST_API_TOKEN
//      (atau UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) diisi.
//      → dipakai di Vercel. Diakses lewat REST API dengan fetch, tanpa library.
//   2. Belum diatur    : jika berjalan di Vercel tapi Redis belum dihubungkan.
//      → pendaftaran DITOLAK dengan pesan jelas (bukan disimpan ke tempat yang akan hilang).
//   3. File lokal      : selain itu (komputer sendiri) → data/pendaftaran.json.
//
// Setiap penyimpanan punya dua fungsi:
//   simpan(data)  → simpan pendaftaran baru, hasilnya catatan lengkap + kode tiket unik
//   ambil(kode)   → catatan pendaftaran, atau null jika tidak ada
// =========================================================

const fs = require("node:fs/promises");
const path = require("node:path");
const { buatKodeTiket, buatCatatanPendaftaran } = require("./aturan");

const FILE_DATA_BAWAAN = path.join(__dirname, "..", "data", "pendaftaran.json");
const MAKS_PERCOBAAN_KODE = 20;   // peluang kode kembar sangat kecil; ini hanya pengaman


// ---------- 1. File lokal ----------
function penyimpananFile(fileData = FILE_DATA_BAWAAN) {
  async function bacaSemua() {
    try {
      return JSON.parse(await fs.readFile(fileData, "utf8"));
    } catch (err) {
      if (err.code === "ENOENT") return [];
      throw err;
    }
  }

  // Tulis ke file sementara lalu ganti nama, agar file tidak rusak jika terputus di tengah
  async function tulisSemua(daftar) {
    await fs.mkdir(path.dirname(fileData), { recursive: true });
    const fileSementara = fileData + ".tmp";
    await fs.writeFile(fileSementara, JSON.stringify(daftar, null, 2), "utf8");
    await fs.rename(fileSementara, fileData);
  }

  // Antrean: pendaftaran diproses satu per satu agar tidak saling menimpa
  let antrean = Promise.resolve();
  const berurutan = (tugas) => {
    const hasil = antrean.then(tugas);
    antrean = hasil.catch(() => {});
    return hasil;
  };

  return {
    jenis: "file",
    keterangan: fileData,

    simpan: (data) => berurutan(async () => {
      const semua = await bacaSemua();
      const kodeTerpakai = new Set(semua.map((p) => p.kodeTiket));
      let kode;
      do { kode = buatKodeTiket(); } while (kodeTerpakai.has(kode));

      const catatan = buatCatatanPendaftaran(kode, data);
      semua.push(catatan);
      await tulisSemua(semua);
      return catatan;
    }),

    ambil: async (kode) => (await bacaSemua()).find((p) => p.kodeTiket === kode) ?? null,
  };
}


// ---------- 2. Redis (Upstash REST API) ----------
function penyimpananRedis({ url, token, fetchFn = fetch }) {
  // Satu perintah Redis, mis. ["GET", "tiket:WCC-ABC234"]
  async function perintah(...args) {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    const isi = await res.json().catch(() => ({}));
    if (!res.ok || isi.error) {
      throw new Error(`Perintah Redis ${args[0]} gagal: ${isi.error || res.status}`);
    }
    return isi.result;
  }

  const kunciTiket = (kode) => `tiket:${kode}`;

  return {
    jenis: "redis",
    keterangan: new URL(url).host,

    async simpan(data) {
      for (let i = 0; i < MAKS_PERCOBAAN_KODE; i++) {
        const catatan = buatCatatanPendaftaran(buatKodeTiket(), data);
        // NX = hanya simpan jika kode BELUM ada → keunikan dijamin Redis, aman walau banyak pendaftar bersamaan
        const hasil = await perintah("SET", kunciTiket(catatan.kodeTiket), JSON.stringify(catatan), "NX");
        if (hasil === "OK") {
          await perintah("RPUSH", "pendaftaran", catatan.kodeTiket);   // daftar semua kode, untuk panitia
          return catatan;
        }
      }
      throw new Error("Gagal membuat kode tiket unik.");
    },

    async ambil(kode) {
      const isi = await perintah("GET", kunciTiket(kode));
      return isi ? JSON.parse(isi) : null;
    },
  };
}


// ---------- 3. Belum diatur (di Vercel tanpa Redis) ----------
function penyimpananBelumDiatur() {
  const gagal = async () => {
    console.error(
      "[penyimpanan] Redis belum dihubungkan. Di dashboard Vercel: Storage → Upstash (Redis) → Connect ke proyek ini, lalu deploy ulang."
    );
    throw Object.assign(new Error("Pendaftaran sedang tidak tersedia. Silakan coba lagi nanti atau hubungi panitia."), { status: 503 });
  };
  return { jenis: "belum-diatur", keterangan: "-", simpan: gagal, ambil: gagal };
}


// ---------- Pemilihan otomatis ----------
function pilihPenyimpanan(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;

  if (url && token) return penyimpananRedis({ url, token });
  if (env.VERCEL) return penyimpananBelumDiatur();
  return penyimpananFile(env.FILE_DATA || FILE_DATA_BAWAAN);
}

// Satu penyimpanan untuk seluruh proses (agar antrean file berlaku untuk semua permintaan)
let penyimpananAktif = null;
function penyimpananBawaan() {
  penyimpananAktif ??= pilihPenyimpanan();
  return penyimpananAktif;
}

module.exports = {
  penyimpananFile,
  penyimpananRedis,
  penyimpananBelumDiatur,
  pilihPenyimpanan,
  penyimpananBawaan,
  FILE_DATA_BAWAAN,
};
