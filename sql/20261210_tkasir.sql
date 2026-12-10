-- Master Kasir (field: kode & nama)
-- Kode menu: 37 (Master > Kasir)

CREATE TABLE IF NOT EXISTS tkasir (
  ksr_kode varchar(20) NOT NULL,
  ksr_nama varchar(100) NOT NULL,
  PRIMARY KEY (ksr_kode)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

INSERT INTO tmenu (MEN_ID, MEN_KETERANGAN, men_modul)
VALUES (37, 'Kasir', 1)
ON DUPLICATE KEY UPDATE MEN_KETERANGAN = VALUES(MEN_KETERANGAN);

-- Beri akses menu baru ke semua user yang sudah punya akses menu Jenis Supplier (35).
INSERT INTO thakuser
  (HAK_USER_KODE, HAK_MEN_ID, hak_men_insert, hak_men_edit, hak_men_delete, hak_men_view)
SELECT h.HAK_USER_KODE, 37, h.hak_men_insert, h.hak_men_edit, h.hak_men_delete, h.hak_men_view
FROM (SELECT * FROM thakuser WHERE HAK_MEN_ID = 35) h
WHERE NOT EXISTS (
  SELECT 1 FROM thakuser x
  WHERE x.HAK_USER_KODE = h.HAK_USER_KODE AND x.HAK_MEN_ID = 37
);
