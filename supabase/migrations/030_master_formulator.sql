-- ============================================================
--  030 - MASTER FORMULATOR
--  Adds a formulator master for the RND team and links each
--  formula to one formulator.
--    m_formulator           - formulator catalogue (id FRM-001, ...)
--    m_formula.formulator_id - selected m_formulator id (nullable)
--
--  Writes follow the master pattern in rbac.js:
--  Admin + RND Formula may edit, all staff may read.
--  Idempotent - safe to re-run.
-- ============================================================

create table if not exists public.m_formulator (
  id         text primary key,
  name       text not null default '',
  active     boolean not null default true,
  updated_at timestamptz not null default now()
);
drop trigger if exists m_formulator_touch on public.m_formulator;
create trigger m_formulator_touch before update on public.m_formulator
  for each row execute function public.touch_updated_at();

alter table public.m_formulator enable row level security;
drop policy if exists m_formulator_read on public.m_formulator;
create policy m_formulator_read on public.m_formulator for select to authenticated using (true);
drop policy if exists m_formulator_insert on public.m_formulator;
create policy m_formulator_insert on public.m_formulator for insert to authenticated
  with check (public.auth_role() = any (array['Admin', 'RND Formula']));
drop policy if exists m_formulator_update on public.m_formulator;
create policy m_formulator_update on public.m_formulator for update to authenticated
  using (public.auth_role() = any (array['Admin', 'RND Formula']))
  with check (public.auth_role() = any (array['Admin', 'RND Formula']));
drop policy if exists m_formulator_delete on public.m_formulator;
create policy m_formulator_delete on public.m_formulator for delete to authenticated
  using (public.auth_role() = any (array['Admin', 'RND Formula']));

insert into public.m_formulator (id, name, active) values
  ('FRM-001', 'Yuliyanti', true),
  ('FRM-002', 'Siti Daryanti', true),
  ('FRM-003', 'Restia Putri Ramadhan', true),
  ('FRM-004', 'Ainna Ul Kholifah', true),
  ('FRM-005', 'Salma Hamidah', true),
  ('FRM-006', 'Novita Nur Anggraini', true),
  ('FRM-007', 'Viola Agustasya', true),
  ('FRM-008', 'Febriyani Fauziah', true),
  ('FRM-009', 'Ananda Chikal Hasanah', true),
  ('FRM-010', 'Sri Fabiola', true),
  ('FRM-011', 'Shani Auliya', true),
  ('FRM-012', 'Annisa Novirah', true),
  ('FRM-013', 'Indira Syifania', true)
on conflict (id) do nothing;

alter table public.m_formula
  add column if not exists formulator_id text;

notify pgrst, 'reload schema';