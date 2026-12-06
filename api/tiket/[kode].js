// Fungsi Vercel: GET /api/tiket/<kode>
// Logikanya ada di lib/api.js (dipakai bersama dengan server lokal).
const { tanganiAmbilTiket } = require("../../lib/api");
const { penyimpananBawaan } = require("../../lib/penyimpanan");

module.exports = (req, res) => tanganiAmbilTiket(req, res, penyimpananBawaan());
