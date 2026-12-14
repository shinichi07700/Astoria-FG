-- ============================================================
--  022 - MATERIAL SEDIAAN, APPEARANCE, REMARK
--  Adds the three descriptive fields imported from the material
--  workbook (`Update 6.12.26`):
--    sediaan    - physical form, app dropdown (SEDIAAN_OPTIONS)
--    appearance - English colour or colour combination, stored as a
--                 comma-separated list (e.g. 'White, Red')
--    remark     - free-text additional information
--
--  Run in: Supabase Dashboard > SQL Editor (the anon key cannot
--  execute DDL). Idempotent - safe to re-run.
-- ============================================================

alter table public.materials add column if not exists sediaan    text not null default '';
alter table public.materials add column if not exists appearance text not null default '';
alter table public.materials add column if not exists remark     text not null default '';
