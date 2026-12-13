const db = require("../../config/database");

const soldLineExpr = (hAlias = "h", dAlias = "d") => `
  IFNULL((
    SELECT SUM(sd.sod_qty)
      FROM tso_dtl sd
     INNER JOIN tso_hdr sh ON sh.so_nomor = sd.sod_so_nomor
     WHERE sh.so_oc_nomor = ${hAlias}.oc_nomor
       AND sd.sod_brg_kode = ${dAlias}.ocd_brg_kode
  ), 0)`;

const statusExpr = (hAlias = "h") => `
  CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM tso_hdr sh0 WHERE sh0.so_oc_nomor = ${hAlias}.oc_nomor
    ) THEN 'BELUM'
    WHEN EXISTS (
      SELECT 1
        FROM torder_custom_dtl d
       WHERE d.ocd_oc_nomor = ${hAlias}.oc_nomor
         AND ${soldLineExpr(hAlias, "d")} < d.ocd_qty
    ) THEN 'SEBAGIAN'
    ELSE 'SELESAI'
  END`;

const getBrowse = async (startDate, endDate) => {
  const [rows] = await db.query(
    `SELECT
        h.oc_nomor AS Nomor,
        DATE_FORMAT(h.oc_tanggal, '%Y-%m-%d') AS Tanggal,
        IFNULL(h.oc_cus_kode, '') AS CusKode,
        IFNULL((SELECT c.cus_nama FROM tcustomer c WHERE c.cus_kode = h.oc_cus_kode LIMIT 1), 'UMUM') AS Customer,
        IFNULL(h.oc_memo, '') AS Memo,
        (SELECT COUNT(*) FROM torder_custom_dtl d WHERE d.ocd_oc_nomor = h.oc_nomor) AS JumlahItem,
        IFNULL((SELECT SUM(d.ocd_qty) FROM torder_custom_dtl d WHERE d.ocd_oc_nomor = h.oc_nomor), 0) AS TotalQty,
        IFNULL((SELECT SUM(d.ocd_qty * d.ocd_harga) FROM torder_custom_dtl d WHERE d.ocd_oc_nomor = h.oc_nomor), 0) AS TotalNilai,
        IFNULL((
          SELECT SUM(sd.sod_qty)
            FROM tso_dtl sd
           INNER JOIN tso_hdr sh ON sh.so_nomor = sd.sod_so_nomor
           WHERE sh.so_oc_nomor = h.oc_nomor
        ), 0) AS SoldQty,
        ${statusExpr("h")} AS Status,
        h.oc_user_create AS UserCreate,
        h.oc_user_modified AS UserModified,
        DATE_FORMAT(h.oc_date_create, '%Y-%m-%d %H:%i') AS DateCreate,
        DATE_FORMAT(h.oc_date_modified, '%Y-%m-%d %H:%i') AS DateModified
     FROM torder_custom h
     WHERE h.oc_tanggal BETWEEN ? AND ?
     ORDER BY h.oc_nomor ASC`,
    [startDate, endDate]
  );
  return rows;
};

const lineStatusExpr = `
  CASE
    WHEN x.QtySold <= 0 THEN 'BELUM'
    WHEN x.QtySold >= x.QtyOrder THEN 'SELESAI'
    ELSE 'SEBAGIAN'
  END`;

const getDetail = async (nomor) => {
  const [[header]] = await db.query(
    `SELECT
        h.oc_nomor AS Nomor,
        DATE_FORMAT(h.oc_tanggal, '%Y-%m-%d') AS Tanggal,
        IFNULL(h.oc_cus_kode, '') AS CusKode,
        IFNULL((SELECT c.cus_nama FROM tcustomer c WHERE c.cus_kode = h.oc_cus_kode LIMIT 1), 'UMUM') AS Customer,
        IFNULL(h.oc_memo, '') AS Memo,
        IFNULL((SELECT SUM(d.ocd_qty) FROM torder_custom_dtl d WHERE d.ocd_oc_nomor = h.oc_nomor), 0) AS TotalQty,
        IFNULL((SELECT SUM(d.ocd_qty * d.ocd_harga) FROM torder_custom_dtl d WHERE d.ocd_oc_nomor = h.oc_nomor), 0) AS TotalNilai,
        ${statusExpr("h")} AS Status
     FROM torder_custom h
     WHERE TRIM(h.oc_nomor) = TRIM(?)`,
    [nomor]
  );
  if (!header) throw new Error("Order custom tidak ditemukan.");

  const [detail] = await db.query(
    `SELECT
        x.No, x.BrgKode, x.BrgNama, x.Satuan, x.QtyOrder, x.Harga, x.Nilai,
        x.QtySold,
        GREATEST(x.QtyOrder - x.QtySold, 0) AS Sisa,
        ${lineStatusExpr} AS Status
     FROM (
       SELECT
           d.ocd_nourut AS No,
           d.ocd_brg_kode AS BrgKode,
           IFNULL(b.brg_nama, '') AS BrgNama,
           IFNULL(b.brg_satuan, '') AS Satuan,
           d.ocd_qty AS QtyOrder,
           d.ocd_harga AS Harga,
           (d.ocd_qty * d.ocd_harga) AS Nilai,
           ${soldLineExpr("h", "d")} AS QtySold
         FROM torder_custom h
         INNER JOIN torder_custom_dtl d ON d.ocd_oc_nomor = h.oc_nomor
         LEFT JOIN tbarang b ON b.brg_kode = d.ocd_brg_kode
         WHERE TRIM(h.oc_nomor) = TRIM(?)
     ) x
     ORDER BY x.No ASC`,
    [nomor]
  );

  return { header, detail };
};

const getReport = async (startDate, endDate) => {
  const headerRows = await getBrowse(startDate, endDate);
  const summary = {
    jumlahOrder: headerRows.length,
    totalQty: headerRows.reduce((s, r) => s + (Number(r.TotalQty) || 0), 0),
    totalNilai: headerRows.reduce((s, r) => s + (Number(r.TotalNilai) || 0), 0),
    belum: headerRows.filter((r) => r.Status === "BELUM").length,
    sebagian: headerRows.filter((r) => r.Status === "SEBAGIAN").length,
    selesai: headerRows.filter((r) => r.Status === "SELESAI").length,
  };

  const [rows] = await db.query(
    `SELECT
        x.Nomor, x.Tanggal, x.CusKode, x.Customer,
        x.No, x.BrgKode, x.BrgNama, x.Satuan,
        x.QtyOrder, x.Harga, x.Nilai, x.QtySold,
        GREATEST(x.QtyOrder - x.QtySold, 0) AS Sisa,
        ${lineStatusExpr} AS Status
     FROM (
       SELECT
           h.oc_nomor AS Nomor,
           DATE_FORMAT(h.oc_tanggal, '%Y-%m-%d') AS Tanggal,
           IFNULL(h.oc_cus_kode, '') AS CusKode,
           IFNULL((SELECT c.cus_nama FROM tcustomer c WHERE c.cus_kode = h.oc_cus_kode LIMIT 1), 'UMUM') AS Customer,
           d.ocd_nourut AS No,
           d.ocd_brg_kode AS BrgKode,
           IFNULL(b.brg_nama, '') AS BrgNama,
           IFNULL(b.brg_satuan, '') AS Satuan,
           d.ocd_qty AS QtyOrder,
           d.ocd_harga AS Harga,
           (d.ocd_qty * d.ocd_harga) AS Nilai,
           ${soldLineExpr("h", "d")} AS QtySold
         FROM torder_custom h
         INNER JOIN torder_custom_dtl d ON d.ocd_oc_nomor = h.oc_nomor
         LEFT JOIN tbarang b ON b.brg_kode = d.ocd_brg_kode
         WHERE h.oc_tanggal BETWEEN ? AND ?
     ) x
     ORDER BY x.Nomor ASC, x.No ASC`,
    [startDate, endDate]
  );

  return { summary, rows };
};

// Opsi order custom untuk form penjualan. Hanya order yang belum SELESAI.
const getOptionsForPenjualan = async (cusKode = "", search = "") => {
  const params = [];
  let where = "1=1";
  if (String(cusKode || "").trim()) {
    where += ` AND (h.oc_cus_kode = ? OR IFNULL(h.oc_cus_kode, '') = '')`;
    params.push(String(cusKode).trim());
  }
  if (String(search || "").trim()) {
    where += ` AND (h.oc_nomor LIKE ? OR IFNULL(h.oc_memo, '') LIKE ?
              OR EXISTS (SELECT 1 FROM tcustomer c WHERE c.cus_kode = h.oc_cus_kode AND c.cus_nama LIKE ?))`;
    const q = `%${String(search).trim()}%`;
    params.push(q, q, q);
  }

  const [rows] = await db.query(
    `SELECT * FROM (
       SELECT
           h.oc_nomor AS nomor,
           DATE_FORMAT(h.oc_tanggal, '%Y-%m-%d') AS tanggal,
           IFNULL(h.oc_cus_kode, '') AS cusKode,
           IFNULL((SELECT c.cus_nama FROM tcustomer c WHERE c.cus_kode = h.oc_cus_kode LIMIT 1), 'UMUM') AS cusNama,
           IFNULL(h.oc_memo, '') AS memo,
           IFNULL((SELECT SUM(d.ocd_qty) FROM torder_custom_dtl d WHERE d.ocd_oc_nomor = h.oc_nomor), 0) AS totalQty,
           IFNULL((SELECT SUM(d.ocd_qty * d.ocd_harga) FROM torder_custom_dtl d WHERE d.ocd_oc_nomor = h.oc_nomor), 0) AS totalNilai,
           ${statusExpr("h")} AS status
         FROM torder_custom h
        WHERE ${where}
     ) t
     WHERE t.status <> 'SELESAI'
     ORDER BY t.tanggal DESC, t.nomor DESC
     LIMIT 50`,
    params
  );
  return rows;
};

const deleteData = async (nomor) => {
  const conn = await db.getConnection();
  await conn.beginTransaction();
  try {
    const [[h]] = await conn.query(
      `SELECT oc_nomor FROM torder_custom WHERE TRIM(oc_nomor) = TRIM(?)`,
      [nomor]
    );
    if (!h) throw new Error("Order custom tidak ditemukan.");

    const [[dipakai]] = await conn.query(
      `SELECT so_nomor FROM tso_hdr WHERE so_oc_nomor = ? LIMIT 1`,
      [nomor]
    );
    if (dipakai) {
      throw new Error(
        `Order custom ${nomor} sudah dipakai di penjualan (${dipakai.so_nomor}) dan tidak bisa dihapus.`
      );
    }

    const [[pending]] = await conn.query(
      `SELECT pen_nomor FROM tpending_hdr WHERE pen_oc_nomor = ? LIMIT 1`,
      [nomor]
    );
    if (pending) {
      throw new Error(
        `Order custom ${nomor} masih dipakai di transaksi pending (${pending.pen_nomor}).`
      );
    }

    await conn.query(
      `DELETE FROM torder_custom_dtl WHERE TRIM(ocd_oc_nomor) = TRIM(?)`,
      [nomor]
    );
    await conn.query(`DELETE FROM torder_custom WHERE TRIM(oc_nomor) = TRIM(?)`, [nomor]);

    await conn.commit();
    return { deleted: true };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
};

module.exports = {
  getBrowse,
  getDetail,
  getReport,
  getOptionsForPenjualan,
  deleteData,
};
