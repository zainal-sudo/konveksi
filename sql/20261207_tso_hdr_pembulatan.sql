-- Penjualan: pembulatan nilai nota (dibukukan sebagai Biaya Pembulatan)
-- Contoh: grand total 150.050, diinput pembulatan 50, maka tagihan menjadi
-- 150.000 dan Rp 50 dibukukan Dr BIAYA PEMBULATAN pada jurnal penjualan.

ALTER TABLE tso_hdr
  ADD COLUMN so_pembulatan double NULL DEFAULT 0
    COMMENT 'Pembulatan tagihan penjualan (nilai positif mengurangi tagihan, masuk biaya pembulatan)';

-- Akun biaya pembulatan (dipakai otomatis oleh jurnal penjualan).
INSERT INTO trekening (REK_KODE, REK_NAMA, REK_KOL_ID, REK_ISAKTIF, rek_urutan)
SELECT '23.045', 'BIAYA PEMBULATAN', 13, 1, 45
 WHERE NOT EXISTS (SELECT 1 FROM trekening WHERE REK_KODE = '23.045');
