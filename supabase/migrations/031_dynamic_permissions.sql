-- 031_dynamic_permissions.sql
-- Dynamic 2-tier permissions (department defaults + per-email overrides),
-- RND Packaging & QC roles, materials stock-only guard, and live RLS across all tables.
-- Idempotent: safe to re-run.

-- 1. Update profiles_role_guard() first so 'RND Packaging' and 'QC' are valid
create or replace function public.profiles_role_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  valid text[] := array[
    'Admin', 'RND Formula', 'RND Packaging', 'Regulatory', 'Marketing',
    'PPIC', 'Purchasing', 'Warehouse', 'Production', 'QA', 'QC', 'Finance'
  ];
begin
  if not (new.role = any (valid)) then
    raise exception 'profiles.role % is not a known role', new.role;
  end if;

  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if public.auth_role() = 'Admin' then return new; end if;
    new.role := 'PPIC';
    return new;
  end if;

  if new.role is distinct from old.role and public.auth_role() is distinct from 'Admin' then
    raise exception 'profiles.role is managed by Admin only (current role: %)', public.auth_role();
  end if;
  return new;
end $$;

-- 2. Migrate any legacy 'RND Kemas' staff rows to 'RND Packaging'
update public.profiles set role = 'RND Packaging' where role = 'RND Kemas';

-- 3. Dynamic permission tables
create table if not exists public.role_permissions (
  role       text not null check (role in (
    'RND Formula', 'RND Packaging', 'Regulatory', 'Marketing',
    'PPIC', 'Purchasing', 'Warehouse', 'Production', 'QA', 'QC', 'Finance'
  )),
  perm_key   text not null,
  level      text not null check (level in ('none', 'view', 'write')),
  updated_at timestamptz not null default now(),
  primary key (role, perm_key),
  check (perm_key <> 'audit' or level in ('none', 'view'))
);

create table if not exists public.user_permissions (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  perm_key   text not null,
  level      text not null check (level in ('none', 'view', 'write')),
  updated_at timestamptz not null default now(),
  primary key (user_id, perm_key),
  check (perm_key <> 'audit' or level in ('none', 'view'))
);

drop trigger if exists role_permissions_touch on public.role_permissions;
create trigger role_permissions_touch before update on public.role_permissions
  for each row execute function public.touch_updated_at();

drop trigger if exists user_permissions_touch on public.user_permissions;
create trigger user_permissions_touch before update on public.user_permissions
  for each row execute function public.touch_updated_at();

alter table public.role_permissions enable row level security;
alter table public.user_permissions enable row level security;

drop policy if exists role_permissions_read on public.role_permissions;
drop policy if exists role_permissions_insert on public.role_permissions;
drop policy if exists role_permissions_update on public.role_permissions;
drop policy if exists role_permissions_delete on public.role_permissions;
create policy role_permissions_read on public.role_permissions
  for select to authenticated using (true);
create policy role_permissions_insert on public.role_permissions
  for insert to authenticated with check (public.auth_role() = 'Admin');
create policy role_permissions_update on public.role_permissions
  for update to authenticated using (public.auth_role() = 'Admin') with check (public.auth_role() = 'Admin');
create policy role_permissions_delete on public.role_permissions
  for delete to authenticated using (public.auth_role() = 'Admin');

drop policy if exists user_permissions_read on public.user_permissions;
drop policy if exists user_permissions_insert on public.user_permissions;
drop policy if exists user_permissions_update on public.user_permissions;
drop policy if exists user_permissions_delete on public.user_permissions;
create policy user_permissions_read on public.user_permissions
  for select to authenticated using (user_id = auth.uid() or public.auth_role() = 'Admin');
create policy user_permissions_insert on public.user_permissions
  for insert to authenticated with check (public.auth_role() = 'Admin');
create policy user_permissions_update on public.user_permissions
  for update to authenticated using (public.auth_role() = 'Admin') with check (public.auth_role() = 'Admin');
create policy user_permissions_delete on public.user_permissions
  for delete to authenticated using (public.auth_role() = 'Admin');

-- 4. Seed all 11 departments x 25 keys = 275 default rows (idempotent)
with roles(role) as (
  values
    ('RND Formula'), ('RND Packaging'), ('Regulatory'), ('Marketing'),
    ('PPIC'), ('Purchasing'), ('Warehouse'), ('Production'),
    ('QA'), ('QC'), ('Finance')
),
keys(perm_key) as (
  values
    ('fg'),
    ('materials.rm'), ('materials.pkg'), ('materials.premix'), ('materials.sfg'), ('materials.aux'),
    ('customers'), ('sales'), ('brands'), ('suppliers'),
    ('formulas'), ('formulators'), ('packagings'),
    ('customer-po'), ('so'),
    ('bom'), ('ppic'), ('sim'), ('requests'),
    ('purchasing'), ('warehouse'), ('logistics'),
    ('production'), ('qa'), ('audit')
),
grants(role, perm_key, level) as (
  values
    -- RND Formula
    ('RND Formula', 'fg', 'write'),
    ('RND Formula', 'materials.rm', 'write'),
    ('RND Formula', 'materials.premix', 'write'),
    ('RND Formula', 'materials.sfg', 'write'),
    ('RND Formula', 'materials.aux', 'view'),
    ('RND Formula', 'suppliers', 'view'),
    ('RND Formula', 'formulas', 'write'),
    ('RND Formula', 'formulators', 'write'),
    ('RND Formula', 'bom', 'write'),
    -- RND Packaging
    ('RND Packaging', 'fg', 'write'),
    ('RND Packaging', 'materials.pkg', 'write'),
    ('RND Packaging', 'materials.aux', 'view'),
    ('RND Packaging', 'suppliers', 'view'),
    ('RND Packaging', 'packagings', 'write'),
    ('RND Packaging', 'bom', 'write'),
    -- Regulatory
    ('Regulatory', 'fg', 'write'),
    ('Regulatory', 'materials.rm', 'view'),
    ('Regulatory', 'materials.pkg', 'view'),
    ('Regulatory', 'materials.premix', 'view'),
    ('Regulatory', 'materials.sfg', 'view'),
    ('Regulatory', 'customers', 'view'),
    ('Regulatory', 'brands', 'view'),
    ('Regulatory', 'formulas', 'view'),
    ('Regulatory', 'packagings', 'view'),
    -- Marketing
    ('Marketing', 'fg', 'write'),
    ('Marketing', 'customers', 'write'),
    ('Marketing', 'sales', 'write'),
    ('Marketing', 'brands', 'write'),
    ('Marketing', 'customer-po', 'write'),
    ('Marketing', 'so', 'write'),
    ('Marketing', 'logistics', 'view'),
    -- PPIC
    ('PPIC', 'fg', 'view'),
    ('PPIC', 'materials.rm', 'view'),
    ('PPIC', 'materials.pkg', 'view'),
    ('PPIC', 'materials.premix', 'view'),
    ('PPIC', 'materials.sfg', 'view'),
    ('PPIC', 'materials.aux', 'view'),
    ('PPIC', 'customers', 'view'),
    ('PPIC', 'brands', 'view'),
    ('PPIC', 'suppliers', 'view'),
    ('PPIC', 'formulas', 'view'),
    ('PPIC', 'packagings', 'view'),
    ('PPIC', 'customer-po', 'view'),
    ('PPIC', 'so', 'write'),
    ('PPIC', 'bom', 'write'),
    ('PPIC', 'ppic', 'write'),
    ('PPIC', 'sim', 'write'),
    ('PPIC', 'requests', 'write'),
    ('PPIC', 'purchasing', 'view'),
    ('PPIC', 'warehouse', 'view'),
    ('PPIC', 'logistics', 'view'),
    ('PPIC', 'production', 'view'),
    ('PPIC', 'qa', 'view'),
    -- Purchasing
    ('Purchasing', 'fg', 'view'),
    ('Purchasing', 'materials.rm', 'write'),
    ('Purchasing', 'materials.pkg', 'write'),
    ('Purchasing', 'materials.premix', 'view'),
    ('Purchasing', 'materials.sfg', 'view'),
    ('Purchasing', 'materials.aux', 'write'),
    ('Purchasing', 'suppliers', 'write'),
    ('Purchasing', 'bom', 'view'),
    ('Purchasing', 'ppic', 'view'),
    ('Purchasing', 'requests', 'view'),
    ('Purchasing', 'purchasing', 'write'),
    ('Purchasing', 'warehouse', 'view'),
    -- Warehouse
    ('Warehouse', 'fg', 'view'),
    ('Warehouse', 'materials.rm', 'view'),
    ('Warehouse', 'materials.pkg', 'view'),
    ('Warehouse', 'materials.premix', 'view'),
    ('Warehouse', 'materials.sfg', 'view'),
    ('Warehouse', 'materials.aux', 'view'),
    ('Warehouse', 'suppliers', 'view'),
    ('Warehouse', 'so', 'view'),
    ('Warehouse', 'bom', 'view'),
    ('Warehouse', 'ppic', 'view'),
    ('Warehouse', 'requests', 'view'),
    ('Warehouse', 'purchasing', 'view'),
    ('Warehouse', 'warehouse', 'write'),
    ('Warehouse', 'logistics', 'write'),
    ('Warehouse', 'production', 'view'),
    ('Warehouse', 'qa', 'view'),
    -- Production
    ('Production', 'fg', 'view'),
    ('Production', 'materials.rm', 'view'),
    ('Production', 'materials.pkg', 'view'),
    ('Production', 'materials.premix', 'view'),
    ('Production', 'materials.sfg', 'view'),
    ('Production', 'formulas', 'view'),
    ('Production', 'packagings', 'view'),
    ('Production', 'so', 'view'),
    ('Production', 'bom', 'view'),
    ('Production', 'ppic', 'view'),
    ('Production', 'requests', 'view'),
    ('Production', 'warehouse', 'view'),
    ('Production', 'logistics', 'view'),
    ('Production', 'production', 'write'),
    ('Production', 'qa', 'view'),
    -- QA
    ('QA', 'fg', 'view'),
    ('QA', 'materials.rm', 'view'),
    ('QA', 'materials.pkg', 'view'),
    ('QA', 'materials.premix', 'view'),
    ('QA', 'materials.sfg', 'view'),
    ('QA', 'materials.aux', 'write'),
    ('QA', 'suppliers', 'view'),
    ('QA', 'formulas', 'view'),
    ('QA', 'packagings', 'view'),
    ('QA', 'bom', 'view'),
    ('QA', 'warehouse', 'view'),
    ('QA', 'logistics', 'view'),
    ('QA', 'production', 'view'),
    ('QA', 'qa', 'write'),
    ('QA', 'audit', 'view'),
    -- QC
    ('QC', 'fg', 'view'),
    ('QC', 'materials.rm', 'view'),
    ('QC', 'materials.pkg', 'view'),
    ('QC', 'materials.premix', 'view'),
    ('QC', 'materials.sfg', 'view'),
    ('QC', 'materials.aux', 'write'),
    ('QC', 'formulas', 'view'),
    ('QC', 'packagings', 'view'),
    ('QC', 'bom', 'view'),
    ('QC', 'warehouse', 'view'),
    ('QC', 'production', 'view'),
    ('QC', 'qa', 'write'),
    -- Finance
    ('Finance', 'fg', 'view'),
    ('Finance', 'customers', 'view'),
    ('Finance', 'sales', 'view'),
    ('Finance', 'brands', 'view'),
    ('Finance', 'suppliers', 'view'),
    ('Finance', 'customer-po', 'view'),
    ('Finance', 'so', 'view'),
    ('Finance', 'purchasing', 'view'),
    ('Finance', 'logistics', 'view'),
    ('Finance', 'audit', 'view')
)
insert into public.role_permissions (role, perm_key, level)
select r.role, k.perm_key, coalesce(g.level, 'none')
from roles r
cross join keys k
left join grants g on g.role = r.role and g.perm_key = k.perm_key
on conflict (role, perm_key) do nothing;

-- 5. Dynamic RLS helper functions (security definer, stable)
create or replace function public.effective_perm(p_key text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_key is null then 'none'
    when public.auth_role() = 'Admin' then
      case when p_key = 'audit' then 'view' else 'write' end
    when public.auth_role() is null then 'none'
    else coalesce(
      (select u.level from public.user_permissions u
       where u.user_id = auth.uid() and u.perm_key = p_key),
      (select rp.level from public.role_permissions rp
       where rp.role = public.auth_role() and rp.perm_key = p_key),
      'none'
    )
  end
$$;

create or replace function public.can_view(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.auth_role() = 'Admin'
    or (p_key is not null and public.effective_perm(p_key) in ('view', 'write'))
$$;

create or replace function public.can_write(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.auth_role() = 'Admin'
    or (p_key is not null and public.effective_perm(p_key) = 'write')
$$;

create or replace function public.material_perm_key(cat text)
returns text
language sql
immutable
as $$
  select case
    when cat like 'RM-%' then 'materials.rm'
    when cat like 'PKG-%' then 'materials.pkg'
    when cat = 'PREMIX' then 'materials.premix'
    when cat = 'SFG' then 'materials.sfg'
    when cat = 'AUX-QA' then 'materials.aux'
    else 'materials.other'
  end
$$;

create or replace function public.can_view_material(cat text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.auth_role() = 'Admin' then true
    when public.material_perm_key(cat) = 'materials.other' then
      public.can_view('materials.rm')
      or public.can_view('materials.pkg')
      or public.can_view('materials.premix')
      or public.can_view('materials.sfg')
      or public.can_view('materials.aux')
    else public.can_view(public.material_perm_key(cat))
  end
$$;

create or replace function public.can_write_material(cat text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.auth_role() = 'Admin' then true
    when public.material_perm_key(cat) = 'materials.other' then false
    else public.can_write(public.material_perm_key(cat))
  end
$$;

create or replace function public.audit_entity_perm_key(entity text)
returns text
language sql
immutable
as $$
  select case entity
    when 'Master F/G' then 'fg'
    when 'Master Material' then 'materials_any'
    when 'Master Customer' then 'customers'
    when 'Master Sales' then 'sales'
    when 'Master Brand' then 'brands'
    when 'Master Supplier' then 'suppliers'
    when 'Master Formulator' then 'formulators'
    when 'Master Formula Code' then 'formulas'
    when 'Master Formula (FFS)' then 'formulas'
    when 'Formula Product Specification' then 'formulas'
    when 'Formula Test Result' then 'formulas'
    when 'Formula Machine Setup' then 'formulas'
    when 'Master Packaging Code' then 'packagings'
    when 'Master Packaging (FPS)' then 'packagings'
    when 'Customer PO' then 'customer-po'
    when 'Sales Order' then 'so'
    when 'Bill of Material' then 'bom'
    when 'PPIC Netting' then 'ppic'
    when 'Mixer catalogue' then 'ppic'
    when 'Order Simulation' then 'sim'
    when 'Material Request' then 'requests'
    when 'Purchase Request' then 'requests'
    when 'Purchase Order' then 'purchasing'
    when 'Inventory Lot' then 'warehouse'
    when 'Staging' then 'warehouse'
    when 'FG Receipt' then 'logistics'
    when 'Delivery Order' then 'logistics'
    when 'BMR Phase' then 'production'
    when 'Bulk WO' then 'production'
    when 'BTIP Transfer' then 'production'
    when 'Pack WO' then 'production'
    when 'Line Clearance' then 'qa'
    when 'IPC Record' then 'qa'
    when 'Release' then 'qa'
    when 'Audit Log' then 'audit'
    else null
  end
$$;

-- 6. Update fg_master_column_guard() for RND Packaging, Marketing deskripsi, and non-specialist overrides
create or replace function public.fg_master_column_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r text := public.auth_role();
begin
  if r is null or r = 'Admin' then return new; end if;

  if not (r = any (array['RND Formula', 'RND Packaging', 'Regulatory', 'Marketing'])) then
    if public.can_write('fg') then return new; end if;
    raise exception 'fg_master write requires write permission on fg (current role: %)', r;
  end if;

  if (new.ffs is distinct from old.ffs) and not (r = any (array['Admin', 'RND Formula', 'Regulatory'])) then
    raise exception 'fg_master.ffs is owned by RND Formula / Regulatory (current role: %)', r;
  end if;
  if (new.fps is distinct from old.fps) and not (r = any (array['Admin', 'RND Packaging'])) then
    raise exception 'fg_master.fps is owned by RND Packaging (current role: %)', r;
  end if;
  if (new.deskripsi is distinct from old.deskripsi) and not (r = any (array['Admin', 'RND Formula', 'RND Packaging', 'Regulatory', 'Marketing'])) then
    raise exception 'fg_master.deskripsi is owned by RND Formula / RND Packaging / Regulatory / Marketing (current role: %)', r;
  end if;
  if (new.kode_na is distinct from old.kode_na) and not (r = any (array['Admin', 'Regulatory'])) then
    raise exception 'fg_master.kode_na is owned by Regulatory (current role: %)', r;
  end if;
  if (new.tgl_expire is distinct from old.tgl_expire) and not (r = any (array['Admin', 'Regulatory'])) then
    raise exception 'fg_master.tgl_expire is owned by Regulatory (current role: %)', r;
  end if;
  if (new.discontinue is distinct from old.discontinue) and not (r = any (array['Admin', 'RND Formula', 'RND Packaging', 'Regulatory'])) then
    raise exception 'fg_master.discontinue is owned by RND Formula / RND Packaging / Regulatory (current role: %)', r;
  end if;
  if (new.brand_id is distinct from old.brand_id) and not (r = any (array['Admin', 'Marketing'])) then
    raise exception 'fg_master.brand_id is owned by Marketing (current role: %)', r;
  end if;
  if (new.formula_id is distinct from old.formula_id) and not (r = any (array['Admin', 'RND Formula', 'Regulatory'])) then
    raise exception 'fg_master.formula_id is owned by RND Formula / Regulatory (current role: %)', r;
  end if;
  if (new.packaging_id is distinct from old.packaging_id) and not (r = any (array['Admin', 'RND Packaging'])) then
    raise exception 'fg_master.packaging_id is owned by RND Packaging (current role: %)', r;
  end if;
  return new;
end $$;

-- 7. Create materials_stock_only_guard() BEFORE UPDATE trigger
create or replace function public.materials_stock_only_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.auth_role() = 'Admin' then return new; end if;
  if public.can_write_material(old.category) and public.can_write_material(new.category) then
    return new;
  end if;
  if new.code is distinct from old.code
     or new.name is distinct from old.name
     or new.category is distinct from old.category
     or new.unit is distinct from old.unit
     or new.stocked is distinct from old.stocked
     or new.supplier is distinct from old.supplier
     or new.moq is distinct from old.moq
     or new.lead_days is distinct from old.lead_days
     or new.supplier_id is distinct from old.supplier_id
     or new.supplier_links is distinct from old.supplier_links
     or new.sediaan is distinct from old.sediaan
     or new.appearance is distinct from old.appearance
     or new.remark is distinct from old.remark then
    raise exception 'Only stock_qty may be updated without write permission on this material category (current role: %)', public.auth_role();
  end if;
  return new;
end $$;

drop trigger if exists materials_stock_only_guard on public.materials;
create trigger materials_stock_only_guard
  before update on public.materials
  for each row execute function public.materials_stock_only_guard();

-- 8. Replace RLS policies across all application tables

-- 8A. Reference / Lookup tables (SELECT open to authenticated; writes dynamic)
drop policy if exists fg_master_read on public.fg_master;
drop policy if exists fg_master_insert on public.fg_master;
drop policy if exists fg_master_update on public.fg_master;
drop policy if exists fg_master_delete on public.fg_master;
create policy fg_master_read on public.fg_master for select to authenticated using (true);
create policy fg_master_insert on public.fg_master for insert to authenticated with check (public.can_write('fg'));
create policy fg_master_update on public.fg_master for update to authenticated using (public.can_write('fg')) with check (public.can_write('fg'));
create policy fg_master_delete on public.fg_master for delete to authenticated using (public.can_write('fg'));

drop policy if exists m_customer_read on public.m_customer;
drop policy if exists m_customer_insert on public.m_customer;
drop policy if exists m_customer_update on public.m_customer;
drop policy if exists m_customer_delete on public.m_customer;
create policy m_customer_read on public.m_customer for select to authenticated using (true);
create policy m_customer_insert on public.m_customer for insert to authenticated with check (public.can_write('customers'));
create policy m_customer_update on public.m_customer for update to authenticated using (public.can_write('customers')) with check (public.can_write('customers'));
create policy m_customer_delete on public.m_customer for delete to authenticated using (public.can_write('customers'));

drop policy if exists m_sales_read on public.m_sales;
drop policy if exists m_sales_insert on public.m_sales;
drop policy if exists m_sales_update on public.m_sales;
drop policy if exists m_sales_delete on public.m_sales;
create policy m_sales_read on public.m_sales for select to authenticated using (true);
create policy m_sales_insert on public.m_sales for insert to authenticated with check (public.can_write('sales'));
create policy m_sales_update on public.m_sales for update to authenticated using (public.can_write('sales')) with check (public.can_write('sales'));
create policy m_sales_delete on public.m_sales for delete to authenticated using (public.can_write('sales'));

drop policy if exists m_brand_read on public.m_brand;
drop policy if exists m_brand_insert on public.m_brand;
drop policy if exists m_brand_update on public.m_brand;
drop policy if exists m_brand_delete on public.m_brand;
create policy m_brand_read on public.m_brand for select to authenticated using (true);
create policy m_brand_insert on public.m_brand for insert to authenticated with check (public.can_write('brands'));
create policy m_brand_update on public.m_brand for update to authenticated using (public.can_write('brands')) with check (public.can_write('brands'));
create policy m_brand_delete on public.m_brand for delete to authenticated using (public.can_write('brands'));

drop policy if exists m_supplier_read on public.m_supplier;
drop policy if exists m_supplier_insert on public.m_supplier;
drop policy if exists m_supplier_update on public.m_supplier;
drop policy if exists m_supplier_delete on public.m_supplier;
create policy m_supplier_read on public.m_supplier for select to authenticated using (true);
create policy m_supplier_insert on public.m_supplier for insert to authenticated with check (public.can_write('suppliers'));
create policy m_supplier_update on public.m_supplier for update to authenticated using (public.can_write('suppliers')) with check (public.can_write('suppliers'));
create policy m_supplier_delete on public.m_supplier for delete to authenticated using (public.can_write('suppliers'));

drop policy if exists m_formulator_read on public.m_formulator;
drop policy if exists m_formulator_insert on public.m_formulator;
drop policy if exists m_formulator_update on public.m_formulator;
drop policy if exists m_formulator_delete on public.m_formulator;
create policy m_formulator_read on public.m_formulator for select to authenticated using (true);
create policy m_formulator_insert on public.m_formulator for insert to authenticated with check (public.can_write('formulators'));
create policy m_formulator_update on public.m_formulator for update to authenticated using (public.can_write('formulators')) with check (public.can_write('formulators'));
create policy m_formulator_delete on public.m_formulator for delete to authenticated using (public.can_write('formulators'));

drop policy if exists m_mixer_read on public.m_mixer;
drop policy if exists m_mixer_insert on public.m_mixer;
drop policy if exists m_mixer_update on public.m_mixer;
drop policy if exists m_mixer_delete on public.m_mixer;
create policy m_mixer_read on public.m_mixer for select to authenticated using (true);
create policy m_mixer_insert on public.m_mixer for insert to authenticated with check (public.can_write('ppic') or public.can_write('production'));
create policy m_mixer_update on public.m_mixer for update to authenticated using (public.can_write('ppic') or public.can_write('production')) with check (public.can_write('ppic') or public.can_write('production'));
create policy m_mixer_delete on public.m_mixer for delete to authenticated using (public.can_write('ppic') or public.can_write('production'));

-- 8B. Master Material table (sub-tab scoped + stock-only update path)
drop policy if exists materials_read on public.materials;
drop policy if exists materials_insert on public.materials;
drop policy if exists materials_update on public.materials;
drop policy if exists materials_delete on public.materials;
create policy materials_read on public.materials
  for select to authenticated using (public.can_view_material(category));
create policy materials_insert on public.materials
  for insert to authenticated with check (public.can_write_material(category));
create policy materials_update on public.materials
  for update to authenticated
  using (
    public.can_write_material(category)
    or public.can_write('warehouse')
    or public.can_write('purchasing')
    or public.can_write('production')
    or public.can_write('logistics')
    or public.can_write('qa')
  )
  with check (
    public.can_write_material(category)
    or public.can_write('warehouse')
    or public.can_write('purchasing')
    or public.can_write('production')
    or public.can_write('logistics')
    or public.can_write('qa')
  );
create policy materials_delete on public.materials
  for delete to authenticated using (public.can_write_material(category));

-- 8C. Departmental content tables (SELECT and writes dynamically enforced)
drop policy if exists m_formula_read on public.m_formula;
drop policy if exists m_formula_insert on public.m_formula;
drop policy if exists m_formula_update on public.m_formula;
drop policy if exists m_formula_delete on public.m_formula;
create policy m_formula_read on public.m_formula for select to authenticated using (public.can_view('formulas'));
create policy m_formula_insert on public.m_formula for insert to authenticated with check (public.can_write('formulas'));
create policy m_formula_update on public.m_formula for update to authenticated using (public.can_write('formulas')) with check (public.can_write('formulas'));
create policy m_formula_delete on public.m_formula for delete to authenticated using (public.can_write('formulas'));

drop policy if exists m_formula_lab_read on public.m_formula_lab;
drop policy if exists m_formula_lab_insert on public.m_formula_lab;
drop policy if exists m_formula_lab_update on public.m_formula_lab;
drop policy if exists m_formula_lab_delete on public.m_formula_lab;
create policy m_formula_lab_read on public.m_formula_lab for select to authenticated using (public.can_view('formulas'));
create policy m_formula_lab_insert on public.m_formula_lab for insert to authenticated with check (public.can_write('formulas'));
create policy m_formula_lab_update on public.m_formula_lab for update to authenticated using (public.can_write('formulas')) with check (public.can_write('formulas'));
create policy m_formula_lab_delete on public.m_formula_lab for delete to authenticated using (public.can_write('formulas'));

drop policy if exists m_formula_stab_read on public.m_formula_stab;
drop policy if exists m_formula_stab_insert on public.m_formula_stab;
drop policy if exists m_formula_stab_update on public.m_formula_stab;
drop policy if exists m_formula_stab_delete on public.m_formula_stab;
create policy m_formula_stab_read on public.m_formula_stab for select to authenticated using (public.can_view('formulas'));
create policy m_formula_stab_insert on public.m_formula_stab for insert to authenticated with check (public.can_write('formulas'));
create policy m_formula_stab_update on public.m_formula_stab for update to authenticated using (public.can_write('formulas')) with check (public.can_write('formulas'));
create policy m_formula_stab_delete on public.m_formula_stab for delete to authenticated using (public.can_write('formulas'));

drop policy if exists m_formula_machine_read on public.m_formula_machine;
drop policy if exists m_formula_machine_insert on public.m_formula_machine;
drop policy if exists m_formula_machine_update on public.m_formula_machine;
drop policy if exists m_formula_machine_delete on public.m_formula_machine;
create policy m_formula_machine_read on public.m_formula_machine for select to authenticated using (public.can_view('formulas'));
create policy m_formula_machine_insert on public.m_formula_machine for insert to authenticated with check (public.can_write('formulas'));
create policy m_formula_machine_update on public.m_formula_machine for update to authenticated using (public.can_write('formulas')) with check (public.can_write('formulas'));
create policy m_formula_machine_delete on public.m_formula_machine for delete to authenticated using (public.can_write('formulas'));

drop policy if exists m_packaging_read on public.m_packaging;
drop policy if exists m_packaging_insert on public.m_packaging;
drop policy if exists m_packaging_update on public.m_packaging;
drop policy if exists m_packaging_delete on public.m_packaging;
create policy m_packaging_read on public.m_packaging for select to authenticated using (public.can_view('packagings'));
create policy m_packaging_insert on public.m_packaging for insert to authenticated with check (public.can_write('packagings'));
create policy m_packaging_update on public.m_packaging for update to authenticated using (public.can_write('packagings')) with check (public.can_write('packagings'));
create policy m_packaging_delete on public.m_packaging for delete to authenticated using (public.can_write('packagings'));

drop policy if exists boms_read on public.boms;
drop policy if exists boms_insert on public.boms;
drop policy if exists boms_update on public.boms;
drop policy if exists boms_delete on public.boms;
create policy boms_read on public.boms for select to authenticated using (public.can_view('bom') or public.can_view('ppic') or public.can_view('sim'));
create policy boms_insert on public.boms for insert to authenticated with check (public.can_write('bom'));
create policy boms_update on public.boms for update to authenticated using (public.can_write('bom')) with check (public.can_write('bom'));
create policy boms_delete on public.boms for delete to authenticated using (public.can_write('bom'));

drop policy if exists bom_lines_read on public.bom_lines;
drop policy if exists bom_lines_insert on public.bom_lines;
drop policy if exists bom_lines_update on public.bom_lines;
drop policy if exists bom_lines_delete on public.bom_lines;
create policy bom_lines_read on public.bom_lines for select to authenticated using (public.can_view('bom') or public.can_view('ppic') or public.can_view('sim'));
create policy bom_lines_insert on public.bom_lines for insert to authenticated with check (public.can_write('bom'));
create policy bom_lines_update on public.bom_lines for update to authenticated using (public.can_write('bom')) with check (public.can_write('bom'));
create policy bom_lines_delete on public.bom_lines for delete to authenticated using (public.can_write('bom'));

drop policy if exists t_customer_po_read on public.t_customer_po;
drop policy if exists t_customer_po_insert on public.t_customer_po;
drop policy if exists t_customer_po_update on public.t_customer_po;
drop policy if exists t_customer_po_delete on public.t_customer_po;
create policy t_customer_po_read on public.t_customer_po for select to authenticated using (public.can_view('customer-po') or public.can_view('so'));
create policy t_customer_po_insert on public.t_customer_po for insert to authenticated with check (public.can_write('customer-po'));
create policy t_customer_po_update on public.t_customer_po for update to authenticated using (public.can_write('customer-po') or public.can_write('so')) with check (public.can_write('customer-po') or public.can_write('so'));
create policy t_customer_po_delete on public.t_customer_po for delete to authenticated using (public.can_write('customer-po'));

drop policy if exists t_customer_po_line_read on public.t_customer_po_line;
drop policy if exists t_customer_po_line_insert on public.t_customer_po_line;
drop policy if exists t_customer_po_line_update on public.t_customer_po_line;
drop policy if exists t_customer_po_line_delete on public.t_customer_po_line;
create policy t_customer_po_line_read on public.t_customer_po_line for select to authenticated using (public.can_view('customer-po') or public.can_view('so'));
create policy t_customer_po_line_insert on public.t_customer_po_line for insert to authenticated with check (public.can_write('customer-po'));
create policy t_customer_po_line_update on public.t_customer_po_line for update to authenticated using (public.can_write('customer-po')) with check (public.can_write('customer-po'));
create policy t_customer_po_line_delete on public.t_customer_po_line for delete to authenticated using (public.can_write('customer-po'));

drop policy if exists t_sales_order_read on public.t_sales_order;
drop policy if exists t_sales_order_insert on public.t_sales_order;
drop policy if exists t_sales_order_update on public.t_sales_order;
drop policy if exists t_sales_order_delete on public.t_sales_order;
create policy t_sales_order_read on public.t_sales_order for select to authenticated using (public.can_view('so') or public.can_view('customer-po') or public.can_view('ppic') or public.can_view('logistics'));
create policy t_sales_order_insert on public.t_sales_order for insert to authenticated with check (public.can_write('so') or public.can_write('ppic') or public.can_write('logistics'));
create policy t_sales_order_update on public.t_sales_order for update to authenticated using (public.can_write('so') or public.can_write('ppic') or public.can_write('logistics')) with check (public.can_write('so') or public.can_write('ppic') or public.can_write('logistics'));
create policy t_sales_order_delete on public.t_sales_order for delete to authenticated using (public.can_write('so') or public.can_write('ppic') or public.can_write('logistics'));

drop policy if exists t_purchase_req_read on public.t_purchase_req;
drop policy if exists t_purchase_req_insert on public.t_purchase_req;
drop policy if exists t_purchase_req_update on public.t_purchase_req;
drop policy if exists t_purchase_req_delete on public.t_purchase_req;
create policy t_purchase_req_read on public.t_purchase_req for select to authenticated using (public.can_view('ppic') or public.can_view('purchasing') or public.can_view('requests'));
create policy t_purchase_req_insert on public.t_purchase_req for insert to authenticated with check (public.can_write('ppic') or public.can_write('purchasing'));
create policy t_purchase_req_update on public.t_purchase_req for update to authenticated using (public.can_write('ppic') or public.can_write('purchasing')) with check (public.can_write('ppic') or public.can_write('purchasing'));
create policy t_purchase_req_delete on public.t_purchase_req for delete to authenticated using (public.can_write('ppic') or public.can_write('purchasing'));

drop policy if exists t_calloff_read on public.t_calloff;
drop policy if exists t_calloff_insert on public.t_calloff;
drop policy if exists t_calloff_update on public.t_calloff;
drop policy if exists t_calloff_delete on public.t_calloff;
create policy t_calloff_read on public.t_calloff for select to authenticated using (public.can_view('ppic') or public.can_view('purchasing') or public.can_view('requests'));
create policy t_calloff_insert on public.t_calloff for insert to authenticated with check (public.can_write('ppic'));
create policy t_calloff_update on public.t_calloff for update to authenticated using (public.can_write('ppic')) with check (public.can_write('ppic'));
create policy t_calloff_delete on public.t_calloff for delete to authenticated using (public.can_write('ppic'));

drop policy if exists sims_read on public.sims;
drop policy if exists sims_insert on public.sims;
drop policy if exists sims_update on public.sims;
drop policy if exists sims_delete on public.sims;
create policy sims_read on public.sims for select to authenticated using (public.can_view('sim') or public.can_view('requests'));
create policy sims_insert on public.sims for insert to authenticated with check (public.can_write('sim'));
create policy sims_update on public.sims for update to authenticated using (public.can_write('sim')) with check (public.can_write('sim'));
create policy sims_delete on public.sims for delete to authenticated using (public.can_write('sim'));

drop policy if exists requests_read on public.requests;
drop policy if exists requests_insert on public.requests;
drop policy if exists requests_update on public.requests;
drop policy if exists requests_delete on public.requests;
create policy requests_read on public.requests for select to authenticated using (public.can_view('requests') or public.can_view('sim') or public.can_view('ppic'));
create policy requests_insert on public.requests for insert to authenticated with check (public.can_write('requests') or public.can_write('sim') or public.can_write('ppic'));
create policy requests_update on public.requests for update to authenticated using (public.can_write('requests') or public.can_write('sim') or public.can_write('ppic')) with check (public.can_write('requests') or public.can_write('sim') or public.can_write('ppic'));
create policy requests_delete on public.requests for delete to authenticated using (public.can_write('requests') or public.can_write('sim') or public.can_write('ppic'));

drop policy if exists t_purchase_order_read on public.t_purchase_order;
drop policy if exists t_purchase_order_insert on public.t_purchase_order;
drop policy if exists t_purchase_order_update on public.t_purchase_order;
drop policy if exists t_purchase_order_delete on public.t_purchase_order;
create policy t_purchase_order_read on public.t_purchase_order for select to authenticated using (public.can_view('purchasing') or public.can_view('warehouse') or public.can_view('ppic'));
create policy t_purchase_order_insert on public.t_purchase_order for insert to authenticated with check (public.can_write('purchasing') or public.can_write('warehouse'));
create policy t_purchase_order_update on public.t_purchase_order for update to authenticated using (public.can_write('purchasing') or public.can_write('warehouse')) with check (public.can_write('purchasing') or public.can_write('warehouse'));
create policy t_purchase_order_delete on public.t_purchase_order for delete to authenticated using (public.can_write('purchasing') or public.can_write('warehouse'));

drop policy if exists t_inventory_lot_read on public.t_inventory_lot;
drop policy if exists t_inventory_lot_insert on public.t_inventory_lot;
drop policy if exists t_inventory_lot_update on public.t_inventory_lot;
drop policy if exists t_inventory_lot_delete on public.t_inventory_lot;
create policy t_inventory_lot_read on public.t_inventory_lot for select to authenticated using (public.can_view('warehouse') or public.can_view('purchasing') or public.can_view('production') or public.can_view('qa') or public.can_view('logistics'));
create policy t_inventory_lot_insert on public.t_inventory_lot for insert to authenticated with check (public.can_write('warehouse') or public.can_write('purchasing') or public.can_write('production') or public.can_write('qa') or public.can_write('logistics'));
create policy t_inventory_lot_update on public.t_inventory_lot for update to authenticated using (public.can_write('warehouse') or public.can_write('purchasing') or public.can_write('production') or public.can_write('qa') or public.can_write('logistics')) with check (public.can_write('warehouse') or public.can_write('purchasing') or public.can_write('production') or public.can_write('qa') or public.can_write('logistics'));
create policy t_inventory_lot_delete on public.t_inventory_lot for delete to authenticated using (public.can_write('warehouse') or public.can_write('purchasing') or public.can_write('production') or public.can_write('qa') or public.can_write('logistics'));

drop policy if exists t_inventory_txn_read on public.t_inventory_txn;
drop policy if exists t_inventory_txn_insert on public.t_inventory_txn;
drop policy if exists t_inventory_txn_update on public.t_inventory_txn;
drop policy if exists t_inventory_txn_delete on public.t_inventory_txn;
create policy t_inventory_txn_read on public.t_inventory_txn for select to authenticated using (public.can_view('warehouse') or public.can_view('purchasing') or public.can_view('production') or public.can_view('qa') or public.can_view('logistics'));
create policy t_inventory_txn_insert on public.t_inventory_txn for insert to authenticated with check (public.can_write('warehouse') or public.can_write('purchasing') or public.can_write('production') or public.can_write('qa') or public.can_write('logistics'));
create policy t_inventory_txn_update on public.t_inventory_txn for update to authenticated using (public.can_write('warehouse') or public.can_write('purchasing') or public.can_write('production') or public.can_write('qa') or public.can_write('logistics')) with check (public.can_write('warehouse') or public.can_write('purchasing') or public.can_write('production') or public.can_write('qa') or public.can_write('logistics'));
create policy t_inventory_txn_delete on public.t_inventory_txn for delete to authenticated using (public.can_write('warehouse') or public.can_write('purchasing') or public.can_write('production') or public.can_write('qa') or public.can_write('logistics'));

drop policy if exists t_staging_read on public.t_staging;
drop policy if exists t_staging_insert on public.t_staging;
drop policy if exists t_staging_update on public.t_staging;
drop policy if exists t_staging_delete on public.t_staging;
create policy t_staging_read on public.t_staging for select to authenticated using (public.can_view('warehouse') or public.can_view('production'));
create policy t_staging_insert on public.t_staging for insert to authenticated with check (public.can_write('warehouse') or public.can_write('production'));
create policy t_staging_update on public.t_staging for update to authenticated using (public.can_write('warehouse') or public.can_write('production')) with check (public.can_write('warehouse') or public.can_write('production'));
create policy t_staging_delete on public.t_staging for delete to authenticated using (public.can_write('warehouse') or public.can_write('production'));

drop policy if exists t_work_order_bulk_read on public.t_work_order_bulk;
drop policy if exists t_work_order_bulk_insert on public.t_work_order_bulk;
drop policy if exists t_work_order_bulk_update on public.t_work_order_bulk;
drop policy if exists t_work_order_bulk_delete on public.t_work_order_bulk;
create policy t_work_order_bulk_read on public.t_work_order_bulk for select to authenticated using (public.can_view('ppic') or public.can_view('production') or public.can_view('qa') or public.can_view('warehouse') or public.can_view('logistics'));
create policy t_work_order_bulk_insert on public.t_work_order_bulk for insert to authenticated with check (public.can_write('ppic') or public.can_write('production') or public.can_write('qa'));
create policy t_work_order_bulk_update on public.t_work_order_bulk for update to authenticated using (public.can_write('ppic') or public.can_write('production') or public.can_write('qa')) with check (public.can_write('ppic') or public.can_write('production') or public.can_write('qa'));
create policy t_work_order_bulk_delete on public.t_work_order_bulk for delete to authenticated using (public.can_write('ppic') or public.can_write('production') or public.can_write('qa'));

drop policy if exists t_work_order_pack_read on public.t_work_order_pack;
drop policy if exists t_work_order_pack_insert on public.t_work_order_pack;
drop policy if exists t_work_order_pack_update on public.t_work_order_pack;
drop policy if exists t_work_order_pack_delete on public.t_work_order_pack;
create policy t_work_order_pack_read on public.t_work_order_pack for select to authenticated using (public.can_view('ppic') or public.can_view('production') or public.can_view('qa') or public.can_view('warehouse') or public.can_view('logistics'));
create policy t_work_order_pack_insert on public.t_work_order_pack for insert to authenticated with check (public.can_write('ppic') or public.can_write('production') or public.can_write('qa'));
create policy t_work_order_pack_update on public.t_work_order_pack for update to authenticated using (public.can_write('ppic') or public.can_write('production') or public.can_write('qa')) with check (public.can_write('ppic') or public.can_write('production') or public.can_write('qa'));
create policy t_work_order_pack_delete on public.t_work_order_pack for delete to authenticated using (public.can_write('ppic') or public.can_write('production') or public.can_write('qa'));

drop policy if exists t_wo_bulk_phase_read on public.t_wo_bulk_phase;
drop policy if exists t_wo_bulk_phase_insert on public.t_wo_bulk_phase;
drop policy if exists t_wo_bulk_phase_update on public.t_wo_bulk_phase;
drop policy if exists t_wo_bulk_phase_delete on public.t_wo_bulk_phase;
create policy t_wo_bulk_phase_read on public.t_wo_bulk_phase for select to authenticated using (public.can_view('production') or public.can_view('qa'));
create policy t_wo_bulk_phase_insert on public.t_wo_bulk_phase for insert to authenticated with check (public.can_write('production'));
create policy t_wo_bulk_phase_update on public.t_wo_bulk_phase for update to authenticated using (public.can_write('production')) with check (public.can_write('production'));
create policy t_wo_bulk_phase_delete on public.t_wo_bulk_phase for delete to authenticated using (public.can_write('production'));

drop policy if exists t_btip_transfer_read on public.t_btip_transfer;
drop policy if exists t_btip_transfer_insert on public.t_btip_transfer;
drop policy if exists t_btip_transfer_update on public.t_btip_transfer;
drop policy if exists t_btip_transfer_delete on public.t_btip_transfer;
create policy t_btip_transfer_read on public.t_btip_transfer for select to authenticated using (public.can_view('production') or public.can_view('qa'));
create policy t_btip_transfer_insert on public.t_btip_transfer for insert to authenticated with check (public.can_write('production') or public.can_write('qa'));
create policy t_btip_transfer_update on public.t_btip_transfer for update to authenticated using (public.can_write('production') or public.can_write('qa')) with check (public.can_write('production') or public.can_write('qa'));
create policy t_btip_transfer_delete on public.t_btip_transfer for delete to authenticated using (public.can_write('production') or public.can_write('qa'));

drop policy if exists t_line_clearance_read on public.t_line_clearance;
drop policy if exists t_line_clearance_insert on public.t_line_clearance;
drop policy if exists t_line_clearance_update on public.t_line_clearance;
drop policy if exists t_line_clearance_delete on public.t_line_clearance;
create policy t_line_clearance_read on public.t_line_clearance for select to authenticated using (public.can_view('qa') or public.can_view('production') or public.can_view('logistics'));
create policy t_line_clearance_insert on public.t_line_clearance for insert to authenticated with check (public.can_write('qa'));
create policy t_line_clearance_update on public.t_line_clearance for update to authenticated using (public.can_write('qa')) with check (public.can_write('qa'));
create policy t_line_clearance_delete on public.t_line_clearance for delete to authenticated using (public.can_write('qa'));

drop policy if exists t_ipc_record_read on public.t_ipc_record;
drop policy if exists t_ipc_record_insert on public.t_ipc_record;
drop policy if exists t_ipc_record_update on public.t_ipc_record;
drop policy if exists t_ipc_record_delete on public.t_ipc_record;
create policy t_ipc_record_read on public.t_ipc_record for select to authenticated using (public.can_view('qa') or public.can_view('production') or public.can_view('logistics'));
create policy t_ipc_record_insert on public.t_ipc_record for insert to authenticated with check (public.can_write('qa'));
create policy t_ipc_record_update on public.t_ipc_record for update to authenticated using (public.can_write('qa')) with check (public.can_write('qa'));
create policy t_ipc_record_delete on public.t_ipc_record for delete to authenticated using (public.can_write('qa'));

drop policy if exists t_release_read on public.t_release;
drop policy if exists t_release_insert on public.t_release;
drop policy if exists t_release_update on public.t_release;
drop policy if exists t_release_delete on public.t_release;
create policy t_release_read on public.t_release for select to authenticated using (public.can_view('qa') or public.can_view('production') or public.can_view('logistics'));
create policy t_release_insert on public.t_release for insert to authenticated with check (public.can_write('qa'));
create policy t_release_update on public.t_release for update to authenticated using (public.can_write('qa')) with check (public.can_write('qa'));
create policy t_release_delete on public.t_release for delete to authenticated using (public.can_write('qa'));

drop policy if exists t_fg_receipt_read on public.t_fg_receipt;
drop policy if exists t_fg_receipt_insert on public.t_fg_receipt;
drop policy if exists t_fg_receipt_update on public.t_fg_receipt;
drop policy if exists t_fg_receipt_delete on public.t_fg_receipt;
create policy t_fg_receipt_read on public.t_fg_receipt for select to authenticated using (public.can_view('logistics') or public.can_view('warehouse') or public.can_view('production'));
create policy t_fg_receipt_insert on public.t_fg_receipt for insert to authenticated with check (public.can_write('logistics') or public.can_write('warehouse') or public.can_write('production'));
create policy t_fg_receipt_update on public.t_fg_receipt for update to authenticated using (public.can_write('logistics') or public.can_write('warehouse') or public.can_write('production')) with check (public.can_write('logistics') or public.can_write('warehouse') or public.can_write('production'));
create policy t_fg_receipt_delete on public.t_fg_receipt for delete to authenticated using (public.can_write('logistics') or public.can_write('warehouse') or public.can_write('production'));

drop policy if exists t_fg_txn_read on public.t_fg_txn;
drop policy if exists t_fg_txn_insert on public.t_fg_txn;
drop policy if exists t_fg_txn_update on public.t_fg_txn;
drop policy if exists t_fg_txn_delete on public.t_fg_txn;
create policy t_fg_txn_read on public.t_fg_txn for select to authenticated using (public.can_view('logistics') or public.can_view('warehouse') or public.can_view('production'));
create policy t_fg_txn_insert on public.t_fg_txn for insert to authenticated with check (public.can_write('logistics') or public.can_write('warehouse') or public.can_write('production'));
create policy t_fg_txn_update on public.t_fg_txn for update to authenticated using (public.can_write('logistics') or public.can_write('warehouse') or public.can_write('production')) with check (public.can_write('logistics') or public.can_write('warehouse') or public.can_write('production'));
create policy t_fg_txn_delete on public.t_fg_txn for delete to authenticated using (public.can_write('logistics') or public.can_write('warehouse') or public.can_write('production'));

drop policy if exists t_delivery_order_read on public.t_delivery_order;
drop policy if exists t_delivery_order_insert on public.t_delivery_order;
drop policy if exists t_delivery_order_update on public.t_delivery_order;
drop policy if exists t_delivery_order_delete on public.t_delivery_order;
create policy t_delivery_order_read on public.t_delivery_order for select to authenticated using (public.can_view('logistics') or public.can_view('warehouse'));
create policy t_delivery_order_insert on public.t_delivery_order for insert to authenticated with check (public.can_write('logistics') or public.can_write('warehouse'));
create policy t_delivery_order_update on public.t_delivery_order for update to authenticated using (public.can_write('logistics') or public.can_write('warehouse')) with check (public.can_write('logistics') or public.can_write('warehouse'));
create policy t_delivery_order_delete on public.t_delivery_order for delete to authenticated using (public.can_write('logistics') or public.can_write('warehouse'));

drop policy if exists t_delivery_line_read on public.t_delivery_line;
drop policy if exists t_delivery_line_insert on public.t_delivery_line;
drop policy if exists t_delivery_line_update on public.t_delivery_line;
drop policy if exists t_delivery_line_delete on public.t_delivery_line;
create policy t_delivery_line_read on public.t_delivery_line for select to authenticated using (public.can_view('logistics') or public.can_view('warehouse'));
create policy t_delivery_line_insert on public.t_delivery_line for insert to authenticated with check (public.can_write('logistics') or public.can_write('warehouse'));
create policy t_delivery_line_update on public.t_delivery_line for update to authenticated using (public.can_write('logistics') or public.can_write('warehouse')) with check (public.can_write('logistics') or public.can_write('warehouse'));
create policy t_delivery_line_delete on public.t_delivery_line for delete to authenticated using (public.can_write('logistics') or public.can_write('warehouse'));

-- 8D. Control & metadata tables
drop policy if exists audit_select on public.audit_log;
drop policy if exists audit_insert on public.audit_log;
create policy audit_select on public.audit_log
  for select to authenticated
  using (
    public.can_view('audit')
    or (
      public.audit_entity_perm_key(entity) = 'materials_any'
      and (
        public.can_view('materials.rm')
        or public.can_view('materials.pkg')
        or public.can_view('materials.premix')
        or public.can_view('materials.sfg')
        or public.can_view('materials.aux')
      )
    )
    or public.can_view(public.audit_entity_perm_key(entity))
  );
create policy audit_insert on public.audit_log
  for insert to authenticated
  with check (public.auth_role() is not null);

drop policy if exists meta_kv_read on public.meta_kv;
drop policy if exists meta_kv_insert on public.meta_kv;
drop policy if exists meta_kv_update on public.meta_kv;
drop policy if exists meta_kv_delete on public.meta_kv;
create policy meta_kv_read on public.meta_kv for select to authenticated using (true);
create policy meta_kv_insert on public.meta_kv for insert to authenticated with check (public.auth_role() is not null);
create policy meta_kv_update on public.meta_kv for update to authenticated using (public.auth_role() is not null) with check (public.auth_role() is not null);
create policy meta_kv_delete on public.meta_kv for delete to authenticated using (public.auth_role() is not null);

notify pgrst, 'reload schema';
