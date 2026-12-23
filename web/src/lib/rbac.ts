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
  "salesOrder:Draft->Confirmed": ["customer-po"],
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
