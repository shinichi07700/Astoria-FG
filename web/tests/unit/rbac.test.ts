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
