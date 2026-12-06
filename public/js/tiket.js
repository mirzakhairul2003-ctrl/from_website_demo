// =========================================================
// Workshop Claude Code — Halaman e-tiket (tiket.html)
//
// Alamat halaman: tiket.html?kode=WCC-XXXXXX
//   1. Baca kode tiket dari alamat halaman
//   2. Ambil data tiket dari server (GET /api/tiket/<kode>)
//   3. Tampilkan nama, jumlah tiket, kode, dan gambar QR code
//
// QR code dibuat oleh layanan gratis api.qrserver.com (tanpa API key).
// Yang dikirim ke layanan itu HANYA kode tiket, tanpa nama atau email.
// =========================================================


// ---------- 1. Pengaturan ----------
const POLA_KODE_TIKET = /^WCC-[A-Z0-9]{6}$/;
const ALAMAT_API_TIKET = "/api/tiket/";
const ALAMAT_QR = "https://api.qrserver.com/v1/create-qr-code/";
const UKURAN_QR = 300;   // piksel; dibuat besar agar tajam saat di-screenshot/dicetak


// ---------- 2. Elemen halaman ----------
const $ = (id) => document.getElementById(id);
const statusTiket = $("statusTiket");
const eTiket = $("eTiket");
const aksiTiket = $("aksiTiket");
const tombolCetak = $("tombolCetak");
const tipsTiket = $("tipsTiket");
const gambarQr = $("tiketQr");


// ---------- 3. Fungsi bantu ----------

function formatRupiah(angka) {
  return "Rp" + angka.toLocaleString("id-ID");
}

// Alamat gambar QR untuk sebuah kode tiket
function alamatGambarQr(kode) {
  const parameter = new URLSearchParams({ size: `${UKURAN_QR}x${UKURAN_QR}`, margin: "10", data: kode });
  return `${ALAMAT_QR}?${parameter}`;
}

// Kode tiket dari alamat halaman, atau "" jika tidak ada / formatnya salah
function ambilKodeDariAlamat() {
  const kode = (new URLSearchParams(window.location.search).get("kode") || "").trim().toUpperCase();
  return POLA_KODE_TIKET.test(kode) ? kode : "";
}


// ---------- 4. Menampilkan ke halaman ----------

function tampilkanTiket({ nama, jumlah, kodeTiket, totalHarga }) {
  $("tiketNama").textContent = nama;
  $("tiketJumlah").textContent = `${jumlah} tiket`;
  $("tiketJumlahFooter").textContent = `${jumlah} orang`;
  $("tiketKode").textContent = kodeTiket;
  $("tiketTotal").textContent = formatRupiah(totalHarga);

  gambarQr.alt = `QR code untuk kode tiket ${kodeTiket}`;
  gambarQr.src = alamatGambarQr(kodeTiket);

  document.title = `E-Tiket ${kodeTiket} · Workshop Claude Code`;
  statusTiket.hidden = true;
  eTiket.hidden = false;
  aksiTiket.hidden = false;
  tipsTiket.hidden = false;
}

function tampilkanGagal(pesan) {
  statusTiket.textContent = pesan;
  statusTiket.classList.add("gagal");
  eTiket.hidden = true;
  aksiTiket.hidden = false;      // tombol "Kembali" tetap ada
  tombolCetak.hidden = true;     // tapi tidak ada yang bisa dicetak
}

// Jika gambar QR gagal dimuat (mis. tidak ada internet), kode tiket tetap bisa dipakai
function saatQrGagal() {
  gambarQr.closest(".etiket-qr").classList.add("gagal");
  $("tiketQrKeterangan").textContent =
    "QR code gagal dimuat (periksa koneksi internet). Tunjukkan kode tiket di sebelah kiri saat registrasi.";
}


// ---------- 5. Memuat tiket ----------

async function muatTiket() {
  const kode = ambilKodeDariAlamat();
  if (!kode) {
    return tampilkanGagal("Kode tiket tidak ada atau tidak valid. Silakan daftar ulang dari halaman utama.");
  }

  try {
    const res = await fetch(ALAMAT_API_TIKET + encodeURIComponent(kode));
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.sukses) {
      tampilkanTiket(data);
    } else {
      tampilkanGagal(data.pesan || "E-tiket tidak dapat dimuat. Silakan coba lagi.");
    }
  } catch {
    tampilkanGagal("Tidak bisa terhubung ke server. Periksa koneksi kamu, lalu muat ulang halaman ini.");
  }
}


// ---------- 6. Jalankan ----------
gambarQr.addEventListener("error", saatQrGagal);
tombolCetak.addEventListener("click", () => window.print());
muatTiket();
