// =========================================================
// Tes otomatis: alur e-tiket
//   - Setelah "Beli Tiket" berhasil, pengguna diarahkan ke halaman e-tiket
//   - Halaman e-tiket menampilkan nama, jumlah, kode tiket, dan QR code
//   - Kode salah / tidak ditemukan / server mati / QR gagal → pesan ramah
//
// Cara menjalankan (dari folder proyek):   npm test
// =========================================================

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { bukaHalaman, bukaHalamanTiket } = require("./bantuan-halaman");


describe("E-tiket 1: Dari form ke halaman e-tiket", () => {
  test("Setelah Beli Tiket berhasil → langsung pindah ke tiket.html?kode=<kode>", async () => {
    const hal = bukaHalaman();
    hal.isi("nama", "Budi Santoso");
    hal.isi("email", "budi@email.com");
    hal.isi("jumlah", "2");
    await hal.klikBeliTiket();

    assert.equal(hal.jumlahPindahHalaman(), 1, "halaman harus berpindah ke e-tiket");
    // Tautan cadangan menuju e-tiket yang sama
    assert.equal(hal.$("#tautanETiket").getAttribute("href"), "tiket.html?kode=WCC-TES123");
  });

  test("Jika pendaftaran gagal → TIDAK pindah ke halaman e-tiket", async () => {
    const hal = bukaHalaman({ server: "mati" });
    hal.isi("nama", "Budi Santoso");
    hal.isi("email", "budi@email.com");
    await hal.klikBeliTiket();

    assert.equal(hal.jumlahPindahHalaman(), 0);
  });

  test("Isian salah → TIDAK pindah ke halaman e-tiket", async () => {
    const hal = bukaHalaman();
    await hal.klikBeliTiket();
    assert.equal(hal.jumlahPindahHalaman(), 0);
  });
});


describe("E-tiket 2: Isi halaman e-tiket", () => {
  test("Menampilkan nama pendaftar, jumlah tiket, kode tiket, dan total", async () => {
    const hal = await bukaHalamanTiket({ query: "?kode=WCC-ABC234" });

    assert.ok(hal.terlihat("eTiket"), "e-tiket harus tampil");
    assert.equal(hal.teks("tiketNama"), "Siti Rahmawati");
    assert.equal(hal.teks("tiketJumlah"), "3 tiket");
    assert.equal(hal.teks("tiketKode"), "WCC-ABC234");
    assert.equal(hal.teks("tiketTotal"), "Rp150.000");
    assert.equal(hal.teks("tiketJumlahFooter"), "3 orang");
    assert.equal(hal.permintaan[0], "/api/tiket/WCC-ABC234", "data diambil dari API server");
  });

  test("Gambar QR code memakai api.qrserver.com dan HANYA berisi kode tiket", async () => {
    const hal = await bukaHalamanTiket({ query: "?kode=WCC-ABC234" });
    const qr = new URL(hal.$("#tiketQr").src);

    assert.equal(qr.origin + qr.pathname, "https://api.qrserver.com/v1/create-qr-code/");
    assert.equal(qr.searchParams.get("data"), "WCC-ABC234");
    assert.equal(qr.searchParams.get("size"), "300x300");
    assert.ok(!qr.search.includes("Siti"), "nama tidak boleh dikirim ke layanan QR");
    assert.match(hal.$("#tiketQr").alt, /WCC-ABC234/, "gambar QR punya teks alternatif");
  });

  test("Kode di alamat ditulis huruf kecil → tetap dikenali", async () => {
    const hal = await bukaHalamanTiket({ query: "?kode=wcc-abc234" });
    assert.ok(hal.terlihat("eTiket"));
    assert.equal(hal.teks("tiketKode"), "WCC-ABC234");
  });

  test("Judul tab browser berisi kode tiket (memudahkan dicari/disimpan)", async () => {
    const hal = await bukaHalamanTiket({ query: "?kode=WCC-ABC234" });
    assert.match(hal.window.document.title, /WCC-ABC234/);
  });

  test('Tombol "Cetak / Simpan PDF" membuka jendela cetak', async () => {
    const hal = await bukaHalamanTiket({ query: "?kode=WCC-ABC234" });
    hal.$("#tombolCetak").click();
    assert.equal(hal.jumlahCetak(), 1);
  });
});


describe("E-tiket 3: Saat ada masalah", () => {
  // jsdom tidak membaca file CSS, jadi aturan ini dicek langsung dari style.css.
  // Tanpa aturan ini, tombol ber-class .btn tetap tampil walau diberi atribut hidden.
  test('CSS memastikan elemen "hidden" benar-benar tersembunyi (termasuk tombol)', () => {
    const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "public", "css", "style.css"), "utf8");
    assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
  });

  test("Tanpa kode di alamat → pesan ramah, tidak menghubungi server", async () => {
    const hal = await bukaHalamanTiket({ query: "" });
    assert.equal(hal.terlihat("eTiket"), false);
    assert.match(hal.teks("statusTiket"), /Kode tiket tidak ada atau tidak valid/);
    assert.equal(hal.permintaan.length, 0);
    assert.ok(hal.terlihat("aksiTiket"), "tombol kembali tetap ada");
    assert.equal(hal.$("#tombolCetak").hidden, true, "tidak ada yang bisa dicetak");
  });

  for (const kodeAneh of ["ngawur", "WCC-123", "<script>alert(1)</script>", "WCC-ABC234-LEBIH"]) {
    test(`Kode aneh "${kodeAneh}" → ditolak, tidak menghubungi server`, async () => {
      const hal = await bukaHalamanTiket({ query: "?kode=" + encodeURIComponent(kodeAneh) });
      assert.equal(hal.terlihat("eTiket"), false);
      assert.match(hal.teks("statusTiket"), /tidak valid/);
      assert.equal(hal.permintaan.length, 0);
    });
  }

  test("Kode tidak ditemukan di server → pesan dari server tampil", async () => {
    const hal = await bukaHalamanTiket({ query: "?kode=WCC-ZZZZZZ", server: "tidakAda" });
    assert.equal(hal.terlihat("eTiket"), false);
    assert.equal(hal.teks("statusTiket"), "Tiket dengan kode ini tidak ditemukan.");
  });

  test("Server mati → pesan ramah untuk memuat ulang", async () => {
    const hal = await bukaHalamanTiket({ query: "?kode=WCC-ABC234", server: "mati" });
    assert.equal(hal.terlihat("eTiket"), false);
    assert.match(hal.teks("statusTiket"), /Tidak bisa terhubung ke server/);
  });

  test("Gambar QR gagal dimuat (mis. tanpa internet) → kode tiket tetap tampil + penjelasan", async () => {
    const hal = await bukaHalamanTiket({ query: "?kode=WCC-ABC234" });
    hal.$("#tiketQr").dispatchEvent(new hal.window.Event("error"));

    assert.ok(hal.$(".etiket-qr").classList.contains("gagal"));
    assert.match(hal.teks("tiketQrKeterangan"), /QR code gagal dimuat/);
    assert.equal(hal.teks("tiketKode"), "WCC-ABC234", "kode tiket tetap terbaca");
  });
});
