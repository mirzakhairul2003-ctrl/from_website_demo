// =========================================================
// Tes otomatis: Form Pendaftaran Workshop Claude Code
//
// Cara menjalankan (dari folder proyek):   npm test
//
// Tes memuat index.html + js/script.js di "browser tiruan" (jsdom),
// lalu mengisi form dan menekan tombol "Beli Tiket" seperti pengguna sungguhan.
// =========================================================

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { bukaHalaman } = require("./bantuan-halaman");


// ---------- Skenario 1 ----------
describe("Skenario 1: Nama atau Email kosong saat 'Beli Tiket' diklik", () => {
  test("Nama kosong → muncul peringatan di kolom Nama, data tidak terkirim", async () => {
    const hal = bukaHalaman();
    hal.isi("email", "budi@email.com");
    hal.isi("jumlah", "1");
    await hal.klikBeliTiket();

    assert.equal(hal.pesanError("nama"), "Nama minimal 3 karakter.");
    assert.ok(hal.adaTandaMerah("nama"), "kolom Nama harus bergaris merah");
    assert.equal(hal.pesanSuksesTerlihat(), false, "pesan sukses tidak boleh muncul");
    assert.equal(hal.dataTerkirim(), false, "data tidak boleh terkirim");
  });

  test("Email kosong → muncul peringatan di kolom Email, data tidak terkirim", async () => {
    const hal = bukaHalaman();
    hal.isi("nama", "Budi Santoso");
    hal.isi("jumlah", "1");
    await hal.klikBeliTiket();

    assert.equal(hal.pesanError("email"), "Masukkan alamat email yang valid.");
    assert.ok(hal.adaTandaMerah("email"), "kolom Email harus bergaris merah");
    assert.equal(hal.pesanSuksesTerlihat(), false, "pesan sukses tidak boleh muncul");
    assert.equal(hal.dataTerkirim(), false, "data tidak boleh terkirim");
  });

  test("Nama dan Email kosong → kedua peringatan muncul bersamaan", async () => {
    const hal = bukaHalaman();
    await hal.klikBeliTiket();

    assert.notEqual(hal.pesanError("nama"), "");
    assert.notEqual(hal.pesanError("email"), "");
    assert.equal(hal.pesanSuksesTerlihat(), false);
    assert.equal(hal.dataTerkirim(), false);
  });
});


// ---------- Skenario 2 ----------
describe("Skenario 2: Perhitungan total harga", () => {
  test("Jumlah Tiket = 2 → Total Harga Rp100.000", async () => {
    const hal = bukaHalaman();
    hal.isi("jumlah", "2");
    assert.equal(hal.totalHarga(), "Rp100.000");
  });

  test("Total langsung berubah setiap Jumlah Tiket diganti (1 → 3 → 5)", async () => {
    const hal = bukaHalaman();
    assert.equal(hal.totalHarga(), "Rp50.000", "nilai awal (1 tiket)");
    hal.isi("jumlah", "3");
    assert.equal(hal.totalHarga(), "Rp150.000");
    hal.isi("jumlah", "5");
    assert.equal(hal.totalHarga(), "Rp250.000");
  });
});


// ---------- Skenario 3 ----------
describe("Skenario 3: Format Email salah", () => {
  for (const emailSalah of ["abc", "abc@", "abc@domain", "abc domain@x.com"]) {
    test(`Email "${emailSalah}" → tampil pesan error yang jelas`, async () => {
      const hal = bukaHalaman();
      hal.isi("nama", "Budi Santoso");
      hal.isi("email", emailSalah);
      hal.isi("jumlah", "1");
      await hal.klikBeliTiket();

      assert.equal(hal.pesanError("email"), "Masukkan alamat email yang valid.");
      assert.ok(hal.adaTandaMerah("email"), "kolom Email harus bergaris merah");
      assert.equal(hal.pesanSuksesTerlihat(), false);
      assert.equal(hal.dataTerkirim(), false);
    });
  }
});


// ---------- Skenario 4 ----------
describe("Skenario 4: Semua isian benar", () => {
  test("Muncul konfirmasi pendaftaran berhasil dengan detail yang benar", async () => {
    const hal = bukaHalaman();
    hal.isi("nama", "Budi Santoso");
    hal.isi("email", "budi@email.com");
    hal.isi("jumlah", "2");
    await hal.klikBeliTiket();

    assert.ok(hal.pesanSuksesTerlihat(), "pesan sukses harus muncul");
    const pesan = hal.teksPesanSukses();
    assert.match(pesan, /Terima kasih, Budi Santoso!/);
    assert.match(pesan, /2 tiket \(Rp100\.000\)/);
    assert.match(pesan, /budi@email\.com/);
    assert.match(pesan, /Kode tiket kamu: WCC-TES123/, "kode tiket dari server harus tampil");

    // Data dikirim tepat satu kali ke /api/daftar, dengan isi yang benar
    assert.equal(hal.pengiriman.length, 1);
    assert.equal(hal.pengiriman[0].url, "/api/daftar");
    assert.equal(hal.pengiriman[0].method, "POST");
    assert.deepEqual(hal.pengiriman[0].body, { nama: "Budi Santoso", email: "budi@email.com", jumlah: 2 });

    // Tidak ada pesan error yang tersisa
    for (const id of ["nama", "email", "jumlah"]) {
      assert.equal(hal.pesanError(id), "", `kolom ${id} tidak boleh ada error`);
    }
  });

  test("Setelah berhasil, form dikosongkan kembali untuk pendaftaran berikutnya", async () => {
    const hal = bukaHalaman();
    hal.isi("nama", "Budi Santoso");
    hal.isi("email", "budi@email.com");
    hal.isi("jumlah", "2");
    await hal.klikBeliTiket();

    assert.equal(hal.$("#nama").value, "");
    assert.equal(hal.$("#email").value, "");
    assert.equal(hal.$("#jumlah").value, "1");
    assert.equal(hal.totalHarga(), "Rp50.000");
  });
});


// ---------- Skenario 5: koneksi ke server ----------
describe("Skenario 5: Saat server bermasalah", () => {
  function isiFormBenar(hal) {
    hal.isi("nama", "Budi Santoso");
    hal.isi("email", "budi@email.com");
    hal.isi("jumlah", "2");
  }

  test("Server mati → muncul pesan ramah, isian TIDAK hilang (bisa dicoba lagi)", async () => {
    const hal = bukaHalaman({ server: "mati" });
    isiFormBenar(hal);
    await hal.klikBeliTiket();

    assert.ok(hal.pesanGagalTerlihat(), "pesan gagal harus muncul");
    assert.match(hal.teksPesanGagal(), /Tidak bisa terhubung ke server/);
    assert.equal(hal.pesanSuksesTerlihat(), false);
    assert.equal(hal.$("#nama").value, "Budi Santoso", "isian tidak boleh hilang");
    assert.equal(hal.tombolBeli().disabled, false, "tombol harus bisa diklik lagi");
  });

  test("Server menolak isian → pesan dari server tampil di kolom yang bermasalah", async () => {
    const hal = bukaHalaman({ server: "tolak" });
    isiFormBenar(hal);
    await hal.klikBeliTiket();

    assert.equal(hal.pesanError("email"), "Email ini ditolak server.");
    assert.ok(hal.pesanGagalTerlihat());
    assert.equal(hal.pesanSuksesTerlihat(), false);
  });

  test("Saat data sedang dikirim, tombol dikunci agar tidak terkirim dua kali", async () => {
    const hal = bukaHalaman();
    isiFormBenar(hal);
    hal.tombolBeli().click();   // klik tanpa menunggu balasan server

    assert.equal(hal.tombolBeli().disabled, true);
    assert.equal(hal.tombolBeli().textContent, "Memproses…");
    hal.tombolBeli().click();   // klik kedua saat masih memproses
    await hal.tungguBalasanServer();

    assert.equal(hal.pengiriman.length, 1, "data hanya boleh terkirim sekali");
    assert.equal(hal.tombolBeli().disabled, false);
    assert.equal(hal.tombolBeli().textContent, "Beli Tiket");
  });
});
