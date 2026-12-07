import { describe, expect, it } from "vitest";
import { createRbac, FG_FIELD_RIGHTS, ROLES } from "../../src/lib/rbac";

describe("rbac", () => {
  it("lists the eleven departmental roles", () => {
    expect(ROLES).toContain("RND Formula");
    expect(ROLES).toContain("RND Kemas");
    expect(ROLES).toHaveLength(11);
  });

  it("gives Admin every right", () => {
    const r = createRbac("Admin");
    expect(r.isAdmin()).toBe(true);
    expect(r.canEditFG()).toBe(true);
    expect(r.canEditMaster("suppliers")).toBe(true);
    expect(r.canTransition("salesOrder", "Draft", "Confirmed")).toBe(true);
  });

  it("scopes field rights to the owning role", () => {
    expect(FG_FIELD_RIGHTS["Marketing"].brand).toBe(true);
    expect(FG_FIELD_RIGHTS["Marketing"].ffs).toBe(false);
    expect(createRbac("PPIC").fgRights()).toBeNull();
  });

  it("enforces the state machine per role", () => {
    const marketing = createRbac("Marketing");
    expect(marketing.canTransition("salesOrder", "Draft", "Confirmed")).toBe(true);
    expect(marketing.canTransition("salesOrder", "Confirmed", "Closed")).toBe(false);
    expect(createRbac("PPIC").canTransition("salesOrder", "Confirmed", "Closed")).toBe(true);
    expect(marketing.transitionsFrom("salesOrder", "Confirmed")).toHaveLength(0);
    expect(createRbac("Admin").lockedGroups("salesOrder", "Confirmed")).toEqual(["commercial"]);
  });

  it("filters dashboard activity by role", () => {
    expect(createRbac("PPIC").canSeeActivity("Bill of Material")).toBe(true);
    expect(createRbac("PPIC").canSeeActivity("Master Customer")).toBe(false);
    expect(createRbac("Admin").canSeeActivity("Master Customer")).toBe(true);
  });
});
