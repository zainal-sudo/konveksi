-- Opsi harga penjualan: BAKUL (default) / ECER
ALTER TABLE tso_hdr
  ADD COLUMN so_harga_mode varchar(10) NOT NULL DEFAULT 'BAKUL' AFTER so_istax;

ALTER TABLE tpending_hdr
  ADD COLUMN pen_harga_mode varchar(10) NOT NULL DEFAULT 'BAKUL' AFTER pen_memo;

UPDATE tso_hdr
   SET so_harga_mode = 'BAKUL'
 WHERE so_harga_mode IS NULL OR so_harga_mode = '';
