export const ROLES = [
  "Admin", "RND Formula", "RND Kemas", "Regulatory", "Marketing",
  "PPIC", "Purchasing", "Warehouse", "Production", "QA", "Finance",
] as const;

export const FG_EDITOR_ROLES = ["Admin", "RND Formula", "RND Kemas", "Regulatory", "Marketing"] as const;

export type FgRights = {
  brand: boolean; ffs: boolean; fps: boolean; desc: boolean;
  na: boolean; exp: boolean; disc: boolean;
};

export const FG_FIELD_RIGHTS: Record<string, FgRights> = {
  "Admin":       { brand: true, ffs: true, fps: true, desc: true, na: true, exp: true, disc: true },
  "RND Formula": { brand: false, ffs: true, fps: false, desc: true, na: false, exp: false, disc: true },
  "RND Kemas":   { brand: false, ffs: false, fps: true, desc: true, na: false, exp: false, disc: true },
  "Regulatory":  { brand: false, ffs: true, fps: false, desc: true, na: true, exp: true, disc: true },
  "Marketing":   { brand: true, ffs: false, fps: false, desc: true, na: false, exp: false, disc: false },
};

export const MASTER_EDITORS = {
  customers: ["Marketing"],
  sales: ["Marketing"],
  brands: ["Marketing"],
  suppliers: ["Purchasing"],
  formulators: ["RND Formula"],
  formulas: ["RND Formula"],
  packagings: ["RND Kemas"],
  mixers: ["PPIC", "Production"],
} as const;

export const SO_EDITORS = ["Marketing"] as const;
export const PPIC_PLANNERS = ["PPIC"] as const;
export const PURCHASERS = ["Purchasing"] as const;
export const RECEIVERS = ["Warehouse", "Purchasing"] as const;
export const QA_RELEASE = ["QA"] as const;
export const STAGERS = ["Warehouse", "Production"] as const;
export const QA_INSPECTORS = ["QA"] as const;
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
      { from: "Quarantine", to: "Released", roles: ["QA"] },
      { from: "Quarantine", to: "Rejected", roles: ["QA"] },
    ],
  },
  workOrderBulk: {
    statuses: ["Planned", "Released", "InProgress", "Done", "Void"],
    transitions: [
      { from: "Planned", to: "Released", roles: ["PPIC"] },
      { from: "Released", to: "InProgress", roles: ["Production"] },
      { from: "InProgress", to: "Done", roles: ["Production", "QA"] },
      { from: "Planned", to: "Void", roles: ["PPIC"] },
    ],
  },
  workOrderPack: {
    statuses: ["Planned", "Released", "InProgress", "Done", "Void"],
    transitions: [
      { from: "Planned", to: "Released", roles: ["PPIC"] },
      { from: "Released", to: "InProgress", roles: ["Production"] },
      { from: "InProgress", to: "Done", roles: ["Production", "QA"] },
      { from: "Planned", to: "Void", roles: ["PPIC"] },
    ],
  },
  lineClearance: {
    statuses: ["Open", "Passed", "Failed"],
    transitions: [
      { from: "Open", to: "Passed", roles: ["QA"] },
      { from: "Open", to: "Failed", roles: ["QA"] },
    ],
  },
  release: {
    statuses: ["Pending", "Approved", "Rejected", "Hold"],
    transitions: [
      { from: "Pending", to: "Approved", roles: ["QA"] },
      { from: "Pending", to: "Rejected", roles: ["QA"] },
      { from: "Pending", to: "Hold", roles: ["QA"] },
      { from: "Hold", to: "Approved", roles: ["QA"] },
      { from: "Hold", to: "Rejected", roles: ["QA"] },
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
  "RND Formula":  ["Master F/G", "Master Formula Code", "Master Formulator", "Bill of Material",
                   "Formula Product Specification", "Formula Test Result", "Formula Machine Setup"],
  "RND Kemas":    ["Master F/G", "Master Packaging Code", "Bill of Material"],
  "Regulatory":   ["Master F/G"],
  "Marketing":    ["Master Customer", "Master Sales", "Master Brand", "Sales Order", "Master F/G"],
  "PPIC":         ["Bill of Material", "PPIC Netting", "Sales Order", "Purchase Request",
                   "Material Request", "Order Simulation", "Mixer catalogue"],
  "Purchasing":   ["Master Supplier", "Master Material", "Purchase Order", "Inventory Lot",
                   "Purchase Request"],
  "Warehouse":    ["Inventory Lot", "Staging", "FG Receipt", "Delivery Order",
                   "Purchase Order"],
  "Production":   ["BMR Phase", "Bulk WO", "BTIP Transfer", "Pack WO", "Staging",
                   "Line Clearance", "Mixer catalogue"],
  "QA":           ["Line Clearance", "IPC Record", "Release", "Bulk WO", "Pack WO",
                   "Inventory Lot", "BTIP Transfer"],
  "Finance":      ["Purchase Order", "Sales Order", "Delivery Order", "FG Receipt"],
};

const LEGACY_ENTITY_ALIASES: Record<string, string> = {
  "Master Formula (FFS)": "Master Formula Code",
  "Master Packaging (FPS)": "Master Packaging Code",
};

export function canonicalEntity(entity: string): string {
  return LEGACY_ENTITY_ALIASES[entity] ?? entity;
}

const everyRole = (list: readonly string[], role: string) => list.includes(role);

export function createRbac(role: string) {
  const isAdmin = () => role === "Admin";
  const canEditMaster = (which: keyof typeof MASTER_EDITORS) =>
    isAdmin() || everyRole(MASTER_EDITORS[which] ?? [], role);
  const canTransition = (entity: StateKey, from: string, to: string) => {
    const transition = (STATES[entity]?.transitions ?? []).find(
      (t) => t.from === from && t.to === to,
    );
    return !!transition && (isAdmin() || transition.roles.includes(role));
  };
  const transitionsFrom = (entity: StateKey, from: string) =>
    (STATES[entity]?.transitions ?? []).filter(
      (t) => t.from === from && (isAdmin() || t.roles.includes(role)),
    );
  const lockedGroups = (entity: StateKey, status: string): readonly string[] =>
    STATES[entity]?.lockAfter?.[status as never] ?? [];
  const canSeeActivity = (entity: string) =>
    isAdmin() || (DASH_ENTITIES[role] ?? []).includes(canonicalEntity(entity));
  return {
    isAdmin,
    canEditFG: () => everyRole(FG_EDITOR_ROLES, role),
    fgRights: () => FG_FIELD_RIGHTS[role] ?? null,
    canEditMaster,
    canEditSO: () => isAdmin() || everyRole(SO_EDITORS, role),
    canPlan: () => isAdmin() || everyRole(PPIC_PLANNERS, role),
    canPurchase: () => isAdmin() || everyRole(PURCHASERS, role),
    canReceive: () => isAdmin() || everyRole(RECEIVERS, role),
    canReleaseLot: () => isAdmin() || everyRole(QA_RELEASE, role),
    canStage: () => isAdmin() || everyRole(STAGERS, role),
    canInspect: () => isAdmin() || everyRole(QA_INSPECTORS, role),
    canProduce: () => isAdmin() || everyRole(PRODUCERS, role),
    canRelease: () => isAdmin() || everyRole(QA_INSPECTORS, role),
    canReceiveFg: () => isAdmin() || everyRole(FG_RECEIVERS, role),
    canDeliver: () => isAdmin() || everyRole(DELIVERY, role),
    canTransition,
    transitionsFrom,
    lockedGroups,
    canSeeActivity,
  };
}
