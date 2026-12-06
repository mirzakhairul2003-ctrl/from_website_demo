// =========================================================
// Tes otomatis: API server  POST /api/daftar
//
// Menyalakan server.js SUNGGUHAN di port acak, dengan file data sementara
// (file data asli di folder data/ tidak disentuh), lalu mengirim permintaan HTTP.
//
// Cara menjalankan (dari folder proyek):   npm test
// =========================================================

const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buatServer, HARGA_TIKET, MAKS_TIKET } = require("../server");
const { penyimpananFile } = require("../lib/penyimpanan");

const FOLDER_SEMENTARA = fs.mkdtempSync(path.join(os.tmpdir(), "tes-api-"));
const FILE_DATA = path.join(FOLDER_SEMENTARA, "pendaftaran.json");
let server;
let alamat;

before(async () => {
  server = buatServer({ penyimpanan: penyimpananFile(FILE_DATA) });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  alamat = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  fs.rmSync(FOLDER_SEMENTARA, { recursive: true, force: true });
});

// Mulai setiap tes dengan file data kosong
beforeEach(() => fs.rmSync(FILE_DATA, { force: true }));


// ---------- Alat bantu ----------
async function daftar(body, { contentType = "application/json", mentah = false } = {}) {
  const res = await fetch(alamat + "/api/daftar", {
    method: "POST",
    headers: { "Content-Type": contentType },
    body: mentah ? body : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

const bacaFileData = () => (fs.existsSync(FILE_DATA) ? JSON.parse(fs.readFileSync(FILE_DATA, "utf8")) : []);
const DATA_BENAR = { nama: "Budi Santoso", email: "budi@email.com", jumlah: 2 };


describe("API 1: Pendaftaran yang benar", () => {
  test("Dibalas sukses (201) dengan kode tiket unik & total yang benar", async () => {
    const { status, data } = await daftar(DATA_BENAR);

    assert.equal(status, 201);
    assert.equal(data.sukses, true);
    assert.match(data.kodeTiket, /^WCC-[A-HJ-NP-Z2-9]{6}$/, "format kode: WCC-XXXXXX");
    assert.equal(data.nama, "Budi Santoso");
    assert.equal(data.jumlah, 2);
    assert.equal(data.totalHarga, 100000);
  });

  test("Data BENAR-BENAR tersimpan di file data", async () => {
    const { data } = await daftar(DATA_BENAR);
    const isiFile = bacaFileData();

    assert.equal(isiFile.length, 1);
    assert.equal(isiFile[0].kodeTiket, data.kodeTiket);
    assert.equal(isiFile[0].nama, "Budi Santoso");
    assert.equal(isiFile[0].email, "budi@email.com");
    assert.equal(isiFile[0].jumlah, 2);
    assert.equal(isiFile[0].totalHarga, 100000);
    assert.ok(!Number.isNaN(Date.parse(isiFile[0].waktuDaftar)), "ada waktu pendaftaran");
  });

  test("Spasi di awal/akhir nama & email dibuang sebelum disimpan", async () => {
    await daftar({ nama: "  Budi Santoso  ", email: " budi@email.com ", jumlah: 1 });
    const [tersimpan] = bacaFileData();
    assert.equal(tersimpan.nama, "Budi Santoso");
    assert.equal(tersimpan.email, "budi@email.com");
  });

  test("Banyak pendaftaran sekaligus (20 bersamaan) → semua tersimpan, kode tiket tidak ada yang kembar", async () => {
    const hasil = await Promise.all(
      Array.from({ length: 20 }, (_, i) => daftar({ ...DATA_BENAR, nama: `Peserta ${i + 1}` }))
    );
    assert.ok(hasil.every((h) => h.status === 201));

    const isiFile = bacaFileData();
    assert.equal(isiFile.length, 20, "tidak boleh ada pendaftaran yang hilang");
    assert.equal(new Set(isiFile.map((p) => p.kodeTiket)).size, 20, "kode tiket harus unik");
  });
});


describe("API 2: Server menolak data yang salah (tidak percaya begitu saja pada browser)", () => {
  const kasus = [
    ["nama kosong", { ...DATA_BENAR, nama: "" }, "nama"],
    ["nama hanya spasi", { ...DATA_BENAR, nama: "   " }, "nama"],
    ["nama terlalu panjang", { ...DATA_BENAR, nama: "A".repeat(101) }, "nama"],
    ["email kosong", { ...DATA_BENAR, email: "" }, "email"],
    ['email "abc"', { ...DATA_BENAR, email: "abc" }, "email"],
    ["jumlah minus", { ...DATA_BENAR, jumlah: -3 }, "jumlah"],
    ["jumlah nol", { ...DATA_BENAR, jumlah: 0 }, "jumlah"],
    ["jumlah sangat besar", { ...DATA_BENAR, jumlah: 999999 }, "jumlah"],
    ["jumlah desimal", { ...DATA_BENAR, jumlah: 2.5 }, "jumlah"],
    ["jumlah berupa teks", { ...DATA_BENAR, jumlah: "dua" }, "jumlah"],
    ["jumlah tidak dikirim", { nama: "Budi Santoso", email: "budi@email.com" }, "jumlah"],
  ];

  for (const [nama, body, kolom] of kasus) {
    test(`${nama} → ditolak (400) dengan pesan di kolom "${kolom}", tidak disimpan`, async () => {
      const { status, data } = await daftar(body);
      assert.equal(status, 400);
      assert.equal(data.sukses, false);
      assert.equal(typeof data.errors[kolom], "string");
      assert.equal(bacaFileData().length, 0, "data salah tidak boleh tersimpan");
    });
  }

  test("Bukan JSON yang valid → ditolak (400)", async () => {
    const { status } = await daftar("{ini bukan json", { mentah: true });
    assert.equal(status, 400);
    assert.equal(bacaFileData().length, 0);
  });

  test("Bukan format JSON (mis. form biasa) → ditolak (415)", async () => {
    const { status } = await daftar("nama=Budi", { contentType: "application/x-www-form-urlencoded", mentah: true });
    assert.equal(status, 415);
  });

  test("Kiriman raksasa (> 10 KB) → ditolak (413)", async () => {
    const { status, data } = await daftar({ ...DATA_BENAR, nama: "A".repeat(20000) });
    assert.equal(status, 413);
    assert.equal(data.sukses, false);
    assert.equal(bacaFileData().length, 0);
  });

  test("GET /api/daftar (bukan POST) → ditolak (405)", async () => {
    const res = await fetch(alamat + "/api/daftar");
    assert.equal(res.status, 405);
  });
});


describe("API 2b: Mengambil data e-tiket  GET /api/tiket/<kode>", () => {
  test("Kode yang ada → 200 dengan nama, jumlah, kode & total (tanpa email)", async () => {
    const { data: daftarBaru } = await daftar(DATA_BENAR);
    const res = await fetch(`${alamat}/api/tiket/${daftarBaru.kodeTiket}`);
    const data = await res.json();

    assert.equal(res.status, 200);
    assert.equal(data.kodeTiket, daftarBaru.kodeTiket);
    assert.equal(data.nama, "Budi Santoso");
    assert.equal(data.jumlah, 2);
    assert.equal(data.totalHarga, 100000);
    assert.equal(data.email, undefined, "email tidak boleh ikut terkirim");
  });

  test("Kode huruf kecil tetap ditemukan", async () => {
    const { data: daftarBaru } = await daftar(DATA_BENAR);
    const res = await fetch(`${alamat}/api/tiket/${daftarBaru.kodeTiket.toLowerCase()}`);
    assert.equal(res.status, 200);
  });

  test("Kode yang tidak ada → 404", async () => {
    const res = await fetch(`${alamat}/api/tiket/WCC-ZZZZZZ`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).sukses, false);
  });

  for (const kodeAneh of ["ngawur", "WCC-12", "WCC-ABC234X", "%E0%A4%A", "..%2F..%2Fdata"]) {
    test(`Kode aneh "${kodeAneh}" → 400`, async () => {
      const res = await fetch(`${alamat}/api/tiket/${kodeAneh}`);
      assert.equal(res.status, 400);
    });
  }

  test("POST /api/tiket/... (bukan GET) → 405", async () => {
    const res = await fetch(`${alamat}/api/tiket/WCC-ZZZZZZ`, { method: "POST" });
    assert.equal(res.status, 405);
  });
});


describe("API 3: Server menyajikan halaman, tapi menyembunyikan file rahasia", () => {
  for (const [jalur, jenis] of [["/", "text/html"], ["/tiket.html", "text/html"], ["/css/style.css", "text/css"], ["/css/tiket.css", "text/css"], ["/js/script.js", "text/javascript"], ["/js/tiket.js", "text/javascript"]]) {
    test(`GET ${jalur} → 200 (${jenis})`, async () => {
      const res = await fetch(alamat + jalur);
      assert.equal(res.status, 200);
      assert.ok(res.headers.get("content-type").startsWith(jenis));
    });
  }

  for (const jalur of ["/data/pendaftaran.json", "/server.js", "/package.json", "/tests/api-daftar.test.js", "/..%2Fserver.js", "/%2e%2e/%2e%2e/Windows/win.ini"]) {
    test(`GET ${jalur} → 404 (tidak boleh diintip)`, async () => {
      const res = await fetch(alamat + jalur);
      assert.equal(res.status, 404);
    });
  }
});


describe("API 4: Pengaturan server & halaman sama", () => {
  test("Harga & batas tiket di server.js sama dengan di js/script.js", () => {
    const script = fs.readFileSync(path.join(__dirname, "..", "public", "js", "script.js"), "utf8");
    assert.equal(Number(script.match(/const HARGA_TIKET = (\d+)/)[1]), HARGA_TIKET);
    assert.equal(Number(script.match(/const MAKS_TIKET = (\d+)/)[1]), MAKS_TIKET);
  });
});
