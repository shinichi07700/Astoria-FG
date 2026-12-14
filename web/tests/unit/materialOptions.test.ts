import { describe, expect, it } from "vitest";
import {
  APPEARANCE_OPTIONS,
  SEDIAAN_OPTIONS,
  joinAppearance,
  parseAppearance,
  sediaanOptionsFor,
  toggleAppearance,
} from "../../src/lib/materialOptions";
import { normalizeDb } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import type { Material } from "../../src/lib/store/types";

describe("sediaan options", () => {
  it("offers the canonical sediaan list in order", () => {
    expect(SEDIAAN_OPTIONS.map(([value]) => value)).toEqual([
      "Liquid", "Powder", "Pigment", "Fragrance", "Flavor", "Wax",
      "Pearlize", "Premix", "Pasta", "Crystal", "Glitter", "Gel", "Beads",
    ]);
  });

  it("keeps a legacy sediaan visible and offers a placeholder when blank", () => {
    expect(sediaanOptionsFor("Gel")).toEqual(SEDIAAN_OPTIONS);
    expect(sediaanOptionsFor("Emulsion")).toEqual([["Emulsion", "Emulsion"], ...SEDIAAN_OPTIONS]);
    expect(sediaanOptionsFor("")).toEqual([["", "— select sediaan —"], ...SEDIAAN_OPTIONS]);
  });
});

describe("appearance options", () => {
  it("lists English colours and named variants", () => {
    expect(APPEARANCE_OPTIONS).toContain("White");
    expect(APPEARANCE_OPTIONS).toContain("Transparent");
    expect(APPEARANCE_OPTIONS).toContain("Milky White");
    expect(APPEARANCE_OPTIONS).not.toContain("Putih");
  });

  it("parses and joins combinations as a canonical comma-separated list", () => {
    expect(parseAppearance(" White , Red ,White ")).toEqual(["White", "Red"]);
    expect(parseAppearance("")).toEqual([]);
    expect(joinAppearance(["Red", "White"])).toBe("White, Red");
    expect(joinAppearance(["Yellow", "White", "Red"])).toBe("White, Yellow, Red");
    expect(joinAppearance(["Red", "Red"])).toBe("Red");
  });

  it("keeps a custom value outside the vocabulary when joining", () => {
    expect(joinAppearance(["White", "Pearl"])).toBe("White, Pearl");
  });

  it("toggles an option on and off", () => {
    expect(toggleAppearance("White", "Red")).toBe("White, Red");
    expect(toggleAppearance("White, Red", "White")).toBe("Red");
    expect(toggleAppearance("", "Transparent")).toBe("Transparent");
  });
});

describe("legacy material state", () => {
  it("fills blank sediaan, appearance and remark when normalizing old rows", () => {
    const raw = seed();
    const [first, ...rest] = raw.materials;
    const { sediaan: _s, appearance: _a, remark: _r, ...bare } = first;
    const db = normalizeDb({ ...raw, materials: [bare as Material, ...rest] });
    expect(db.materials[0]).toMatchObject({ sediaan: "", appearance: "", remark: "" });
  });
});
