-- ============================================================
--  032 - PACKAGING FORMULA (FPS / FR-PD-03) 5-TAB EDITOR &
--        CROPPED PRINT-POSITION IMAGE STORAGE
--
--  Additive schema changes on public.m_packaging:
--    - fps_doc_no, doc_date, bulk_status, source_doc_name
--    - print_positions jsonb array for cropped sticker-placement images
--    - relax revisi check from 1..99 to 0..99 (FPS suffix -00..-99)
--  Private Supabase Storage bucket `packaging-print-positions` guarded
--  by the dynamic RBAC helpers public.can_view('packagings') and
--  public.can_write('packagings').
--
--  Idempotent; safe to re-run.
-- ============================================================

alter table public.m_packaging add column if not exists fps_doc_no      text  not null default '';
alter table public.m_packaging add column if not exists doc_date        text  not null default '';
alter table public.m_packaging add column if not exists bulk_status     text  not null default '';
alter table public.m_packaging add column if not exists source_doc_name text  not null default '';
alter table public.m_packaging add column if not exists print_positions jsonb not null default '[]'::jsonb;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.m_packaging'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%revisi%'
  loop
    execute format('alter table public.m_packaging drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.m_packaging
  add constraint m_packaging_revisi_check check (revisi between 0 and 99);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'packaging-print-positions',
  'packaging-print-positions',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists packaging_print_positions_read on storage.objects;
create policy packaging_print_positions_read on storage.objects
  for select to authenticated
  using (bucket_id = 'packaging-print-positions' and public.can_view('packagings'));

drop policy if exists packaging_print_positions_insert on storage.objects;
create policy packaging_print_positions_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'packaging-print-positions' and public.can_write('packagings'));

drop policy if exists packaging_print_positions_update on storage.objects;
create policy packaging_print_positions_update on storage.objects
  for update to authenticated
  using (bucket_id = 'packaging-print-positions' and public.can_write('packagings'))
  with check (bucket_id = 'packaging-print-positions' and public.can_write('packagings'));

drop policy if exists packaging_print_positions_delete on storage.objects;
create policy packaging_print_positions_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'packaging-print-positions' and public.can_write('packagings'));
