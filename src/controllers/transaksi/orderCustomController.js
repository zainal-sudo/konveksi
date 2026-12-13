const svc = require("../../services/transaksi/orderCustomService");

module.exports = {
  getBrowse: async (req, res) => {
    try {
      const data = await svc.getBrowse(req.query.startDate, req.query.endDate);
      res.json({ success: true, data });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  },
  getDetail: async (req, res) => {
    try {
      res.json({ success: true, data: await svc.getDetail(req.params.nomor) });
    } catch (e) {
      res.status(404).json({ success: false, message: e.message });
    }
  },
  getReport: async (req, res) => {
    try {
      const data = await svc.getReport(req.query.startDate, req.query.endDate);
      res.json({ success: true, data });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  },
  deleteData: async (req, res) => {
    try {
      await svc.deleteData(req.params.nomor);
      res.json({ success: true, message: "Order custom berhasil dihapus." });
    } catch (e) {
      res.status(400).json({ success: false, message: e.message });
    }
  },
};
