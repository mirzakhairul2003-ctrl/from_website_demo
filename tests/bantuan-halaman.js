// =========================================================
// Alat bantu tes: membuka halaman di "browser tiruan" (jsdom)
// dan menyediakan aksi seperti pengguna sungguhan.
// Dipakai oleh semua file *.test.js di folder ini.
// =========================================================

const fs = require("node:fs");
const path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");

// jsdom tidak bisa benar-benar pindah halaman. Usaha pindah halaman dihitung,
// dan pesan error lain tetap ditampilkan agar masalah sungguhan tidak tersembunyi.
function buatKonsol(catatan) {
  const konsol = new VirtualConsole();
  konsol.on("jsdomError", (err) => {
    if (/navigation/i.test(err.message)) catatan.pindahHalaman++;
    else console.error(err);
  });
  return konsol;
}

const ROOT = path.join(__dirname, "..");
const HTML = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
const SCRIPT = fs.readFileSync(path.join(ROOT, "public", "js", "script.js"), "utf8");

// Balasan palsu dari server, agar tes form tidak bergantung pada server sungguhan.
// (Server sungguhan dites terpisah di api-daftar.test.js)
const SERVER_PALSU = {
  // Server menerima pendaftaran & membalas dengan kode tiket
  sukses: (body) => ({
    status: 201,
    json: { sukses: true, pesan: "Pendaftaran berhasil.", kodeTiket: "WCC-TES123", ...body, totalHarga: body.jumlah * 50000 },
  }),
  // Server menolak isian (mis. lolos cek browser tapi ditolak server)
  tolak: () => ({
    status: 400,
    json: { sukses: false, pesan: "Periksa kembali isian form.", errors: { email: "Email ini ditolak server." } },
  }),
  // Server mati / koneksi putus
  mati: () => { throw new TypeError("Failed to fetch"); },
};

// Buka halaman baru yang bersih (dipanggil di awal setiap tes)
// opsi.server: "sukses" (bawaan), "tolak", atau "mati"
function bukaHalaman({ server = "sukses" } = {}) {
  const catatan = { pindahHalaman: 0 };
  const dom = new JSDOM(HTML, { runScripts: "outside-only", url: "http://localhost/", virtualConsole: buatKonsol(catatan) });
  const { window } = dom;
  const $ = (selector) => window.document.querySelector(selector);

  // Catat setiap pengiriman data ke server, dan balas dengan server palsu
  const pengiriman = [];
  window.fetch = async (url, opsi = {}) => {
    const body = opsi.body ? JSON.parse(opsi.body) : null;
    pengiriman.push({ url, method: opsi.method, body });
    const balasan = SERVER_PALSU[server](body);
    return { ok: balasan.status < 400, status: balasan.status, json: async () => balasan.json };
  };
  window.XMLHttpRequest.prototype.send = function () { pengiriman.push({ url: "xhr" }); };

  window.eval(SCRIPT);

  // Catat event submit terakhir (untuk mengecek apakah form benar-benar terkirim)
  let submitTerakhir = null;
  $("#formTiket").addEventListener("submit", (e) => { submitTerakhir = e; });

  return {
    $,

    // Isi kolom seperti pengguna mengetik / menempel teks
    isi(id, nilai) {
      const input = $("#" + id);
      input.value = nilai;
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    },

    // Tiru browser sungguhan saat kolom angka berisi teks bukan angka (mis. "abc", "2e"):
    // browser mengosongkan .value dan menandai validity.badInput = true.
    // (jsdom tidak meniru tanda ini, jadi dipasang manual di sini.)
    isiBukanAngka(id) {
      const input = $("#" + id);
      const validityAsli = input.validity;
      Object.defineProperty(input, "validity", {
        configurable: true,
        get: () => ({ valid: false, badInput: true, valueMissing: validityAsli.valueMissing }),
      });
      input.value = "";
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    },

    // Tekan satu tombol keyboard di sebuah kolom. Hasil: true jika tombol DITOLAK halaman.
    tekanTombol(id, key, opsi = {}) {
      const event = new window.KeyboardEvent("keydown", { key, cancelable: true, bubbles: true, ...opsi });
      $("#" + id).dispatchEvent(event);
      return event.defaultPrevented;
    },

    // Klik "Beli Tiket", lalu tunggu sampai balasan server selesai diproses.
    // (Pakai "await hal.klikBeliTiket()" jika ingin melihat hasil dari server)
    async klikBeliTiket() {
      $(".btn-buy").click();
      await this.tungguBalasanServer();
    },

    // Beri waktu sebentar agar balasan (palsu) server selesai diproses halaman
    async tungguBalasanServer() {
      for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    },

    pesanError: (id) => $("#" + id + "Error").textContent,
    adaTandaMerah: (id) => $("#" + id).classList.contains("invalid"),
    pesanSuksesTerlihat: () => !$("#pesanSukses").hidden,
    teksPesanSukses: () => $("#pesanSukses").textContent,
    pesanGagalTerlihat: () => !$("#pesanGagal").hidden,
    teksPesanGagal: () => $("#pesanGagal").textContent,
    totalHarga: () => $("#totalHarga").textContent,
    tombolBeli: () => $(".btn-buy"),

    // Daftar data yang dikirim ke server
    pengiriman,
    // Berapa kali halaman mencoba pindah ke halaman lain (mis. ke e-tiket)
    jumlahPindahHalaman: () => catatan.pindahHalaman,
    // Data dianggap terkirim jika submit tidak dicegah, atau ada request ke server
    dataTerkirim: () => (submitTerakhir !== null && !submitTerakhir.defaultPrevented) || pengiriman.length > 0,
  };
}


// ---------- Halaman e-tiket (tiket.html) ----------
const HTML_TIKET = fs.readFileSync(path.join(ROOT, "public", "tiket.html"), "utf8");
const SCRIPT_TIKET = fs.readFileSync(path.join(ROOT, "public", "js", "tiket.js"), "utf8");

// Balasan palsu GET /api/tiket/<kode>
const SERVER_TIKET_PALSU = {
  ada: (kode) => ({
    status: 200,
    json: { sukses: true, kodeTiket: kode, nama: "Siti Rahmawati", jumlah: 3, totalHarga: 150000, waktuDaftar: "2026-12-06T08:00:00.000Z" },
  }),
  tidakAda: () => ({ status: 404, json: { sukses: false, pesan: "Tiket dengan kode ini tidak ditemukan." } }),
  mati: () => { throw new TypeError("Failed to fetch"); },
};

// Buka tiket.html?<query>, mis. bukaHalamanTiket({ query: "?kode=WCC-ABC234" })
async function bukaHalamanTiket({ query = "", server = "ada" } = {}) {
  const catatan = { pindahHalaman: 0 };
  const dom = new JSDOM(HTML_TIKET, {
    runScripts: "outside-only",
    url: "http://localhost/tiket.html" + query,
    virtualConsole: buatKonsol(catatan),
  });
  const { window } = dom;
  const $ = (selector) => window.document.querySelector(selector);

  const permintaan = [];
  window.fetch = async (url) => {
    permintaan.push(url);
    const kode = decodeURIComponent(String(url).split("/").pop());
    const balasan = SERVER_TIKET_PALSU[server](kode);
    return { ok: balasan.status < 400, status: balasan.status, json: async () => balasan.json };
  };
  let jumlahCetak = 0;
  window.print = () => { jumlahCetak++; };

  window.eval(SCRIPT_TIKET);
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));   // tunggu data dimuat

  return {
    $,
    window,
    permintaan,
    teks: (id) => $("#" + id).textContent.trim(),
    terlihat: (id) => !$("#" + id).hidden,
    jumlahCetak: () => jumlahCetak,
  };
}

module.exports = { bukaHalaman, bukaHalamanTiket };
