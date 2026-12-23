import { describe, expect, it } from "vitest";
import { canOpenRoute } from "../../src/lib/auth";
import { defaultPermsForRole } from "../../src/lib/permissions";

describe("route guards", () => {
  it("restricts control pages to Admin", () => {
    expect(canOpenRoute("settings", "Admin")).toBe(true);
    expect(canOpenRoute("users", "Marketing")).toBe(false);
    expect(canOpenRoute("recode", "QA")).toBe(false);
  });
  it("enforces department permission visibility and per-user overrides on operational routes", () => {
    expect(canOpenRoute("dashboard", "Finance")).toBe(true);
    expect(canOpenRoute("so", "Finance")).toBe(true);
    expect(canOpenRoute("qa", "Finance")).toBe(false);
    expect(canOpenRoute("qa", "Finance", { ...defaultPermsForRole("Finance"), qa: "view" })).toBe(true);
  });
});
