const db = require("../../config/database");

const SELECT_BASE = `
  SELECT
    s.Sup_kode AS kode, s.Sup_nama AS nama, s.Sup_alamat AS alamat, s.Sup_kota AS kota,
    s.Sup_fax AS fax, s.Sup_telp AS telp, s.Sup_CP AS cp, s.Sup_hutang AS hutang, s.Sup_top AS top,
    s.sup_bank AS bank, s.sup_rekening AS rekening, s.sup_atasnama AS atasNama, s.sup_cabang AS cabang,
    s.sup_email AS email, s.sup_js_kode AS jsKode, js.js_nama AS jsNama
  FROM tsupplier s
  LEFT JOIN tjenissupplier js ON js.js_kode = s.sup_js_kode
`;

const getAll = async () => {
  const [rows] = await db.query(`${SELECT_BASE} ORDER BY s.Sup_kode`);
  return rows;
};

const getById = async (kode) => {
  const [[row]] = await db.query(`${SELECT_BASE} WHERE s.Sup_kode = ?`, [kode]);
  if (!row) throw new Error("Supplier tidak ditemukan.");
  return row;
};

const saveData = async (payload, username) => {
  const { 
    isEdit, kode, nama, alamat, kota, fax, telp, cp, top, 
    bank, rekening, atasNama, cabang, email, jsKode
  } = payload;

  const jenisSupplier = jsKode ? Number(jsKode) : null;
  if (jenisSupplier) {
    const [[js]] = await db.query(
      `SELECT js_kode FROM tjenissupplier WHERE js_kode = ?`,
      [jenisSupplier],
    );
    if (!js) throw new Error("Jenis Supplier yang dipilih tidak valid.");
  }

  const now = new Date();
  let kodeSupplier = kode; // Tampung kode awal

  if (isEdit) {
    await db.query(
      `UPDATE tsupplier SET 
        Sup_nama = ?, Sup_alamat = ?, Sup_kota = ?, Sup_fax = ?, Sup_telp = ?, 
        Sup_CP = ?, Sup_top = ?, sup_bank = ?, sup_rekening = ?, sup_atasnama = ?, 
        sup_cabang = ?, sup_email = ?, sup_js_kode = ?, date_modified = ?, user_modified = ?
       WHERE Sup_kode = ?`,
      [
        nama, alamat || "", kota || "", fax || "", telp || "", 
        cp || "", top || 0, bank || "", rekening || "", atasNama || "", 
        cabang || "", email || "", jenisSupplier, now, username, kodeSupplier
      ],
    );
  } else {
    // 💡 JIKA KODE KOSONG ATAU UNTUK AMANNYA KITA GENERATE OTOMATIS
    if (!kodeSupplier || kodeSupplier.trim() === "") {
      // Ambil kode terbesar yang nilainya angka (menggunakan CAST agar urutan string tetap benar secara numerik)
      const [[maxRow]] = await db.query(
        `SELECT Sup_kode FROM tsupplier 
         WHERE Sup_kode REGEXP '^[0-9]+$' 
         ORDER BY CAST(Sup_kode AS UNSIGNED) DESC LIMIT 1`
      );

      let nextNumber = 1;
      if (maxRow && maxRow.Sup_kode) {
        nextNumber = parseInt(maxRow.Sup_kode, 10) + 1;
      }

      // Format menjadi 6 digit dengan padding nol di depan (e.g., 000048)
      kodeSupplier = String(nextNumber).padStart(6, '0');
    } else {
      // Jika user menginputkan kode manual, pastikan kodenya belum ada di database
      const [[cek]] = await db.query(
        `SELECT COUNT(*) AS c FROM tsupplier WHERE Sup_kode = ?`,
        [kodeSupplier],
      );
      if (cek.c > 0) throw new Error(`Kode Supplier "${kodeSupplier}" sudah ada.`);
    }

    // Jalankan INSERT menggunakan kodeSupplier yang sudah fix
    await db.query(
      `INSERT INTO tsupplier 
        (Sup_kode, Sup_nama, Sup_alamat, Sup_kota, Sup_fax, Sup_telp, Sup_CP, Sup_hutang, Sup_top, 
         sup_bank, sup_rekening, sup_atasnama, sup_cabang, date_create, user_create, sup_email, sup_js_kode) 
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        kodeSupplier, nama, alamat || "", kota || "", fax || "", telp || "", cp || "", 
        top || 0, bank || "", rekening || "", atasNama || "", cabang || "", now, username, email || "", jenisSupplier
      ],
    );
  }
  return { kode: kodeSupplier };
};

const deleteData = async (kode) => {
  // Anda bisa menambahkan validasi cek foreign key di sini jika nanti sudah ada tabel transaksi pembelian
  await db.query(`DELETE FROM tsupplier WHERE Sup_kode = ?`, [kode]);
};

module.exports = { getAll, getById, saveData, deleteData };