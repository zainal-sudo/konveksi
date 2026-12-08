-- Master barang: harga ecer (retail) = harga jual (bakul) + 5.000.
-- Nilai diisi otomatis oleh form master barang; disimpan terpisah supaya
-- bisa dipakai untuk kebutuhan transaksi/report ecer tanpa mengubah harga jual.
ALTER TABLE tbarang
  ADD COLUMN brg_hrgecer double NULL DEFAULT 0
    COMMENT 'Harga ecer (retail) = harga jual + 5.000';

-- Backfill data lama: harga ecer = harga jual (bakul) + 5.000.
-- Barang tanpa harga jual tetap 0.
UPDATE tbarang
   SET brg_hrgecer = IF(IFNULL(brg_hrgjual, 0) > 0, brg_hrgjual + 5000, 0)
 WHERE brg_hrgecer IS NULL OR brg_hrgecer = 0;
