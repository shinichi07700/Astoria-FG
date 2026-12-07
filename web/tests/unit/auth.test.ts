import { describe, expect, it } from "vitest";
import { resolveRole, routerBasepath } from "../../src/lib/auth";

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
