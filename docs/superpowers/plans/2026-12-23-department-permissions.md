# Dynamic Department & Per-Email Permissions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace hardcoded role visibility/edit checks with an Admin-managed 2-tier permission matrix (11 non-Admin department defaults + per-email overrides across 25 switches including 5 Master Material sub-tabs) enforced live in both the React SPA and PostgreSQL Row-Level Security, while keeping Admin unconditionally full-access.

**Architecture:** A pure TypeScript permission module (`web/src/lib/permissions.ts`) defines the 25 `perm_key` switches, 3 levels (`none` / `view` / `write`), 2-tier resolution (`Admin` -> `user_permissions` -> `role_permissions` -> `none`), and Supabase CRUD. `SessionProvider` loads the user's resolved `PermMap` alongside their profile and feeds it into `useRbac()`, sidebar navigation, route guards, `MaterialsPage` sub-tabs, and operational pages. On the database side, `supabase/migrations/031_dynamic_permissions.sql` migrates `RND Kemas` -> `RND Packaging`, adds `QC`, seeds 275 `role_permissions` rows, creates `user_permissions`, and rewires every business table's RLS to `can_view()`/`can_write()` helpers plus a `materials_stock_only_guard()` trigger so warehouse inventory transactions can still update `stock_qty` without granting material-master edits.

**Tech Stack:** React 19, TypeScript, `@tanstack/react-router`, Vitest, Supabase JS v2, PostgreSQL RLS & PL/pgSQL, vanilla CSS design tokens (`web/src/ui/tokens.css`).

**Spec:** `docs/superpowers/specs/2026-12-23-department-permissions-design.md`

## Global Constraints

- **Admin unconditional access:** `Admin` always resolves to full access (`write` on all writable tabs, `view` on `audit`, full access to `users`, `settings`, `recode`, and bypass in Postgres RLS). `Admin` is never editable in the matrix or override drawer.
- **English UI copy:** All labels, headings, hints, toasts, and error messages must be in English. Refer to the product as "app" (never "MES").
- **12 exact role names:** `Admin`, `RND Formula`, `RND Packaging` (renamed from `RND Kemas`), `Regulatory`, `Marketing`, `PPIC`, `Purchasing`, `Warehouse`, `Production`, `QA`, `QC` (added), `Finance`.
- **Legacy RBAC parity:** `web/tests/unit/rbac.parity.test.ts` deep-compares `assets/js/rbac.js` against `web/src/lib/rbac.ts` for `ROLES`, `FG_EDITOR_ROLES`, `FG_FIELD_RIGHTS`, `MASTER_EDITORS`, `SO_EDITORS`, `PPIC_PLANNERS`, `STATES`, `DASH_ENTITIES`. Both files must stay in exact sync or GitHub Pages CI fails.
- **Working tree hygiene:** Unrelated modified/untracked files exist in the working tree from prior workstreams. Always stage explicit file paths (`git add <file1> <file2>`) — never `git add -A` or `git add .`.
- **Vitest commands:** Always run Vitest from `web/` via `npm test -- --run` (or `npx vitest run <file>`).

---

### Task 1: Core Permission Definitions, Resolution Logic & Supabase API

**Files:**
- Create: `web/src/lib/permissions.ts`
- Test: `web/tests/unit/permissions.test.ts`

**Interfaces:**
- Consumes: `MaterialTabId` from `web/src/lib/categories.ts`, `NavId` from `web/src/ui/shell/nav.ts`, `getSupabase` from `web/src/lib/supabase.ts`.
- Produces:
  - Types: `PermLevel`, `PermKey`, `PermMap`, `PermDef`, `RolePermRow`, `UserPermRow`, `PermissionsClient`.
  - Constants: `NON_ADMIN_ROLES`, `PERM_DEFS` (25 items), `PERM_KEYS`, `DEFAULT_ROLE_PERMS`, `ADMIN_ONLY_NAV`.
  - Pure functions: `fullAdminPerms()`, `defaultPermsForRole(role)`, `resolvePermissions(role, roleRows, userRows)`, `canViewPerm(perms, key)`, `canWritePerm(perms, key)`, `canOpenNavWithPerms(navId, role, perms)`, `materialTabToPermKey(tab)`, `visibleMaterialTabs(perms)`, `canWriteMaterialTab(perms, tab)`, `entityPermKey(entity)`, `cyclePermLevel(level, maxLevel)`.
  - Async Supabase helpers: `loadMyPermissions(userId, role, client?)`, `loadAllPermissions(client?)`, `saveRolePermissions(rows, client?)`, `saveUserOverrides(userId, upserts, deleteKeys, client?)`.

- [ ] **Step 1: Write the failing unit test**

Create `web/tests/unit/permissions.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROLE_PERMS,
  NON_ADMIN_ROLES,
  PERM_DEFS,
  canOpenNavWithPerms,
  canViewPerm,
  canWriteMaterialTab,
  canWritePerm,
  cyclePermLevel,
  entityPermKey,
  loadMyPermissions,
  resolvePermissions,
  visibleMaterialTabs,
  type PermissionsClient,
} from "../../src/lib/permissions";

describe("permissions definitions", () => {
  it("defines exactly 25 configurable switches and 11 non-Admin departments", () => {
    expect(PERM_DEFS).toHaveLength(25);
    expect(NON_ADMIN_ROLES).toHaveLength(11);
    expect(NON_ADMIN_ROLES).toContain("RND Packaging");
    expect(NON_ADMIN_ROLES).toContain("QC");
    expect(NON_ADMIN_ROLES).not.toContain("Admin");
    expect(NON_ADMIN_ROLES).not.toContain("RND Kemas");
  });

  it("seeds defaults for every non-Admin department across all 25 switches", () => {
    for (const role of NON_ADMIN_ROLES) {
      for (const def of PERM_DEFS) {
        const lvl = DEFAULT_ROLE_PERMS[role][def.key];
        expect(["none", "view", "write"]).toContain(lvl);
        if (def.maxLevel === "view") expect(lvl).not.toBe("write");
      }
    }
  });
});

describe("resolvePermissions", () => {
  it("always gives Admin full access regardless of role/user rows", () => {
    const perms = resolvePermissions(
      "Admin",
      [{ role: "Admin", perm_key: "formulas", level: "none" }],
      [{ user_id: "u1", perm_key: "fg", level: "none" }],
    );
    expect(canWritePerm(perms, "fg")).toBe(true);
    expect(canWritePerm(perms, "formulas")).toBe(true);
    expect(canViewPerm(perms, "audit")).toBe(true);
    expect(canWritePerm(perms, "audit")).toBe(false);
  });

  it("applies user overrides on top of department rows, including downgrading to none", () => {
    const perms = resolvePermissions(
      "RND Formula",
      [
        { role: "RND Formula", perm_key: "formulas", level: "write" },
        { role: "RND Formula", perm_key: "packagings", level: "none" },
        { role: "RND Formula", perm_key: "audit", level: "none" },
      ],
      [
        { user_id: "u1", perm_key: "formulas", level: "none" },
        { user_id: "u1", perm_key: "packagings", level: "view" },
        { user_id: "u1", perm_key: "audit", level: "write" },
      ],
    );
    expect(perms.formulas).toBe("none");
    expect(perms.packagings).toBe("view");
    expect(perms.audit).toBe("view");
    expect(perms.purchasing).toBe("none");
  });
});

describe("navigation & material sub-tab helpers", () => {
  it("keeps dashboard open and users/settings/recode Admin-only", () => {
    const ppic = resolvePermissions("PPIC", [], []);
    expect(canOpenNavWithPerms("dashboard", "PPIC", ppic)).toBe(true);
    expect(canOpenNavWithPerms("users", "PPIC", ppic)).toBe(false);
    expect(canOpenNavWithPerms("settings", "PPIC", ppic)).toBe(false);
    expect(canOpenNavWithPerms("recode", "PPIC", ppic)).toBe(false);

    const admin = resolvePermissions("Admin", [], []);
    expect(canOpenNavWithPerms("users", "Admin", admin)).toBe(true);
    expect(canOpenNavWithPerms("settings", "Admin", admin)).toBe(true);
    expect(canOpenNavWithPerms("recode", "Admin", admin)).toBe(true);
  });

  it("shows Master Material nav when any of the 5 sub-tabs is view+, hides when all are none", () => {
    const rndFormula = resolvePermissions(
      "RND Formula",
      Object.entries(DEFAULT_ROLE_PERMS["RND Formula"]).map(([k, level]) => ({
        role: "RND Formula",
        perm_key: k,
        level,
      })),
      [],
    );
    expect(canOpenNavWithPerms("materials", "RND Formula", rndFormula)).toBe(true);
    expect(visibleMaterialTabs(rndFormula)).toEqual(["rm", "premix", "sfg", "aux"]);
    expect(canWriteMaterialTab(rndFormula, "rm")).toBe(true);
    expect(canWriteMaterialTab(rndFormula, "aux")).toBe(false);
    expect(canWriteMaterialTab(rndFormula, "pkg")).toBe(false);

    const finance = resolvePermissions(
      "Finance",
      Object.entries(DEFAULT_ROLE_PERMS["Finance"]).map(([k, level]) => ({
        role: "Finance",
        perm_key: k,
        level,
      })),
      [],
    );
    expect(canOpenNavWithPerms("materials", "Finance", finance)).toBe(false);
    expect(visibleMaterialTabs(finance)).toEqual([]);
  });
});

describe("cyclePermLevel & entityPermKey", () => {
  it("cycles none -> view -> write -> none, capping audit at view", () => {
    expect(cyclePermLevel("none", "write")).toBe("view");
    expect(cyclePermLevel("view", "write")).toBe("write");
    expect(cyclePermLevel("write", "write")).toBe("none");
    expect(cyclePermLevel("none", "view")).toBe("view");
    expect(cyclePermLevel("view", "view")).toBe("none");
  });

  it("maps audit entity names (including legacy aliases) to perm keys", () => {
    expect(entityPermKey("Master Formula Code")).toBe("formulas");
    expect(entityPermKey("Master Formula (FFS)")).toBe("formulas");
    expect(entityPermKey("Master Packaging Code")).toBe("packagings");
    expect(entityPermKey("Customer PO")).toBe("customer-po");
    expect(entityPermKey("Line Clearance")).toBe("qa");
    expect(entityPermKey("Unknown Entity")).toBeNull();
  });
});

describe("loadMyPermissions fallback", () => {
  it("falls back to DEFAULT_ROLE_PERMS when role_permissions table is not migrated yet", async () => {
    const fakeClient: PermissionsClient = {
      from: () => ({
        select: () => ({
          eq: async () => ({ data: null, error: { message: 'relation "public.role_permissions" does not exist', code: "42P01" } }),
          then: undefined,
        }) as never,
        upsert: async () => ({ data: null, error: null }),
        delete: () => ({ eq: () => ({ in: async () => ({ data: null, error: null }) }) }),
      }),
    };
    const perms = await loadMyPermissions("u1", "RND Formula", fakeClient);
    expect(perms["materials.rm"]).toBe("write");
    expect(perms["materials.pkg"]).toBe("none");
    expect(perms.formulas).toBe("write");
    expect(perms.packagings).toBe("none");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run tests/unit/permissions.test.ts`
Expected: FAIL with module `../../src/lib/permissions` not found.

- [ ] **Step 3: Implement `web/src/lib/permissions.ts`**

Create `web/src/lib/permissions.ts`:

```ts
import type { MaterialTabId } from "./categories";
import type { NavId } from "../ui/shell/nav";
import { getSupabase } from "./supabase";

export type PermLevel = "none" | "view" | "write";

export const NON_ADMIN_ROLES = [
  "RND Formula",
  "RND Packaging",
  "Regulatory",
  "Marketing",
  "PPIC",
  "Purchasing",
  "Warehouse",
  "Production",
  "QA",
  "QC",
  "Finance",
] as const;

export type NonAdminRole = (typeof NON_ADMIN_ROLES)[number];

export interface PermDef {
  key: PermKey;
  label: string;
  group: string;
  routeId: NavId;
  materialTab?: Exclude<MaterialTabId, "other">;
  maxLevel: "view" | "write";
  hint?: string;
}

export const PERM_DEFS = [
  { key: "fg", label: "Master F/G", group: "Master Data", routeId: "fg", maxLevel: "write", hint: "Field locks apply per specialist dept" },
  { key: "materials.rm", label: "Raw Material", group: "Master Material", routeId: "materials", materialTab: "rm", maxLevel: "write", hint: "RM-INT, RM-EXT, RM-IMP" },
  { key: "materials.pkg", label: "Packaging", group: "Master Material", routeId: "materials", materialTab: "pkg", maxLevel: "write", hint: "PKG-INT, PKG-EXT, PKG-IMP" },
  { key: "materials.premix", label: "Premix", group: "Master Material", routeId: "materials", materialTab: "premix", maxLevel: "write", hint: "PREMIX" },
  { key: "materials.sfg", label: "SFG", group: "Master Material", routeId: "materials", materialTab: "sfg", maxLevel: "write", hint: "SFG" },
  { key: "materials.aux", label: "Auxiliary QA/QC", group: "Master Material", routeId: "materials", materialTab: "aux", maxLevel: "write", hint: "AUX-QA" },
  { key: "customers", label: "Master Customer", group: "Master Data", routeId: "customers", maxLevel: "write" },
  { key: "sales", label: "Master Sales", group: "Master Data", routeId: "sales", maxLevel: "write" },
  { key: "brands", label: "Master Brand", group: "Master Data", routeId: "brands", maxLevel: "write" },
  { key: "suppliers", label: "Master Supplier", group: "Master Data", routeId: "suppliers", maxLevel: "write" },
  { key: "formulas", label: "Master Formula", group: "Master Data", routeId: "formulas", maxLevel: "write" },
  { key: "formulators", label: "Master Formulator", group: "Master Data", routeId: "formulators", maxLevel: "write" },
  { key: "packagings", label: "Master Packaging", group: "Master Data", routeId: "packagings", maxLevel: "write" },
  { key: "customer-po", label: "Customer PO", group: "Sales", routeId: "customer-po", maxLevel: "write" },
  { key: "so", label: "Sales Order", group: "Sales", routeId: "so", maxLevel: "write" },
  { key: "bom", label: "Bill of Material", group: "PPIC", routeId: "bom", maxLevel: "write" },
  { key: "ppic", label: "PPIC Netting", group: "PPIC", routeId: "ppic", maxLevel: "write" },
  { key: "sim", label: "Order Simulation", group: "PPIC", routeId: "sim", maxLevel: "write" },
  { key: "requests", label: "MR / PR Documents", group: "PPIC", routeId: "requests", maxLevel: "write" },
  { key: "purchasing", label: "Purchasing", group: "Supply Chain", routeId: "purchasing", maxLevel: "write" },
  { key: "warehouse", label: "Warehouse / Stock", group: "Supply Chain", routeId: "warehouse", maxLevel: "write" },
  { key: "logistics", label: "FG & Logistics", group: "Supply Chain", routeId: "logistics", maxLevel: "write" },
  { key: "production", label: "Production", group: "Production", routeId: "production", maxLevel: "write" },
  { key: "qa", label: "QA / QC", group: "Production", routeId: "qa", maxLevel: "write" },
  { key: "audit", label: "Audit Log", group: "Control", routeId: "audit", maxLevel: "view", hint: "Append-only — View or None only" },
] as const;

export type PermKey = (typeof PERM_DEFS)[number]["key"];
export type PermMap = Record<PermKey, PermLevel>;

export const PERM_KEYS: readonly PermKey[] = PERM_DEFS.map((d) => d.key);
export const ADMIN_ONLY_NAV: readonly NavId[] = ["users", "settings", "recode"];

const DEF_BY_KEY: Record<PermKey, (typeof PERM_DEFS)[number]> = Object.fromEntries(
  PERM_DEFS.map((d) => [d.key, d]),
) as Record<PermKey, (typeof PERM_DEFS)[number]>;

const MATERIAL_PERM_KEYS: Record<Exclude<MaterialTabId, "other">, PermKey> = {
  rm: "materials.rm",
  pkg: "materials.pkg",
  premix: "materials.premix",
  sfg: "materials.sfg",
  aux: "materials.aux",
};

const ROUTE_PERM_KEY: Partial<Record<NavId, PermKey>> = Object.fromEntries(
  PERM_DEFS.filter((d) => !d.materialTab).map((d) => [d.routeId, d.key]),
);

const W = "write" as const;
const V = "view" as const;
const N = "none" as const;

function buildRolePerms(overrides: Partial<PermMap>): PermMap {
  const out = {} as PermMap;
  for (const k of PERM_KEYS) out[k] = overrides[k] ?? N;
  return out;
}

export const DEFAULT_ROLE_PERMS: Record<NonAdminRole, PermMap> = {
  "RND Formula": buildRolePerms({
    fg: W, "materials.rm": W, "materials.premix": W, "materials.sfg": W, "materials.aux": V,
    suppliers: V, formulas: W, formulators: W, bom: W,
  }),
  "RND Packaging": buildRolePerms({
    fg: W, "materials.pkg": W, "materials.aux": V, suppliers: V, packagings: W, bom: W,
  }),
  "Regulatory": buildRolePerms({
    fg: W, "materials.rm": V, "materials.pkg": V, "materials.premix": V, "materials.sfg": V,
    customers: V, brands: V, formulas: V, packagings: V,
  }),
  "Marketing": buildRolePerms({
    fg: W, customers: W, sales: W, brands: W, "customer-po": W, so: W, logistics: V,
  }),
  "PPIC": buildRolePerms({
    fg: V, "materials.rm": V, "materials.pkg": V, "materials.premix": V, "materials.sfg": V, "materials.aux": V,
    customers: V, brands: V, suppliers: V, formulas: V, packagings: V,
    "customer-po": V, so: W, bom: W, ppic: W, sim: W, requests: W,
    purchasing: V, warehouse: V, logistics: V, production: V, qa: V,
  }),
  "Purchasing": buildRolePerms({
    fg: V, "materials.rm": W, "materials.pkg": W, "materials.premix": V, "materials.sfg": V, "materials.aux": W,
    suppliers: W, bom: V, ppic: V, requests: V, purchasing: W, warehouse: V,
  }),
  "Warehouse": buildRolePerms({
    fg: V, "materials.rm": V, "materials.pkg": V, "materials.premix": V, "materials.sfg": V, "materials.aux": V,
    suppliers: V, so: V, bom: V, ppic: V, requests: V, purchasing: V, warehouse: W, logistics: W, production: V, qa: V,
  }),
  "Production": buildRolePerms({
    fg: V, "materials.rm": V, "materials.pkg": V, "materials.premix": V, "materials.sfg": V,
    formulas: V, packagings: V, so: V, bom: V, ppic: V, requests: V, warehouse: V, logistics: V, production: W, qa: V,
  }),
  "QA": buildRolePerms({
    fg: V, "materials.rm": V, "materials.pkg": V, "materials.premix": V, "materials.sfg": V, "materials.aux": W,
    suppliers: V, formulas: V, packagings: V, bom: V, warehouse: V, logistics: V, production: V, qa: W, audit: V,
  }),
  "QC": buildRolePerms({
    fg: V, "materials.rm": V, "materials.pkg": V, "materials.premix": V, "materials.sfg": V, "materials.aux": W,
    formulas: V, packagings: V, bom: V, warehouse: V, production: V, qa: W,
  }),
  "Finance": buildRolePerms({
    fg: V, customers: V, sales: V, brands: V, suppliers: V,
    "customer-po": V, so: V, purchasing: V, logistics: V, audit: V,
  }),
};

export interface RolePermRow {
  role: string;
  perm_key: string;
  level: string;
}

export interface UserPermRow {
  user_id: string;
  perm_key: string;
  level: string;
}

function clampLevel(key: PermKey, raw: string | undefined): PermLevel {
  const def = DEF_BY_KEY[key];
  if (raw === "write") return def.maxLevel === "view" ? "view" : "write";
  if (raw === "view") return "view";
  return "none";
}

export function fullAdminPerms(): PermMap {
  const out = {} as PermMap;
  for (const d of PERM_DEFS) out[d.key] = d.maxLevel;
  return out;
}

export function defaultPermsForRole(role: string): PermMap {
  if (role === "Admin") return fullAdminPerms();
  const normalized = role === "RND Kemas" ? "RND Packaging" : role;
  const preset = (DEFAULT_ROLE_PERMS as Record<string, PermMap | undefined>)[normalized];
  if (preset) return { ...preset };
  return buildRolePerms({});
}

export function resolvePermissions(
  role: string,
  roleRows: readonly RolePermRow[],
  userRows: readonly UserPermRow[],
): PermMap {
  if (role === "Admin") return fullAdminPerms();
  const out = buildRolePerms({});
  for (const r of roleRows) {
    if (r.role === role && r.perm_key in DEF_BY_KEY) {
      const k = r.perm_key as PermKey;
      out[k] = clampLevel(k, r.level);
    }
  }
  for (const u of userRows) {
    if (u.perm_key in DEF_BY_KEY) {
      const k = u.perm_key as PermKey;
      out[k] = clampLevel(k, u.level);
    }
  }
  return out;
}

export function canViewPerm(perms: PermMap, key: PermKey): boolean {
  return perms[key] === "view" || perms[key] === "write";
}

export function canWritePerm(perms: PermMap, key: PermKey): boolean {
  return perms[key] === "write";
}

export function materialTabToPermKey(tab: Exclude<MaterialTabId, "other">): PermKey {
  return MATERIAL_PERM_KEYS[tab];
}

export function visibleMaterialTabs(perms: PermMap): Exclude<MaterialTabId, "other">[] {
  return (["rm", "pkg", "premix", "sfg", "aux"] as const).filter((t) => canViewPerm(perms, MATERIAL_PERM_KEYS[t]));
}

export function canWriteMaterialTab(perms: PermMap, tab: MaterialTabId, isAdmin = false): boolean {
  if (isAdmin) return true;
  if (tab === "other") return false;
  return canWritePerm(perms, MATERIAL_PERM_KEYS[tab]);
}

export function canOpenNavWithPerms(id: NavId, role: string, perms: PermMap): boolean {
  if (role === "Admin") return true;
  if (id === "dashboard") return true;
  if (ADMIN_ONLY_NAV.includes(id)) return false;
  if (id === "materials") return visibleMaterialTabs(perms).length > 0;
  const key = ROUTE_PERM_KEY[id];
  return key ? canViewPerm(perms, key) : false;
}

export function cyclePermLevel(current: PermLevel, maxLevel: "view" | "write"): PermLevel {
  if (current === "none") return "view";
  if (current === "view") return maxLevel === "write" ? "write" : "none";
  return "none";
}

const ENTITY_TO_PERM: Record<string, PermKey | "materials_any"> = {
  "Master F/G": "fg",
  "Master Material": "materials_any",
  "Master Customer": "customers",
  "Master Sales": "sales",
  "Master Brand": "brands",
  "Master Supplier": "suppliers",
  "Master Formulator": "formulators",
  "Master Formula Code": "formulas",
  "Master Formula (FFS)": "formulas",
  "Formula Product Specification": "formulas",
  "Formula Test Result": "formulas",
  "Formula Machine Setup": "formulas",
  "Master Packaging Code": "packagings",
  "Master Packaging (FPS)": "packagings",
  "Customer PO": "customer-po",
  "Sales Order": "so",
  "Bill of Material": "bom",
  "PPIC Netting": "ppic",
  "Mixer catalogue": "ppic",
  "Order Simulation": "sim",
  "Material Request": "requests",
  "Purchase Request": "requests",
  "Purchase Order": "purchasing",
  "Inventory Lot": "warehouse",
  "Staging": "warehouse",
  "FG Receipt": "logistics",
  "Delivery Order": "logistics",
  "BMR Phase": "production",
  "Bulk WO": "production",
  "BTIP Transfer": "production",
  "Pack WO": "production",
  "Line Clearance": "qa",
  "IPC Record": "qa",
  "Release": "qa",
  "Audit Log": "audit",
};

export function entityPermKey(entity: string): PermKey | "materials_any" | null {
  return ENTITY_TO_PERM[entity] ?? null;
}

interface SbResult<T> {
  data: T | null;
  error: { message: string; code?: string } | null;
}

export interface PermissionsClient {
  from(table: "role_permissions" | "user_permissions"): {
    select(cols: string): PromiseLike<SbResult<Record<string, unknown>[]>> & {
      eq(col: string, val: string): PromiseLike<SbResult<Record<string, unknown>[]>>;
    };
    upsert(rows: Record<string, unknown>[]): PromiseLike<SbResult<unknown>>;
    delete(): {
      eq(col: string, val: string): {
        in(col: string, vals: string[]): PromiseLike<SbResult<unknown>>;
      };
    };
  };
}

function permClient(client?: PermissionsClient): PermissionsClient {
  return client ?? (getSupabase() as unknown as PermissionsClient);
}

function isMissingTableError(err: { message: string; code?: string } | null): boolean {
  if (!err) return false;
  return err.code === "42P01"
    || err.code === "PGRST205"
    || /does not exist|Could not find the table/i.test(err.message);
}

export async function loadMyPermissions(
  userId: string,
  role: string,
  client?: PermissionsClient,
): Promise<PermMap> {
  if (role === "Admin") return fullAdminPerms();
  const sb = permClient(client);
  const [roleRes, userRes] = await Promise.all([
    sb.from("role_permissions").select("role, perm_key, level").eq("role", role),
    sb.from("user_permissions").select("user_id, perm_key, level").eq("user_id", userId),
  ]);
  if (isMissingTableError(roleRes.error) || isMissingTableError(userRes.error)) {
    return defaultPermsForRole(role);
  }
  if (roleRes.error) throw new Error(roleRes.error.message);
  if (userRes.error) throw new Error(userRes.error.message);
  const roleRows = (roleRes.data ?? []) as unknown as RolePermRow[];
  const userRows = (userRes.data ?? []) as unknown as UserPermRow[];
  if (!roleRows.length && !userRows.length) return defaultPermsForRole(role);
  return resolvePermissions(role, roleRows, userRows);
}

export async function loadAllPermissions(client?: PermissionsClient): Promise<{
  roleRows: RolePermRow[];
  userRows: UserPermRow[];
  migrated: boolean;
}> {
  const sb = permClient(client);
  const [roleRes, userRes] = await Promise.all([
    sb.from("role_permissions").select("role, perm_key, level"),
    sb.from("user_permissions").select("user_id, perm_key, level"),
  ]);
  if (isMissingTableError(roleRes.error) || isMissingTableError(userRes.error)) {
    const fallback: RolePermRow[] = [];
    for (const r of NON_ADMIN_ROLES) {
      for (const k of PERM_KEYS) fallback.push({ role: r, perm_key: k, level: DEFAULT_ROLE_PERMS[r][k] });
    }
    return { roleRows: fallback, userRows: [], migrated: false };
  }
  if (roleRes.error) throw new Error(roleRes.error.message);
  if (userRes.error) throw new Error(userRes.error.message);
  return {
    roleRows: (roleRes.data ?? []) as unknown as RolePermRow[],
    userRows: (userRes.data ?? []) as unknown as UserPermRow[],
    migrated: true,
  };
}

export async function saveRolePermissions(
  rows: { role: NonAdminRole; perm_key: PermKey; level: PermLevel }[],
  client?: PermissionsClient,
): Promise<void> {
  if (!rows.length) return;
  const now = new Date().toISOString();
  const payload = rows.map((r) => ({ ...r, updated_at: now }));
  const { error } = await permClient(client).from("role_permissions").upsert(payload);
  if (error) throw new Error(error.message);
}

export async function saveUserOverrides(
  userId: string,
  upserts: { perm_key: PermKey; level: PermLevel }[],
  deleteKeys: PermKey[],
  client?: PermissionsClient,
): Promise<void> {
  const sb = permClient(client);
  if (deleteKeys.length) {
    const { error } = await sb.from("user_permissions").delete().eq("user_id", userId).in("perm_key", deleteKeys);
    if (error) throw new Error(error.message);
  }
  if (upserts.length) {
    const now = new Date().toISOString();
    const payload = upserts.map((u) => ({ user_id: userId, perm_key: u.perm_key, level: u.level, updated_at: now }));
    const { error } = await sb.from("user_permissions").upsert(payload);
    if (error) throw new Error(error.message);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run tests/unit/permissions.test.ts`
Expected: PASS (all 7 tests green).

- [ ] **Step 5: Commit**

```bash
git add web/src/lib/permissions.ts web/tests/unit/permissions.test.ts
git commit -m "feat(permissions): add 2-tier permission definitions, resolver, and Supabase API"
```

---

### Task 2: Update Roles (`RND Packaging`, `QC`), Dynamic `createRbac(role, perms)`, & Legacy Parity

**Files:**
- Modify: `web/src/lib/rbac.ts:1-199`
- Modify: `assets/js/rbac.js:10-238`
- Modify: `assets/js/views-master.js:377,1450,1503`
- Modify: `web/tests/unit/rbac.test.ts`
- Modify: `web/tests/unit/formulator.test.ts:64-76`

**Interfaces:**
- Consumes: `PermKey`, `PermMap`, `canViewPerm`, `canWriteMaterialTab`, `canWritePerm`, `defaultPermsForRole`, `entityPermKey`, `visibleMaterialTabs` from `web/src/lib/permissions.ts`.
- Produces: Updated `ROLES` (12 items), `createRbac(role, perms?: PermMap)` exposing `canView(key)`, `canWrite(key)`, `canViewMaterialTab(tab)`, `canWriteMaterialTab(tab)`, `visibleMaterialTabs()`, `canEditCustomerPo()`, plus all existing methods wired dynamically to `perms`.

- [ ] **Step 1: Update `web/tests/unit/rbac.test.ts` and `web/tests/unit/formulator.test.ts` first (failing tests)**

Replace `web/tests/unit/rbac.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createRbac, FG_FIELD_RIGHTS, ROLES } from "../../src/lib/rbac";
import { defaultPermsForRole } from "../../src/lib/permissions";

describe("rbac", () => {
  it("lists the twelve departmental roles including RND Packaging and QC", () => {
    expect(ROLES).toContain("RND Formula");
    expect(ROLES).toContain("RND Packaging");
    expect(ROLES).toContain("QC");
    expect(ROLES).not.toContain("RND Kemas");
    expect(ROLES).toHaveLength(12);
  });

  it("gives Admin every right even if a restricted PermMap is passed", () => {
    const empty = { ...defaultPermsForRole("Finance"), fg: "none" as const };
    const r = createRbac("Admin", empty);
    expect(r.isAdmin()).toBe(true);
    expect(r.canEditFG()).toBe(true);
    expect(r.canWrite("formulas")).toBe(true);
    expect(r.canEditMaster("suppliers")).toBe(true);
    expect(r.canTransition("salesOrder", "Draft", "Confirmed")).toBe(true);
  });

  it("preserves FG specialist field rights and allows full FG fields when granted via override to non-specialist", () => {
    expect(FG_FIELD_RIGHTS["Marketing"].brand).toBe(true);
    expect(FG_FIELD_RIGHTS["Marketing"].ffs).toBe(false);
    expect(FG_FIELD_RIGHTS["RND Packaging"].fps).toBe(true);
    expect(createRbac("PPIC").fgRights()).toBeNull();

    const ppicWithFgOverride = { ...defaultPermsForRole("PPIC"), fg: "write" as const };
    expect(createRbac("PPIC", ppicWithFgOverride).canEditFG()).toBe(true);
    expect(createRbac("PPIC", ppicWithFgOverride).fgRights()?.desc).toBe(true);
  });

  it("honors dynamic PermMap overrides for master pages, BOM, Customer PO, and material sub-tabs", () => {
    const rndWithPkg = { ...defaultPermsForRole("RND Formula"), packagings: "write" as const, "materials.pkg": "view" as const };
    const r = createRbac("RND Formula", rndWithPkg);
    expect(r.canEditMaster("packagings")).toBe(true);
    expect(r.canViewMaterialTab("pkg")).toBe(true);
    expect(r.canWriteMaterialTab("pkg")).toBe(false);
    expect(r.canWriteMaterialTab("rm")).toBe(true);
    expect(r.canWrite("bom")).toBe(true);
    expect(r.canEditCustomerPo()).toBe(false);
  });

  it("enforces the state machine per dynamic permissions", () => {
    const marketing = createRbac("Marketing");
    expect(marketing.canTransition("salesOrder", "Draft", "Confirmed")).toBe(true);
    expect(marketing.canTransition("salesOrder", "Confirmed", "Closed")).toBe(false);
    expect(createRbac("PPIC").canTransition("salesOrder", "Confirmed", "Closed")).toBe(true);
    expect(createRbac("QC").canTransition("lot", "Quarantine", "Released")).toBe(true);
    expect(marketing.transitionsFrom("salesOrder", "Confirmed")).toHaveLength(0);
    expect(createRbac("Admin").lockedGroups("salesOrder", "Confirmed")).toEqual(["commercial"]);
  });

  it("filters dashboard activity by dynamic visibility", () => {
    expect(createRbac("PPIC").canSeeActivity("Bill of Material")).toBe(true);
    expect(createRbac("RND Formula").canSeeActivity("Master Packaging Code")).toBe(false);
    expect(createRbac("Admin").canSeeActivity("Master Customer")).toBe(true);
  });
});
```

In `web/tests/unit/formulator.test.ts`, change line 69 `"RND Kemas"` -> `"RND Packaging"`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd web && npx vitest run tests/unit/rbac.test.ts tests/unit/rbac.parity.test.ts tests/unit/formulator.test.ts`
Expected: FAIL (`ROLES` has length 11, still has `RND Kemas`, lacks `canWrite`/`canViewMaterialTab`).

- [ ] **Step 3: Update `web/src/lib/rbac.ts`, `assets/js/rbac.js`, and `assets/js/views-master.js`**

Replace `web/src/lib/rbac.ts`:

```ts
import type { MaterialTabId } from "./categories";
import {
  canViewPerm,
  canWriteMaterialTab as canWriteMatTab,
  canWritePerm,
  defaultPermsForRole,
  entityPermKey,
  fullAdminPerms,
  materialTabToPermKey,
  visibleMaterialTabs as visibleMatTabs,
  type PermKey,
  type PermMap,
} from "./permissions";

export const ROLES = [
  "Admin", "RND Formula", "RND Packaging", "Regulatory", "Marketing",
  "PPIC", "Purchasing", "Warehouse", "Production", "QA", "QC", "Finance",
] as const;

export const FG_EDITOR_ROLES = ["Admin", "RND Formula", "RND Packaging", "Regulatory", "Marketing"] as const;

export type FgRights = {
  brand: boolean; ffs: boolean; fps: boolean; desc: boolean;
  na: boolean; exp: boolean; disc: boolean;
};

const FULL_FG_RIGHTS: FgRights = {
  brand: true, ffs: true, fps: true, desc: true, na: true, exp: true, disc: true,
};

export const FG_FIELD_RIGHTS: Record<string, FgRights> = {
  "Admin":         { brand: true, ffs: true, fps: true, desc: true, na: true, exp: true, disc: true },
  "RND Formula":   { brand: false, ffs: true, fps: false, desc: true, na: false, exp: false, disc: true },
  "RND Packaging": { brand: false, ffs: false, fps: true, desc: true, na: false, exp: false, disc: true },
  "Regulatory":    { brand: false, ffs: true, fps: false, desc: true, na: true, exp: true, disc: true },
  "Marketing":     { brand: true, ffs: false, fps: false, desc: true, na: false, exp: false, disc: false },
};

export const MASTER_EDITORS = {
  customers: ["Marketing"],
  sales: ["Marketing"],
  brands: ["Marketing"],
  suppliers: ["Purchasing"],
  formulators: ["RND Formula"],
  formulas: ["RND Formula"],
  packagings: ["RND Packaging"],
  mixers: ["PPIC", "Production"],
} as const;

export const SO_EDITORS = ["Marketing"] as const;
export const PPIC_PLANNERS = ["PPIC"] as const;
export const PURCHASERS = ["Purchasing"] as const;
export const RECEIVERS = ["Warehouse", "Purchasing"] as const;
export const QA_RELEASE = ["QA", "QC"] as const;
export const STAGERS = ["Warehouse", "Production"] as const;
export const QA_INSPECTORS = ["QA", "QC"] as const;
export const PRODUCERS = ["Production"] as const;
export const FG_RECEIVERS = ["Warehouse", "Production"] as const;
export const DELIVERY = ["Warehouse"] as const;

export type Transition = { from: string; to: string; roles: readonly string[] };
export type StateDef = {
  statuses: readonly string[];
  transitions: readonly Transition[];
  lockAfter?: Readonly<Record<string, readonly string[]>>;
};

const STATES_RAW = {
  salesOrder: {
    statuses: ["Draft", "Confirmed", "Closed"],
    transitions: [
      { from: "Draft", to: "Confirmed", roles: ["Marketing"] },
      { from: "Confirmed", to: "Closed", roles: ["PPIC"] },
    ],
    lockAfter: { Confirmed: ["commercial"] },
  },
  purchaseReq: {
    statuses: ["Open", "Ordered", "Cancelled"],
    transitions: [
      { from: "Open", to: "Ordered", roles: ["Purchasing"] },
      { from: "Open", to: "Cancelled", roles: ["PPIC", "Purchasing"] },
    ],
  },
  purchaseOrder: {
    statuses: ["Open", "Partial", "Closed", "Cancelled"],
    transitions: [
      { from: "Open", to: "Partial", roles: ["Purchasing", "Warehouse"] },
      { from: "Open", to: "Closed", roles: ["Purchasing", "Warehouse"] },
      { from: "Partial", to: "Closed", roles: ["Purchasing", "Warehouse"] },
      { from: "Open", to: "Cancelled", roles: ["Purchasing"] },
    ],
  },
  lot: {
    statuses: ["Quarantine", "Released", "Rejected"],
    transitions: [
      { from: "Quarantine", to: "Released", roles: ["QA", "QC"] },
      { from: "Quarantine", to: "Rejected", roles: ["QA", "QC"] },
    ],
  },
  workOrderBulk: {
    statuses: ["Planned", "Released", "InProgress", "Done", "Void"],
    transitions: [
      { from: "Planned", to: "Released", roles: ["PPIC"] },
      { from: "Released", to: "InProgress", roles: ["Production"] },
      { from: "InProgress", to: "Done", roles: ["Production", "QA", "QC"] },
      { from: "Planned", to: "Void", roles: ["PPIC"] },
    ],
  },
  workOrderPack: {
    statuses: ["Planned", "Released", "InProgress", "Done", "Void"],
    transitions: [
      { from: "Planned", to: "Released", roles: ["PPIC"] },
      { from: "Released", to: "InProgress", roles: ["Production"] },
      { from: "InProgress", to: "Done", roles: ["Production", "QA", "QC"] },
      { from: "Planned", to: "Void", roles: ["PPIC"] },
    ],
  },
  lineClearance: {
    statuses: ["Open", "Passed", "Failed"],
    transitions: [
      { from: "Open", to: "Passed", roles: ["QA", "QC"] },
      { from: "Open", to: "Failed", roles: ["QA", "QC"] },
    ],
  },
  release: {
    statuses: ["Pending", "Approved", "Rejected", "Hold"],
    transitions: [
      { from: "Pending", to: "Approved", roles: ["QA", "QC"] },
      { from: "Pending", to: "Rejected", roles: ["QA", "QC"] },
      { from: "Pending", to: "Hold", roles: ["QA", "QC"] },
      { from: "Hold", to: "Approved", roles: ["QA", "QC"] },
      { from: "Hold", to: "Rejected", roles: ["QA", "QC"] },
    ],
  },
  deliveryOrder: {
    statuses: ["Open", "Closed", "Void"],
    transitions: [
      { from: "Open", to: "Closed", roles: ["Warehouse"] },
      { from: "Open", to: "Void", roles: ["Warehouse"] },
    ],
  },
} as const satisfies Record<string, StateDef>;

export type StateKey = keyof typeof STATES_RAW;
export const STATES: Record<StateKey, StateDef> = STATES_RAW;

export const DASH_ENTITIES: Record<string, readonly string[]> = {
  "RND Formula":   ["Master F/G", "Master Formula Code", "Master Formulator", "Bill of Material",
                    "Formula Product Specification", "Formula Test Result", "Formula Machine Setup"],
  "RND Packaging": ["Master F/G", "Master Packaging Code", "Bill of Material"],
  "Regulatory":    ["Master F/G"],
  "Marketing":     ["Master Customer", "Master Sales", "Master Brand", "Sales Order", "Master F/G"],
  "PPIC":          ["Bill of Material", "PPIC Netting", "Sales Order", "Purchase Request",
                    "Material Request", "Order Simulation", "Mixer catalogue"],
  "Purchasing":    ["Master Supplier", "Master Material", "Purchase Order", "Inventory Lot",
                    "Purchase Request"],
  "Warehouse":     ["Inventory Lot", "Staging", "FG Receipt", "Delivery Order",
                    "Purchase Order"],
  "Production":    ["BMR Phase", "Bulk WO", "BTIP Transfer", "Pack WO", "Staging",
                    "Line Clearance", "Mixer catalogue"],
  "QA":            ["Line Clearance", "IPC Record", "Release", "Bulk WO", "Pack WO",
                    "Inventory Lot", "BTIP Transfer"],
  "QC":            ["Line Clearance", "IPC Record", "Release", "Bulk WO", "Pack WO",
                    "Inventory Lot", "BTIP Transfer"],
  "Finance":       ["Purchase Order", "Sales Order", "Delivery Order", "FG Receipt"],
};

const LEGACY_ENTITY_ALIASES: Record<string, string> = {
  "Master Formula (FFS)": "Master Formula Code",
  "Master Packaging (FPS)": "Master Packaging Code",
};

export function canonicalEntity(entity: string): string {
  return LEGACY_ENTITY_ALIASES[entity] ?? entity;
}

const TRANSITION_PERMS: Record<string, readonly PermKey[]> = {
  "salesOrder:Draft->Confirmed": ["so"],
  "salesOrder:Confirmed->Closed": ["ppic", "logistics"],
  "purchaseReq:Open->Ordered": ["purchasing"],
  "purchaseReq:Open->Cancelled": ["ppic", "purchasing"],
  "purchaseOrder:Open->Partial": ["purchasing", "warehouse"],
  "purchaseOrder:Open->Closed": ["purchasing", "warehouse"],
  "purchaseOrder:Partial->Closed": ["purchasing", "warehouse"],
  "purchaseOrder:Open->Cancelled": ["purchasing"],
  "lot:Quarantine->Released": ["qa"],
  "lot:Quarantine->Rejected": ["qa"],
  "workOrderBulk:Planned->Released": ["ppic"],
  "workOrderBulk:Released->InProgress": ["production"],
  "workOrderBulk:InProgress->Done": ["production", "qa"],
  "workOrderBulk:Planned->Void": ["ppic"],
  "workOrderPack:Planned->Released": ["ppic"],
  "workOrderPack:Released->InProgress": ["production"],
  "workOrderPack:InProgress->Done": ["production", "qa"],
  "workOrderPack:Planned->Void": ["ppic"],
  "lineClearance:Open->Passed": ["qa"],
  "lineClearance:Open->Failed": ["qa"],
  "release:Pending->Approved": ["qa"],
  "release:Pending->Rejected": ["qa"],
  "release:Pending->Hold": ["qa"],
  "release:Hold->Approved": ["qa"],
  "release:Hold->Rejected": ["qa"],
  "deliveryOrder:Open->Closed": ["logistics", "warehouse"],
  "deliveryOrder:Open->Void": ["logistics", "warehouse"],
};

export function createRbac(role: string, explicitPerms?: PermMap) {
  const admin = role === "Admin";
  const perms: PermMap = admin ? fullAdminPerms() : (explicitPerms ?? defaultPermsForRole(role));

  const isAdmin = () => admin;
  const canView = (key: PermKey) => admin || canViewPerm(perms, key);
  const canWrite = (key: PermKey) => admin || canWritePerm(perms, key);
  const canViewMaterialTab = (tab: MaterialTabId) => {
    if (admin) return true;
    if (tab === "other") return visibleMatTabs(perms).length > 0;
    return canViewPerm(perms, materialTabToPermKey(tab));
  };
  const canWriteMaterialTab = (tab: MaterialTabId) => canWriteMatTab(perms, tab, admin);
  const visibleMaterialTabs = () => visibleMatTabs(perms);

  const canEditMaster = (which: keyof typeof MASTER_EDITORS) => {
    if (admin) return true;
    if (which === "mixers") return canWrite("ppic") || canWrite("production");
    return canWrite(which);
  };

  const transitionAllowed = (entity: StateKey, from: string, to: string) => {
    if (admin) return true;
    const keys = TRANSITION_PERMS[`${entity}:${from}->${to}`];
    if (!keys) return false;
    return keys.some((k) => canWrite(k));
  };

  const canTransition = (entity: StateKey, from: string, to: string) => {
    const transition = (STATES[entity]?.transitions ?? []).find(
      (t) => t.from === from && t.to === to,
    );
    return !!transition && transitionAllowed(entity, from, to);
  };

  const transitionsFrom = (entity: StateKey, from: string) =>
    (STATES[entity]?.transitions ?? []).filter(
      (t) => t.from === from && transitionAllowed(entity, from, t.to),
    );

  const lockedGroups = (entity: StateKey, status: string): readonly string[] =>
    STATES[entity]?.lockAfter?.[status as never] ?? [];

  const canSeeActivity = (entity: string) => {
    if (admin || canView("audit")) return true;
    const target = entityPermKey(canonicalEntity(entity));
    if (!target) return false;
    if (target === "materials_any") return visibleMatTabs(perms).length > 0;
    return canView(target);
  };

  return {
    perms,
    isAdmin,
    canView,
    canWrite,
    canViewMaterialTab,
    canWriteMaterialTab,
    visibleMaterialTabs,
    canEditFG: () => canWrite("fg"),
    fgRights: (): FgRights | null => {
      if (!canWrite("fg")) return null;
      return FG_FIELD_RIGHTS[role] ?? FULL_FG_RIGHTS;
    },
    canEditMaster,
    canEditCustomerPo: () => canWrite("customer-po"),
    canEditSO: () => canWrite("so"),
    canPlan: () => canWrite("ppic"),
    canPurchase: () => canWrite("purchasing"),
    canReceive: () => canWrite("warehouse") || canWrite("purchasing"),
    canReleaseLot: () => canWrite("qa"),
    canStage: () => canWrite("warehouse") || canWrite("production"),
    canInspect: () => canWrite("qa"),
    canProduce: () => canWrite("production"),
    canRelease: () => canWrite("qa"),
    canReceiveFg: () => canWrite("logistics") || canWrite("warehouse") || canWrite("production"),
    canDeliver: () => canWrite("logistics") || canWrite("warehouse"),
    canTransition,
    transitionsFrom,
    lockedGroups,
    canSeeActivity,
  };
}
```

Mirror the exact role/table updates in `assets/js/rbac.js`:
- `ROLES`: replace `"RND Kemas"` with `"RND Packaging"` and add `"QC"` after `"QA"`.
- `FG_EDITOR_ROLES`, `FG_FIELD_RIGHTS`, `MASTER_EDITORS.packagings`, `DASH_ENTITIES`: replace `"RND Kemas"` with `"RND Packaging"` and add `"QC"` entry to `DASH_ENTITIES` + `QA_RELEASE`, `QA_INSPECTORS`, and `STATES` (`lot`, `workOrderBulk`, `workOrderPack`, `lineClearance`, `release`) so `rbac.parity.test.ts` matches `web/src/lib/rbac.ts` identically.
- Update the 3 `"RND Kemas"` display strings in `assets/js/views-master.js` lines 377, 1450, 1503 to `"RND Packaging"`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd web && npx vitest run tests/unit/rbac.test.ts tests/unit/rbac.parity.test.ts tests/unit/formulator.test.ts`
Expected: PASS (all parity + unit tests green).

- [ ] **Step 5: Commit**

```bash
git add web/src/lib/rbac.ts assets/js/rbac.js assets/js/views-master.js web/tests/unit/rbac.test.ts web/tests/unit/formulator.test.ts
git commit -m "feat(rbac): add RND Packaging and QC roles with dynamic PermMap enforcement"
```

---

### Task 3: Session Permission Loading, Navigation Filtering, Route Guard & Sync Safety

**Files:**
- Modify: `web/src/features/auth/SessionProvider.tsx:1-111`
- Modify: `web/src/store/StoreProvider.tsx:88-93`
- Modify: `web/src/ui/shell/nav.ts:32-36`
- Modify: `web/src/lib/auth.ts:57-59`
- Modify: `web/src/ui/shell/AppShell.tsx:8-15`
- Modify: `web/src/routes/router.tsx:53-120`
- Modify: `web/src/lib/sync/bootstrap.ts:49-59`
- Test: `web/tests/unit/auth.test.ts`

**Interfaces:**
- Consumes: `loadMyPermissions`, `defaultPermsForRole`, `canOpenNavWithPerms`, `type PermMap` from `web/src/lib/permissions.ts`.
- Produces:
  - `SessionState` signedIn branch includes `perms: PermMap`.
  - `canOpenNav(id, role, perms?)` and `canOpenRoute(id, role, perms?)`.
  - `AppShell` accepts `perms?: PermMap`.
  - `useRbac()` passes `session.perms` to `createRbac(role, perms)`.

- [ ] **Step 1: Add failing route-guard test in `web/tests/unit/auth.test.ts`**

Append to `web/tests/unit/auth.test.ts`:

```ts
import { canOpenRoute } from "../../src/lib/auth";
import { defaultPermsForRole } from "../../src/lib/permissions";

describe("canOpenRoute with dynamic permissions", () => {
  it("hides routes set to none and opens routes set to view or write", () => {
    const rndPerms = defaultPermsForRole("RND Formula");
    expect(canOpenRoute("formulas", "RND Formula", rndPerms)).toBe(true);
    expect(canOpenRoute("packagings", "RND Formula", rndPerms)).toBe(false);
    expect(canOpenRoute("materials", "RND Formula", rndPerms)).toBe(true);
    expect(canOpenRoute("dashboard", "RND Formula", rndPerms)).toBe(true);
    expect(canOpenRoute("users", "RND Formula", rndPerms)).toBe(false);
  });

  it("always allows Admin to open every route", () => {
    const empty = { ...defaultPermsForRole("Finance"), formulas: "none" as const };
    expect(canOpenRoute("formulas", "Admin", empty)).toBe(true);
    expect(canOpenRoute("users", "Admin", empty)).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run tests/unit/auth.test.ts`
Expected: FAIL (`canOpenRoute("packagings", "RND Formula", rndPerms)` currently returns `true`).

- [ ] **Step 3: Wire `SessionProvider`, `StoreProvider`, `nav`, `auth`, `AppShell`, `router`, and `bootstrap`**

1. **`web/src/ui/shell/nav.ts`**:
```ts
import { canOpenNavWithPerms, defaultPermsForRole, type PermMap } from "../../lib/permissions";

export function canOpenNav(id: NavId, role: string, perms?: PermMap): boolean {
  return canOpenNavWithPerms(id, role, perms ?? defaultPermsForRole(role));
}
```
2. **`web/src/lib/auth.ts`**:
```ts
export function canOpenRoute(id: NavId, role: string, perms?: PermMap): boolean {
  return canOpenNav(id, role, perms);
}
```
3. **`web/src/features/auth/SessionProvider.tsx`**:
   - Extend `signedIn` state to `{ state: "signedIn"; user: { id: string; email: string }; role: string; pwTemp: boolean; perms: PermMap }`.
   - Create helper `async function loadUserSession(user: { id: string; email?: string })` that runs `const profile = await loadProfile(user.id); const role = profile?.role ?? "PPIC"; const perms = await loadMyPermissions(user.id, role).catch(() => defaultPermsForRole(role));` and returns the full `signedIn` object. Use it in `applyUser`, initial `getSession()`, and `onAuthStateChange()`.
4. **`web/src/store/StoreProvider.tsx`**:
```ts
export function useRbac(): ReturnType<typeof createRbac> {
  const session = useSession();
  const role = session.state === "signedIn" ? session.role : "PPIC";
  const perms = session.state === "signedIn" ? session.perms : undefined;
  return useMemo(() => createRbac(role, perms), [role, perms]);
}
```
5. **`web/src/ui/shell/AppShell.tsx`**:
   - Add `perms?: PermMap` to props and pass it to `canOpenNav(n.id, props.role, props.perms)`.
6. **`web/src/routes/router.tsx`**:
   - In `ShellRoute()`, pass `perms={session.perms}` to `<AppShell>`.
   - In `Page()`, check `!canOpenRoute(current, session.role, session.perms)`. When blocked, render:
     ```tsx
     <div role="alert" className="card" style={{ maxWidth: 520, margin: "32px auto", padding: 24 }}>
       <h2 style={{ marginTop: 0 }}>Access restricted</h2>
       <p className="muted">
         Your account ({session.role}) does not have permission to view <b>{item?.label ?? current}</b>.
         Ask an Admin to enable it in Master User &amp; Access.
       </p>
       <button type="button" className="btn btn-primary" onClick={() => navigate({ to: "/dashboard" })}>
         Back to Dashboard
       </button>
     </div>
     ```
7. **`web/src/lib/sync/bootstrap.ts`**:
   - Guard initial seed push at line 52:
     `if (empty && user.role === "Admin" && (local.fgs.length || local.materials.length || local.boms.length))`
     so a restricted user whose RLS hides `materials`/`boms` can never trigger `engine.markAll()`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd web && npx vitest run tests/unit/auth.test.ts tests/unit/syncPull.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/features/auth/SessionProvider.tsx web/src/store/StoreProvider.tsx web/src/ui/shell/nav.ts web/src/lib/auth.ts web/src/ui/shell/AppShell.tsx web/src/routes/router.tsx web/src/lib/sync/bootstrap.ts web/tests/unit/auth.test.ts
git commit -m "feat(auth): load dynamic permissions in session and enforce sidebar, route, and sync guards"
```

---

### Task 4: Per-Sub-Tab Master Material Permissions & Operational Page Read-Only Checks

**Files:**
- Modify: `web/src/features/materials/MaterialsPage.tsx:23-185`
- Modify: `web/src/features/bom/BomPage.tsx:33`
- Modify: `web/src/features/so/CustomerPoPage.tsx:27`
- Modify: `web/src/features/sim/SimulationPage.tsx:1-175`
- Modify: `web/src/features/sim/RequestsPage.tsx:1-45`
- Modify: `web/src/features/dashboard/DashboardPage.tsx:156-165`
- Create: `web/tests/unit/materialPermissions.test.ts`

**Interfaces:**
- Consumes: `useRbac()` (`canView`, `canWrite`, `visibleMaterialTabs`, `canWriteMaterialTab`, `canEditCustomerPo`).
- Produces: Pure helper `writableCategoryOptions(perms, isAdmin)` exported from `web/src/features/materials/MaterialsPage.tsx` (or a small `web/src/features/materials/access.ts` helper) so category options in the Material create/edit modal only allow writable sub-tabs.

- [ ] **Step 1: Write failing unit test `web/tests/unit/materialPermissions.test.ts`**

Create `web/tests/unit/materialPermissions.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { defaultPermsForRole } from "../../src/lib/permissions";
import { pickActiveMaterialTab, writableCategoryOptions } from "../../src/features/materials/access";

describe("material sub-tab access helpers", () => {
  it("keeps active tab if visible, otherwise falls back to first visible tab", () => {
    expect(pickActiveMaterialTab("rm", ["pkg", "aux"])).toBe("pkg");
    expect(pickActiveMaterialTab("premix", ["rm", "premix", "sfg"])).toBe("premix");
    expect(pickActiveMaterialTab("rm", [])).toBe("rm");
  });

  it("restricts writable category options to sub-tabs with write permission", () => {
    const rndFormula = defaultPermsForRole("RND Formula");
    const formulaCodes = writableCategoryOptions(rndFormula, false).map(([code]) => code);
    expect(formulaCodes).toEqual(["RM-INT", "RM-EXT", "RM-IMP", "PREMIX", "SFG"]);

    const rndPkg = defaultPermsForRole("RND Packaging");
    const pkgCodes = writableCategoryOptions(rndPkg, false).map(([code]) => code);
    expect(pkgCodes).toEqual(["PKG-INT", "PKG-EXT", "PKG-IMP"]);

    const adminCodes = writableCategoryOptions(defaultPermsForRole("Admin"), true).map(([code]) => code);
    expect(adminCodes).toHaveLength(9);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run tests/unit/materialPermissions.test.ts`
Expected: FAIL (`access.ts` not found).

- [ ] **Step 3: Create `web/src/features/materials/access.ts` and update all 6 feature pages**

1. Create `web/src/features/materials/access.ts`:
```ts
import { CATEGORY_OPTIONS, materialTabFor, type MaterialTabId } from "../../lib/categories";
import { canWriteMaterialTab, type PermMap } from "../../lib/permissions";

export function pickActiveMaterialTab(
  current: MaterialTabId,
  visible: readonly MaterialTabId[],
): MaterialTabId {
  if (!visible.length) return current;
  return visible.includes(current) ? current : visible[0];
}

export function writableCategoryOptions(perms: PermMap, isAdmin: boolean): [string, string][] {
  return CATEGORY_OPTIONS.filter(([code]) => canWriteMaterialTab(perms, materialTabFor(code), isAdmin));
}
```

2. Update `web/src/features/materials/MaterialsPage.tsx`:
   - Compute `const visibleIds = rbac.visibleMaterialTabs();`
   - Filter `MATERIAL_TABS` to only tabs in `visibleIds` (plus `other` if `visibleIds.length > 0` and unknown-category rows exist).
   - Derive `const activeTab = pickActiveMaterialTab(tab, tabs.map((t) => t.id));` and use `activeTab` for filtering, labels, and `+ New Material` default category.
   - Replace `const can = rbac.canEditMaster("suppliers");` with `const can = rbac.canWriteMaterialTab(activeTab);`.
   - In the create/edit modal's Category / Type selector, constrain options via `writableCategoryOptions(rbac.perms, rbac.isAdmin())` (keeping current `draft.category` if editing an existing legacy row).

3. Update `web/src/features/bom/BomPage.tsx:33`:
   - Change `const can = rbac.isAdmin() || rbac.canPlan() || rbac.canEditMaster("formulas");` to `const can = rbac.canWrite("bom");`.

4. Update `web/src/features/so/CustomerPoPage.tsx:27`:
   - Change `const canEdit = rbac.canEditSO();` to `const canEdit = rbac.canEditCustomerPo();`.

5. Update `web/src/features/sim/SimulationPage.tsx`:
   - Call `const rbac = useRbac(); const canWrite = rbac.canWrite("sim");`.
   - Pass `canWrite` to `SimulationResult` (hide `Generate MR & PR` when `!canWrite`) and `SimulationHistory` (hide `Delete` when `!canWrite`).

6. Update `web/src/features/sim/RequestsPage.tsx`:
   - Call `const rbac = useRbac(); const canWrite = rbac.canWrite("requests");`.
   - Render the `Delete` button only when `canWrite` is true.

7. Update `web/src/features/dashboard/DashboardPage.tsx:156-164`:
   - Render the `fg` tile only when `rbac.canView("fg")`, `bom` tile only when `rbac.canView("bom")`, and `sim` tile only when `rbac.canView("sim")`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd web && npx vitest run tests/unit/materialPermissions.test.ts tests/unit/rbac.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/features/materials/access.ts web/src/features/materials/MaterialsPage.tsx web/src/features/bom/BomPage.tsx web/src/features/so/CustomerPoPage.tsx web/src/features/sim/SimulationPage.tsx web/src/features/sim/RequestsPage.tsx web/src/features/dashboard/DashboardPage.tsx web/tests/unit/materialPermissions.test.ts
git commit -m "feat(ui): enforce per-sub-tab material permissions and read-only page guards"
```

---

### Task 5: Admin UI — Master User & Access (Option 2: Matrix Grid + Slide-Over User Override Drawer)

**Files:**
- Modify: `web/src/features/users/rules.ts`
- Create: `web/src/features/users/access.css`
- Create: `web/src/features/users/MatrixTab.tsx`
- Create: `web/src/features/users/OverrideDrawer.tsx`
- Modify: `web/src/features/users/UsersPage.tsx`
- Modify: `web/tests/unit/usersRules.test.ts`

**Interfaces:**
- Consumes: `NON_ADMIN_ROLES`, `PERM_DEFS`, `DEFAULT_ROLE_PERMS`, `cyclePermLevel`, `loadAllPermissions`, `saveRolePermissions`, `saveUserOverrides` from `web/src/lib/permissions.ts`.
- Produces:
  - Pure diff helpers in `web/src/features/users/rules.ts`: `diffMatrix(saved, draft)`, `diffUserOverrides(savedOverrides, draftOverrides)`, `countDeptLevels(map)`.
  - Two-tab **Master User & Access** page (`Department Matrix` + `Staff & Email Overrides`) matching approved Mockup v2.

- [ ] **Step 1: Add failing unit tests for matrix & override diff helpers in `web/tests/unit/usersRules.test.ts`**

Append to `web/tests/unit/usersRules.test.ts`:

```ts
import { DEFAULT_ROLE_PERMS } from "../../src/lib/permissions";
import { countDeptLevels, diffMatrix, diffUserOverrides } from "../../src/features/users/rules";

describe("permission matrix & override diff helpers", () => {
  it("computes only changed (role, perm_key) cells for diffMatrix", () => {
    const saved = { "RND Formula": { ...DEFAULT_ROLE_PERMS["RND Formula"] } };
    const draft = {
      "RND Formula": { ...DEFAULT_ROLE_PERMS["RND Formula"], packagings: "view" as const, formulas: "view" as const },
    };
    const changes = diffMatrix(saved, draft);
    expect(changes).toEqual([
      { role: "RND Formula", perm_key: "formulas", level: "view" },
      { role: "RND Formula", perm_key: "packagings", level: "view" },
    ]);
  });

  it("splits user override saves into upserts and deletes (reset to inherit)", () => {
    const saved = { formulas: "view" as const, packagings: "write" as const };
    const draft = { formulas: "none" as const, audit: "view" as const };
    const res = diffUserOverrides(saved, draft);
    expect(res.upserts).toEqual([
      { perm_key: "formulas", level: "none" },
      { perm_key: "audit", level: "view" },
    ]);
    expect(res.deleteKeys).toEqual(["packagings"]);
  });

  it("counts write and view cells for department column badges", () => {
    const counts = countDeptLevels(DEFAULT_ROLE_PERMS["RND Formula"]);
    expect(counts.write).toBeGreaterThan(0);
    expect(counts.view).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run tests/unit/usersRules.test.ts`
Expected: FAIL (`diffMatrix`, `diffUserOverrides`, `countDeptLevels` not exported).

- [ ] **Step 3: Implement `rules.ts`, `access.css`, `MatrixTab.tsx`, `OverrideDrawer.tsx`, and update `UsersPage.tsx`**

1. Extend `web/src/features/users/rules.ts` with:
```ts
import {
  PERM_KEYS,
  type NonAdminRole,
  type PermKey,
  type PermLevel,
  type PermMap,
} from "../../lib/permissions";

export function diffMatrix(
  saved: Partial<Record<NonAdminRole, PermMap>>,
  draft: Partial<Record<NonAdminRole, PermMap>>,
): { role: NonAdminRole; perm_key: PermKey; level: PermLevel }[] {
  const out: { role: NonAdminRole; perm_key: PermKey; level: PermLevel }[] = [];
  for (const role of Object.keys(draft) as NonAdminRole[]) {
    const dMap = draft[role];
    const sMap = saved[role];
    if (!dMap) continue;
    for (const k of PERM_KEYS) {
      if (!sMap || sMap[k] !== dMap[k]) out.push({ role, perm_key: k, level: dMap[k] });
    }
  }
  return out;
}

export function diffUserOverrides(
  saved: Partial<Record<PermKey, PermLevel>>,
  draft: Partial<Record<PermKey, PermLevel>>,
): { upserts: { perm_key: PermKey; level: PermLevel }[]; deleteKeys: PermKey[] } {
  const upserts: { perm_key: PermKey; level: PermLevel }[] = [];
  const deleteKeys: PermKey[] = [];
  for (const k of PERM_KEYS) {
    const prev = saved[k];
    const next = draft[k];
    if (prev === next) continue;
    if (next === undefined) deleteKeys.push(k);
    else upserts.push({ perm_key: k, level: next });
  }
  return { upserts, deleteKeys };
}

export function countDeptLevels(map: PermMap): { write: number; view: number; none: number } {
  let write = 0;
  let view = 0;
  let none = 0;
  for (const k of PERM_KEYS) {
    if (map[k] === "write") write += 1;
    else if (map[k] === "view") view += 1;
    else none += 1;
  }
  return { write, view, none };
}
```

2. Create `web/src/features/users/access.css` using Astoria design tokens (`--accent`, `--bg`, `--card`, `--line`, `--green`, `--blue`, `--muted`, `--ink`) for:
   - `.access-tabs` top-level tab strip (`Department Matrix`, `Staff & Email Overrides`)
   - `.matrix-toolbar` (search input, group select, legend pills, dirty badge, Discard / Save Matrix buttons)
   - `.matrix-wrap` scrollable table wrapper with sticky `thead th` and sticky first column (`min-width: 230px`)
   - `.matrix-cell-btn` clickable cycle button with `.lvl-none`, `.lvl-view`, `.lvl-write`, and `.is-dirty` ring
   - `.drawer-backdrop` + `.override-drawer` (`width: 520px`, `max-width: 96vw`, fixed right slide-over, sticky header & footer)
   - `.seg-group` 4-way segmented control (`Dept (...) | None | View | Write`) with active visual states

3. Create `web/src/features/users/MatrixTab.tsx`:
   - Props: `{ matrix, savedMatrix, migrated, saving, onCycle, onDiscard, onSave }`.
   - Renders toolbar (search by tab name, group filter select, Admin full-access callout, legend, Discard & Save Matrix buttons with dirty count).
   - Renders the 25-row × 11-department sticky grid grouped by `PERM_DEFS` sections, with `W · V` count under each department header and click-to-cycle buttons (`cyclePermLevel(level, def.maxLevel)`).
   - Shows a subtle banner if `!migrated` reminding Admin to run migration `031_dynamic_permissions.sql` before saving.

4. Create `web/src/features/users/OverrideDrawer.tsx`:
   - Props: `{ user, deptPerms, savedOverrides, onClose, onSave }`.
   - Holds local `draft` state initialized from `savedOverrides`.
   - Supports `Esc` key and backdrop click to close.
   - Header displays user's email, full name, department pill, override count, and **Reset all to dept** button (clears `draft` to `{}`).
   - Body lists all 25 switches grouped by section with a 4-way segmented control (`Dept (<inherited>) | None | View | Write`, omitting `Write` for `audit`).
   - Footer shows pending change count, **Cancel**, and **Save Overrides** button.

5. Update `web/src/features/users/UsersPage.tsx`:
   - Page title: `"Master User & Access"`, sub: `"Manage department default permissions, per-email overrides, and staff account roles. Admin always retains full access."`
   - Top-level 2-tab switch: **Department Matrix** (default) and **Staff & Email Overrides** (shows staff count badge).
   - Loads both `listProfiles()` and `loadAllPermissions()` on mount and reload.
   - `MatrixTab` saves via `saveRolePermissions(changes)`, writes `store.audit("UPDATE", "Access Matrix", ...)`, calls `store.save()`, and reloads permissions.
   - Staff table retains existing columns + adds **Overrides** column (`Full access (locked)` for Admin; `Inherits dept` or `<N> override(s)` + **Configure** button for non-Admin).
   - Clicking **Configure** opens `<OverrideDrawer>` which saves via `saveUserOverrides(user.id, upserts, deleteKeys)`, writes `store.audit("UPDATE", "User Access Override", ...)`, calls `store.save()`, and refreshes the override counts immediately.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd web && npx vitest run tests/unit/usersRules.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/features/users/rules.ts web/src/features/users/access.css web/src/features/users/MatrixTab.tsx web/src/features/users/OverrideDrawer.tsx web/src/features/users/UsersPage.tsx web/tests/unit/usersRules.test.ts
git commit -m "feat(users): build Department Matrix and per-email Override Drawer UI"
```

---

### Task 6: Database Migration (`031_dynamic_permissions.sql`) & Live Supabase Verification

**Files:**
- Create: `supabase/migrations/031_dynamic_permissions.sql`

**Interfaces:**
- Consumes: Existing schema tables (`profiles`, `fg_master`, `materials`, `m_*`, `boms`, `bom_lines`, `t_*`, `sims`, `requests`, `audit_log`, `meta_kv`) and `public.auth_role()`, `public.touch_updated_at()`.
- Produces:
  - Tables: `public.role_permissions`, `public.user_permissions` (with RLS and 275 seeded rows).
  - Functions: `public.effective_perm(text)`, `public.can_view(text)`, `public.can_write(text)`, `public.material_perm_key(text)`, `public.can_view_material(text)`, `public.can_write_material(text)`, `public.audit_entity_perm_key(text)`.
  - Triggers: updated `profiles_role_guard()`, updated `fg_master_column_guard()`, new `materials_stock_only_guard()`.
  - Dynamic RLS policies across all 37+ tables.

- [ ] **Step 1: Write `supabase/migrations/031_dynamic_permissions.sql`**

Create `supabase/migrations/031_dynamic_permissions.sql` implementing the complete Section 4 of the spec:
1. Update `public.profiles_role_guard()` first so `'RND Packaging'` and `'QC'` are valid before updating profile rows.
2. Migrate existing profiles: `update public.profiles set role = 'RND Packaging' where role = 'RND Kemas';`.
3. Create `public.role_permissions` and `public.user_permissions` tables with `touch_updated_at` triggers and Admin-only write RLS policies.
4. Seed all `11 × 25 = 275` default rows into `public.role_permissions` (`on conflict (role, perm_key) do nothing`), matching `DEFAULT_ROLE_PERMS` in `web/src/lib/permissions.ts` 1-to-1.
5. Create `security definer stable` functions:
   - `public.effective_perm(p_key text)`
   - `public.can_view(p_key text)`
   - `public.can_write(p_key text)`
   - `public.material_perm_key(cat text)`
   - `public.can_view_material(cat text)`
   - `public.can_write_material(cat text)`
   - `public.audit_entity_perm_key(entity text)`
6. Update `public.fg_master_column_guard()` (`RND Packaging`, Marketing `deskripsi` fix, non-specialist `can_write('fg')` allowance, Admin bypass).
7. Create `public.materials_stock_only_guard()` `BEFORE UPDATE` trigger on `public.materials` enforcing that callers without `can_write_material(old.category)` and `can_write_material(new.category)` may only modify `stock_qty` and `updated_at`.
8. Replace all `*_read`, `*_insert`, `*_update`, `*_delete` policies across all lookup tables (`fg_master`, `m_customer`, `m_sales`, `m_brand`, `m_supplier`, `m_formulator`, `m_mixer`), `materials`, all departmental tables (`m_formula`, `m_formula_lab`, `m_formula_stab`, `m_formula_machine`, `m_packaging`, `boms`, `bom_lines`, `t_customer_po`, `t_customer_po_line`, `t_sales_order`, `t_purchase_req`, `t_calloff`, `sims`, `requests`, `t_purchase_order`, `t_inventory_lot`, `t_inventory_txn`, `t_staging`, `t_work_order_bulk`, `t_work_order_pack`, `t_wo_bulk_phase`, `t_btip_transfer`, `t_line_clearance`, `t_ipc_record`, `t_release`, `t_fg_receipt`, `t_fg_txn`, `t_delivery_order`, `t_delivery_line`), `audit_log`, and `meta_kv`.
9. End with `notify pgrst, 'reload schema';`.

- [ ] **Step 2: Apply `031_dynamic_permissions.sql` to the live Supabase project and verify idempotency**

Apply the migration SQL against the live Supabase project (using the existing Supabase Management API or session pooler configuration in this workspace — read credentials only from existing local config, never commit secrets). Run it twice to confirm idempotency.

- [ ] **Step 3: Run live SQL verification checks**

Execute verification queries against Supabase:
1. `select count(*) from public.role_permissions;` -> expect `275`.
2. `select role, count(*) from public.role_permissions group by role order by role;` -> expect 11 roles × 25 rows each.
3. Verify `select count(*) from public.profiles where role = 'RND Kemas';` -> expect `0`.
4. Verify in a rolled-back transaction (`begin; ... rollback;`):
   - `effective_perm` / `can_view` / `can_write` under simulated `RND Formula` JWT claim (`request.jwt.claim.sub`): `can_write_material('RM-INT') = true`, `can_view_material('PKG-INT') = false`, `can_view('formulas') = true`, `can_view('packagings') = false`.
   - Under simulated `Admin` JWT claim: all 25 keys return `can_view = true` and writable keys return `can_write = true`.
   - `materials_stock_only_guard()` under simulated `Warehouse` user: updating `stock_qty` succeeds; updating `name` raises an exception.

- [ ] **Step 4: Commit migration file**

```bash
git add supabase/migrations/031_dynamic_permissions.sql
git commit -m "feat(db): add 031 dynamic permissions tables, role migration, and live RLS"
```

---

### Task 7: Full Verification, In-App Browser UI QA & Scratch Cleanup

**Files:**
- Remove temporary scratch files: `_scratch/department-permissions-mockup.html`, `_scratch/department-permissions-mockup-v2.html`, `_scratch/department-permissions-mockup-v3.html`, `_scratch/serve-preview.cjs`

- [ ] **Step 1: Run full Vitest unit suite and production build**

Run:
```bash
cd web && npm test -- --run && npm run build
```
Expected: All unit tests PASS (including `rbac.parity.test.ts`, `permissions.test.ts`, `rbac.test.ts`, `auth.test.ts`, `materialPermissions.test.ts`, `usersRules.test.ts`, `formulator.test.ts`) and TypeScript + Vite production build succeeds cleanly.

- [ ] **Step 2: Start Vite dev server and verify live UI in the in-app browser**

Run dev server (`cd web && npm run dev -- --port 5174`), inspect in the in-app browser:
1. Sign in (or verify authenticated Admin view on **Master User & Access**):
   - Confirm **Department Matrix** renders 25 rows × 11 department columns, search/group filter works, clicking a cell cycles `—` -> `View` -> `Write` -> `—`, dirty counter updates, Save Matrix persists to Supabase and survives page reload.
   - Confirm **Staff & Email Overrides** tab lists staff accounts with 12-role dropdown (`RND Packaging`, `QC` present), clicking **Configure** opens the slide-over drawer, segmented controls work, **Reset all to dept** clears overrides, **Save Overrides** persists and writes an Audit Log entry.
2. Verify **Master Material** sub-tabs render cleanly with zero console errors or React warnings.
3. Stop the dev server cleanly after verification.

- [ ] **Step 3: Clean up temporary `_scratch/` mockup files**

Remove the 4 scratch preview files created during brainstorming so the repository stays clean.

- [ ] **Step 4: Report summary to user**

Report all verified test results, migration verification results, browser QA outcomes, and commits, and ask before pushing to remote (`git push`).
