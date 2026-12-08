const db = require("../../config/database");

const SELECT_BASE = `
  SELECT
    js_kode AS kode,
    js_nama AS nama
  FROM tjenissupplier
`;

const getAll = async () => {
  const [rows] = await db.query(`${SELECT_BASE} ORDER BY js_kode`);
  return rows;
};

const getById = async (kode) => {
  const [[row]] = await db.query(`${SELECT_BASE} WHERE js_kode = ?`, [kode]);
  if (!row) throw new Error("Jenis Supplier tidak ditemukan.");
  return row;
};

const saveData = async (payload) => {
  const { isEdit, kode, nama } = payload;

  if (!nama || !nama.trim()) throw new Error("Nama jenis supplier wajib diisi.");

  const [[dupe]] = await db.query(
    `SELECT js_kode FROM tjenissupplier WHERE LOWER(js_nama) = LOWER(?) AND js_kode <> ?`,
    [nama.trim(), isEdit ? kode : 0],
  );
  if (dupe) throw new Error(`Jenis Supplier "${nama.trim()}" sudah ada.`);

  if (isEdit) {
    if (!kode) throw new Error("Kode jenis supplier tidak valid.");

    const [[existing]] = await db.query(
      `SELECT js_kode FROM tjenissupplier WHERE js_kode = ?`,
      [kode],
    );
    if (!existing) throw new Error("Jenis Supplier tidak ditemukan.");

    await db.query(`UPDATE tjenissupplier SET js_nama = ? WHERE js_kode = ?`, [
      nama.trim(),
      kode,
    ]);
    return { kode };
  }

  const [result] = await db.query(
    `INSERT INTO tjenissupplier (js_nama) VALUES (?)`,
    [nama.trim()],
  );
  return { kode: result.insertId };
};

const deleteData = async (kode) => {
  const [[cek]] = await db.query(
    `SELECT COUNT(*) AS c FROM tsupplier WHERE sup_js_kode = ?`,
    [kode],
  );
  if (cek.c > 0) {
    throw new Error(
      "Jenis Supplier ini masih dipakai di data Supplier. Tidak bisa dihapus.",
    );
  }
  await db.query(`DELETE FROM tjenissupplier WHERE js_kode = ?`, [kode]);
};

module.exports = { getAll, getById, saveData, deleteData };
