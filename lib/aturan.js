// =========================================================
// Aturan pendaftaran: harga, batas, pengecekan isian, dan kode tiket.
// Dipakai bersama oleh server lokal (server.js) dan fungsi Vercel (api/).
// =========================================================

const crypto = require("node:crypto");

const HARGA_TIKET = 50000;     // harus sama dengan HARGA_TIKET di public/js/script.js (dicek oleh tes)
const MAKS_TIKET = 5;          // harus sama dengan MAKS_TIKET di public/js/script.js (dicek oleh tes)
const MIN_PANJANG_NAMA = 3;
const MAKS_PANJANG_NAMA = 100;
const MAKS_PANJANG_EMAIL = 254;
const POLA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Kode tiket, mis. "WCC-7K3QX9" (tanpa huruf mirip seperti O/0 dan I/1)
const HURUF_KODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const POLA_KODE_TIKET = /^WCC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;


// Periksa data pendaftaran (server tidak percaya begitu saja pada browser).
// Hasil: { data } jika valid, atau { errors: { kolom: pesan } } jika tidak.
function periksaPendaftaran(body) {
  const errors = {};
  const nama = typeof body.nama === "string" ? body.nama.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const jumlah = typeof body.jumlah === "number" ? body.jumlah : Number.NaN;

  if (nama.length < MIN_PANJANG_NAMA) errors.nama = `Nama minimal ${MIN_PANJANG_NAMA} karakter.`;
  else if (nama.length > MAKS_PANJANG_NAMA) errors.nama = `Nama maksimal ${MAKS_PANJANG_NAMA} karakter.`;

  if (!POLA_EMAIL.test(email) || email.length > MAKS_PANJANG_EMAIL) {
    errors.email = "Masukkan alamat email yang valid.";
  }

  if (!Number.isInteger(jumlah) || jumlah < 1 || jumlah > MAKS_TIKET) {
    errors.jumlah = `Jumlah tiket harus angka bulat 1 sampai ${MAKS_TIKET}.`;
  }

  return Object.keys(errors).length > 0 ? { errors } : { data: { nama, email, jumlah } };
}

// Kode tiket acak baru (keunikan dijamin oleh penyimpanan)
function buatKodeTiket() {
  const acak = Array.from({ length: 6 }, () => HURUF_KODE[crypto.randomInt(HURUF_KODE.length)]);
  return "WCC-" + acak.join("");
}

// Rapikan kode dari alamat/permintaan; hasil "" jika formatnya salah
function rapikanKodeTiket(mentah) {
  let kode = "";
  try { kode = decodeURIComponent(String(mentah ?? "")).trim().toUpperCase(); } catch { /* kode rusak */ }
  return POLA_KODE_TIKET.test(kode) ? kode : "";
}

// Data lengkap satu pendaftaran yang akan disimpan
function buatCatatanPendaftaran(kodeTiket, { nama, email, jumlah }) {
  return {
    kodeTiket,
    nama,
    email,
    jumlah,
    totalHarga: jumlah * HARGA_TIKET,
    waktuDaftar: new Date().toISOString(),
  };
}

module.exports = {
  HARGA_TIKET,
  MAKS_TIKET,
  periksaPendaftaran,
  buatKodeTiket,
  rapikanKodeTiket,
  buatCatatanPendaftaran,
};
