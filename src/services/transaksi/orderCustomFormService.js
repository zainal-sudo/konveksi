const db = require("../../config/database");
const { acquireLock, releaseLock } = require("../../utils/nomorLock");
const { cariNomorBebas } = require("../../utils/nomorUtil");
const { isValidTanggal, validasiTanggal } = require("../../utils/validasiKeuangan");

const getBarangOptions = async (search = "") => {
  const [rows] = await db.query(
    `SELECT
        brg_kode   AS kode,
        brg_kode   AS barcode,
        brg_nama   AS nama,
        brg_satuan AS satuan
     FROM tbarang
     WHERE (brg_isaktif IS NULL OR brg_isaktif = 1)
       AND (brg_nama LIKE ? OR brg_kode LIKE ?)
     ORDER BY brg_nama ASC
     LIMIT 30`,
    [`%${search}%`, `%${search}%`]
  );
  return rows;
};

const getCustomerOptions = async (search = "") => {
  const [rows] = await db.query(
    `SELECT cus_kode AS kode, cus_nama AS nama, cus_alamat AS alamat
     FROM tcustomer
     WHERE cus_nama LIKE ? OR cus_kode LIKE ?
     ORDER BY cus_nama ASC
     LIMIT 20`,
    [`%${search}%`, `%${search}%`]
  );
  return rows;
};

const getDetailForm = async (nomor) => {
  const [[h]] = await db.query(
    `SELECT
        h.oc_nomor AS nomor,
        DATE_FORMAT(h.oc_tanggal, '%Y-%m-%d') AS tanggal,
        IFNULL(h.oc_cus_kode, '') AS custKode,
        (SELECT c.cus_nama FROM tcustomer c WHERE c.cus_kode = h.oc_cus_kode) AS custNama,
        IFNULL(h.oc_memo, '') AS memo,
        h.oc_user_create AS userCreate,
        DATE_FORMAT(h.oc_date_create, '%Y-%m-%d %H:%i') AS dateCreate,
        h.oc_user_modified AS userModified,
        DATE_FORMAT(h.oc_date_modified, '%Y-%m-%d %H:%i') AS dateModified,
        (SELECT COUNT(*) FROM tso_hdr s WHERE s.so_oc_nomor = h.oc_nomor) AS hasPenjualan
     FROM torder_custom h
     WHERE TRIM(h.oc_nomor) = TRIM(?)`,
    [nomor]
  );
  if (!h) throw new Error("Order custom tidak ditemukan.");

  const [detail] = await db.query(
    `SELECT
        d.ocd_nourut AS no,
        d.ocd_brg_kode AS brgKode,
        b.brg_nama AS brgNama,
        b.brg_satuan AS satuan,
        d.ocd_qty AS qty,
        d.ocd_harga AS harga,
        d.ocd_keterangan AS keterangan
     FROM torder_custom_dtl d
     LEFT JOIN tbarang b ON b.brg_kode = d.ocd_brg_kode
     WHERE d.ocd_oc_nomor = ?
     ORDER BY d.ocd_nourut ASC`,
    [nomor]
  );

  h.detail = detail;
  h.hasPenjualan = Number(h.hasPenjualan) > 0;
  return h;
};

const normalizeDetail = (detail) => {
  if (!Array.isArray(detail) || detail.length === 0) {
    throw new Error("Detail barang order custom tidak boleh kosong.");
  }
  const seen = new Set();
  return detail.map((d, i) => {
    const brgKode = Number(d?.brgKode);
    if (!brgKode) throw new Error(`Baris ${i + 1}: barang harus dipilih.`);
    if (seen.has(brgKode)) {
      throw new Error(`Barang ${d?.brgNama || brgKode} muncul lebih dari satu baris. Gabungkan qty-nya jadi satu baris.`);
    }
    seen.add(brgKode);
    const qty = Number(d?.qty) || 0;
    const harga = Number(d?.harga) || 0;
    if (qty <= 0) throw new Error(`Qty barang ${d?.brgNama || brgKode} harus lebih dari 0.`);
    if (harga < 0) throw new Error(`Harga barang ${d?.brgNama || brgKode} tidak boleh minus.`);
    return {
      brgKode,
      qty,
      harga,
      keterangan: String(d?.keterangan ?? "").trim(),
    };
  });
};

const validatePayload = (payload) => {
  const tanggal = String(payload?.tanggal ?? "").trim();
  if (!tanggal) throw new Error("Tanggal order custom harus diisi.");
  validasiTanggal("Tanggal order custom", tanggal);
  return tanggal;
};

const saveData = async (payload, user) => {
  const tanggal = validatePayload(payload);
  const detail = normalizeDetail(payload.detail);
  const custKode = String(payload.custKode ?? "").trim() || null;
  const memo = String(payload.memo ?? "").trim();
  const username = user?.username || user?.kode || "ADMIN";

  if (custKode) {
    const [[cus]] = await db.query(
      `SELECT cus_kode FROM tcustomer WHERE cus_kode = ? LIMIT 1`,
      [custKode]
    );
    if (!cus) throw new Error("Customer yang dipilih tidak ditemukan.");
  }

  const conn = await db.getConnection();
  await conn.beginTransaction();
  let lockKey = null;
  try {
    let actualNomor = String(payload.nomor ?? "").trim();
    const isEdit = !!payload.isEdit;

    if (isEdit) {
      if (!actualNomor) throw new Error("Nomor order custom harus diisi.");
      const [[h]] = await conn.query(
        `SELECT oc_nomor FROM torder_custom WHERE TRIM(oc_nomor) = TRIM(?)`,
        [actualNomor]
      );
      if (!h) throw new Error("Order custom tidak ditemukan.");

      const [[dipakai]] = await conn.query(
        `SELECT so_nomor FROM tso_hdr WHERE so_oc_nomor = ? LIMIT 1`,
        [actualNomor]
      );
      if (dipakai) {
        throw new Error(
          `Order custom ${actualNomor} sudah dipakai di penjualan (${dipakai.so_nomor}) dan tidak bisa diubah lagi.`
        );
      }

      await conn.query(
        `UPDATE torder_custom SET
            oc_tanggal = ?, oc_cus_kode = ?, oc_memo = ?,
            oc_date_modified = ?, oc_user_modified = ?
          WHERE TRIM(oc_nomor) = TRIM(?)`,
        [tanggal, custKode, memo, new Date(), username, actualNomor]
      );
      await conn.query(
        `DELETE FROM torder_custom_dtl WHERE TRIM(ocd_oc_nomor) = TRIM(?)`,
        [actualNomor]
      );
    } else {
      const d = new Date(`${tanggal}T00:00:00`);
      if (isNaN(d.getTime())) throw new Error("Tanggal order custom tidak valid.");
      const yymm = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}`;
      const prefix = `OC.${yymm}.`;

      lockKey = `nomor_oc_${yymm}`;
      await acquireLock(conn, lockKey);

      actualNomor = await cariNomorBebas(conn, {
        tabel: "torder_custom",
        kolom: "oc_nomor",
        prefix,
        rangeEnd: 999,
        digit: 3,
        pesanKuota: `Kuota nomor order custom untuk periode ${yymm} sudah habis.`,
      });

      await conn.query(
        `INSERT INTO torder_custom
           (oc_nomor, oc_tanggal, oc_cus_kode, oc_memo,
            oc_date_create, oc_user_create)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [actualNomor, tanggal, custKode, memo, new Date(), username]
      );
    }

    let nourut = 0;
    for (const item of detail) {
      nourut++;
      await conn.query(
        `INSERT INTO torder_custom_dtl
           (ocd_oc_nomor, ocd_nourut, ocd_brg_kode, ocd_qty, ocd_harga, ocd_keterangan)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [actualNomor, nourut, item.brgKode, item.qty, item.harga, item.keterangan]
      );
    }

    await conn.commit();
    return { nomor: actualNomor };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    if (lockKey) await releaseLock(conn, lockKey);
    conn.release();
  }
};

const getNomorPreview = async (tanggal = new Date()) => {
  const d = tanggal instanceof Date ? tanggal : new Date(tanggal);
  if (isNaN(d.getTime())) throw new Error("Tanggal tidak valid.");
  if (typeof tanggal === "string" && tanggal.length >= 10 && !isValidTanggal(tanggal.slice(0, 10))) {
    throw new Error("Tanggal tidak valid.");
  }
  const yymm = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}`;
  const prefix = `OC.${yymm}.`;
  return cariNomorBebas(db, {
    tabel: "torder_custom",
    kolom: "oc_nomor",
    prefix,
    rangeEnd: 999,
    digit: 3,
    pesanKuota: `Kuota nomor order custom untuk periode ${yymm} sudah habis.`,
  });
};

module.exports = {
  getBarangOptions,
  getCustomerOptions,
  getDetailForm,
  saveData,
  getNomorPreview,
};
