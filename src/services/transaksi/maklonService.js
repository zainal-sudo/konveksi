const db = require("../../config/database");
const { deleteAutoJurnalMaklon } = require("../../utils/jurnalMaklon");
const { hapusKartuStokMaklon } = require("./maklonFormService");

const getBrowse = async (startDate, endDate) => {
  const [rows] = await db.query(
    `SELECT
       h.mkl_nomor      AS Nomor,
       DATE_FORMAT(h.mkl_tanggal, '%Y-%m-%d') AS Tanggal,
       h.mkl_sup_kode   AS SupplierKode,
       (SELECT s.sup_nama FROM tsupplier s WHERE s.sup_kode = h.mkl_sup_kode) AS Supplier,
       h.mkl_gdg_bahan  AS GudangBahanKode,
       (SELECT g.gdg_nama FROM tgudang g WHERE g.gdg_kode = h.mkl_gdg_bahan) AS GudangBahan,
       h.mkl_gdg_bj     AS GudangBjKode,
       (SELECT g.gdg_nama FROM tgudang g WHERE g.gdg_kode = h.mkl_gdg_bj) AS GudangBj,
       h.mkl_rek_kas    AS RekKas,
       (SELECT r.rek_nama FROM trekening r WHERE r.rek_kode = h.mkl_rek_kas) AS RekNama,
       h.mkl_memo       AS Memo,
       h.mkl_total_bahan AS TotalBahan,
       h.mkl_total_bahan_buku AS TotalBahanBuku,
       h.mkl_total_bahan_kesepakatan AS TotalBahanKesepakatan,
       h.mkl_total_selisih AS TotalSelisih,
       h.mkl_total_jadi  AS TotalJadi,
       h.mkl_total_bayar AS TotalBayar,
       (SELECT COUNT(*) FROM tmaklon_bahan_dtl d WHERE d.mkbd_mkl_nomor = h.mkl_nomor) AS JumlahBahan,
       (SELECT COUNT(*) FROM tmaklon_jadi_dtl j WHERE j.mkjd_mkl_nomor = h.mkl_nomor) AS JumlahJadi
     FROM tmaklon_hdr h
     WHERE h.mkl_tanggal BETWEEN ? AND ?
     ORDER BY h.mkl_nomor DESC`,
    [startDate, endDate]
  );
  return rows;
};

const getDetail = async (nomor) => {
  const [bahan] = await db.query(
    `SELECT d.mkbd_brg_kode AS Barcode,
            b.brg_nama AS NamaBarang,
            d.mkbd_qty AS Qty,
            d.mkbd_hpp_buku AS Hpp,
            d.mkbd_hpp_kesepakatan AS HppKesepakatan,
            d.mkbd_nilai_buku AS NilaiBuku,
            d.mkbd_nilai_kesepakatan AS NilaiKesepakatan,
            d.mkbd_nilai AS Nilai,
            d.mkbd_keterangan AS Keterangan
       FROM tmaklon_bahan_dtl d
       LEFT JOIN tbarang b ON b.brg_kode = d.mkbd_brg_kode
      WHERE d.mkbd_mkl_nomor = ?
      ORDER BY d.mkbd_nourut`,
    [nomor]
  );
  const [jadi] = await db.query(
    `SELECT d.mkjd_brg_kode AS Barcode,
            b.brg_nama AS NamaBarang,
            d.mkjd_qty AS Qty,
            d.mkjd_harga AS Harga,
            d.mkjd_nilai AS Nilai,
            d.mkjd_keterangan AS Keterangan
       FROM tmaklon_jadi_dtl d
       LEFT JOIN tbarang b ON b.brg_kode = d.mkjd_brg_kode
      WHERE d.mkjd_mkl_nomor = ?
      ORDER BY d.mkjd_nourut`,
    [nomor]
  );
  return { bahan, jadi };
};

const deleteData = async (nomor) => {
  const conn = await db.getConnection();
  await conn.beginTransaction();
  try {
    await hapusKartuStokMaklon(conn, nomor);
    await conn.query(`DELETE FROM tmaklon_bahan_dtl WHERE mkbd_mkl_nomor = ?`, [nomor]);
    await conn.query(`DELETE FROM tmaklon_jadi_dtl WHERE mkjd_mkl_nomor = ?`, [nomor]);
    await conn.query(`DELETE FROM tmaklon_hdr WHERE mkl_nomor = ?`, [nomor]);
    await deleteAutoJurnalMaklon(conn, nomor);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
};

module.exports = { getBrowse, getDetail, deleteData };
