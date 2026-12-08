-- Maklon: HPP bahan editable (nilai kesepakatan) + selisih ke Biaya Produksi
-- HPP buku tetap dipakai untuk keluar persediaan; HPP kesepakatan dipakai
-- untuk offset tagihan supplier. Selisih = (buku - kesepakatan) x qty.

ALTER TABLE tmaklon_bahan_dtl
  ADD COLUMN mkbd_hpp_buku DOUBLE NOT NULL DEFAULT 0 AFTER mkbd_hpp,
  ADD COLUMN mkbd_hpp_kesepakatan DOUBLE NOT NULL DEFAULT 0 AFTER mkbd_hpp_buku,
  ADD COLUMN mkbd_nilai_buku DOUBLE NOT NULL DEFAULT 0 AFTER mkbd_hpp_kesepakatan,
  ADD COLUMN mkbd_nilai_kesepakatan DOUBLE NOT NULL DEFAULT 0 AFTER mkbd_nilai_buku;

ALTER TABLE tmaklon_hdr
  ADD COLUMN mkl_total_bahan_buku DOUBLE NOT NULL DEFAULT 0 AFTER mkl_total_bahan,
  ADD COLUMN mkl_total_bahan_kesepakatan DOUBLE NOT NULL DEFAULT 0 AFTER mkl_total_bahan_buku,
  ADD COLUMN mkl_total_selisih DOUBLE NOT NULL DEFAULT 0 AFTER mkl_total_bahan_kesepakatan;

-- Data lama: anggap hpp/nilai tersimpan sebagai buku sekaligus kesepakatan.
UPDATE tmaklon_bahan_dtl
   SET mkbd_hpp_buku = mkbd_hpp,
       mkbd_hpp_kesepakatan = mkbd_hpp,
       mkbd_nilai_buku = mkbd_nilai,
       mkbd_nilai_kesepakatan = mkbd_nilai;

UPDATE tmaklon_hdr
   SET mkl_total_bahan_buku = mkl_total_bahan,
       mkl_total_bahan_kesepakatan = mkl_total_bahan,
       mkl_total_selisih = 0;
