-- ============================================================
--  023 - DUPLICATE SUPPLIER CLEANUP
--  Resolves the two duplicate supplier pairs found in m_supplier:
--    SUP-0044 / SUP-0079  PT. ADIKARA WIJAYA KEMINDO
--      -> keep SUP-0044, delete unused SUP-0079
--    SUP-0054 / SUP-0089  PT TECHNICOFLOR INDONESIA
--      -> same supplier with goods at two locations; keep both and
--         suffix the names: Kedoya (SUP-0054, in use) and
--         Karawaci (SUP-0089)
--
--  Also refreshes the supplier name snapshot on linked materials so
--  the material list shows the location-qualified name.
--
--  Run in: Supabase Dashboard > SQL Editor (the anon key cannot
--  execute DDL). Idempotent - safe to re-run.
-- ============================================================

delete from public.m_supplier where id = 'SUP-0079';

update public.m_supplier
   set name = 'PT TECHNICOFLOR INDONESIA - KEDOYA'
 where id = 'SUP-0054';

update public.m_supplier
   set name = 'PT TECHNICOFLOR INDONESIA - KARAWACI'
 where id = 'SUP-0089';

update public.materials
   set supplier = 'PT TECHNICOFLOR INDONESIA - KEDOYA'
 where supplier_id = 'SUP-0054';

update public.materials
   set supplier = 'PT TECHNICOFLOR INDONESIA - KARAWACI'
 where supplier_id = 'SUP-0089';
