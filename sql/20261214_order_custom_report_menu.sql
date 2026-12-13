-- Menu Laporan Order Custom (dipisah dari menu Order Custom / MEN_ID 39)
INSERT INTO tmenu (MEN_ID, MEN_KETERANGAN, men_modul)
VALUES (40, 'Laporan Order Custom', 1)
ON DUPLICATE KEY UPDATE MEN_KETERANGAN = VALUES(MEN_KETERANGAN);
