const db = require("../../config/database");
const { acquireLock, releaseLock } = require("../../utils/nomorLock");
const {
  createAutoJurnalMaklon,
} = require("../../utils/jurnalMaklon");
const { getHppBarang } = require("../../utils/jurnalMutasiCabang");
const { cekTutupPeriode } = require("../tutupBukuService");

const getGudang = async (search = "") => {
  const [rows] = await db.query(
    `SELECT gdg_kode AS kode, gdg_nama AS nama, gdg_cbg_kode AS cabang
       FROM tgudang
      WHERE gdg_nama LIKE ? OR gdg_kode LIKE ?
      ORDER BY gdg_nama
      LIMIT 30`,
    [`%${search}%`, `%${search}%`]
  );
  return rows;
};

const getBarang = async (search = "") => {
  const [rows] = await db.query(
    `SELECT brg_kode AS kode, brg_nama AS nama, brg_kode AS barcode, brg_satuan AS satuan
       FROM tbarang
      WHERE brg_nama LIKE ? OR brg_kode LIKE ?
      ORDER BY brg_nama
      LIMIT 30`,
    [`%${search}%`, `%${search}%`]
  );
  return rows;
};

const getSupplier = async (search = "") => {
  const [rows] = await db.query(
    `SELECT sup_kode AS kode, sup_nama AS nama
       FROM tsupplier
      WHERE sup_nama LIKE ? OR sup_kode LIKE ?
      ORDER BY sup_nama
      LIMIT 30`,
    [`%${search}%`, `%${search}%`]
  );
  return rows;
};

const getKasBank = async (search = "") => {
  const [rows] = await db.query(
    `SELECT rek_kode AS kode, rek_nama AS nama
       FROM trekening
      WHERE rek_isaktif = 1
        AND rek_kol_id = 1
        AND (rek_kode LIKE '11%' OR rek_kode LIKE '12%')
        AND (rek_nama LIKE ? OR rek_kode LIKE ?)
      ORDER BY rek_nama
      LIMIT 50`,
    [`%${search}%`, `%${search}%`]
  );
  return rows;
};

const getHpp = async (brgKode, gudang) => {
  if (!brgKode) throw new Error("Barang wajib dipilih.");
  const conn = await db.getConnection();
  try {
    const hpp = await getHppBarang(conn, brgKode, gudang || null);
    return { brgKode, gudang: gudang || "", hpp };
  } finally {
    conn.release();
  }
};

const getDetailForm = async (nomor) => {
  const [[h]] = await db.query(
    `SELECT h.mkl_nomor AS nomor,
            DATE_FORMAT(h.mkl_tanggal, '%Y-%m-%d') AS tanggal,
            h.mkl_sup_kode AS supKode,
            (SELECT s.sup_nama FROM tsupplier s WHERE s.sup_kode = h.mkl_sup_kode) AS supNama,
            h.mkl_gdg_bahan AS gdgBahan,
            (SELECT g.gdg_nama FROM tgudang g WHERE g.gdg_kode = h.mkl_gdg_bahan) AS gdgBahanNama,
            h.mkl_gdg_bj AS gdgBj,
            (SELECT g.gdg_nama FROM tgudang g WHERE g.gdg_kode = h.mkl_gdg_bj) AS gdgBjNama,
            h.mkl_rek_kas AS rekKas,
            (SELECT r.rek_nama FROM trekening r WHERE r.rek_kode = h.mkl_rek_kas) AS rekNama,
            h.mkl_memo AS memo,
            IFNULL(h.mkl_total_bahan, 0) AS totalBahan,
            IFNULL(h.mkl_total_bahan_buku, 0) AS totalBahanBuku,
            IFNULL(h.mkl_total_bahan_kesepakatan, 0) AS totalBahanKesepakatan,
            IFNULL(h.mkl_total_selisih, 0) AS totalSelisih,
            IFNULL(h.mkl_total_jadi, 0) AS totalJadi,
            IFNULL(h.mkl_total_bayar, 0) AS totalBayar
       FROM tmaklon_hdr h
      WHERE h.mkl_nomor = ?`,
    [nomor]
  );
  if (!h) throw new Error("Data Maklon tidak ditemukan.");

  const [bahan] = await db.query(
    `SELECT d.mkbd_brg_kode AS brgKode,
            b.brg_nama AS brgNama,
            b.brg_kode AS barcode,
            d.mkbd_qty AS qty,
            d.mkbd_hpp_buku AS hpp,
            d.mkbd_hpp_kesepakatan AS hppKesepakatan,
            d.mkbd_nilai_buku AS nilaiBuku,
            d.mkbd_nilai_kesepakatan AS nilaiKesepakatan,
            d.mkbd_nilai AS nilai,
            d.mkbd_keterangan AS keterangan
       FROM tmaklon_bahan_dtl d
       LEFT JOIN tbarang b ON b.brg_kode = d.mkbd_brg_kode
      WHERE d.mkbd_mkl_nomor = ?
      ORDER BY d.mkbd_nourut`,
    [nomor]
  );

  const [jadi] = await db.query(
    `SELECT d.mkjd_brg_kode AS brgKode,
            b.brg_nama AS brgNama,
            b.brg_kode AS barcode,
            d.mkjd_qty AS qty,
            d.mkjd_harga AS harga,
            d.mkjd_nilai AS nilai,
            d.mkjd_keterangan AS keterangan
       FROM tmaklon_jadi_dtl d
       LEFT JOIN tbarang b ON b.brg_kode = d.mkjd_brg_kode
      WHERE d.mkjd_mkl_nomor = ?
      ORDER BY d.mkjd_nourut`,
    [nomor]
  );

  h.bahan = bahan;
  h.jadi = jadi;
  return h;
};

// Idempotent: hapus stok lama (balikkan pengaruhnya), lalu tulis ulang.
const simpanKartuStokMaklon = async (
  conn,
  { nomor, tanggal, gdgBahan, gdgBj, bahan, jadi }
) => {
  const [old] = await conn.query(
    `SELECT mst_brg_kode, mst_stok_in, mst_stok_out
       FROM tmasterstok WHERE mst_noreferensi = ?`,
    [nomor]
  );
  for (const r of old) {
    const qtyIn = Number(r.mst_stok_in) || 0;
    const qtyOut = Number(r.mst_stok_out) || 0;
    if (qtyIn > 0) {
      await conn.query(
        `UPDATE tbarang SET brg_stok = IFNULL(brg_stok, 0) - ? WHERE brg_kode = ?`,
        [qtyIn, r.mst_brg_kode]
      );
    }
    if (qtyOut > 0) {
      await conn.query(
        `UPDATE tbarang SET brg_stok = IFNULL(brg_stok, 0) + ? WHERE brg_kode = ?`,
        [qtyOut, r.mst_brg_kode]
      );
    }
  }
  await conn.query(`DELETE FROM tmasterstok WHERE mst_noreferensi = ?`, [nomor]);

  // Bahan keluar dari gudang bahan
  for (const b of bahan) {
    await conn.query(
      `INSERT INTO tmasterstok
         (mst_brg_kode, mst_gdg_kode, mst_stok_in, mst_stok_out,
          mst_expired_date, mst_hargabeli, mst_noreferensi, mst_tanggal, mst_avgcost)
       VALUES (?, ?, 0, ?, NULL, ?, ?, ?, ?)`,
      [b.brgKode, gdgBahan, b.qty, b.hppBuku, nomor, tanggal, b.hppBuku]
    );
    await conn.query(
      `UPDATE tbarang SET brg_stok = IFNULL(brg_stok, 0) - ? WHERE brg_kode = ?`,
      [b.qty, b.brgKode]
    );
  }

  // Barang jadi masuk ke gudang BJ
  for (const j of jadi) {
    await conn.query(
      `INSERT INTO tmasterstok
         (mst_brg_kode, mst_gdg_kode, mst_stok_in, mst_stok_out,
          mst_expired_date, mst_hargabeli, mst_noreferensi, mst_tanggal, mst_avgcost)
       VALUES (?, ?, ?, 0, NULL, ?, ?, ?, ?)`,
      [j.brgKode, gdgBj, j.qty, j.harga, nomor, tanggal, j.harga]
    );
    await conn.query(
      `UPDATE tbarang
          SET brg_stok = IFNULL(brg_stok, 0) + ?, brg_hrgbeli = ?
        WHERE brg_kode = ?`,
      [j.qty, j.harga, j.brgKode]
    );
  }
};

const hapusKartuStokMaklon = async (conn, nomor) => {
  const [old] = await conn.query(
    `SELECT mst_brg_kode, mst_stok_in, mst_stok_out
       FROM tmasterstok WHERE mst_noreferensi = ?`,
    [nomor]
  );
  for (const r of old) {
    const qtyIn = Number(r.mst_stok_in) || 0;
    const qtyOut = Number(r.mst_stok_out) || 0;
    if (qtyIn > 0) {
      await conn.query(
        `UPDATE tbarang SET brg_stok = IFNULL(brg_stok, 0) - ? WHERE brg_kode = ?`,
        [qtyIn, r.mst_brg_kode]
      );
    }
    if (qtyOut > 0) {
      await conn.query(
        `UPDATE tbarang SET brg_stok = IFNULL(brg_stok, 0) + ? WHERE brg_kode = ?`,
        [qtyOut, r.mst_brg_kode]
      );
    }
  }
  await conn.query(`DELETE FROM tmasterstok WHERE mst_noreferensi = ?`, [nomor]);
};

const saveData = async (payload, user) => {
  const {
    isEdit,
    nomor,
    tanggal,
    supKode,
    gdgBahan,
    gdgBj,
    rekKas,
    memo,
  } = payload;
  const bahanInput = Array.isArray(payload.bahan) ? payload.bahan : [];
  const jadiInput = Array.isArray(payload.jadi) ? payload.jadi : [];

  const conn = await db.getConnection();
  await conn.beginTransaction();
  let lockKey = null;

  try {
    const now = new Date();
    const username = user?.username || "ADMIN";
    let actualNomor = nomor;

    const tutup = await cekTutupPeriode(tanggal);
    if (tutup) {
      throw new Error(
        `Periode yang memuat tanggal ${tanggal} sudah ditutup. Maklon tidak bisa disimpan.`
      );
    }

    if (!supKode) throw new Error("Supplier wajib dipilih.");
    const [[sup]] = await conn.query(
      `SELECT sup_kode FROM tsupplier WHERE sup_kode = ?`,
      [supKode]
    );
    if (!sup) throw new Error(`Supplier ${supKode} tidak ditemukan.`);

    if (!gdgBahan) throw new Error("Gudang bahan wajib dipilih.");
    if (!gdgBj) throw new Error("Gudang barang jadi wajib dipilih.");
    const [[gb]] = await conn.query(
      `SELECT gdg_kode FROM tgudang WHERE gdg_kode = ?`,
      [gdgBahan]
    );
    if (!gb) throw new Error(`Gudang bahan ${gdgBahan} tidak ditemukan.`);
    const [[gj]] = await conn.query(
      `SELECT gdg_kode FROM tgudang WHERE gdg_kode = ?`,
      [gdgBj]
    );
    if (!gj) throw new Error(`Gudang barang jadi ${gdgBj} tidak ditemukan.`);

    if (!rekKas) throw new Error("Rekening kas/bank pembayaran wajib dipilih.");
    const [[rek]] = await conn.query(
      `SELECT rek_kode FROM trekening WHERE rek_kode = ? AND rek_isaktif = 1`,
      [rekKas]
    );
    if (!rek) {
      throw new Error(`Rekening kas/bank ${rekKas} tidak ditemukan / tidak aktif.`);
    }

    // ── Normalisasi & validasi detail bahan ────────────────────────────
    const bahan = [];
    for (const d of bahanInput) {
      const qty = Number(d.qty) || 0;
      if (qty <= 0) continue;

      const hppBuku = await getHppBarang(conn, d.brgKode, gdgBahan);
      if (hppBuku <= 0) {
        throw new Error(
          `HPP buku bahan "${d.brgNama || d.brgKode}" tidak ditemukan (avg cost / harga beli kosong).`
        );
      }

      const rawKesepakatan = d.hppKesepakatan ?? d.hpp;
      const hppKesepakatan =
        rawKesepakatan === undefined || rawKesepakatan === null || rawKesepakatan === ""
          ? hppBuku
          : Number(rawKesepakatan) || 0;
      if (hppKesepakatan <= 0) {
        throw new Error(
          `HPP kesepakatan bahan "${d.brgNama || d.brgKode}" harus lebih dari 0.`
        );
      }

      bahan.push({
        brgKode: d.brgKode,
        qty,
        hppBuku,
        hppKesepakatan,
        nilaiBuku: qty * hppBuku,
        nilaiKesepakatan: qty * hppKesepakatan,
        keterangan: d.keterangan || "",
      });
    }
    if (!bahan.length) throw new Error("Minimal satu bahan harus diisi dengan qty > 0.");

    // ── Normalisasi & validasi detail barang jadi ──────────────────────
    const jadi = [];
    for (const d of jadiInput) {
      const qty = Number(d.qty) || 0;
      if (qty <= 0) continue;
      const harga = Number(d.harga) || 0;
      if (harga <= 0) {
        throw new Error(
          `Harga tagihan barang jadi "${d.brgNama || d.brgKode}" harus lebih dari 0.`
        );
      }
      jadi.push({
        brgKode: d.brgKode,
        qty,
        harga,
        nilai: qty * harga,
        keterangan: d.keterangan || "",
      });
    }
    if (!jadi.length) throw new Error("Minimal satu barang jadi harus diisi dengan qty > 0.");

    const totalBahanBuku = bahan.reduce((s, d) => s + d.nilaiBuku, 0);
    const totalBahanKesepakatan = bahan.reduce(
      (s, d) => s + d.nilaiKesepakatan,
      0
    );
    const totalSelisih = totalBahanBuku - totalBahanKesepakatan;
    const totalBahan = totalBahanKesepakatan;
    const totalJadi = jadi.reduce((s, d) => s + d.nilai, 0);
    const totalBayar = totalJadi - totalBahanKesepakatan;
    if (totalBayar < 0) {
      throw new Error(
        `Nilai bahan (${Math.round(totalBahanKesepakatan)}) melebihi tagihan barang jadi (${Math.round(totalJadi)}).`
      );
    }

    if (isEdit) {
      await conn.query(`DELETE FROM tmaklon_bahan_dtl WHERE mkbd_mkl_nomor = ?`, [actualNomor]);
      await conn.query(`DELETE FROM tmaklon_jadi_dtl WHERE mkjd_mkl_nomor = ?`, [actualNomor]);
      await conn.query(
        `UPDATE tmaklon_hdr
            SET mkl_tanggal=?, mkl_sup_kode=?, mkl_gdg_bahan=?, mkl_gdg_bj=?,
                mkl_rek_kas=?, mkl_memo=?, mkl_total_bahan=?,
                mkl_total_bahan_buku=?, mkl_total_bahan_kesepakatan=?,
                mkl_total_selisih=?, mkl_total_jadi=?, mkl_total_bayar=?,
                date_modified=?, user_modified=?
          WHERE mkl_nomor=?`,
        [
          tanggal,
          supKode,
          gdgBahan,
          gdgBj,
          rekKas,
          memo || "",
          totalBahan,
          totalBahanBuku,
          totalBahanKesepakatan,
          totalSelisih,
          totalJadi,
          totalBayar,
          now,
          username,
          actualNomor,
        ]
      );
    } else {
      const d = new Date(tanggal);
      const yy = String(d.getFullYear()).slice(2);
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const prefix = `MKL.${yy}${mm}.`;

      lockKey = `nomor_maklon_${yy}${mm}`;
      await acquireLock(conn, lockKey);

      const [[maxRow]] = await conn.query(
        `SELECT mkl_nomor FROM tmaklon_hdr WHERE mkl_nomor LIKE ? ORDER BY mkl_nomor DESC LIMIT 1`,
        [`${prefix}%`]
      );
      let nextNum = 1;
      if (maxRow?.mkl_nomor) {
        const parts = maxRow.mkl_nomor.split(".");
        nextNum = parseInt(parts[2], 10) + 1;
      }
      actualNomor = `${prefix}${String(nextNum).padStart(4, "0")}`;

      await conn.query(
        `INSERT INTO tmaklon_hdr
           (mkl_nomor, mkl_tanggal, mkl_sup_kode, mkl_gdg_bahan, mkl_gdg_bj,
            mkl_rek_kas, mkl_memo, mkl_total_bahan, mkl_total_bahan_buku,
            mkl_total_bahan_kesepakatan, mkl_total_selisih, mkl_total_jadi,
            mkl_total_bayar, date_create, user_create)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          actualNomor,
          tanggal,
          supKode,
          gdgBahan,
          gdgBj,
          rekKas,
          memo || "",
          totalBahan,
          totalBahanBuku,
          totalBahanKesepakatan,
          totalSelisih,
          totalJadi,
          totalBayar,
          now,
          username,
        ]
      );
    }

    let nourut = 0;
    for (const d of bahan) {
      nourut++;
      await conn.query(
        `INSERT INTO tmaklon_bahan_dtl
           (mkbd_mkl_nomor, mkbd_nourut, mkbd_brg_kode, mkbd_qty, mkbd_hpp,
            mkbd_hpp_buku, mkbd_hpp_kesepakatan, mkbd_nilai_buku,
            mkbd_nilai_kesepakatan, mkbd_nilai, mkbd_keterangan)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          actualNomor,
          nourut,
          d.brgKode,
          d.qty,
          d.hppKesepakatan,
          d.hppBuku,
          d.hppKesepakatan,
          d.nilaiBuku,
          d.nilaiKesepakatan,
          d.nilaiKesepakatan,
          d.keterangan,
        ]
      );
    }
    nourut = 0;
    for (const d of jadi) {
      nourut++;
      await conn.query(
        `INSERT INTO tmaklon_jadi_dtl
           (mkjd_mkl_nomor, mkjd_nourut, mkjd_brg_kode, mkjd_qty, mkjd_harga,
            mkjd_nilai, mkjd_keterangan)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [actualNomor, nourut, d.brgKode, d.qty, d.harga, d.nilai, d.keterangan]
      );
    }

    await simpanKartuStokMaklon(conn, {
      nomor: actualNomor,
      tanggal,
      gdgBahan,
      gdgBj,
      bahan,
      jadi,
    });

    await createAutoJurnalMaklon(conn, {
      nomor: actualNomor,
      tanggal,
      keterangan: memo ? `Maklon Terima Jadi - ${memo}` : `Maklon Terima Jadi ${actualNomor}`,
      user: username,
    });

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

module.exports = {
  getGudang,
  getBarang,
  getSupplier,
  getKasBank,
  getHpp,
  getDetailForm,
  saveData,
  hapusKartuStokMaklon,
};
