import { describe, expect, it } from "vitest";
import { demoteBlocked } from "../../src/features/users/rules";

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
