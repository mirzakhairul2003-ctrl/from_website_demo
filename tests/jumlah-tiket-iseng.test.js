// =========================================================
// Tes otomatis: pengguna iseng di kolom "Jumlah Tiket"
//
// Memastikan isian tidak wajar (minus, huruf, angka raksasa, desimal, kosong)
// SELALU ditolak dengan pesan yang ramah, tidak menghasilkan total aneh,
// dan tidak pernah membuat pendaftaran "berhasil".
//
// Cara menjalankan (dari folder proyek):   npm test
// =========================================================

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { bukaHalaman } = require("./bantuan-halaman");

const PESAN = {
  minus: "Minimal beli 1 tiket, ya.",
  huruf: "Jumlah tiket hanya boleh berisi angka, ya.",
  kebesaran: "Maksimal 5 tiket per pendaftaran. Butuh lebih? Silakan hubungi panitia.",
  desimal: "Tiket tidak bisa dibeli setengah 🙂 Isi angka bulat, misalnya 2.",
  kosong: "Jumlah tiket belum diisi. Isi angka 1 sampai 5.",
};

// Halaman dengan Nama & Email sudah benar, jadi yang diuji hanya Jumlah Tiket
function halamanSiapUji() {
  const hal = bukaHalaman();
  hal.isi("nama", "Budi Santoso");
  hal.isi("email", "budi@email.com");
  return hal;
}

// Pemeriksaan yang sama untuk setiap isian tidak wajar
async function pastikanDitolak(hal, pesanYangDiharapkan) {
  // 1) Langsung ditegur saat mengetik (sebelum tombol ditekan)
  assert.equal(hal.pesanError("jumlah"), pesanYangDiharapkan, "pesan saat mengetik");
  assert.equal(hal.totalHarga(), "Rp0", "total tidak boleh minus/aneh");

  // 2) Tetap ditolak saat "Beli Tiket" diklik
  await hal.klikBeliTiket();
  assert.equal(hal.pesanError("jumlah"), pesanYangDiharapkan, "pesan setelah klik Beli Tiket");
  assert.ok(hal.adaTandaMerah("jumlah"), "kolom harus bergaris merah");
  assert.equal(hal.pesanSuksesTerlihat(), false, "pendaftaran tidak boleh berhasil");
  assert.equal(hal.dataTerkirim(), false, "data tidak boleh terkirim");
}


describe("Iseng 1: Angka minus atau nol", () => {
  for (const nilai of ["-1", "-3", "-999", "0"]) {
    test(`Jumlah Tiket "${nilai}" → ditolak: "${PESAN.minus}"`, async () => {
      const hal = halamanSiapUji();
      hal.isi("jumlah", nilai);
      await pastikanDitolak(hal, PESAN.minus);
    });
  }

  test('Menekan tombol "-" di keyboard → ditolak langsung, dengan pesan ramah', async () => {
    const hal = halamanSiapUji();
    assert.equal(hal.tekanTombol("jumlah", "-"), true, "tombol minus harus ditolak");
    assert.equal(hal.pesanError("jumlah"), PESAN.minus);
  });
});


describe("Iseng 2: Huruf dan simbol", () => {
  test('Isian bukan angka (mis. ditempel "abc" atau "2e") → ditolak: "hanya boleh angka"', async () => {
    const hal = halamanSiapUji();
    hal.isiBukanAngka("jumlah");
    await pastikanDitolak(hal, PESAN.huruf);
  });

  for (const tombol of ["a", "x", "Z", "e", "E", "+", "@", " "]) {
    test(`Menekan tombol "${tombol}" → ditolak, muncul pesan "hanya boleh angka"`, async () => {
      const hal = halamanSiapUji();
      assert.equal(hal.tekanTombol("jumlah", tombol), true, "tombol harus ditolak");
      assert.equal(hal.pesanError("jumlah"), PESAN.huruf);
    });
  }
});


describe("Iseng 3: Angka sangat besar", () => {
  for (const nilai of ["6", "100", "99999999999999999999999", "1e21"]) {
    test(`Jumlah Tiket "${nilai}" → ditolak: "Maksimal 5 tiket…"`, async () => {
      const hal = halamanSiapUji();
      hal.isi("jumlah", nilai);
      await pastikanDitolak(hal, PESAN.kebesaran);
    });
  }

  // Angka di luar batas komputer (mis. 1e400) dianggap browser sebagai "bukan angka":
  // .value dikosongkan & badInput = true (sudah dicek langsung di Chrome).
  test('Jumlah Tiket "1e400" (di luar batas angka) → ditolak sebagai "bukan angka"', async () => {
    const hal = halamanSiapUji();
    hal.isiBukanAngka("jumlah");
    await pastikanDitolak(hal, PESAN.huruf);
  });
});


describe("Iseng 4: Angka desimal & kolom kosong", () => {
  for (const nilai of ["2.5", "4.99"]) {
    test(`Jumlah Tiket "${nilai}" → ditolak: "Tiket tidak bisa dibeli setengah…"`, async () => {
      const hal = halamanSiapUji();
      hal.isi("jumlah", nilai);
      await pastikanDitolak(hal, PESAN.desimal);
    });
  }

  for (const tombol of [".", ","]) {
    test(`Menekan tombol "${tombol}" → ditolak langsung`, async () => {
      const hal = halamanSiapUji();
      assert.equal(hal.tekanTombol("jumlah", tombol), true);
      assert.equal(hal.pesanError("jumlah"), PESAN.desimal);
    });
  }

  test("Kolom dikosongkan → tidak langsung ditegur saat mengetik, tapi ditolak saat Beli Tiket diklik", async () => {
    const hal = halamanSiapUji();
    hal.isi("jumlah", "");
    assert.equal(hal.pesanError("jumlah"), "", "jangan menegur saat pengguna baru menghapus");
    assert.equal(hal.totalHarga(), "Rp0");

    await hal.klikBeliTiket();
    assert.equal(hal.pesanError("jumlah"), PESAN.kosong);
    assert.equal(hal.pesanSuksesTerlihat(), false);
    assert.equal(hal.dataTerkirim(), false);
  });
});


describe("Iseng 5: Tombol normal tetap bisa dipakai", () => {
  for (const tombol of ["0", "3", "9", "Backspace", "Delete", "ArrowUp", "ArrowDown", "Tab"]) {
    test(`Tombol "${tombol}" tidak ditolak`, async () => {
      const hal = halamanSiapUji();
      assert.equal(hal.tekanTombol("jumlah", tombol), false);
      assert.equal(hal.pesanError("jumlah"), "");
    });
  }

  test("Ctrl+V (tempel) tidak diblokir; isinya tetap dicek setelah ditempel", async () => {
    const hal = halamanSiapUji();
    assert.equal(hal.tekanTombol("jumlah", "v", { ctrlKey: true }), false);
    hal.isi("jumlah", "-5");   // pura-pura yang ditempel adalah "-5"
    assert.equal(hal.pesanError("jumlah"), PESAN.minus);
  });
});


describe("Iseng 6: Setelah iseng, pengguna memperbaiki isiannya", () => {
  test("Isi -3 → diperbaiki jadi 3 → error hilang, total Rp150.000, pendaftaran berhasil", async () => {
    const hal = halamanSiapUji();
    hal.isi("jumlah", "-3");
    assert.equal(hal.pesanError("jumlah"), PESAN.minus);

    hal.isi("jumlah", "3");
    assert.equal(hal.pesanError("jumlah"), "", "error harus hilang setelah diperbaiki");
    assert.equal(hal.adaTandaMerah("jumlah"), false);
    assert.equal(hal.totalHarga(), "Rp150.000");

    await hal.klikBeliTiket();
    assert.ok(hal.pesanSuksesTerlihat());
    assert.match(hal.teksPesanSukses(), /3 tiket \(Rp150\.000\)/);
  });
});
