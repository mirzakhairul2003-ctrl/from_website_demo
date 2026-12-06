// Fungsi Vercel: POST /api/daftar
// Logikanya ada di lib/api.js (dipakai bersama dengan server lokal).
const { tanganiDaftar } = require("../lib/api");
const { penyimpananBawaan } = require("../lib/penyimpanan");

module.exports = (req, res) => tanganiDaftar(req, res, penyimpananBawaan());
