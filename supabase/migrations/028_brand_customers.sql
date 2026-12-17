-- ============================================================
--  028 - BRAND MULTI-CUSTOMER OWNERSHIP
--  A brand can be ordered under more than one customer entity
--  (customers split orders across their companies), so m_brand
--  gains a customer_ids JSONB array of m_customer ids.
--  customer_id stays as the primary (first listed) customer for
--  existing readers (BOM/F/G defaults, legacy rows) and the
--  array is backfilled from it so both stay in sync.
--
--  Same shape as m_customer.sales_ids (migration 025).
--  Idempotent - safe to re-run.
-- ============================================================

alter table public.m_brand
  add column if not exists customer_ids jsonb not null default '[]'::jsonb;

update public.m_brand
set customer_ids = jsonb_build_array(customer_id)
where customer_id is not null
  and customer_ids = '[]'::jsonb;

notify pgrst, 'reload schema';
