// =========================================================
// Workshop Claude Code — Logika form pendaftaran
//
// Isi file:
//   1. Pengaturan (harga & batas tiket, ubah di sini)
//   2. Elemen halaman yang dipakai
//   3. Fungsi bantu: hitungan & format
//   4. Fungsi bantu: membaca & mengecek isian form
//   5. Fungsi bantu: menampilkan hasil ke halaman
//   6. Mengirim pendaftaran ke API server (POST /api/daftar)
//   7. Aksi utama: saat jumlah berubah & saat "Beli Tiket" ditekan
//   8. Menyiapkan halaman saat pertama dibuka
//
// Catatan: pendaftaran disimpan oleh API (lib/api.js): lewat Vercel, atau "node server.js"
// di komputer sendiri (http://localhost:5500).
// =========================================================


// ---------- 1. Pengaturan ----------
const HARGA_TIKET = 50000;   // harga per tiket (Rupiah)
const MAKS_TIKET = 5;        // jumlah tiket maksimal per pendaftaran
const MIN_PANJANG_NAMA = 3;
const POLA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;   // bentuk sederhana: nama@domain.xx
const ALAMAT_API = "/api/daftar";                  // endpoint pendaftaran di server.js


// ---------- 2. Elemen halaman ----------
const form = document.getElementById("formTiket");
const inputNama = document.getElementById("nama");
const inputEmail = document.getElementById("email");
const inputJumlah = document.getElementById("jumlah");
const teksHargaSatuan = document.getElementById("hargaSatuan");
const teksMaksTiket = document.getElementById("maksTiket");
const teksTotal = document.getElementById("totalHarga");
const pesanSukses = document.getElementById("pesanSukses");
const pesanGagal = document.getElementById("pesanGagal");
const tombolBeli = form.querySelector(".btn-buy");


// ---------- 3. Hitungan & format ----------

// 50000 -> "Rp50.000"
function formatRupiah(angka) {
  return "Rp" + angka.toLocaleString("id-ID");
}

// Total harga untuk sejumlah tiket
function hitungTotal(jumlah) {
  return jumlah * HARGA_TIKET;
}


// ---------- 4. Membaca & mengecek isian ----------

// Periksa kolom Jumlah Tiket, termasuk isian iseng (minus, huruf, angka raksasa).
// Hasil: { jumlah: angka valid atau null, pesan: "" jika valid, atau pesan ramah jika tidak }
function periksaJumlahTiket() {
  const teks = inputJumlah.value.trim();
  const jumlah = Number(teks);
  const tolak = (pesan) => ({ jumlah: null, pesan });

  // Browser mengosongkan .value jika isinya bukan angka (mis. "2e"), dan menandainya badInput
  if (inputJumlah.validity.badInput || (teks !== "" && Number.isNaN(jumlah))) {
    return tolak("Jumlah tiket hanya boleh berisi angka, ya.");
  }
  if (teks === "") {
    return tolak(`Jumlah tiket belum diisi. Isi angka 1 sampai ${MAKS_TIKET}.`);
  }
  if (jumlah < 1) {
    return tolak("Minimal beli 1 tiket, ya.");
  }
  // Dicek sebelum "bilangan bulat" agar angka raksasa seperti 1e400 (tak terhingga) dapat pesan ini
  if (jumlah > MAKS_TIKET) {
    return tolak(`Maksimal ${MAKS_TIKET} tiket per pendaftaran. Butuh lebih? Silakan hubungi panitia.`);
  }
  if (!Number.isInteger(jumlah)) {
    return tolak("Tiket tidak bisa dibeli setengah 🙂 Isi angka bulat, misalnya 2.");
  }
  return { jumlah, pesan: "" };
}

// Jumlah tiket yang valid, atau null jika tidak valid
function ambilJumlahTiket() {
  return periksaJumlahTiket().jumlah;
}

// Semua isian form dalam satu paket (spasi di awal/akhir dibuang)
function ambilIsian() {
  return {
    nama: inputNama.value.trim(),
    email: inputEmail.value.trim(),
    jumlah: ambilJumlahTiket(),
  };
}

// Tampilkan pesan error di bawah kolom (pesan kosong = hapus error)
function tampilkanError(input, pesan) {
  document.getElementById(input.id + "Error").textContent = pesan;
  input.classList.toggle("invalid", pesan !== "");
}

// Cek satu kolom: tampilkan/hapus error-nya, lalu kembalikan true jika lolos
function cekKolom(input, lolos, pesanError) {
  tampilkanError(input, lolos ? "" : pesanError);
  return lolos;
}

// Cek semua kolom sekaligus, jadi semua error langsung terlihat
function isianValid(isian) {
  const namaOk = cekKolom(inputNama, isian.nama.length >= MIN_PANJANG_NAMA,
    `Nama minimal ${MIN_PANJANG_NAMA} karakter.`);
  const emailOk = cekKolom(inputEmail, POLA_EMAIL.test(isian.email),
    "Masukkan alamat email yang valid.");
  const { pesan: pesanJumlah } = periksaJumlahTiket();
  const jumlahOk = cekKolom(inputJumlah, pesanJumlah === "", pesanJumlah);

  return namaOk && emailOk && jumlahOk;
}


// ---------- 5. Menampilkan hasil ----------

// Pesan "Terima kasih..." + kode tiket, berdasarkan balasan server
function tampilkanPesanSukses({ nama, email, jumlah, totalHarga, kodeTiket }) {
  const judul = document.createElement("strong");
  judul.textContent = `Terima kasih, ${nama}! 🎉`;

  const kode = document.createElement("p");
  kode.className = "kode-tiket";
  kode.append("Kode tiket kamu: ");
  const teksKode = document.createElement("strong");
  teksKode.textContent = kodeTiket;
  kode.append(teksKode);

  const isi = document.createElement("p");
  isi.textContent =
    `Pesanan ${jumlah} tiket (${formatRupiah(totalHarga)}) berhasil dicatat. ` +
    `Detail pembayaran akan dikirim ke ${email}. Simpan kode tiket di atas, ya.`;

  // Cadangan jika perpindahan otomatis ke halaman e-tiket tidak terjadi
  const tautan = document.createElement("a");
  tautan.className = "btn btn-block";
  tautan.id = "tautanETiket";
  tautan.href = alamatETiket(kodeTiket);
  tautan.textContent = "Lihat E-Tiket →";

  pesanSukses.replaceChildren(judul, kode, isi, tautan);
  pesanSukses.hidden = false;
}

// Alamat halaman e-tiket untuk sebuah kode tiket
function alamatETiket(kodeTiket) {
  return `tiket.html?kode=${encodeURIComponent(kodeTiket)}`;
}

// Pesan merah umum (mis. server mati atau koneksi putus)
function tampilkanPesanGagal(pesan) {
  pesanGagal.textContent = pesan;
  pesanGagal.hidden = false;
}

// Selama data dikirim: tombol dimatikan agar tidak terkirim dua kali
function aturTombolSedangKirim(sedangKirim) {
  tombolBeli.disabled = sedangKirim;
  tombolBeli.textContent = sedangKirim ? "Memproses…" : "Beli Tiket";
}


// ---------- 6. Mengirim ke API ----------

// Kirim pendaftaran ke server. Hasil: { ok, data } (data = balasan JSON dari server).
// Melempar error jika server tidak bisa dihubungi.
async function kirimPendaftaran({ nama, email, jumlah }) {
  const res = await fetch(ALAMAT_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nama, email, jumlah }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

// Tampilkan error per kolom yang dikirim server (jika ada)
function tampilkanErrorDariServer(errors = {}) {
  const kolom = { nama: inputNama, email: inputEmail, jumlah: inputJumlah };
  for (const [nama, pesan] of Object.entries(errors)) {
    if (kolom[nama]) tampilkanError(kolom[nama], pesan);
  }
}


// ---------- 7. Aksi utama ----------

// Hitung ulang Total Harga (isian tidak valid = Rp0)
function perbaruiTotal() {
  teksTotal.textContent = formatRupiah(hitungTotal(ambilJumlahTiket() ?? 0));
}

// Saat Jumlah Tiket berubah: perbarui total & langsung beri tahu jika isiannya tidak wajar.
// Kolom kosong tidak langsung ditegur, karena pengguna mungkin sedang menghapus untuk mengetik ulang.
function saatJumlahBerubah() {
  perbaruiTotal();
  const kosong = inputJumlah.value === "" && !inputJumlah.validity.badInput;
  tampilkanError(inputJumlah, kosong ? "" : periksaJumlahTiket().pesan);
}

// Tolak setiap huruf/simbol yang diketik di kolom Jumlah Tiket, dan beri tahu alasannya.
// (Tanpa ini, browser diam-diam membuang huruf, tapi tetap menerima "-", "+", "e", ".")
const PESAN_TOMBOL_KHUSUS = {
  "-": "Minimal beli 1 tiket, ya.",
  ".": "Tiket tidak bisa dibeli setengah 🙂 Isi angka bulat, misalnya 2.",
  ",": "Tiket tidak bisa dibeli setengah 🙂 Isi angka bulat, misalnya 2.",
};

function tolakTombolTakWajar(event) {
  const satuKarakter = event.key.length === 1;           // abaikan Backspace, panah, Tab, dll.
  const pakaiPintasan = event.ctrlKey || event.metaKey;  // biarkan Ctrl+C, Ctrl+V, dll.
  const bukanAngka = !/^[0-9]$/.test(event.key);

  if (satuKarakter && !pakaiPintasan && bukanAngka) {
    event.preventDefault();
    tampilkanError(inputJumlah,
      PESAN_TOMBOL_KHUSUS[event.key] ?? "Jumlah tiket hanya boleh berisi angka, ya.");
  }
}

// Saat tombol "Beli Tiket" ditekan
async function beliTiket(event) {
  event.preventDefault();   // cegah halaman reload; data dikirim lewat fetch
  pesanSukses.hidden = true;
  pesanGagal.hidden = true;

  // 1) Cek di browser dulu, jadi kesalahan ketik tidak perlu dikirim ke server
  const isian = ambilIsian();
  if (!isianValid(isian)) return;

  // 2) Kirim ke server
  aturTombolSedangKirim(true);
  try {
    const { ok, data } = await kirimPendaftaran(isian);
    if (ok && data.sukses) {
      tampilkanPesanSukses(data);
      form.reset();
      perbaruiTotal();
      window.location.assign(alamatETiket(data.kodeTiket));   // langsung buka e-tiket
    } else {
      tampilkanErrorDariServer(data.errors);
      tampilkanPesanGagal(data.pesan || "Pendaftaran gagal diproses. Silakan coba lagi.");
    }
  } catch {
    tampilkanPesanGagal("Tidak bisa terhubung ke server. Periksa koneksi internet kamu, lalu coba lagi.");
  } finally {
    aturTombolSedangKirim(false);
  }
}


// ---------- 8. Menyiapkan halaman ----------

// Samakan teks harga & batas tiket di halaman dengan pengaturan di bagian 1
function tampilkanPengaturan() {
  teksHargaSatuan.textContent = formatRupiah(HARGA_TIKET);
  teksMaksTiket.textContent = MAKS_TIKET;
  inputJumlah.max = MAKS_TIKET;
}

// Hubungkan aksi ke tombol & kolom
function pasangEvent() {
  form.addEventListener("submit", beliTiket);
  inputJumlah.addEventListener("input", saatJumlahBerubah);
  inputJumlah.addEventListener("keydown", tolakTombolTakWajar);

  // Nama & Email: hapus pesan error begitu pengguna mengetik ulang
  [inputNama, inputEmail].forEach((input) => {
    input.addEventListener("input", () => tampilkanError(input, ""));
  });
}

tampilkanPengaturan();
pasangEvent();
perbaruiTotal();
