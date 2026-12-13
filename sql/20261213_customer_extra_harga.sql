-- Tambahan extra harga bakul khusus per customer di master customer
ALTER TABLE tcustomer
  ADD COLUMN cus_extra_harga double NOT NULL DEFAULT 0 AFTER cus_top;
