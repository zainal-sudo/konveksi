const router = require("express").Router();
const ctrl = require("../../controllers/transaksi/maklonFormController");
const { verifyToken, checkPermission } = require("../../middleware/authMiddleware");
const menuId = 36;

router.get("/gudang", verifyToken, ctrl.getGudang);
router.get("/barang", verifyToken, ctrl.getBarang);
router.get("/supplier", verifyToken, ctrl.getSupplier);
router.get("/kas-bank", verifyToken, ctrl.getKasBank);
router.get("/hpp", verifyToken, ctrl.getHpp);
router.get("/data/:nomor", verifyToken, checkPermission(menuId, "view"), ctrl.getDetailForm);
router.post("/save", verifyToken, checkPermission(menuId, "insert"), ctrl.saveData);

module.exports = router;
