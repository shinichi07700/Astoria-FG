/* ============================================================
   RBAC - roles, field-level rights and the document state
   machine, expressed as data. The UI enforces this today
   (buttons, locked fields, mandatory sign-offs); the same
   config later generates the server-side RLS policies so the
   client and the database can never drift apart.
   ============================================================ */
window.RBAC = (function () {

  var ROLES = ["Admin", "RND Formula", "RND Packaging", "Regulatory", "Marketing",
    "PPIC", "Purchasing", "Warehouse", "Production", "QA", "QC", "Finance"];

  /* Master F/G write access: Admin plus the master-data owners. Marketing
     issues the brand segment of the 13-char SKU; Finance (copy codes), PPIC
     and QA (BMR / picking) consume the list read-only. */
  var FG_EDITOR_ROLES = ["Admin", "RND Formula", "RND Packaging", "Regulatory", "Marketing"];
  /* Field ownership inside the F/G editor - who may input/edit which column:
     Admin         -> everything
     RND Formula   -> Formula code + Deskripsi + Discontinue
     RND Packaging -> FPS code + Deskripsi + Discontinue
     Regulatory    -> Formula code + Deskripsi + Kode NA + Tgl Expire NA + Discontinue
     Marketing     -> Brand + Deskripsi (owns the brand segment of the SKU code) */
  var FG_FIELD_RIGHTS = {
    "Admin":         { brand: true, ffs: true, fps: true, desc: true, na: true, exp: true, disc: true },
    "RND Formula":   { brand: false, ffs: true, fps: false, desc: true, na: false, exp: false, disc: true },
    "RND Packaging": { brand: false, ffs: false, fps: true, desc: true, na: false, exp: false, disc: true },
    "Regulatory":    { brand: false, ffs: true, fps: false, desc: true, na: true, exp: true, disc: true },
    "Marketing":     { brand: true, ffs: false, fps: false, desc: true, na: false, exp: false, disc: false }
  };
  /* Settings & Data (backups, reset, role management) is Admin-only once a
     cloud session exists; offline there are no accounts at all. */
  var SETTINGS_ADMIN_ONLY_IN_CLOUD = true;

  /* Ownership of the pipeline masters introduced by migration 002 */
  var MASTER_EDITORS = {
    customers: ["Marketing"],
    sales: ["Marketing"],
    brands: ["Marketing"],
    suppliers: ["Purchasing"],
    formulators: ["RND Formula"],
    formulas: ["RND Formula"],
    packagings: ["RND Packaging"],
    mixers: ["PPIC", "Production"]
  };

  /* Sales Orders (FR-MK-03) are created / edited by Marketing; the status
     transitions (Confirm = Marketing, Close = PPIC) live in STATES below.
     The PPIC netting run (writes PR / call-off / campaign WO) is a PPIC
     action. Admin may do both. */
  var SO_EDITORS = ["Marketing"];
  var PPIC_PLANNERS = ["PPIC"];

  /* Phase 3 warehouse / purchasing gates (they mirror the STATES transitions):
     Purchasing raises a PO from a PR, Warehouse/Purchasing receive goods,
     QA/QC dispositions a quarantine lot, Warehouse/Production stage & dispense. */
  var PURCHASERS = ["Purchasing"];
  var RECEIVERS = ["Warehouse", "Purchasing"];
  var QA_RELEASE = ["QA", "QC"];
  var STAGERS = ["Warehouse", "Production"];

  /* Phase 4 QA/QC + production gates: QA/QC signs line clearances (FR-QA-21/
     22/23), IPC (FR-QA-25 / FR-QC-05) and the final release (FR-QC-06);
     Production runs the BMR phases, BTIP transfers and packing. The
     matching STATES transitions below carry the same roles. */
  var QA_INSPECTORS = ["QA", "QC"];
  var PRODUCERS = ["Production"];

  /* Phase 5 FG warehouse / logistics gates: Warehouse & Production receive
     an approved pack WO into finished-goods stock (FR-PR-02); Warehouse
     raises and closes the Surat Jalan outbound against a confirmed SO. */
  var FG_RECEIVERS = ["Warehouse", "Production"];
  var DELIVERY = ["Warehouse"];

  /* ---------- state machine ----------
     statuses      : the only legal values of the document status
     transitions   : allowed hops with the roles that may sign them off
     lockAfter     : field groups frozen once a status is reached       */
  var STATES = {
    salesOrder: {
      statuses: ["Draft", "Confirmed", "Closed"],
      transitions: [
        { from: "Draft", to: "Confirmed", roles: ["Marketing"] },
        { from: "Confirmed", to: "Closed", roles: ["PPIC"] }
      ],
      lockAfter: { Confirmed: ["commercial"] }
    },
    purchaseReq: {
      statuses: ["Open", "Ordered", "Cancelled"],
      transitions: [
        { from: "Open", to: "Ordered", roles: ["Purchasing"] },
        { from: "Open", to: "Cancelled", roles: ["PPIC", "Purchasing"] }
      ]
    },
    purchaseOrder: {
      statuses: ["Open", "Partial", "Closed", "Cancelled"],
      transitions: [
        { from: "Open", to: "Partial", roles: ["Purchasing", "Warehouse"] },
        { from: "Open", to: "Closed", roles: ["Purchasing", "Warehouse"] },
        { from: "Partial", to: "Closed", roles: ["Purchasing", "Warehouse"] },
        { from: "Open", to: "Cancelled", roles: ["Purchasing"] }
      ]
    },
    lot: {
      statuses: ["Quarantine", "Released", "Rejected"],
      transitions: [
        { from: "Quarantine", to: "Released", roles: ["QA", "QC"] },
        { from: "Quarantine", to: "Rejected", roles: ["QA", "QC"] }
      ]
    },
    workOrderBulk: {
      statuses: ["Planned", "Released", "InProgress", "Done", "Void"],
      transitions: [
        { from: "Planned", to: "Released", roles: ["PPIC"] },
        { from: "Released", to: "InProgress", roles: ["Production"] },
        { from: "InProgress", to: "Done", roles: ["Production", "QA", "QC"] },
        { from: "Planned", to: "Void", roles: ["PPIC"] }
      ]
    },
    workOrderPack: {
      statuses: ["Planned", "Released", "InProgress", "Done", "Void"],
      transitions: [
        { from: "Planned", to: "Released", roles: ["PPIC"] },
        { from: "Released", to: "InProgress", roles: ["Production"] },
        { from: "InProgress", to: "Done", roles: ["Production", "QA", "QC"] },
        { from: "Planned", to: "Void", roles: ["PPIC"] }
      ]
    },
    lineClearance: {
      statuses: ["Open", "Passed", "Failed"],
      transitions: [
        { from: "Open", to: "Passed", roles: ["QA", "QC"] },
        { from: "Open", to: "Failed", roles: ["QA", "QC"] }
      ]
    },
    release: {
      statuses: ["Pending", "Approved", "Rejected", "Hold"],
      transitions: [
        { from: "Pending", to: "Approved", roles: ["QA", "QC"] },
        { from: "Pending", to: "Rejected", roles: ["QA", "QC"] },
        { from: "Pending", to: "Hold", roles: ["QA", "QC"] },
        { from: "Hold", to: "Approved", roles: ["QA", "QC"] },
        { from: "Hold", to: "Rejected", roles: ["QA", "QC"] }
      ]
    },
    deliveryOrder: {
      statuses: ["Open", "Closed", "Void"],
      transitions: [
        { from: "Open", to: "Closed", roles: ["Warehouse"] },
        { from: "Open", to: "Void", roles: ["Warehouse"] }
      ]
    }
  };

  /* ---------- helpers ---------- */
  function role() {
    return ((window.Store && Store.get().meta.user) || {}).role || "";
  }
  function isAdmin() { return role() === "Admin"; }
  function canEditFG() { return FG_EDITOR_ROLES.indexOf(role()) >= 0; }
  /* null when the role has no F/G edit rights at all */
  function fgRights() { return FG_FIELD_RIGHTS[role()] || null; }
  function canEditMaster(which) {
    if (isAdmin()) return true;
    var list = MASTER_EDITORS[which] || [];
    return list.indexOf(role()) >= 0;
  }
  function canEditSO() { return isAdmin() || SO_EDITORS.indexOf(role()) >= 0; }
  function canPlan() { return isAdmin() || PPIC_PLANNERS.indexOf(role()) >= 0; }
  function canPurchase() { return isAdmin() || PURCHASERS.indexOf(role()) >= 0; }
  function canReceive() { return isAdmin() || RECEIVERS.indexOf(role()) >= 0; }
  function canReleaseLot() { return isAdmin() || QA_RELEASE.indexOf(role()) >= 0; }
  function canStage() { return isAdmin() || STAGERS.indexOf(role()) >= 0; }
  function canInspect() { return isAdmin() || QA_INSPECTORS.indexOf(role()) >= 0; }
  function canProduce() { return isAdmin() || PRODUCERS.indexOf(role()) >= 0; }
  function canRelease() { return isAdmin() || QA_INSPECTORS.indexOf(role()) >= 0; }
  function canReceiveFg() { return isAdmin() || FG_RECEIVERS.indexOf(role()) >= 0; }
  function canDeliver() { return isAdmin() || DELIVERY.indexOf(role()) >= 0; }
  function canTransition(entity, from, to) {
    var e = STATES[entity];
    if (!e) return false;
    var t = (e.transitions || []).filter(function (x) { return x.from === from && x.to === to; })[0];
    if (!t) return false;
    return isAdmin() || t.roles.indexOf(role()) >= 0;
  }
  function transitionsFrom(entity, from) {
    var e = STATES[entity];
    if (!e) return [];
    return (e.transitions || []).filter(function (x) { return x.from === from; })
      .filter(function (x) { return isAdmin() || x.roles.indexOf(role()) >= 0; });
  }
  function lockedGroups(entity, status) {
    var e = STATES[entity];
    return (e && e.lockAfter && e.lockAfter[status]) || [];
  }

  /* ---------- dashboard activity-feed visibility ----------
     Each role sees only entities relevant to their function.
     Admin sees everything. The keys match the entity strings used in
     Store.audit() calls across the codebase. */
  var DASH_ENTITIES = {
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
    "Finance":       ["Purchase Order", "Sales Order", "Delivery Order", "FG Receipt"]
  };
  function canSeeActivity(entity) {
    if (isAdmin()) return true;
    var list = DASH_ENTITIES[role()] || [];
    return list.indexOf(entity) >= 0;
  }

  return {
    ROLES: ROLES, FG_EDITOR_ROLES: FG_EDITOR_ROLES, FG_FIELD_RIGHTS: FG_FIELD_RIGHTS,
    MASTER_EDITORS: MASTER_EDITORS, SO_EDITORS: SO_EDITORS, PPIC_PLANNERS: PPIC_PLANNERS, STATES: STATES,
    PURCHASERS: PURCHASERS, RECEIVERS: RECEIVERS, QA_RELEASE: QA_RELEASE, STAGERS: STAGERS,
    QA_INSPECTORS: QA_INSPECTORS, PRODUCERS: PRODUCERS,
    FG_RECEIVERS: FG_RECEIVERS, DELIVERY: DELIVERY,
    SETTINGS_ADMIN_ONLY_IN_CLOUD: SETTINGS_ADMIN_ONLY_IN_CLOUD,
    role: role, isAdmin: isAdmin, canEditFG: canEditFG, fgRights: fgRights,
    canEditMaster: canEditMaster, canEditSO: canEditSO, canPlan: canPlan, canTransition: canTransition,
    canPurchase: canPurchase, canReceive: canReceive, canReleaseLot: canReleaseLot, canStage: canStage,
    canInspect: canInspect, canProduce: canProduce, canRelease: canRelease,
    canReceiveFg: canReceiveFg, canDeliver: canDeliver,
    DASH_ENTITIES: DASH_ENTITIES, canSeeActivity: canSeeActivity,
    transitionsFrom: transitionsFrom, lockedGroups: lockedGroups
  };
})();
