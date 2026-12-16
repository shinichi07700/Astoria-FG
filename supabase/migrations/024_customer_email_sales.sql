-- ============================================================
--  024 - CUSTOMER EMAIL AND SALES
--  Adds the two contact fields imported from the customer list
--  workbook that have no home in m_customer yet:
--    email - customer email address
--    sales - internal Astoria sales rep owning the customer
--
--  Run in: Supabase Dashboard > SQL Editor (the anon key cannot
--  execute DDL). Idempotent - safe to re-run.
-- ============================================================

alter table public.m_customer add column if not exists email text not null default '';
alter table public.m_customer add column if not exists sales text not null default '';
