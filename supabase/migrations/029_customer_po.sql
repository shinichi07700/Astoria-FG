-- Customer PO is distinct from the supplier Purchase Order.

create table if not exists public.t_customer_po (
  id          text primary key,
  po_no       text not null default '',
  customer_id text references public.m_customer(id) on delete restrict,
  po_date     date,
  status      text not null default 'Open' check (status in ('Open','Cancelled')),
  note        text not null default '',
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists t_customer_po_customer_idx on public.t_customer_po (customer_id);
create unique index if not exists t_customer_po_customer_no_uq
  on public.t_customer_po (customer_id, lower(btrim(po_no)));
drop trigger if exists t_customer_po_touch on public.t_customer_po;
create trigger t_customer_po_touch before update on public.t_customer_po
  for each row execute function public.touch_updated_at();

create table if not exists public.t_customer_po_line (
  id            text primary key,
  po_id         text not null references public.t_customer_po(id) on delete cascade,
  line_no       integer not null default 1,
  fg_id         text references public.fg_master(id) on delete restrict,
  kode_barang   text not null default '',
  qty           numeric not null default 0 check (qty > 0),
  delivery_date date,
  note          text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists t_customer_po_line_po_idx on public.t_customer_po_line (po_id);
create index if not exists t_customer_po_line_fg_idx on public.t_customer_po_line (fg_id);
drop trigger if exists t_customer_po_line_touch on public.t_customer_po_line;
create trigger t_customer_po_line_touch before update on public.t_customer_po_line
  for each row execute function public.touch_updated_at();

alter table public.t_sales_order
  add column if not exists po_line_id text references public.t_customer_po_line(id) on delete restrict;
create index if not exists t_sales_order_po_line_idx on public.t_sales_order (po_line_id);

do $$
declare t text;
begin
  foreach t in array array['t_customer_po', 't_customer_po_line'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.auth_role() = any (array[''Admin'', ''Marketing'']))', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.auth_role() = any (array[''Admin'', ''Marketing''])) with check (public.auth_role() = any (array[''Admin'', ''Marketing'']))', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.auth_role() = any (array[''Admin'', ''Marketing'']))', t || '_delete', t);
  end loop;
end $$;

create or replace function public.customer_po_so_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ln public.t_customer_po_line;
  po public.t_customer_po;
  opened numeric;
begin
  if tg_op = 'UPDATE' and old.po_line_id is not null
     and new.po_line_id is distinct from old.po_line_id then
    raise exception 'The linked customer PO line cannot change';
  end if;
  if new.po_line_id is null then return new; end if;
  select * into ln from public.t_customer_po_line where id = new.po_line_id;
  if not found then raise exception 'The linked customer PO line no longer exists'; end if;
  -- Serialize SO openings and PO changes on the same header, including different lines.
  select * into po from public.t_customer_po where id = ln.po_id for update;
  select * into ln from public.t_customer_po_line where id = new.po_line_id;
  if not found then raise exception 'The linked customer PO line no longer exists'; end if;
  if po.status <> 'Open' then raise exception 'This customer PO is %', po.status; end if;
  if new.customer_id is distinct from po.customer_id then
    raise exception 'The SO customer must match the customer PO';
  end if;
  if new.fg_id is distinct from ln.fg_id then
    raise exception 'The SO Finish Good must match the PO line';
  end if;
  select coalesce(sum(order_qty), 0) into opened from public.t_sales_order
    where po_line_id = ln.id and id <> new.id;
  if opened + new.order_qty > ln.qty then
    raise exception 'Quantity exceeds the PO line open qty %', ln.qty - opened;
  end if;
  return new;
end $$;
drop trigger if exists customer_po_so_guard on public.t_sales_order;
create trigger customer_po_so_guard before insert or update on public.t_sales_order
  for each row execute function public.customer_po_so_guard();

create or replace function public.customer_po_line_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  opened numeric;
  has_sos boolean;
begin
  perform 1 from public.t_customer_po where id = old.po_id for update;
  select exists(select 1 from public.t_sales_order where po_line_id = old.id) into has_sos;
  if has_sos then
    if tg_op = 'DELETE' then raise exception 'This PO line already has sales orders - it cannot be removed'; end if;
    if new.po_id is distinct from old.po_id or new.fg_id is distinct from old.fg_id then
      raise exception 'This PO line already has sales orders - its PO and Finish Good cannot change';
    end if;
    select coalesce(sum(order_qty), 0) into opened from public.t_sales_order where po_line_id = old.id;
    if new.qty < opened then
      raise exception 'This PO line already has % pcs in sales orders - qty cannot go below that', opened;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists customer_po_line_guard on public.t_customer_po_line;
create trigger customer_po_line_guard before update or delete on public.t_customer_po_line
  for each row execute function public.customer_po_line_guard();

create or replace function public.customer_po_header_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if exists(select 1 from public.t_sales_order s join public.t_customer_po_line l on l.id = s.po_line_id where l.po_id = old.id) then
    if tg_op = 'DELETE' then raise exception 'This PO already has sales orders - it cannot be deleted'; end if;
    if new.customer_id is distinct from old.customer_id then
      raise exception 'This PO already has sales orders - its customer cannot change';
    end if;
    if new.status = 'Cancelled' then raise exception 'This PO already has sales orders - it cannot be cancelled'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists customer_po_header_guard on public.t_customer_po;
create trigger customer_po_header_guard before update or delete on public.t_customer_po
  for each row execute function public.customer_po_header_guard();

notify pgrst, 'reload schema';
