const svc = require("../../services/laporan/piutangService");

const getLaporan = async (req, res) => {
  try {
    const { startDate, endDate, cabang, hanyaBelumLunas } = req.query;
    if (!startDate || !endDate)
      return res
        .status(400)
        .json({ success: false, message: "startDate dan endDate wajib diisi." });

    const cabangUser = req.user?.cabang || "00";
    // Pusat (00) boleh melihat semua cabang / pilih cabang tertentu,
    // user cabang dikunci ke cabangnya sendiri.
    const cabangFilter =
      String(cabangUser) === "00" ? cabang || "ALL" : String(cabangUser);

    const data = await svc.getLaporanPiutang({
      startDate,
      endDate,
      cabangUser,
      cabangFilter,
      hanyaBelumLunas: hanyaBelumLunas !== "false" && hanyaBelumLunas !== "0",
    });
    res.json({ success: true, data });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

module.exports = { getLaporan };
