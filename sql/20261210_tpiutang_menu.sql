-- Laporan Piutang Penjualan
-- Kode menu: 38 (Laporan > Laporan Piutang)

INSERT INTO tmenu (MEN_ID, MEN_KETERANGAN, men_modul)
VALUES (38, 'Laporan Piutang', 1)
ON DUPLICATE KEY UPDATE MEN_KETERANGAN = VALUES(MEN_KETERANGAN);

-- Beri akses menu baru ke semua user yang sudah punya akses Laporan Hutang (30).
INSERT INTO thakuser
  (HAK_USER_KODE, HAK_MEN_ID, hak_men_insert, hak_men_edit, hak_men_delete, hak_men_view)
SELECT h.HAK_USER_KODE, 38, h.hak_men_insert, h.hak_men_edit, h.hak_men_delete, h.hak_men_view
FROM (SELECT * FROM thakuser WHERE HAK_MEN_ID = 30) h
WHERE NOT EXISTS (
  SELECT 1 FROM thakuser x
  WHERE x.HAK_USER_KODE = h.HAK_USER_KODE AND x.HAK_MEN_ID = 38
);
