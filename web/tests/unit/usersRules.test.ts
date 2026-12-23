import { describe, expect, it } from "vitest";
import { DEFAULT_ROLE_PERMS } from "../../src/lib/permissions";
import { countDeptLevels, demoteBlocked, diffMatrix, diffUserOverrides } from "../../src/features/users/rules";

const admin = { id: "u1", role: "Admin" };
const peer = { id: "u2", role: "Admin" };
const ppic = { id: "u3", role: "PPIC" };

describe("last admin guard", () => {
  it("blocks demoting the only Admin", () => {
    expect(demoteBlocked([admin, ppic], "u1", "PPIC")).toBe(true);
  });

  it("allows demotion when another Admin remains", () => {
    expect(demoteBlocked([admin, peer], "u1", "PPIC")).toBe(false);
  });

  it("ignores non-Admins and Admin-to-Admin no-ops", () => {
    expect(demoteBlocked([admin, ppic], "u3", "Marketing")).toBe(false);
    expect(demoteBlocked([admin], "u1", "Admin")).toBe(false);
  });
});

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
