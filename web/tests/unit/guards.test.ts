import { describe, expect, it } from "vitest";
import { canOpenRoute } from "../../src/lib/auth";

describe("route guards", () => {
  it("restricts control pages to Admin", () => {
    expect(canOpenRoute("settings", "Admin")).toBe(true);
    expect(canOpenRoute("users", "Marketing")).toBe(false);
    expect(canOpenRoute("recode", "QA")).toBe(false);
  });
  it("leaves operational pages open to every role", () => {
    expect(canOpenRoute("dashboard", "Finance")).toBe(true);
    expect(canOpenRoute("qa", "Finance")).toBe(true);
  });
});
