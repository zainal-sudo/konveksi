const svc = require("../services/dashboardService");

const getSummary = async (req, res) => {
  try {
    const cabang = req.user?.cabang || "ALL";
    const targetDate = req.query.date || null;

    const data = await svc.getSummary(cabang, targetDate);
    res.json({ success: true, data });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

const getSales = async (req, res) => {
  try {
    const data = await svc.getSales(req.user, req.query.cabang, req.query.date);
    res.json({ success: true, data });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

module.exports = { getSummary, getSales };
