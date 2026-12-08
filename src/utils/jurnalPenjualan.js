const db = require("../config/database");

/**
 * Jurnal otomatis Penjualan (SO) - penjualan langsung / kasir multi-metode.
 *
 * Skema per nota (nomor jurnal = nomor SO; idempotent, regenerasi saat edit):
 *
 *   Dr {cbg_rek_kas} KAS CABANG        = so_dp     (cash diterima - kembalian)
 *   Dr 12.001 BANK                     = so_card   (card / debit)
 *   Dr {cbg_rek_piutang} PIUTANG       = so_piutang
 *   Dr {cbg_rek_umpenjualan} U.MUKA PJ = pemakaian deposit (Get DP —
 *                                        bisa lebih dari satu baris, satu
 *                                        per Penerimaan Lain-Lain yang
 *                                        terpakai, lihat tso_um_dtl)
 *   Dr 23.045 BIAYA PEMBULATAN         = so_pembulatan (pembulatan tagihan)
 *   Dr 21.004 POTONGAN PENJULAN        = diskon faktur + voucher
 *   Dr 23.001 BIAYA PRODUKSI           = Σ (qty keluar x HPP barang)   [HPP penjualan]
 *   Cr {cbg_rek_penjualan} PENJUALAN   = bruto barang (Σ qty x harga x disc item)
 *   Cr {cbg_rek_persediaan / gr_rek_kode} PERSEDIAAN = Σ (qty keluar x HPP barang)
 *   Cr 23.018 BY KIRIM           = so_ongkir (ongkir ditagih ke customer => kredit/minus biaya)
 *   Cr 19.005 PPN KELUARAN       = so_taxamount (bila pajak)
 *
 * Balance terjamin dari angka sebenarnya:
 *   kas+bank+piutang+um = (amount+ongkir) - voucher   (=enforcer saveData)
 *   potongan         = (bruto - (amount - tax)) + voucher
 *   hpp              = persediaan keluar (sumber sama, Dr 26.001 vs Cr 17.00x)
 *   => debit total   = amount+ongkir-voucher + um + bruto-amount+tax + voucher + hpp = bruto + ongkir + tax + hpp
 *   => kredit total  = bruto + ongkir + tax + hpp
 */

const REK_KAS = "11.002"; // KAS BESAR
const REK_BANK = "12.001"; // BANK
const REK_PIUTANG = "14.001"; // PIUTANG DAGANG
const REK_POTONGAN = "21.004"; // POTONGAN PENJUALAN
const REK_PENJUALAN = "21.001"; // PENJUALAN BARANG
const REK_HPP = "26.001"; // BPP (= HPP penjualan)
const REK_PERSEDIAAN_FALLBACK = "17.004"; // PERSEDIAAN BARANG JADI
const REK_ONGKIR = "23.018"; // BY KIRIM
const REK_PPN = "19.005"; // PPN KELUARAN
const REK_UMPENJUALAN = "19.001"; // UANG MUKA PENJUALAN (deposit customer)
const REK_PEMBULATAN = "23.045"; // BIAYA PEMBULATAN

const TIPE = "SO";

const deleteAutoJurnalPenjualan = async (conn, nomor) => {
  await conn.query(`DELETE FROM tjurnalitem WHERE jurd_jur_no = ?`, [nomor]);
  await conn.query(`DELETE FROM tjurnal WHERE jur_no = ?`, [nomor]);
};

// ── Tulis jurnal + assert balance ─────────────────────────────────────
const writeJurnal = async (conn, { jurNo, tanggal, tipe, keterangan, user, debets, kredits }) => {
  const dts = debets.filter((r) => r.nilai > 0);
  const crs = kredits.filter((r) => r.nilai > 0);
  if (dts.length === 0 && crs.length === 0) return null;

  const totalDebet = dts.reduce((s, r) => s + r.nilai, 0);
  const totalKredit = crs.reduce((s, r) => s + r.nilai, 0);
  if (Math.round(totalDebet) !== Math.round(totalKredit)) {
    throw new Error(
      `Jurnal penjualan ${jurNo} tidak balance (D:${Math.round(totalDebet)} K:${Math.round(totalKredit)}).`
    );
  }
  if (totalDebet <= 0) return null;

  await conn.query(
    `INSERT INTO tjurnal
       (jur_no, jur_tanggal, jur_tipetransaksi, jur_keterangan,
        jur_isclosed, date_create, user_create)
     VALUES (?, ?, ?, ?, 0, NOW(), ?)`,
    [jurNo, tanggal, tipe || TIPE, keterangan || (tipe || TIPE), user || "SYSTEM"]
  );

  let nourut = 0;
  for (const r of dts) {
    nourut++;
    await conn.query(
      `INSERT INTO tjurnalitem
         (jurd_jur_no, jurd_rek_kode, jurd_nourut, jurd_keterangan, jurd_debet, jurd_kredit)
       VALUES (?, ?, ?, ?, ?, 0)`,
      [jurNo, r.rek, nourut, r.ket.slice(0, 250), r.nilai]
    );
  }
  for (const r of crs) {
    nourut++;
    await conn.query(
      `INSERT INTO tjurnalitem
         (jurd_jur_no, jurd_rek_kode, jurd_nourut, jurd_keterangan, jurd_debet, jurd_kredit)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [jurNo, r.rek, nourut, r.ket.slice(0, 250), r.nilai]
    );
  }
  return jurNo;
};

// ── Akun-akun cabang (master cabang → fallback akun global) ───────────
// Mengembalikan { kas, piutang, penjualan, persediaan }; yang kosong = null
const getCabangRek = async (conn, cabangKode) => {
  const [[c]] = await conn.query(
    `SELECT cbg_rek_persediaan, cbg_rek_kas, cbg_rek_penjualan, cbg_rek_piutang, cbg_rek_umpenjualan
        FROM tcabang WHERE cbg_kode = ?`,
    [cabangKode]
  );
  return {
    kas: String(c?.cbg_rek_kas || "").trim() || null,
    piutang: String(c?.cbg_rek_piutang || "").trim() || null,
    penjualan: String(c?.cbg_rek_penjualan || "").trim() || null,
    persediaan: String(c?.cbg_rek_persediaan || "").trim() || null,
    umPenjualan: String(c?.cbg_rek_umpenjualan || "").trim() || null,
  };
};

// ── Jurnal Penjualan: dibaca dari tso_hdr/tso_dtl yang sudah ter-insert ──
// data: { nomor, user, cabang }
const createAutoJurnalPenjualan = async (conn, data) => {
  const { nomor, user, cabang } = data;

  await deleteAutoJurnalPenjualan(conn, nomor);

  const [[h]] = await conn.query(
    `SELECT so_tanggal, so_cus_kode, so_memo,
            so_amount, so_taxamount, so_ongkir,
            so_dp, so_voucher, so_no_voucher, so_card, so_piutang,
            IFNULL(so_pembulatan, 0) AS pembulatan,
            IFNULL(so_umpenjualan, 0) AS umPenjualan, IFNULL(so_um_nomor, '') AS umNomor
        FROM tso_hdr WHERE so_nomor = ?`,
    [nomor]
  );
  if (!h) return null;

  // ── Detail pemakaian uang muka (Get DP) — bisa beberapa deposit per nota ──
  // Sumber kebenaran: tso_um_dtl. Bila kosong (data lama belum termigrasi),
  // fallback ke kolom lama tso_hdr.so_umpenjualan + so_um_nomor.
  const [umRows] = await conn.query(
    `SELECT so_umd_jur_no AS jurNo, so_umd_nilai AS nilai
       FROM tso_um_dtl
      WHERE so_umd_so_nomor = ? AND IFNULL(so_umd_nilai, 0) <> 0
      ORDER BY so_umd_nourut ASC`,
    [nomor]
  );
  const umDetail = (umRows || []).map((r) => ({
    jurNo: String(r.jurNo || "").trim(),
    nilai: Math.round(Number(r.nilai) || 0),
  }));
  const umPenjualan = umDetail.length
    ? umDetail.reduce((s, u) => s + u.nilai, 0)
    : Math.round(Number(h.umPenjualan) || 0);

  const amount = Math.round(Number(h.so_amount) || 0);
  const tax = Math.round(Number(h.so_taxamount) || 0);
  const ongkir = Math.round(Number(h.so_ongkir) || 0);
  const kas = Math.round(Number(h.so_dp) || 0);
  const bank = Math.round(Number(h.so_card) || 0);
  const piutang = Math.round(Number(h.so_piutang) || 0);
  const voucher = Math.round(Number(h.so_voucher) || 0);
  const pembulatan = Math.round(Number(h.pembulatan) || 0);

  // Bruto barang = nilai barang sebelum diskon faktur
  const [[dt]] = await conn.query(
    `SELECT ROUND(COALESCE(SUM(sod_qty * (sod_harga * (100 - IFNULL(sod_discpr, 0)) / 100)), 0)) AS bruto
        FROM tso_dtl WHERE sod_so_nomor = ?`,
    [nomor]
  );
  const bruto = Math.round(Number(dt?.bruto) || 0);
  if (bruto <= 0 && kas <= 0 && bank <= 0 && piutang <= 0 && umPenjualan <= 0 && pembulatan <= 0) return null;

  // Diskon faktur yang benar-benar diterapkan = bruto - (amount setelah pajak dipisah)
  const potongan = Math.max(0, bruto - Math.max(0, amount - tax)) + voucher;

  const [[cus]] = await conn.query(`SELECT cus_nama FROM tcustomer WHERE cus_kode = ?`, [h.so_cus_kode]);
  const cusNama = cus?.cus_nama || String(h.so_cus_kode || "");

  // Tentukan rekening cabang (kas, piutang, penjualan, persediaan)
  const cabangAktif = cabang || "00";
  const cabRek = await getCabangRek(conn, cabangAktif);
  const rekKasCabang = cabRek.kas || REK_KAS;
  const rekPiutangCabang = cabRek.piutang || REK_PIUTANG;
  const rekPenjualanCabang = cabRek.penjualan || REK_PENJUALAN;
  const rekUmPenjualanCabang = cabRek.umPenjualan || REK_UMPENJUALAN;
  const rekPersediaanCabang = cabRek.persediaan;

  // ── HPP penjualan: dari baris stok-keluar milik nota ini ──
  const [hppRows] = await conn.query(
    `SELECT ms.mst_brg_kode AS brgKode, ms.mst_stok_out AS stokOut, ms.mst_avgcost AS avgcost,
            IFNULL(g.gr_rek_kode, '') AS rek
       FROM tmasterstok ms
       LEFT JOIN tbarang b ON b.brg_kode = ms.mst_brg_kode
       LEFT JOIN tgroup g ON g.gr_kode = b.brg_gr_kode
      WHERE ms.mst_noreferensi = ? AND ms.mst_stok_out > 0`,
    [nomor]
  );
  const persediaanMap = {}; // rek → { nama, nilai }
  let totalHpp = 0;
  for (const r of hppRows || []) {
    const nilai = (Number(r.stokOut) || 0) * (Number(r.avgcost) || 0);
    if (nilai <= 0) continue;
    // Jika ada setting akun persediaan khusus cabang, gunakan itu,
    // jika tidak pakai grup barang / fallback
    const rek = rekPersediaanCabang || r.rek || REK_PERSEDIAAN_FALLBACK;
    if (!persediaanMap[rek]) persediaanMap[rek] = { nama: r.brgKode, nilai: 0 };
    else persediaanMap[rek].nama += ` + ${r.brgKode}`;
    persediaanMap[rek].nilai += nilai;
    totalHpp += nilai;
  }

  const debets = [
    { rek: rekKasCabang, ket: `Kas tunai penjualan ${nomor} - ${cusNama}`, nilai: kas },
    { rek: REK_BANK, ket: `Card pembayaran ${nomor}`, nilai: bank },
    { rek: rekPiutangCabang, ket: `Piutang penjualan ${nomor} - ${cusNama}`, nilai: piutang },
  ];
  // Pemakaian uang muka: SATU BARIS per deposit yang terpakai (Get DP) —
  // keterangan menyebut nomor penerimaan lain-lain sumbernya.
  for (const u of umDetail) {
    debets.push({
      rek: rekUmPenjualanCabang,
      ket: `Pakai uang muka ${u.jurNo} penjualan ${nomor} - ${cusNama}`,
      nilai: u.nilai,
    });
  }
  // Fallback data lama (belum ada baris di tso_um_dtl)
  if (umDetail.length === 0 && umPenjualan > 0) {
    debets.push({
      rek: rekUmPenjualanCabang,
      ket: `Pakai uang muka ${h.umNomor || ""} penjualan ${nomor} - ${cusNama}`.trim(),
      nilai: umPenjualan,
    });
  }
  debets.push(
    {
      rek: REK_POTONGAN,
      ket: `Potongan penjualan ${nomor}${voucher ? ` (voucher ${h.so_no_voucher || ""})` : ""}`,
      nilai: potongan,
    },
    { rek: REK_HPP, ket: `HPP penjualan ${nomor} - ${cusNama}`, nilai: Math.round(totalHpp) }
  );
  // Pembulatan tagihan: nilai positif = tagihan dibulatkan ke bawah dan
  // selisihnya menjadi biaya pembulatan (debit). Nilai negatif = tagihan
  // dibulatkan ke atas (kredit biaya pembulatan).
  if (pembulatan > 0) {
    debets.push({
      rek: REK_PEMBULATAN,
      ket: `Biaya pembulatan penjualan ${nomor}`,
      nilai: pembulatan,
    });
  }
  const kredits = [
    { rek: rekPenjualanCabang, ket: `Penjualan barang ${nomor} - ${cusNama}`, nilai: bruto },
    { rek: REK_ONGKIR, ket: `Ongkir ditagih penjualan ${nomor}`, nilai: ongkir },
    { rek: REK_PPN, ket: `PPN keluaran ${nomor}`, nilai: tax },
  ];
  for (const [rek, v] of Object.entries(persediaanMap)) {
    kredits.push({
      rek,
      ket: `Persediaan keluar ${nomor} (${v.nama})`,
      nilai: Math.round(v.nilai),
    });
  }
  if (pembulatan < 0) {
    kredits.push({
      rek: REK_PEMBULATAN,
      ket: `Pembulatan penjualan ${nomor}`,
      nilai: -pembulatan,
    });
  }

  return writeJurnal(conn, {
    jurNo: nomor,
    tanggal: h.so_tanggal,
    keterangan: `Penjualan langsung ${nomor} - ${cusNama}${h.so_memo ? ` - ${h.so_memo}` : ""}`,
    user,
    debets,
    kredits,
  });
};

module.exports = {
  TIPE,
  REK_KAS,
  REK_BANK,
  REK_PIUTANG,
  REK_POTONGAN,
  REK_PENJUALAN,
  REK_ONGKIR,
  REK_PPN,
  REK_UMPENJUALAN,
  REK_PEMBULATAN,
  createAutoJurnalPenjualan,
  deleteAutoJurnalPenjualan,
};
