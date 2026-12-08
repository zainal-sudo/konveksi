-- Maklon (Terima Jadi)
-- Bahan diserahkan ke supplier sebagai pengurang tagihan barang jadi.
-- Nilai bahan dihitung dari HPP/avg cost, barang jadi dari tagihan supplier.

CREATE TABLE IF NOT EXISTS tmaklon_hdr (
  mkl_nomor       VARCHAR(20)   NOT NULL,
  mkl_tanggal     DATE          NOT NULL,
  mkl_sup_kode    VARCHAR(10)   NOT NULL,
  mkl_gdg_bahan   VARCHAR(10)   NOT NULL,
  mkl_gdg_bj      VARCHAR(10)   NOT NULL,
  mkl_rek_kas     VARCHAR(20)   NOT NULL,
  mkl_memo        VARCHAR(150)  DEFAULT '',
  mkl_total_bahan DOUBLE        NOT NULL DEFAULT 0,
  mkl_total_jadi  DOUBLE        NOT NULL DEFAULT 0,
  mkl_total_bayar DOUBLE        NOT NULL DEFAULT 0,
  date_create     DATETIME      DEFAULT NULL,
  date_modified   DATETIME      DEFAULT NULL,
  user_create     VARCHAR(10)   DEFAULT NULL,
  user_modified   VARCHAR(10)   DEFAULT NULL,
  PRIMARY KEY (mkl_nomor),
  KEY idx_maklon_tgl (mkl_tanggal),
  KEY idx_maklon_sup (mkl_sup_kode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tmaklon_bahan_dtl (
  mkbd_mkl_nomor VARCHAR(20)  NOT NULL,
  mkbd_nourut    INT          NOT NULL,
  mkbd_brg_kode  INT          NOT NULL,
  mkbd_qty       DOUBLE       NOT NULL DEFAULT 0,
  mkbd_hpp       DOUBLE       NOT NULL DEFAULT 0,
  mkbd_nilai     DOUBLE       NOT NULL DEFAULT 0,
  mkbd_keterangan VARCHAR(150) DEFAULT '',
  PRIMARY KEY (mkbd_mkl_nomor, mkbd_nourut),
  KEY idx_maklon_bahan_brg (mkbd_brg_kode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tmaklon_jadi_dtl (
  mkjd_mkl_nomor VARCHAR(20)  NOT NULL,
  mkjd_nourut    INT          NOT NULL,
  mkjd_brg_kode  INT          NOT NULL,
  mkjd_qty       DOUBLE       NOT NULL DEFAULT 0,
  mkjd_harga     DOUBLE       NOT NULL DEFAULT 0,
  mkjd_nilai     DOUBLE       NOT NULL DEFAULT 0,
  mkjd_keterangan VARCHAR(150) DEFAULT '',
  PRIMARY KEY (mkjd_mkl_nomor, mkjd_nourut),
  KEY idx_maklon_jadi_brg (mkjd_brg_kode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
