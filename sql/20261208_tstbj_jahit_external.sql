-- STBJ Jahit External (maklon / jahit ke supplier luar)
--
-- Header STBJ mendapat:
--   stbj_jenis       : INTERNAL (jahit sendiri) / EXTERNAL (jahit supplier)
--   stbj_sup_kode    : supplier jasa jahit (wajib saat EXTERNAL)
--   stbj_rek_kas     : rekening kas/bank pembayaran jasa jahit (langsung lunas)
--   stbj_jml_jahit   : total biaya jasa jahit = SUM(tarif x jumlah)
--
-- Detail STBJ mendapat tarif jasa jahit per unit (hanya dipakai saat EXTERNAL).
--
-- Jurnal (lihat src/utils/jurnalStbj.js):
--   EXTERNAL : Dr Persediaan Barang Jadi (bahan + tarif jahit)
--              Cr Persediaan Bahan
--              Cr Kas/Bank (stbj_rek_kas) = total tarif jahit
--   INTERNAL : tetap seperti sebelumnya (bahan + hutang upah/nbb).
--
-- Trigger stok ikut memasukkan tarif jahit ke HPP (avgcost) barang jadi,
-- sehingga nilai persediaan di kartu stok = nilai jurnal.

ALTER TABLE tstbj_hdr
  ADD COLUMN stbj_jenis VARCHAR(10) NOT NULL DEFAULT 'INTERNAL'
    COMMENT 'INTERNAL=jahit sendiri, EXTERNAL=jahit supplier' AFTER stbj_keterangan;

ALTER TABLE tstbj_hdr
  ADD COLUMN stbj_sup_kode VARCHAR(10) NULL
    COMMENT 'Supplier jasa jahit (EXTERNAL)' AFTER stbj_jenis;

ALTER TABLE tstbj_hdr
  ADD COLUMN stbj_rek_kas VARCHAR(20) NULL
    COMMENT 'Rekening kas/bank pembayaran jasa jahit (EXTERNAL, langsung lunas)' AFTER stbj_sup_kode;

ALTER TABLE tstbj_hdr
  ADD COLUMN stbj_jml_jahit DOUBLE NULL DEFAULT 0
    COMMENT 'Total biaya jasa jahit eksternal' AFTER stbj_rek_kas;

ALTER TABLE tstbj_dtl
  ADD COLUMN stbjd_tarif_jahit DOUBLE NULL DEFAULT 0
    COMMENT 'Tarif jasa jahit per unit (EXTERNAL)' AFTER stbjd_koli;

-- ── Trigger insert: HPP barang jadi ikut tarif jahit saat EXTERNAL ────
DROP TRIGGER IF EXISTS trg_after_insert_tstbj_dtl;

DELIMITER $$
CREATE TRIGGER trg_after_insert_tstbj_dtl AFTER INSERT ON tstbj_dtl
FOR EACH ROW
BEGIN
    DECLARE v_gdg_kode VARCHAR(10);
    DECLARE v_tanggal DATE;
    DECLARE v_jenis VARCHAR(10);
    DECLARE v_selesai INT DEFAULT 0;

    DECLARE v_bhn_kode INT;
    DECLARE v_bhn_qty DOUBLE;
    DECLARE v_bhn_avgcost DOUBLE;
    DECLARE v_total_hargapokok DOUBLE DEFAULT 0;
    DECLARE v_total_nbb DOUBLE DEFAULT 0;

    DECLARE cur_komposisi CURSOR FOR
        SELECT k.bk_bhn_kode, k.bk_qty,
               COALESCE(
                   (SELECT m.mst_avgcost
                    FROM tmasterstok m
                    WHERE m.mst_brg_kode = k.bk_bhn_kode
                      AND m.mst_gdg_kode = 'GB-01'
                      AND m.mst_avgcost > 0
                    ORDER BY m.mst_tanggal DESC, m.mst_id DESC
                    LIMIT 1),
                   (SELECT b.brg_hrgbeli FROM tbarang b WHERE b.brg_kode = k.bk_bhn_kode),
                   0
               ) AS avg_cost_bhn
        FROM tbarangkomposisi k
        WHERE k.bk_brg_kode = NEW.stbjd_brg_kode
          -- bahan penolong sudah diexpense saat pembelian, tidak ikut HPP
          AND k.bk_bhn_kode NOT IN (SELECT brg_kode FROM tbarang WHERE brg_gr_kode = 2);

    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_selesai = 1;

    SELECT stbj_gdg_kode, stbj_tanggal, IFNULL(stbj_jenis, 'INTERNAL')
    INTO v_gdg_kode, v_tanggal, v_jenis
    FROM tstbj_hdr
    WHERE stbj_nomor = NEW.stbjd_stbj_nomor;

    SELECT IFNULL(SUM(nbb_jumlah), 0)
    INTO v_total_nbb
    FROM tbarang_nbb
    WHERE nbb_brg_kode = NEW.stbjd_brg_kode;

    -- EXTERNAL: biaya konversi = tarif jahit supplier (per unit)
    -- INTERNAL: biaya konversi = biaya non bahan baku (nbb)
    IF v_jenis = 'EXTERNAL' THEN
        SET v_total_hargapokok = IFNULL(NEW.stbjd_tarif_jahit, 0);
    ELSE
        SET v_total_hargapokok = v_total_nbb;
    END IF;

    OPEN cur_komposisi;
    read_loop: LOOP
        FETCH cur_komposisi INTO v_bhn_kode, v_bhn_qty, v_bhn_avgcost;
        IF v_selesai = 1 THEN
            LEAVE read_loop;
        END IF;

        SET v_total_hargapokok = v_total_hargapokok + (v_bhn_qty * v_bhn_avgcost);

        IF NEW.stbjd_jumlah > 0 THEN
            INSERT INTO tmasterstok (
                mst_brg_kode, mst_gdg_kode, mst_stok_in, mst_stok_out, mst_tanggal, mst_noreferensi, mst_hargabeli, mst_avgcost
            )
            VALUES (
                v_bhn_kode, 'GB-01', 0, (v_bhn_qty * NEW.stbjd_jumlah), v_tanggal, NEW.stbjd_stbj_nomor, v_bhn_avgcost, v_bhn_avgcost
            );

            UPDATE tbarang
            SET brg_stok = IFNULL(brg_stok, 0) - (v_bhn_qty * NEW.stbjd_jumlah)
            WHERE brg_kode = v_bhn_kode;
        END IF;
    END LOOP;
    CLOSE cur_komposisi;

    IF NEW.stbjd_jumlah > 0 THEN
        INSERT INTO tmasterstok (
            mst_brg_kode,
            mst_gdg_kode,
            mst_stok_in,
            mst_stok_out,
            mst_tanggal,
            mst_noreferensi,
            mst_hargabeli,
            mst_avgcost
        )
        VALUES (
            NEW.stbjd_brg_kode,
            v_gdg_kode,
            NEW.stbjd_jumlah,
            0,
            v_tanggal,
            NEW.stbjd_stbj_nomor,
            v_total_hargapokok,
            v_total_hargapokok
        );

        UPDATE tbarang
        SET brg_stok = IFNULL(brg_stok, 0) + NEW.stbjd_jumlah,
            brg_hrgbeli = v_total_hargapokok
        WHERE brg_kode = NEW.stbjd_brg_kode;
    END IF;
END$$
DELIMITER ;
