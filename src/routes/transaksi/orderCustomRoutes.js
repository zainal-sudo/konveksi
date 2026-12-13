const router = require("express").Router();
const ctrl = require("../../controllers/transaksi/orderCustomController");
const { verifyToken, checkPermission } = require("../../middleware/authMiddleware");

const menuId = 39; // Order Custom
const menuLaporanId = 40; // Laporan Order Custom

router.get("/", verifyToken, checkPermission(menuId, "view"), ctrl.getBrowse);
router.get("/report", verifyToken, checkPermission(menuLaporanId, "view"), ctrl.getReport);
router.get("/detail/:nomor", verifyToken, checkPermission(menuId, "view"), ctrl.getDetail);
router.delete("/:nomor", verifyToken, checkPermission(menuId, "delete"), ctrl.deleteData);

module.exports = router;
