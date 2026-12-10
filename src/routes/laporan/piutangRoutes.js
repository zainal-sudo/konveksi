const express = require("express");
const router = express.Router();
const ctrl = require("../../controllers/laporan/piutangController");
const { verifyToken, checkPermission } = require("../../middleware/authMiddleware");

const MENU_ID = 38; // tmenu baru: 38 = Laporan Piutang
router.get("/", verifyToken, checkPermission(MENU_ID, "view"), ctrl.getLaporan);

module.exports = router;
