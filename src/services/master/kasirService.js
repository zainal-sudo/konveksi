const db = require("../../config/database");

const SELECT_BASE = `
  SELECT
    ksr_kode AS kode,
    ksr_nama AS nama
  FROM tkasir
`;

const getAll = async () => {
  const [rows] = await db.query(`${SELECT_BASE} ORDER BY ksr_kode`);
  return rows;
};

const getById = async (kode) => {
  const [[row]] = await db.query(`${SELECT_BASE} WHERE ksr_kode = ?`, [kode]);
  if (!row) throw new Error("Kasir tidak ditemukan.");
  return row;
};

const saveData = async (payload) => {
  const { isEdit, kode, nama } = payload;

  if (!kode || !String(kode).trim()) throw new Error("Kode kasir wajib diisi.");
  if (!nama || !nama.trim()) throw new Error("Nama kasir wajib diisi.");

  const kodeTrim = String(kode).trim();

  const [[dupeNama]] = await db.query(
    `SELECT ksr_kode FROM tkasir
     WHERE LOWER(ksr_nama) = LOWER(?) AND ksr_kode <> ?`,
    [nama.trim(), isEdit ? kodeTrim : ""],
  );
  if (dupeNama) throw new Error(`Kasir "${nama.trim()}" sudah ada.`);

  if (isEdit) {
    const [[existing]] = await db.query(
      `SELECT ksr_kode FROM tkasir WHERE ksr_kode = ?`,
      [kodeTrim],
    );
    if (!existing) throw new Error("Kasir tidak ditemukan.");

    await db.query(`UPDATE tkasir SET ksr_nama = ? WHERE ksr_kode = ?`, [
      nama.trim(),
      kodeTrim,
    ]);
    return { kode: kodeTrim };
  }

  const [[dupeKode]] = await db.query(
    `SELECT ksr_kode FROM tkasir WHERE ksr_kode = ?`,
    [kodeTrim],
  );
  if (dupeKode) throw new Error(`Kode "${kodeTrim}" sudah ada.`);

  await db.query(`INSERT INTO tkasir (ksr_kode, ksr_nama) VALUES (?, ?)`, [
    kodeTrim,
    nama.trim(),
  ]);
  return { kode: kodeTrim };
};

const deleteData = async (kode) => {
  const [result] = await db.query(`DELETE FROM tkasir WHERE ksr_kode = ?`, [
    kode,
  ]);
  if (result.affectedRows === 0) throw new Error("Kasir tidak ditemukan.");
};

module.exports = { getAll, getById, saveData, deleteData };
