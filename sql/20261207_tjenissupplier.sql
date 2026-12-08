-- Master Jenis Supplier + relasi ke tsupplier
-- Kode menu: 35 (Master > Jenis Supplier)

CREATE TABLE IF NOT EXISTS tjenissupplier (
  js_kode int(11) NOT NULL AUTO_INCREMENT,
  js_nama varchar(50) NOT NULL,
  PRIMARY KEY (js_kode)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

INSERT INTO tjenissupplier (js_nama)
SELECT 'Kain' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM tjenissupplier WHERE js_nama = 'Kain');

INSERT INTO tjenissupplier (js_nama)
SELECT 'Penjahit' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM tjenissupplier WHERE js_nama = 'Penjahit');

ALTER TABLE tsupplier
  ADD COLUMN sup_js_kode int(11) DEFAULT NULL AFTER sup_email;

INSERT INTO tmenu (MEN_ID, MEN_KETERANGAN, men_modul)
VALUES (35, 'Jenis Supplier', 1)
ON DUPLICATE KEY UPDATE MEN_KETERANGAN = VALUES(MEN_KETERANGAN);

-- Beri akses menu baru ke semua user yang sudah punya akses menu Supplier (8).
INSERT INTO thakuser
  (HAK_USER_KODE, HAK_MEN_ID, hak_men_insert, hak_men_edit, hak_men_delete, hak_men_view)
SELECT h.HAK_USER_KODE, 35, h.hak_men_insert, h.hak_men_edit, h.hak_men_delete, h.hak_men_view
FROM (SELECT * FROM thakuser WHERE HAK_MEN_ID = 8) h
WHERE NOT EXISTS (
  SELECT 1 FROM thakuser x
  WHERE x.HAK_USER_KODE = h.HAK_USER_KODE AND x.HAK_MEN_ID = 35
);
