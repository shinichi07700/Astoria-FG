# Dynamic Department & Per-Email Access Control Design

**Date:** 2026-12-23
**Status:** Draft for user review
**Scope:** Astoria App (`web/`, `assets/js/rbac.js`, `supabase/migrations/031_dynamic_permissions.sql`)

---

## 1. Problem & Goal

The Astoria App currently uses hardcoded role lists in `web/src/lib/rbac.ts` (and mirrored in `assets/js/rbac.js` + static RLS policies in `supabase/migrations/008_rls_policies.sql`). Several gaps block onboarding the team email list:

1. **Every non-Admin department can view every operational page** (e.g., RND Formula can see RND Packaging, Finance, Purchasing, etc.).
2. **Master Material permissions do not match department boundaries**: UI edits are tied to `suppliers` (blocking RND Formula from editing Raw Materials), while database RLS allows all roles to write `materials`, and there is no separation between Raw Material, Packaging, Premix, SFG, and Auxiliary QA/QC sub-tabs.
3. **Role vocabulary needs updating**: `RND Kemas` must be renamed to `RND Packaging`, and `QC` must be added as a dedicated department alongside `QA`.
4. **No per-email override capability**: Managers or cross-functional leads cannot be granted extra visibility or write rights without changing their department or editing source code.

### Goal
Build an Admin-managed, live access-control system inside **Master User & Access** (`users` route) where Admin configures:
- **Department defaults** across 11 non-Admin departments and 25 switches (all operational tabs plus 5 Master Material sub-tabs), and
- **Per-email overrides** on top of each user's department default,

with live enforcement in both the React SPA and PostgreSQL Row-Level Security (RLS). **Admin always retains unconditional full access to every page, sub-tab, and database table.**

### Out of Scope (Deferred)
- A 4th `Approve` security level (for manager approval of staff-issued formulas/packagings/records) is explicitly deferred to a future iteration. The schema (`level` text check constraint) is structured so `'approve'` can be added cleanly later without breaking existing rows.
- Self-service account creation or password reset from the browser remains out of scope (`supabase/create-user.ps1` and Supabase Auth Dashboard remain the provisioning path).

---

## 2. Core Permission Model

### 2.1 Security Levels
Every configurable switch resolves to one of three ordered levels:

| Level | Rank | Sidebar & Route | Page UI | PostgreSQL RLS |
|---|---|---|---|---|
| `none` | 0 | Hidden from sidebar; direct URL blocked with an "Access restricted" screen | Not rendered | Departmental table `SELECT` & writes blocked |
| `view` | 1 | Visible in sidebar; route accessible | Read-only (Create/Edit/Delete/Action controls hidden) | `SELECT` allowed; writes blocked |
| `write` | 2 | Visible in sidebar; route accessible | Full Create/Edit/Delete/Action controls | `SELECT` and `INSERT`/`UPDATE`/`DELETE` allowed |

`audit` (Audit Log) is append-only and therefore supports only `none` and `view` (never `write`).

### 2.2 Departments (12 Roles)
1. `Admin` — **unconditional full access** across all 25 switches, all Admin-only tools (`users`, `settings`, `recode`), and all PostgreSQL tables. Not editable in the matrix so Admin can never lock itself out.
2. `RND Formula`
3. `RND Packaging` *(renamed from `RND Kemas`)*
4. `Regulatory`
5. `Marketing`
6. `PPIC`
7. `Purchasing`
8. `Warehouse`
9. `Production`
10. `QA`
11. `QC` *(newly added)*
12. `Finance`

### 2.3 Two-Tier Resolution Order
For any signed-in user `(user_id, role)` and any `perm_key`:
1. If `role === 'Admin'` -> return `'write'` (for `audit`, `'view'`).
2. Else if a row exists in `user_permissions` for `(user_id, perm_key)` -> return that override `level` (`none` | `view` | `write`).
3. Else if a row exists in `role_permissions` for `(role, perm_key)` -> return that department default `level`.
4. Else -> return `'none'` (deny by default).

### 2.4 Fixed vs. Configurable Routes & All 25 Switches

- **Always On (1 route):** `dashboard` — visible to every signed-in department. Quick-action tiles (`fg`, `bom`, `sim`) render only when the user has `view+` on the target module; Activity Feed shows only entities whose module the user can view (or all entities when `audit` is `view`).
- **Admin-Only (3 routes):** `users` (Master User & Access), `settings` (Settings & Data), `recode` (SKU Recode). Always accessible to `Admin`, always hidden and blocked for all other roles regardless of overrides.
- **Configurable Switches (25 `perm_key` values):**

| Group | `perm_key` | Label | Allowed Levels |
|---|---|---|---|
| Master Data | `fg` | Master F/G *(preserves field-ownership locks for specialist roles when `write`)* | `none`, `view`, `write` |
| Master Material | `materials.rm` | Master Material — Raw Material (`RM-INT`, `RM-EXT`, `RM-IMP`) | `none`, `view`, `write` |
| Master Material | `materials.pkg` | Master Material — Packaging (`PKG-INT`, `PKG-EXT`, `PKG-IMP`) | `none`, `view`, `write` |
| Master Material | `materials.premix` | Master Material — Premix (`PREMIX`) | `none`, `view`, `write` |
| Master Material | `materials.sfg` | Master Material — SFG (`SFG`) | `none`, `view`, `write` |
| Master Material | `materials.aux` | Master Material — Auxiliary QA/QC (`AUX-QA`) | `none`, `view`, `write` |
| Master Data | `customers` | Master Customer | `none`, `view`, `write` |
| Master Data | `sales` | Master Sales | `none`, `view`, `write` |
| Master Data | `brands` | Master Brand | `none`, `view`, `write` |
| Master Data | `suppliers` | Master Supplier | `none`, `view`, `write` |
| Master Data | `formulas` | Master Formula | `none`, `view`, `write` |
| Master Data | `formulators` | Master Formulator | `none`, `view`, `write` |
| Master Data | `packagings` | Master Packaging | `none`, `view`, `write` |
| Sales | `customer-po` | Customer PO | `none`, `view`, `write` |
| Sales | `so` | Sales Order | `none`, `view`, `write` |
| PPIC | `bom` | Bill of Material | `none`, `view`, `write` |
| PPIC | `ppic` | PPIC Netting | `none`, `view`, `write` |
| PPIC | `sim` | Order Simulation | `none`, `view`, `write` |
| PPIC | `requests` | MR / PR Documents | `none`, `view`, `write` |
| Supply Chain | `purchasing` | Purchasing | `none`, `view`, `write` |
| Supply Chain | `warehouse` | Warehouse / Stock | `none`, `view`, `write` |
| Supply Chain | `logistics` | FG & Logistics | `none`, `view`, `write` |
| Production | `production` | Production | `none`, `view`, `write` |
| Production | `qa` | QA / QC | `none`, `view`, `write` |
| Control | `audit` | Audit Log | `none`, `view` |

**Master Material sidebar visibility rule:** `Master Material` appears in the sidebar if at least one of the 5 `materials.*` sub-tabs is `view` or `write`. Inside `MaterialsPage`, only sub-tabs with `view+` are rendered, the initial active tab auto-selects the first visible sub-tab, and New/Edit/Delete controls enable only when the currently active sub-tab has `write`. Any legacy/unknown material category (`other` tab) is visible to users who can view at least one material sub-tab and editable by `Admin`.

### 2.5 Seeded Department Default Matrix (`role_permissions`)
Legend: `W` = `write`, `V` = `view`, `—` = `none`.

| `perm_key` | RND Formula | RND Packaging | Regulatory | Marketing | PPIC | Purchasing | Warehouse | Production | QA | QC | Finance |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `fg` | W | W | W | W | V | V | V | V | V | V | V |
| `materials.rm` | W | — | V | — | V | W | V | V | V | V | — |
| `materials.pkg` | — | W | V | — | V | W | V | V | V | V | — |
| `materials.premix` | W | — | V | — | V | V | V | V | V | V | — |
| `materials.sfg` | W | — | V | — | V | V | V | V | V | V | — |
| `materials.aux` | V | V | — | — | V | W | V | — | W | W | — |
| `customers` | — | — | V | W | V | — | — | — | — | — | V |
| `sales` | — | — | — | W | — | — | — | — | — | — | V |
| `brands` | — | — | V | W | V | — | — | — | — | — | V |
| `suppliers` | V | V | — | — | V | W | V | — | V | — | V |
| `formulas` | W | — | V | — | V | — | — | V | V | V | — |
| `formulators` | W | — | — | — | — | — | — | — | — | — | — |
| `packagings` | — | W | V | — | V | — | — | V | V | V | — |
| `customer-po` | — | — | — | W | V | — | — | — | — | — | V |
| `so` | — | — | — | W | W | — | V | V | — | — | V |
| `bom` | W | W | — | — | W | V | V | V | V | V | — |
| `ppic` | — | — | — | — | W | V | V | V | — | — | — |
| `sim` | — | — | — | — | W | — | — | — | — | — | — |
| `requests` | — | — | — | — | W | V | V | V | — | — | — |
| `purchasing` | — | — | — | — | V | W | V | — | — | — | V |
| `warehouse` | — | — | — | — | V | V | W | V | V | V | — |
| `logistics` | — | — | — | V | V | — | W | V | V | — | V |
| `production` | — | — | — | — | V | — | V | W | V | V | — |
| `qa` | — | — | — | — | V | — | V | V | W | W | — |
| `audit` | — | — | — | — | — | — | — | — | V | — | V |

Admin can modify every cell of this matrix live in the UI at any time after migration.

---

## 3. Admin UI Design (Approved Layout: Option 2 — Matrix Grid + Slide-Over Drawer)

Implemented inside `web/src/features/users/UsersPage.tsx` (titled **Master User & Access** in the page header, keeping the `users` route ID and Admin-only guard) with two top-level tabs:

### 3.1 Tab 1: Department Matrix (Default View)
- **Header & toolbar:** Search filter by tab/switch name, group filter (`All groups`, `Master Data`, `Master Material`, `Sales`, `PPIC`, `Supply Chain`, `Production`, `Control`), legend (`— None`, `View`, `Write`), **Admin full-access note**, plus **Discard** and **Save Matrix** actions with a dirty change counter.
- **Matrix table:**
  - **25 rows** grouped by sidebar section (including the 5 indented `Master Material` sub-tab rows), with sticky left column (`min-width: 220px`) showing the tab name and scope hint.
  - **11 department columns** (`RND Formula` through `Finance`, excluding `Admin` which is fixed full-access), with sticky column headers displaying each department's live `W · V` count badge.
  - **Click-to-cycle cells:** Clicking any cell cycles `—` -> `View` -> `Write` -> `—` (`audit` row cycles `—` -> `View` -> `—`). Unsaved modified cells display a subtle highlight ring until saved.
  - **Batch Save:** Clicking **Save Matrix** upserts only the modified `(role, perm_key, level)` rows into `role_permissions`, writes a summarized entry to `audit_log` (`entity: "Access Matrix"`), reloads cached permissions, and shows a confirmation toast.

### 3.2 Tab 2: Staff & Email Overrides
- **Staff roster table:** Keeps all existing `Master User` columns and functionality (Email, Full Name, Emp ID, Role dropdown with the updated 12 roles, Last Change, Save button with last-Admin demotion guard and `you`/`temp password` tags), plus an **Overrides** column showing either `Inherits dept` or an override count badge (e.g. `2 overrides`) and a **Configure** button.
- **Right-hand Slide-Over Drawer:** Clicking **Configure** (or clicking the overrides badge) on any non-Admin user opens a slide-over drawer (`width: 500px`, backdrop click or `Esc` to close):
  - Header shows the user's email, name, department pill, and an inline **Reset all to dept** button.
  - Lists all 25 switches grouped by section. Each row shows the tab label and a 4-way segmented control: `Dept (<inherited level>) | None | View | Write` (`Dept (<inherited>) | None | View` for `audit`).
  - Clicking **Save Overrides** upserts explicit overrides into `user_permissions`, deletes any rows reset back to `Dept`, logs an `audit_log` entry (`entity: "User Access Override"`), and updates the staff table badge immediately.
  - For `Admin` rows, the Overrides column shows `Full access (locked)` without a drawer button.
- **Provisioning reference card:** Retains the existing concise note on creating accounts via `supabase\create-user.ps1` / Supabase Dashboard and password reset behaviour.

---

## 4. Database Schema & Live RLS Architecture

All schema, data migration, and RLS updates ship in a single idempotent migration: **`supabase/migrations/031_dynamic_permissions.sql`**.

### 4.1 Role Migration & Guards
1. **Migrate existing `RND Kemas` profiles:**
   ```sql
   update public.profiles set role = 'RND Packaging' where role = 'RND Kemas';
   ```
2. **Update `public.profiles_role_guard()`:** Replace `'RND Kemas'` with `'RND Packaging'` and append `'QC'` to the 12-role `valid` array. Non-Admin self-promotion remains blocked; default fallback for unprivileged inserts stays `'PPIC'`.
3. **Update `public.fg_master_column_guard()`:**
   - Replace `'RND Kemas'` with `'RND Packaging'`.
   - Fix existing parity gap by adding `'Marketing'` to the `deskripsi` column check (matching `FG_FIELD_RIGHTS.Marketing.desc = true`).
   - Preserve column locks for the 4 specialist roles (`RND Formula`, `RND Packaging`, `Regulatory`, `Marketing`).
   - Allow `Admin` unconditionally, and allow any other role that has been explicitly granted `can_write('fg')` (via matrix or per-email override) to update FG rows without hitting a specialist lock.

### 4.2 New Tables
1. **`public.role_permissions`:**
   ```sql
   create table if not exists public.role_permissions (
     role       text not null,
     perm_key   text not null,
     level      text not null check (level in ('none', 'view', 'write')),
     updated_at timestamptz not null default now(),
     primary key (role, perm_key),
     check (perm_key <> 'audit' or level in ('none', 'view'))
   );
   ```
   - RLS: `SELECT` open to `authenticated` (every client reads its own department's defaults; Admin reads all). `INSERT`/`UPDATE`/`DELETE` restricted to `public.auth_role() = 'Admin'`.
   - Seeded idempotently (`on conflict (role, perm_key) do nothing`) with all `11 × 25 = 275` rows from Section 2.5.

2. **`public.user_permissions`:**
   ```sql
   create table if not exists public.user_permissions (
     user_id    uuid not null references public.profiles(id) on delete cascade,
     perm_key   text not null,
     level      text not null check (level in ('none', 'view', 'write')),
     updated_at timestamptz not null default now(),
     primary key (user_id, perm_key),
     check (perm_key <> 'audit' or level in ('none', 'view'))
   );
   ```
   - RLS: `SELECT` allowed when `user_id = auth.uid() or public.auth_role() = 'Admin'`. `INSERT`/`UPDATE`/`DELETE` restricted to `public.auth_role() = 'Admin'`.

### 4.3 Dynamic RLS Helper Functions (`security definer`, `stable`)
All helpers run with `set search_path = public` to avoid RLS recursion and leverage PostgreSQL's per-statement `STABLE` caching:

- `public.effective_perm(p_key text) returns text`:
  - Returns `'write'` (or `'view'` for `'audit'`) immediately when `public.auth_role() = 'Admin'`.
  - Otherwise returns `coalesce((select level from user_permissions where user_id = auth.uid() and perm_key = p_key), (select level from role_permissions where role = public.auth_role() and perm_key = p_key), 'none')`.
- `public.can_view(p_key text) returns boolean`:
  - `public.auth_role() = 'Admin' or public.effective_perm(p_key) in ('view', 'write')`.
- `public.can_write(p_key text) returns boolean`:
  - `public.auth_role() = 'Admin' or public.effective_perm(p_key) = 'write'`.
- `public.material_perm_key(cat text) returns text`:
  - `RM-%` -> `'materials.rm'`, `PKG-%` -> `'materials.pkg'`, `'PREMIX'` -> `'materials.premix'`, `'SFG'` -> `'materials.sfg'`, `'AUX-QA'` -> `'materials.aux'`, else `'materials.other'`.
- `public.can_view_material(cat text) returns boolean`:
  - For known categories, `public.can_view(public.material_perm_key(cat))`.
  - For `'materials.other'`, `public.auth_role() = 'Admin'` or any of the 5 `materials.*` keys is viewable.
- `public.can_write_material(cat text) returns boolean`:
  - For known categories, `public.can_write(public.material_perm_key(cat))`.
  - For `'materials.other'`, `public.auth_role() = 'Admin'`.
- `public.audit_entity_perm_key(entity text) returns text`:
  - Deterministic mapping from canonical `audit_log.entity` strings (and legacy aliases) to their `perm_key` so non-Audit users only select `audit_log` rows belonging to modules they can view.

### 4.4 Table-by-Table RLS Enforcement Map

**A. Small Reference / Lookup Tables** (`SELECT` open to `authenticated` so foreign-key labels like Customer/Brand/Supplier/FG SKU names never degrade to raw IDs across modules; `INSERT`/`UPDATE`/`DELETE` strictly dynamic):

| Table | `SELECT` | `INSERT` / `UPDATE` / `DELETE` |
|---|---|---|
| `fg_master` | `true` | `can_write('fg')` (+ `fg_master_column_guard()` on `UPDATE`) |
| `m_customer` | `true` | `can_write('customers')` |
| `m_sales` | `true` | `can_write('sales')` |
| `m_brand` | `true` | `can_write('brands')` |
| `m_supplier` | `true` | `can_write('suppliers')` |
| `m_formulator` | `true` | `can_write('formulators')` |
| `m_mixer` | `true` | `can_write('ppic') or can_write('production')` |

**B. Master Material Table (Sub-Tab Scoped + Stock-Only Guard):**

| Table | `SELECT` | `INSERT` / `DELETE` | `UPDATE` |
|---|---|---|---|
| `materials` | `can_view_material(category)` | `can_write_material(category)` | `can_write_material(category)` OR `(can_write('warehouse') or can_write('purchasing') or can_write('production') or can_write('logistics') or can_write('qa'))` |

- Paired with `BEFORE UPDATE` trigger `materials_stock_only_guard()`: if the caller does **not** satisfy `can_write_material(old.category)` and `can_write_material(new.category)`, then only `stock_qty` and `updated_at` may differ between `old` and `new`; changing any master field (`code`, `name`, `category`, `unit`, `stocked`, `supplier`, `moq`, `lead_days`, `supplier_id`, `supplier_links`, `sediaan`, `appearance`, `remark`) raises an exception. This protects Master Material definitions while allowing Warehouse/Purchasing/Production/Logistics/QA inventory transactions (`postTxn()`) to update on-hand stock cleanly.

**C. Departmental Content Tables (Both `SELECT` and Writes Dynamically Enforced):**

| Tables | `SELECT` | `INSERT` / `UPDATE` / `DELETE` |
|---|---|---|
| `m_formula`, `m_formula_lab`, `m_formula_stab`, `m_formula_machine` | `can_view('formulas')` | `can_write('formulas')` |
| `m_packaging` | `can_view('packagings')` | `can_write('packagings')` |
| `boms`, `bom_lines` | `can_view('bom') or can_view('ppic') or can_view('sim')` | `can_write('bom')` |
| `t_customer_po`, `t_customer_po_line` | `can_view('customer-po') or can_view('so')` | `can_write('customer-po')` (`t_customer_po` `UPDATE` also allows `can_write('so')` for Open SO status updates) |
| `t_sales_order` | `can_view('so') or can_view('customer-po') or can_view('ppic') or can_view('logistics')` | `can_write('so') or can_write('ppic') or can_write('logistics')` |
| `t_purchase_req` | `can_view('ppic') or can_view('purchasing') or can_view('requests')` | `can_write('ppic') or can_write('purchasing')` |
| `t_calloff` | `can_view('ppic') or can_view('purchasing') or can_view('requests')` | `can_write('ppic')` |
| `sims` | `can_view('sim') or can_view('requests')` | `can_write('sim')` |
| `requests` | `can_view('requests') or can_view('sim') or can_view('ppic')` | `can_write('requests') or can_write('sim') or can_write('ppic')` |
| `t_purchase_order` | `can_view('purchasing') or can_view('warehouse') or can_view('ppic')` | `can_write('purchasing') or can_write('warehouse')` |
| `t_inventory_lot`, `t_inventory_txn` | `can_view('warehouse') or can_view('purchasing') or can_view('production') or can_view('qa') or can_view('logistics')` | `can_write('warehouse') or can_write('purchasing') or can_write('production') or can_write('qa') or can_write('logistics')` |
| `t_staging` | `can_view('warehouse') or can_view('production')` | `can_write('warehouse') or can_write('production')` |
| `t_work_order_bulk`, `t_work_order_pack` | `can_view('ppic') or can_view('production') or can_view('qa') or can_view('warehouse') or can_view('logistics')` | `can_write('ppic') or can_write('production') or can_write('qa')` |
| `t_wo_bulk_phase` | `can_view('production') or can_view('qa')` | `can_write('production')` |
| `t_btip_transfer` | `can_view('production') or can_view('qa')` | `can_write('production') or can_write('qa')` |
| `t_line_clearance`, `t_ipc_record`, `t_release` | `can_view('qa') or can_view('production') or can_view('logistics')` | `can_write('qa')` |
| `t_fg_receipt`, `t_fg_txn` | `can_view('logistics') or can_view('warehouse') or can_view('production')` | `can_write('logistics') or can_write('warehouse') or can_write('production')` |
| `t_delivery_order`, `t_delivery_line` | `can_view('logistics') or can_view('warehouse')` | `can_write('logistics') or can_write('warehouse')` |

**D. Control & Metadata Tables:**
- `audit_log`: `SELECT` allowed when `can_view('audit') or can_view(audit_entity_perm_key(entity))`; `INSERT` allowed for any `authenticated` user; no `UPDATE`/`DELETE` policies (append-only; Admin pruning remains via existing `admin_prune_audit` RPC).
- `meta_kv`: `SELECT` open to `authenticated`; `INSERT`/`UPDATE`/`DELETE` allowed when `public.auth_role() is not null` (updated from the old 11-role list so `QC` and `RND Packaging` can increment document sequence counters).
- `profiles`: unchanged (`SELECT` all authenticated, `INSERT` own row, `UPDATE` own row or Admin, role column guarded by updated `profiles_role_guard()`).

---

## 5. Frontend App Wiring & Sync Safety

### 5.1 Permission Definitions & Resolution Module (`web/src/lib/permissions.ts`)
A focused, pure TypeScript module defining:
- `PermLevel = "none" | "view" | "write"`
- `PERM_KEYS` (25 ordered metadata entries: `key`, `label`, `group`, `routeId`, `materialTab?`, `maxLevel`)
- `DEFAULT_ROLE_PERMS: Record<string, Record<PermKey, PermLevel>>` (matches migration `031` seed; used as offline/unit-test fallback if `role_permissions` is unavailable)
- `resolvePermissions(role, roleRows, userRows): PermMap`
- Pure helpers: `canViewPerm(map, key)`, `canWritePerm(map, key)`, `canOpenNavWithPerms(navId, role, map)`, `visibleMaterialTabs(map)`, `canWriteMaterialTab(map, tab)`.
- Supabase CRUD helpers (`loadMyPermissions`, `loadAllPermissions`, `saveRolePermissions`, `saveUserOverrides`).

### 5.2 Session & RBAC Integration
- **`SessionProvider.tsx`:** On sign-in and `ops.reload()`, loads `profile` + `loadMyPermissions(user.id, role)` into `SessionState` (`perms: PermMap`). If `role_permissions` table does not exist yet (pre-migration drift), falls back cleanly to `DEFAULT_ROLE_PERMS[role]` without logging the user out.
- **`web/src/lib/rbac.ts`:**
  - Updates `ROLES` to the 12 roles (`RND Packaging`, `QC`).
  - Updates `FG_EDITOR_ROLES`, `FG_FIELD_RIGHTS`, `MASTER_EDITORS`, `DASH_ENTITIES` for `RND Packaging` and `QC`.
  - Updates `createRbac(role, perms?: PermMap)` so when `perms` is supplied (the normal app path via `useRbac()`), every capability check delegates to `perms`:
    - `canView(key)` / `canWrite(key)` / `canViewMaterialTab(tab)` / `canWriteMaterialTab(tab)` / `visibleMaterialTabs()`
    - `canEditFG()` -> `canWrite("fg")`
    - `fgRights()` -> `FG_FIELD_RIGHTS[role]` if role is in `FG_FIELD_RIGHTS`, else full `FgRights` when `canWrite("fg")` is true, else `null`
    - `canEditMaster(which)` -> `canWrite(which)` (`mixers` -> `canWrite("ppic") || canWrite("production")`)
    - `canEditSO()` -> `canWrite("so")`
    - `canEditCustomerPo()` -> `canWrite("customer-po")`
    - `canPlan()` -> `canWrite("ppic")`
    - `canPurchase()` -> `canWrite("purchasing")`
    - `canReceive()` -> `canWrite("warehouse") || canWrite("purchasing")`
    - `canReleaseLot()`, `canInspect()`, `canRelease()` -> `canWrite("qa")`
    - `canStage()`, `canReceiveFg()` -> `canWrite("warehouse") || canWrite("production") || canWrite("logistics")`
    - `canProduce()` -> `canWrite("production")`
    - `canDeliver()` -> `canWrite("logistics") || canWrite("warehouse")`
    - `canSeeActivity(entity)` -> `canView("audit") || canView(entityPermKey(entity))`
    - `canTransition(entity, from, to)` / `transitionsFrom(entity, from)` -> allowed for `Admin` OR when caller has write access to the transition's owning module(s).
  - When `perms` is omitted (e.g., standalone unit tests), `createRbac(role)` resolves from `DEFAULT_ROLE_PERMS[role]`.

### 5.3 Navigation, Route Guards & Page Updates
- **`AppShell.tsx` & `nav.ts`:** Sidebar filters `NAV` with `canOpenNavWithPerms(n.id, role, perms)`. Section group headers with zero visible links are automatically omitted (already handled by `AppShell.tsx`).
- **`router.tsx`:** `Page()` checks `canOpenNavWithPerms(current, session.role, session.perms)`. Navigating directly to a `None` route renders an inline restricted card (`role="alert"`) with a button back to Dashboard.
- **`MaterialsPage.tsx`:**
  - Filters `MATERIAL_TABS` using `rbac.visibleMaterialTabs()`.
  - Auto-selects the first visible sub-tab when the current tab is not visible.
  - Computes `const can = rbac.canWriteMaterialTab(tab);` per active sub-tab instead of `rbac.canEditMaster("suppliers")`.
  - Restricts the category picker in the create/edit modal to categories belonging to sub-tabs where the user has `write` access.
- **Read-only checks across feature pages:** Audit every page (`BomPage`, `FormulasPage`, `PackagingsPage`, `CustomerPoPage`, `SalesOrderPage`, `NettingPage`, `SimulationPage`, `RequestsPage`, `PurchasingPage`, `WarehousePage`, `LogisticsPage`, `ProductionPage`, `QaPage`, `PartyPages`, `FgPage`) to ensure `View` mode hides all Create/Edit/Delete/Import/Action controls and `Write` mode enables them via `useRbac()`.
- **`DashboardPage.tsx`:** Gate the 3 shortcut tiles (`fg`, `bom`, `sim`) with `rbac.canView(...)` so users never see dead-end shortcuts to hidden tabs.

### 5.4 Cloud Sync Safety (`web/src/lib/sync/bootstrap.ts`)
- Because Postgres RLS returns `0 rows` (HTTP 200) rather than an error for hidden tables, `pullAllRows()` continues to work without throwing.
- **Guard initial seed-push:** In `bootstrap.ts`, `if (empty && ...)` currently calls `engine.markAll()` whenever `fg_master`, `materials`, and `boms` all return 0 rows. For a restricted user whose `materials` and `boms` are hidden by RLS, `cloudIsEmpty()` could falsely look empty if `fg_master` were empty. Restrict automatic seed-push (`engine.markAll()`) strictly to `user.role === "Admin"`.

### 5.5 Legacy Parity & Provisioning Compatibility
- Update `assets/js/rbac.js` (`ROLES`, `FG_EDITOR_ROLES`, `FG_FIELD_RIGHTS`, `MASTER_EDITORS`, `DASH_ENTITIES`, `STATES`) to match `web/src/lib/rbac.ts` (`RND Packaging`, `QC`) so:
  - `web/tests/unit/rbac.parity.test.ts` stays green in GitHub Pages CI, and
  - `supabase/create-user.ps1` (which parses `ROLES` from `assets/js/rbac.js`) immediately accepts `-Role "RND Packaging"` and `-Role "QC"`.
- Update `assets/js/views-master.js` references to `"RND Kemas"` -> `"RND Packaging"`.

---

## 6. Error Handling & Edge Cases

- **Admin lockout impossible:** `Admin` is excluded from editable matrix columns and override drawers; both frontend (`resolvePermissions`) and Postgres (`effective_perm`) short-circuit `Admin` to full access. The existing last-Admin demotion guard in `UsersPage` remains active.
- **Role change while overrides exist:** Changing a user's department in the Staff table preserves any explicit `user_permissions` rows for that user; Admin can inspect or clear them via the **Reset all to dept** button in the slide-over drawer.
- **Immediate vs. next-sync effect:** Saving changes in `Master User & Access` writes directly to Supabase immediately. Other signed-in users pick up updated permissions on their next page reload / session refresh; Postgres RLS enforces the new rights on their very next API request immediately.
- **Network / save failures:** Matrix and drawer saves catch Supabase errors, keep unsaved local edits intact so Admin does not lose work, and display an error toast with the Supabase message.
- **Pre-migration drift:** If the frontend deploys before migration `031` is applied to Supabase, `loadMyPermissions()` detects the missing relation error (`42P01` / PGRST205) and falls back gracefully to `DEFAULT_ROLE_PERMS[role]`.

---

## 7. Verification & Testing Plan

1. **Unit tests (`web/tests/unit/`):**
   - `permissions.test.ts`: Test 2-tier resolution (Admin bypass, user override beats dept default including downgrading `write` -> `none`, missing key defaults to `none`, `audit` capped at `view`, Material 5-sub-tab visibility & write mapping, `canOpenNavWithPerms` hiding `materials` only when all 5 sub-tabs are `none`).
   - Update `rbac.test.ts`, `rbac.parity.test.ts`, and `formulator.test.ts` for `RND Packaging`, `QC`, and dynamic `createRbac(role, perms)`.
2. **Database migration verification:**
   - Apply `supabase/migrations/031_dynamic_permissions.sql` to the live Supabase project via Management API / SQL Editor.
   - Verify seeded row count (`275` rows in `role_permissions`), `profiles_role_guard` accepts `RND Packaging` and `QC` and rejects unknown roles, and re-running the migration is idempotent.
   - Run targeted SQL / JWT verification confirming `Admin` sees all rows, a `RND Formula` test session can read/write `RM-*` and `m_formula` while seeing 0 rows from `m_packaging` and `PKG-*`, and `materials_stock_only_guard()` allows Warehouse to update `stock_qty` while rejecting `name`/`category` edits.
3. **Browser UI verification:**
   - Run `npm test -- --run` and `npm run build` in `web/`.
   - Start dev server and inspect in-app browser:
     - Matrix grid rendering, search/group filters, click-to-cycle states, dirty indicator, Save Matrix persistence + reload verification.
     - Staff & Email Overrides tab, opening slide-over drawer, setting overrides, Reset all to dept, Save Overrides persistence + Audit Log entry check.
     - Verify non-Admin view (sidebar hiding `None` tabs, `MaterialsPage` showing only permitted sub-tabs with per-tab View/Write controls, direct URL guard showing restricted screen).
