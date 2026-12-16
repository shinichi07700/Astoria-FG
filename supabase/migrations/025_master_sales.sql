-- ============================================================
--  025 - MASTER SALES AND CUSTOMER MULTI-SELECT SALES
--  Adds a small sales rep master so one customer can be assigned
--  to more than one sales rep.
--    m_sales             - sales rep catalogue (id SLS-001, ...)
--    m_customer.sales_ids - JSONB array of selected m_sales ids
--  The existing m_customer.sales text column stays as a display
--  summary ("Mora; Dewi") for compatibility and reporting.
--
--  Writes follow the customer/brand pattern in rbac.js:
--  Admin + Marketing may edit, all staff may read.
--  Idempotent - safe to re-run.
-- ============================================================

create table if not exists public.m_sales (
  id         text primary key,
  name       text not null default '',
  active     boolean not null default true,
  updated_at timestamptz not null default now()
);
drop trigger if exists m_sales_touch on public.m_sales;
create trigger m_sales_touch before update on public.m_sales
  for each row execute function public.touch_updated_at();

alter table public.m_sales enable row level security;
drop policy if exists staff_all on public.m_sales;
drop policy if exists m_sales_read on public.m_sales;
create policy m_sales_read on public.m_sales for select to authenticated using (true);
drop policy if exists m_sales_insert on public.m_sales;
create policy m_sales_insert on public.m_sales for insert to authenticated
  with check (public.auth_role() = any (array['Admin', 'Marketing']));
drop policy if exists m_sales_update on public.m_sales;
create policy m_sales_update on public.m_sales for update to authenticated
  using (public.auth_role() = any (array['Admin', 'Marketing']))
  with check (public.auth_role() = any (array['Admin', 'Marketing']));
drop policy if exists m_sales_delete on public.m_sales;
create policy m_sales_delete on public.m_sales for delete to authenticated
  using (public.auth_role() = any (array['Admin', 'Marketing']));

insert into public.m_sales (id, name, active) values
  ('SLS-001', 'Mora', true),
  ('SLS-002', 'Rizky', true),
  ('SLS-003', 'Cynthia', true),
  ('SLS-004', 'Dewi', true),
  ('SLS-005', 'Andrean', true)
on conflict (id) do nothing;

alter table public.m_customer
  add column if not exists sales_ids jsonb not null default '[]'::jsonb;

-- Backfill only rows that have not been assigned ids yet. Names in the
-- existing sales text may be separated by ";" or "," and are matched to
-- the seeded master names case-insensitively.
update public.m_customer c
set sales_ids = coalesce((
  select jsonb_agg(s.id order by s.id)
  from public.m_sales s
  where exists (
    select 1
    from regexp_split_to_table(trim(c.sales), '\s*[;,]\s*') token
    where lower(trim(token)) = lower(trim(s.name))
  )
), '[]'::jsonb)
where c.sales_ids = '[]'::jsonb
  and btrim(c.sales) <> '';

notify pgrst, 'reload schema';
