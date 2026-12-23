import { describe, expect, it } from "vitest";
import { canOpenRoute, resolveRole, routerBasepath } from "../../src/lib/auth";
import { defaultPermsForRole } from "../../src/lib/permissions";

describe("resolveRole", () => {
  it("uses the stored profile role", () => {
    expect(resolveRole({ role: "QA" })).toBe("QA");
  });
  it("falls back to PPIC like the legacy app", () => {
    expect(resolveRole(null)).toBe("PPIC");
    expect(resolveRole({})).toBe("PPIC");
  });
});

describe("routerBasepath", () => {
  it("normalizes the vite base", () => {
    expect(routerBasepath("/")).toBe("/");
    expect(routerBasepath("/next/")).toBe("/next");
  });
});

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
