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
  PERM_DEFS.filter((d) => !("materialTab" in d)).map((d) => [d.routeId, d.key]),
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
