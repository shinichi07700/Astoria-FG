-- Unique SKU code backstop for concurrent F/G creation. The full 13-char kode
-- includes brand, category, form, sequence, size letter and revision, so the
-- same brand/category/form/seq with a different size remains valid.
create unique index if not exists fg_master_kode_fg_uidx
  on public.fg_master (kode_fg)
  where kode_fg <> '';
