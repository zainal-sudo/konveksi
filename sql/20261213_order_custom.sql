-- Order Custom
-- Dokumen pesanan customer dengan qty & harga per barang. Penjualan (SO)
-- dapat direlasikan ke nomor order custom lewat tso_hdr.so_oc_nomor, lalu
-- status order dihitung dari qty yang sudah terjual:
--   BELUM    = belum ada penjualan untuk order tsb
--   SEBAGIAN = sudah ada penjualan, tapi belum semua qty terpenuhi
--   SELESAI  = seluruh qty pada semua baris sudah terpenuhi

CREATE TABLE IF NOT EXISTS torder_custom (
  oc_nomor          VARCHAR(30)  NOT NULL,
  oc_tanggal        DATE         NOT NULL,
  oc_cus_kode       VARCHAR(20)  DEFAULT NULL,
  oc_memo           VARCHAR(255) DEFAULT '',
  oc_date_create    DATETIME     DEFAULT NULL,
  oc_user_create    VARCHAR(10)  DEFAULT NULL,
  oc_date_modified  DATETIME     DEFAULT NULL,
  oc_user_modified  VARCHAR(10)  DEFAULT NULL,
  PRIMARY KEY (oc_nomor),
  KEY idx_oc_tanggal (oc_tanggal),
  KEY idx_oc_cus (oc_cus_kode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS torder_custom_dtl (
  ocd_oc_nomor    VARCHAR(30)  NOT NULL,
  ocd_nourut      INT          NOT NULL,
  ocd_brg_kode    INT          NOT NULL,
  ocd_qty         DOUBLE       NOT NULL DEFAULT 0,
  ocd_harga       DOUBLE       NOT NULL DEFAULT 0,
  ocd_keterangan  VARCHAR(150) DEFAULT '',
  PRIMARY KEY (ocd_oc_nomor, ocd_nourut),
  KEY idx_ocd_brg (ocd_brg_kode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Relasi penjualan -> order custom
ALTER TABLE tso_hdr
  ADD COLUMN so_oc_nomor VARCHAR(30) DEFAULT NULL AFTER so_um_nomor,
  ADD KEY idx_so_oc_nomor (so_oc_nomor);

-- Relasi transaksi pending -> order custom (ikut terbawa saat ambil pending)
ALTER TABLE tpending_hdr
  ADD COLUMN pen_oc_nomor VARCHAR(30) DEFAULT NULL AFTER pen_cabang;

-- Menu Order Custom (hanya pusat; user cabang tidak diberi akses)
INSERT INTO tmenu (MEN_ID, MEN_KETERANGAN, men_modul)
VALUES (39, 'Order Custom', 1)
ON DUPLICATE KEY UPDATE MEN_KETERANGAN = VALUES(MEN_KETERANGAN);
