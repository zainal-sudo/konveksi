const db = require("../config/database");

/**
 * Jurnal otomatis Maklon (Terima Jadi).
 *
 * Bahan diserahkan ke supplier sebagai pengurang tagihan barang jadi, sehingga
 * bukan penjualan. Nilai barang jadi = tagihan bruto supplier. Bahan keluar
 * persediaan memakai HPP buku (avg cost), sedangkan offset tagihan memakai
 * HPP kesepakatan yang boleh diedit user. Selisihnya dibebankan/dikreditkan
 * ke Biaya Produksi agar jurnal tetap balance.
 *
 *   Dr Persediaan Barang Jadi        = total tagihan jadi (bruto)
 *   Cr Persediaan Bahan              = total nilai bahan @ HPP buku
 *   Cr Kas/Bank (mkl_rek_kas)        = total bayar (jadi - bahan kesepakatan)
 *   Dr/Cr Biaya Produksi             = selisih (buku - kesepakatan)
 *
 * Nomor jurnal = nomor Maklon (idempotent, regenerasi saat edit).
 */

const REK_BJ_FALLBACK = "17.004"; // PERSEDIAAN BARANG JADI
const REK_BAHAN_FALLBACK = "17.005"; // PERSEDIAAN BAHAN
const REK_BIAYA_PRODUKSI = "23.001"; // BIAYA PRODUKSI

const AUTO_TIPE = "MAKLON";

const jurNoOf = (mklNomor) => mklNomor;

const createAutoJurnalMaklon = async (conn, data) => {
  const { nomor, tanggal, keterangan, user } = data;

  await deleteAutoJurnalMaklon(conn, nomor);

  const [[hdr]] = await conn.query(
    `SELECT h.mkl_rek_kas AS rekKas,
            (SELECT s.sup_nama FROM tsupplier s WHERE s.sup_kode = h.mkl_sup_kode) AS supNama
       FROM tmaklon_hdr h
      WHERE h.mkl_nomor = ?`,
    [nomor]
  );
  if (!hdr) throw new Error(`Maklon ${nomor} tidak ditemukan.`);
  if (!hdr.rekKas) {
    throw new Error(`Maklon ${nomor} belum memilih rekening kas/bank.`);
  }

  const [bahan] = await conn.query(
    `SELECT d.mkbd_brg_kode AS kode,
            d.mkbd_nilai_buku AS nilaiBuku,
            d.mkbd_nilai_kesepakatan AS nilaiKesepakatan,
            b.brg_nama AS nama, g.gr_rek_kode AS rek
       FROM tmaklon_bahan_dtl d
       JOIN tbarang b ON b.brg_kode = d.mkbd_brg_kode
       LEFT JOIN tgroup g ON g.gr_kode = b.brg_gr_kode
      WHERE d.mkbd_mkl_nomor = ?
        AND (d.mkbd_nilai_buku > 0 OR d.mkbd_nilai_kesepakatan > 0)`,
    [nomor]
  );
  const [jadi] = await conn.query(
    `SELECT d.mkjd_brg_kode AS kode, d.mkjd_nilai AS nilai,
            b.brg_nama AS nama, g.gr_rek_kode AS rek
       FROM tmaklon_jadi_dtl d
       JOIN tbarang b ON b.brg_kode = d.mkjd_brg_kode
       LEFT JOIN tgroup g ON g.gr_kode = b.brg_gr_kode
      WHERE d.mkjd_mkl_nomor = ? AND d.mkjd_nilai > 0`,
    [nomor]
  );
  if (!jadi.length) return null;

  const debit = []; // Dr barang jadi (+ biaya produksi bila selisih positif)
  const kredit = []; // Cr bahan, kas, (+ biaya produksi bila selisih negatif)
  let totalDebet = 0;
  let totalBahanBuku = 0;
  let totalBahanKesepakatan = 0;

  for (const r of jadi) {
    const nilai = Number(r.nilai) || 0;
    if (nilai <= 0) continue;
    const rek = r.rek || REK_BJ_FALLBACK;
    const idx = debit.findIndex((x) => x.rek === rek);
    if (idx >= 0) {
      debit[idx].nilai += nilai;
      debit[idx].nama += ` + ${r.nama}`;
    } else {
      debit.push({ rek, nama: r.nama || "", nilai });
    }
    totalDebet += nilai;
  }

  for (const r of bahan) {
    const nilaiBuku = Number(r.nilaiBuku) || 0;
    const nilaiKesepakatan = Number(r.nilaiKesepakatan) || 0;
    totalBahanBuku += nilaiBuku;
    totalBahanKesepakatan += nilaiKesepakatan;

    if (nilaiBuku <= 0) continue;
    const rek = r.rek || REK_BAHAN_FALLBACK;
    const idx = kredit.findIndex((x) => x.rek === rek);
    if (idx >= 0) {
      kredit[idx].nilai += nilaiBuku;
      kredit[idx].nama += ` + ${r.nama}`;
    } else {
      kredit.push({ rek, nama: r.nama || "", nilai: nilaiBuku });
    }
  }

  const neto = totalDebet - totalBahanKesepakatan;
  if (neto < 0) {
    throw new Error(
      `Nilai bahan (${Math.round(totalBahanKesepakatan)}) melebihi tagihan barang jadi (${Math.round(totalDebet)}) untuk ${nomor}.`
    );
  }
  if (neto > 0) {
    const supNama = hdr.supNama || "Supplier";
    kredit.push({
      rek: hdr.rekKas,
      nama: supNama,
      nilai: neto,
      ket: `Pembayaran maklon ${supNama} ${nomor}`,
    });
  }

  // Selisih = (HPP buku - HPP kesepakatan) x qty.
  // Positif => biaya tambahan (Dr). Negatif => pengurang biaya (Cr).
  const selisih = totalBahanBuku - totalBahanKesepakatan;
  if (selisih > 0) {
    debit.push({
      rek: REK_BIAYA_PRODUKSI,
      nama: "BIAYA PRODUKSI",
      nilai: selisih,
      ket: `Selisih HPP bahan maklon ${nomor}`,
    });
  } else if (selisih < 0) {
    kredit.push({
      rek: REK_BIAYA_PRODUKSI,
      nama: "BIAYA PRODUKSI",
      nilai: -selisih,
      ket: `Selisih HPP bahan maklon ${nomor}`,
    });
  }

  const grandDebet = totalDebet + Math.max(selisih, 0);
  const grandKredit =
    totalBahanBuku + neto + Math.max(-selisih, 0);

  if (totalDebet <= 0) return null;
  if (Math.round(grandDebet) !== Math.round(grandKredit)) {
    throw new Error(
      `Jurnal Maklon tidak balance (D:${Math.round(grandDebet)} K:${Math.round(grandKredit)}) untuk ${nomor}.`
    );
  }

  const jurNo = jurNoOf(nomor);

  await conn.query(
    `INSERT INTO tjurnal
       (jur_no, jur_tanggal, jur_tipetransaksi, jur_keterangan,
        jur_isclosed, date_create, user_create)
     VALUES (?, ?, ?, ?, 0, NOW(), ?)`,
    [
      jurNo,
      tanggal,
      AUTO_TIPE,
      keterangan || "Maklon Terima Jadi",
      user || "SYSTEM",
    ]
  );

  let nourut = 0;
  for (const r of debit) {
    nourut++;
    await conn.query(
      `INSERT INTO tjurnalitem
         (jurd_jur_no, jurd_rek_kode, jurd_nourut, jurd_keterangan, jurd_debet, jurd_kredit)
       VALUES (?, ?, ?, ?, ?, 0)`,
      [
        jurNo,
        r.rek,
        nourut,
        (r.ket || `Barang jadi maklon ${r.nama}`).slice(0, 250),
        Math.round(r.nilai),
      ]
    );
  }
  for (const r of kredit) {
    nourut++;
    const ket = (r.ket || `Bahan maklon ${r.nama}`).slice(0, 250);
    await conn.query(
      `INSERT INTO tjurnalitem
         (jurd_jur_no, jurd_rek_kode, jurd_nourut, jurd_keterangan, jurd_debet, jurd_kredit)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [jurNo, r.rek, nourut, ket, Math.round(r.nilai)]
    );
  }

  return jurNo;
};

const deleteAutoJurnalMaklon = async (conn, nomor) => {
  const jurNo = jurNoOf(nomor);
  await conn.query(`DELETE FROM tjurnalitem WHERE jurd_jur_no = ?`, [jurNo]);
  await conn.query(`DELETE FROM tjurnal WHERE jur_no = ?`, [jurNo]);
};

const cekRekeningJurnal = async () => {
  const [rows] = await db.query(
    `SELECT REK_KODE, REK_NAMA FROM trekening WHERE REK_KODE IN (?, ?, ?) ORDER BY REK_KODE`,
    [REK_BJ_FALLBACK, REK_BAHAN_FALLBACK, REK_BIAYA_PRODUKSI]
  );
  return rows;
};

module.exports = {
  REK_BJ_FALLBACK,
  REK_BAHAN_FALLBACK,
  REK_BIAYA_PRODUKSI,
  AUTO_TIPE,
  jurNoOf,
  createAutoJurnalMaklon,
  deleteAutoJurnalMaklon,
  cekRekeningJurnal,
};
