const svc = require("../../services/transaksi/maklonFormService");

module.exports = {
  getGudang: async (req, res) => {
    try {
      res.json({ success: true, data: await svc.getGudang(req.query.search || "") });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  },

  getBarang: async (req, res) => {
    try {
      res.json({ success: true, data: await svc.getBarang(req.query.search || "") });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  },

  getSupplier: async (req, res) => {
    try {
      res.json({ success: true, data: await svc.getSupplier(req.query.search || "") });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  },

  getKasBank: async (req, res) => {
    try {
      res.json({ success: true, data: await svc.getKasBank(req.query.search || "") });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  },

  getHpp: async (req, res) => {
    try {
      const data = await svc.getHpp(req.query.brgKode, req.query.gudang || "");
      res.json({ success: true, data });
    } catch (e) {
      res.status(400).json({ success: false, message: e.message });
    }
  },

  getDetailForm: async (req, res) => {
    try {
      res.json({ success: true, data: await svc.getDetailForm(req.params.nomor) });
    } catch (e) {
      res.status(404).json({ success: false, message: e.message });
    }
  },

  saveData: async (req, res) => {
    try {
      const result = await svc.saveData(req.body, req.user);
      res.json({ success: true, message: "Maklon berhasil disimpan.", data: result });
    } catch (e) {
      res.status(400).json({ success: false, message: e.message });
    }
  },
};
