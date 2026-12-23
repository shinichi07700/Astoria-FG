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
