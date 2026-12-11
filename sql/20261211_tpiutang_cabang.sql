-- Laporan Piutang (menu 38) juga untuk user cabang.
-- User cabang (tuser.user_cabang <> '00') diberi hak view saja.
-- Data tetap dibatasi ke piutang cabangnya sendiri oleh piutangController.

INSERT INTO thakuser
  (HAK_USER_KODE, HAK_MEN_ID, hak_men_insert, hak_men_edit, hak_men_delete, hak_men_view)
SELECT u.user_kode, 38, 'N', 'N', 'N', 'Y'
FROM tuser u
WHERE IFNULL(u.user_cabang, '00') <> '00'
  AND NOT EXISTS (
    SELECT 1 FROM thakuser x
    WHERE x.HAK_USER_KODE = u.user_kode AND x.HAK_MEN_ID = 38
  );
