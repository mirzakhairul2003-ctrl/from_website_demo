// =========================================================
// Tes otomatis: kesiapan rilis ke Vercel
//   1. Penyimpanan Redis (Upstash) — dites dengan server Upstash tiruan
//   2. Pemilihan penyimpanan otomatis (lokal / Vercel tanpa Redis / Redis)
//   3. Fungsi Vercel (api/) bekerja dengan gaya permintaan Vercel (req.body)
//   4. Header keamanan & file konfigurasi
//   5. Perintah build lolos, dan GAGAL jika ada file berbahaya di public/
//
// Cara menjalankan (dari folder proyek):   npm test
// =========================================================

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const FOLDER_SEMENTARA = fs.mkdtempSync(path.join(os.tmpdir(), "tes-rilis-"));

// Fungsi api/ memakai penyimpanan bawaan → arahkan ke file sementara agar data asli tidak tersentuh
process.env.FILE_DATA = path.join(FOLDER_SEMENTARA, "dari-fungsi-vercel.json");
delete process.env.VERCEL;

const { penyimpananRedis, pilihPenyimpanan, penyimpananBelumDiatur } = require("../lib/penyimpanan");
const { tanganiDaftar, tanganiAmbilTiket } = require("../lib/api");
const { buatServer } = require("../server");

const DATA_BENAR = { nama: "Budi Santoso", email: "budi@email.com", jumlah: 2 };

after(() => fs.rmSync(FOLDER_SEMENTARA, { recursive: true, force: true }));


// ---------- Alat bantu ----------

// Nyalakan server HTTP sementara; hasil: alamat + fungsi untuk mematikan
async function nyalakan(penangan) {
  const server = http.createServer(penangan);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { alamat: `http://127.0.0.1:${server.address().port}`, matikan: () => new Promise((r) => server.close(r)) };
}

// Server Upstash Redis tiruan (REST API): mendukung SET (dengan NX), GET, RPUSH
function upstashTiruan(tokenBenar) {
  const kunci = new Map();
  const daftar = new Map();
  const penangan = (req, res) => {
    let isi = "";
    req.on("data", (c) => (isi += c));
    req.on("end", () => {
      const balas = (status, obj) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (req.headers.authorization !== `Bearer ${tokenBenar}`) return balas(401, { error: "Unauthorized" });
      const [perintah, k, nilai, opsi] = JSON.parse(isi);
      if (perintah === "SET") {
        if (opsi === "NX" && kunci.has(k)) return balas(200, { result: null });
        kunci.set(k, nilai);
        return balas(200, { result: "OK" });
      }
      if (perintah === "GET") return balas(200, { result: kunci.get(k) ?? null });
      if (perintah === "RPUSH") {
        daftar.set(k, [...(daftar.get(k) || []), nilai]);
        return balas(200, { result: daftar.get(k).length });
      }
      return balas(400, { error: "ERR unknown command" });
    });
  };
  return { penangan, kunci, daftar };
}

async function kirimDaftar(alamat, body) {
  const res = await fetch(alamat + "/api/daftar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}


describe("Rilis 1: Penyimpanan Redis (Upstash)", () => {
  let upstash, layananRedis, situs;

  before(async () => {
    upstash = upstashTiruan("token-rahasia");
    layananRedis = await nyalakan(upstash.penangan);
    const penyimpanan = penyimpananRedis({ url: layananRedis.alamat, token: "token-rahasia" });
    situs = await nyalakan((req, res) =>
      req.url.startsWith("/api/tiket/") ? tanganiAmbilTiket(req, res, penyimpanan) : tanganiDaftar(req, res, penyimpanan));
  });
  after(async () => { await situs.matikan(); await layananRedis.matikan(); });

  test("Pendaftaran tersimpan di Redis dan bisa diambil lagi untuk e-tiket", async () => {
    const { status, data } = await kirimDaftar(situs.alamat, DATA_BENAR);
    assert.equal(status, 201);
    assert.match(data.kodeTiket, /^WCC-[A-HJ-NP-Z2-9]{6}$/);

    const tersimpan = JSON.parse(upstash.kunci.get(`tiket:${data.kodeTiket}`));
    assert.equal(tersimpan.email, "budi@email.com");
    assert.ok(upstash.daftar.get("pendaftaran").includes(data.kodeTiket), "kode masuk daftar panitia");

    const res = await fetch(`${situs.alamat}/api/tiket/${data.kodeTiket}`);
    const tiket = await res.json();
    assert.equal(res.status, 200);
    assert.equal(tiket.nama, "Budi Santoso");
    assert.equal(tiket.email, undefined, "email tidak boleh ikut terkirim");
  });

  test("20 pendaftaran bersamaan → semua tersimpan dengan kode unik", async () => {
    const sebelum = upstash.kunci.size;
    const hasil = await Promise.all(Array.from({ length: 20 }, () => kirimDaftar(situs.alamat, DATA_BENAR)));
    assert.ok(hasil.every((h) => h.status === 201));
    assert.equal(new Set(hasil.map((h) => h.data.kodeTiket)).size, 20);
    assert.equal(upstash.kunci.size - sebelum, 20);
  });

  test("Kode tiket kembar → otomatis dibuat kode lain (SET NX menolak yang kembar)", async () => {
    let panggilan = 0;
    const fetchPalsu = async (url, opsi) => {
      const [perintah] = JSON.parse(opsi.body);
      panggilan++;
      // SET pertama pura-pura kembar (null), berikutnya berhasil
      const hasil = perintah === "SET" ? (panggilan === 1 ? null : "OK") : 1;
      return { ok: true, json: async () => ({ result: hasil }) };
    };
    const catatan = await penyimpananRedis({ url: "https://contoh.upstash.io", token: "x", fetchFn: fetchPalsu }).simpan(DATA_BENAR);
    assert.match(catatan.kodeTiket, /^WCC-/);
    assert.equal(panggilan, 3, "SET (kembar) → SET (berhasil) → RPUSH");
  });

  test("Token Redis salah → pengguna mendapat pesan rapi (500), bukan error mentah", async () => {
    const penyimpanan = penyimpananRedis({ url: layananRedis.alamat, token: "token-salah" });
    const situsSalah = await nyalakan((req, res) => tanganiDaftar(req, res, penyimpanan));
    const asliConsoleError = console.error;
    console.error = () => {};   // sembunyikan log error yang memang diharapkan
    try {
      const { status, data } = await kirimDaftar(situsSalah.alamat, DATA_BENAR);
      assert.equal(status, 500);
      assert.equal(data.pesan, "Terjadi kesalahan di server. Silakan coba lagi.");
      assert.ok(!JSON.stringify(data).includes("token"), "detail rahasia tidak boleh bocor");
    } finally {
      console.error = asliConsoleError;
      await situsSalah.matikan();
    }
  });
});


describe("Rilis 2: Pemilihan penyimpanan otomatis", () => {
  test("Komputer sendiri (tanpa variabel apa pun) → file lokal", () => {
    assert.equal(pilihPenyimpanan({}).jenis, "file");
  });

  test("Variabel Vercel KV / Upstash (KV_REST_API_*) → Redis", () => {
    assert.equal(pilihPenyimpanan({ KV_REST_API_URL: "https://a.upstash.io", KV_REST_API_TOKEN: "t" }).jenis, "redis");
  });

  test("Variabel Upstash (UPSTASH_REDIS_REST_*) → Redis", () => {
    assert.equal(pilihPenyimpanan({ UPSTASH_REDIS_REST_URL: "https://a.upstash.io", UPSTASH_REDIS_REST_TOKEN: "t" }).jenis, "redis");
  });

  test("Di Vercel TANPA Redis → 'belum diatur' (tidak menyimpan ke file yang akan hilang)", () => {
    assert.equal(pilihPenyimpanan({ VERCEL: "1" }).jenis, "belum-diatur");
  });

  test("Belum diatur → pendaftar mendapat pesan ramah (503), panitia mendapat petunjuk di log", async () => {
    const penyimpanan = penyimpananBelumDiatur();
    const situs = await nyalakan((req, res) => tanganiDaftar(req, res, penyimpanan));
    const log = [];
    const asliConsoleError = console.error;
    console.error = (...a) => log.push(a.join(" "));
    try {
      const { status, data } = await kirimDaftar(situs.alamat, DATA_BENAR);
      assert.equal(status, 503);
      assert.match(data.pesan, /Pendaftaran sedang tidak tersedia/);
      assert.match(log.join("\n"), /Upstash/, "log berisi petunjuk cara memperbaiki");
    } finally {
      console.error = asliConsoleError;
      await situs.matikan();
    }
  });
});


describe("Rilis 3: Fungsi Vercel di folder api/", () => {
  const fungsiDaftar = require("../api/daftar.js");
  const fungsiTiket = require("../api/tiket/[kode].js");

  // Tiru Vercel: isi kiriman sudah dibaca menjadi req.body sebelum fungsi dipanggil
  function gayaVercel(fungsi, { bodyRusak = false } = {}) {
    return (req, res) => {
      let isi = "";
      req.on("data", (c) => (isi += c));
      req.on("end", () => {
        Object.defineProperty(req, "body", {
          get() {
            if (bodyRusak) throw new Error("Invalid JSON");   // Vercel melempar error untuk JSON rusak
            return isi ? JSON.parse(isi) : undefined;
          },
        });
        fungsi(req, res);
      });
    };
  }

  test("api/daftar.js & api/tiket/[kode].js mengekspor fungsi", () => {
    assert.equal(typeof fungsiDaftar, "function");
    assert.equal(typeof fungsiTiket, "function");
  });

  test("Alur lengkap gaya Vercel: daftar (req.body sudah diurai) → ambil e-tiket", async () => {
    const situs = await nyalakan((req, res) =>
      req.url.startsWith("/api/tiket/") ? fungsiTiket(req, res) : gayaVercel(fungsiDaftar)(req, res));
    try {
      const { status, data } = await kirimDaftar(situs.alamat, DATA_BENAR);
      assert.equal(status, 201);

      const res = await fetch(`${situs.alamat}/api/tiket/${data.kodeTiket}`);
      assert.equal(res.status, 200);
      assert.equal((await res.json()).nama, "Budi Santoso");
    } finally {
      await situs.matikan();
    }
  });

  test("Gaya Vercel: data salah tetap ditolak (400) oleh server", async () => {
    const situs = await nyalakan(gayaVercel(fungsiDaftar));
    try {
      const { status, data } = await kirimDaftar(situs.alamat, { ...DATA_BENAR, jumlah: -3 });
      assert.equal(status, 400);
      assert.equal(typeof data.errors.jumlah, "string");
    } finally {
      await situs.matikan();
    }
  });

  test("Gaya Vercel: JSON rusak → 400 (bukan 500)", async () => {
    const situs = await nyalakan(gayaVercel(fungsiDaftar, { bodyRusak: true }));
    try {
      const { status } = await kirimDaftar(situs.alamat, DATA_BENAR);
      assert.equal(status, 400);
    } finally {
      await situs.matikan();
    }
  });
});


describe("Rilis 4: Header keamanan & file konfigurasi", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

  test("vercel.json: folder hasil 'public', perintah build 'npm run build'", () => {
    assert.equal(vercel.outputDirectory, "public");
    assert.equal(vercel.buildCommand, "npm run build");
  });

  test("package.json: punya skrip build/start/test, versi Node, dan tidak ada dependensi yang hilang", () => {
    assert.ok(pkg.scripts.build && pkg.scripts.start && pkg.scripts.test);
    assert.ok(pkg.engines?.node, "versi Node ditentukan");
    for (const nama of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
      assert.ok(fs.existsSync(path.join(ROOT, "node_modules", nama)), `dependensi ${nama} terpasang`);
    }
  });

  test("Kode server & fungsi tidak memakai library di luar bawaan Node (tidak perlu dependensi produksi)", () => {
    const fileServer = ["server.js", "api/daftar.js", "api/tiket/[kode].js", "lib/aturan.js", "lib/api.js", "lib/penyimpanan.js"];
    for (const file of fileServer) {
      const isi = fs.readFileSync(path.join(ROOT, file), "utf8");
      for (const [, modul] of isi.matchAll(/require\("([^"]+)"\)/g)) {
        assert.ok(modul.startsWith("node:") || modul.startsWith("."), `${file} memakai "${modul}"`);
      }
    }
  });

  test(".vercelignore & .gitignore: data pribadi tidak ikut diunggah", () => {
    assert.match(fs.readFileSync(path.join(ROOT, ".vercelignore"), "utf8"), /^data\/$/m);
    assert.match(fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8"), /^data\/$/m);
  });

  test("Semua file CSS/JS yang dipanggil halaman HTML benar-benar ada di public/", () => {
    for (const halaman of ["index.html", "tiket.html"]) {
      const html = fs.readFileSync(path.join(ROOT, "public", halaman), "utf8");
      for (const [, alamat] of html.matchAll(/(?:href|src)="([^"#:]+\.(?:css|js))"/g)) {
        assert.ok(fs.existsSync(path.join(ROOT, "public", alamat)), `${halaman} memanggil ${alamat}`);
      }
    }
  });

  test("Server lokal memasang header keamanan yang sama dengan vercel.json", async () => {
    const situs = await nyalakan(buatServer().listeners("request")[0]);
    try {
      const halaman = await fetch(situs.alamat + "/");
      assert.match(halaman.headers.get("content-security-policy"), /img-src 'self' data: https:\/\/api\.qrserver\.com/);
      assert.equal(halaman.headers.get("x-content-type-options"), "nosniff");
      assert.equal(halaman.headers.get("x-frame-options"), "DENY");

      const api = await fetch(situs.alamat + "/api/tiket/WCC-ZZZZZZ");
      assert.equal(api.headers.get("cache-control"), "no-store");
    } finally {
      await situs.matikan();
    }
  });
});


describe("Rilis 5: Perintah build", () => {
  const jalankanBuild = () => spawnSync(process.execPath, [path.join(ROOT, "scripts", "build.js")], { encoding: "utf8" });

  test("npm run build → berhasil tanpa error", () => {
    const hasil = jalankanBuild();
    assert.equal(hasil.status, 0, hasil.stderr);
    assert.match(hasil.stdout, /Build berhasil/);
  });

  test("Ada file data di public/ (bisa bocor ke umum) → build GAGAL", () => {
    const fileBocor = path.join(ROOT, "public", "bocor-tes.json");
    fs.writeFileSync(fileBocor, "[]");
    try {
      const hasil = jalankanBuild();
      assert.equal(hasil.status, 1);
      assert.match(hasil.stderr, /bocor-tes\.json/);
    } finally {
      fs.rmSync(fileBocor, { force: true });
    }
  });
});
