const db = require("../../config/database");

// nomor SO membawa kode cabang: SO. = pusat, SO1./SO2. = cabang 01/02
// (kode cabang di nomor SO tanpa nol depan, mis. cabang "02" -> "SO2.")
const nomorPrefixCabang = (cabang) => {
  const kode = String(cabang ?? "").trim();
  return kode && kode !== "00" ? `SO${Number(kode)}.` : "SO.";
};

// Laporan Piutang Penjualan (Customer)
// - Hanya nota yang punya piutang awal (so_piutang > 0).
// - Sisa piutang = so_piutang - akumulasi pembayaran di tbayarcus_dtl.
//   (so_piutang adalah porsi kredit saat penjualan, bukan total nota.)
// - Status jatuh tempo dihitung terhadap tanggal hari ini.
const getLaporanPiutang = async ({
  startDate,
  endDate,
  cabangUser,
  cabangFilter,
  hanyaBelumLunas,
}) => {
  const filter = cabangFilter === undefined ? cabangUser : cabangFilter;
  const isAll = String(filter || "").toUpperCase() === "ALL";
  const prefix = nomorPrefixCabang(filter);
  const condNomor = isAll
    ? "TRIM(h.so_nomor) REGEXP '^SO[0-9]*\\\\.'"
    : "h.so_nomor LIKE ?";

  const params = [startDate, endDate];
  if (!isAll) params.push(`${prefix}%`);

  const hanyaOutstanding =
    hanyaBelumLunas === true ||
    String(hanyaBelumLunas) === "1" ||
    String(hanyaBelumLunas).toLowerCase() === "true";

  const [rows] = await db.query(
    `SELECT
      x.Nomor,
      x.Tanggal,
      x.JatuhTempo,
      x.CusKode,
      x.Customer,
      x.Telp,
      x.CabangKode,
      x.Cabang,
      x.Total,
      x.Piutang,
      x.SudahBayar,
      x.SisaPiutang,
      CASE WHEN x.SisaPiutang <= 0 OR x.JatuhTempo IS NULL
           THEN NULL
           ELSE GREATEST(DATEDIFF(CURDATE(), x.JatuhTempo), 0)
      END AS Overdue,
      CASE
        WHEN x.SisaPiutang <= 0 THEN 'Lunas'
        WHEN x.JatuhTempo IS NULL THEN 'Tanpa Jatuh Tempo'
        WHEN CURDATE() < x.JatuhTempo THEN 'Belum Jatuh Tempo'
        WHEN CURDATE() = x.JatuhTempo THEN 'Jatuh Tempo'
        ELSE 'Overdue'
      END AS Status
     FROM (
      SELECT
        h.so_nomor AS Nomor,
        DATE_FORMAT(h.so_tanggal, '%Y-%m-%d') AS Tanggal,
        DATE_FORMAT(h.so_dateline, '%Y-%m-%d') AS JatuhTempo,
        h.so_cus_kode AS CusKode,
        IFNULL(c.cus_nama, '') AS Customer,
        IFNULL(c.cus_telp, '') AS Telp,
        cb.cbg_kode AS CabangKode,
        IFNULL(cb.cbg_nama, cb.cbg_kode) AS Cabang,
        (IFNULL(h.so_amount, 0) + IFNULL(h.so_ongkir, 0)) AS Total,
        IFNULL(h.so_piutang, 0) AS Piutang,
        -- Sudah bayar = akumulasi pembayaran (tbayarcus_dtl) atas nota ini.
        IFNULL(p.dibayar, 0) AS SudahBayar,
        -- Sisa piutang = nilai piutang awal - pembayaran yang sudah masuk.
        GREATEST(IFNULL(h.so_piutang, 0) - IFNULL(p.dibayar, 0), 0) AS SisaPiutang
      FROM tso_hdr h
      LEFT JOIN tcustomer c ON c.cus_kode = h.so_cus_kode
      LEFT JOIN (
        SELECT bycd_fp_nomor AS Nomor, SUM(IFNULL(bycd_bayar, 0)) AS dibayar
        FROM tbayarcus_dtl
        GROUP BY bycd_fp_nomor
      ) p ON p.Nomor = h.so_nomor
      LEFT JOIN tcabang cb ON cb.cbg_kode = CASE
        WHEN h.so_nomor REGEXP '^SO[0-9]+\\\\.'
          THEN LPAD(SUBSTRING(h.so_nomor, 3, LOCATE('.', h.so_nomor) - 3), 2, '0')
        ELSE '00'
      END
      WHERE h.so_tanggal BETWEEN ? AND ?
        AND IFNULL(h.so_piutang, 0) > 0
        AND ${condNomor}
     ) x
     ${hanyaOutstanding ? "WHERE x.SisaPiutang > 0" : ""}
     ORDER BY x.JatuhTempo IS NULL, x.JatuhTempo ASC, x.Nomor ASC`,
    params,
  );
  return rows;
};

module.exports = { getLaporanPiutang };
