-- ============================================================
--  021 - CATEGORY STANDARD
--  Standardizes the material/supplier category vocabulary on the nine
--  codes used by the app (web/src/lib/categories.ts):
--    RM-INT | RM-EXT | RM-IMP | PKG-INT | PKG-EXT | PKG-IMP |
--    PREMIX | AUX-QA | SFG
--
--  The import sheet labelled imported packaging suppliers PKG-EXT;
--  under the 2026-12-14 vocabulary that is PKG-IMP. No material rows
--  are remapped here - imported demo materials are reseeded by the app.
--
--  Run in: Supabase Dashboard > SQL Editor (the anon key cannot
--  execute DDL). Idempotent - safe to re-run.
-- ============================================================

update public.m_supplier set category = 'PKG-IMP' where category = 'PKG-EXT';
