import { describe, expect, it } from "vitest";
import {
  CATEGORY_LABEL,
  CATEGORY_OPTIONS,
  FORMULA_CATEGORIES,
  MATERIAL_TABS,
  PACKAGING_CATEGORIES,
  UOM_OPTIONS,
  categoryOptionsFor,
  defaultUnitForCategory,
  materialTabFor,
} from "../../src/lib/categories";

describe("category standard", () => {
  it("offers exactly the nine canonical categories in order", () => {
    expect(CATEGORY_OPTIONS.map(([code]) => code)).toEqual([
      "RM-INT", "RM-EXT", "RM-IMP", "PKG-INT", "PKG-EXT", "PKG-IMP", "PREMIX", "AUX-QA", "SFG",
    ]);
  });

  it("labels every category for display", () => {
    expect(CATEGORY_LABEL["RM-IMP"]).toBe("Raw material — import");
    expect(CATEGORY_LABEL["SFG"]).toBe("SFG");
  });
});

describe("defaultUnitForCategory", () => {
  it("defaults mass categories to kg", () => {
    for (const code of ["RM-INT", "RM-EXT", "RM-IMP", "PREMIX", "SFG"]) {
      expect(defaultUnitForCategory(code)).toBe("kg");
    }
  });

  it("defaults packaging categories to pcs", () => {
    for (const code of ["PKG-INT", "PKG-EXT", "PKG-IMP"]) {
      expect(defaultUnitForCategory(code)).toBe("pcs");
    }
  });

  it("leaves auxiliary QA blank so the user must choose", () => {
    expect(defaultUnitForCategory("AUX-QA")).toBe("");
  });

  it("leaves legacy codes blank because they are not in the standard", () => {
    expect(defaultUnitForCategory("RM")).toBe("");
    expect(defaultUnitForCategory("PM")).toBe("");
  });
});

describe("categoryOptionsFor", () => {
  it("keeps a legacy category visible instead of showing a standard one", () => {
    expect(categoryOptionsFor("JASA")).toEqual([["JASA", "JASA"], ...CATEGORY_OPTIONS]);
  });

  it("uses the standard list for a known category", () => {
    expect(categoryOptionsFor("RM-INT")).toEqual(CATEGORY_OPTIONS);
  });
});

describe("category pools", () => {
  it("feeds every raw material category into formulas", () => {
    for (const code of ["RM-INT", "RM-EXT", "RM-IMP", "PREMIX", "SFG"]) {
      expect(FORMULA_CATEGORIES.has(code)).toBe(true);
    }
    expect(FORMULA_CATEGORIES.has("PKG-INT")).toBe(false);
    expect(FORMULA_CATEGORIES.has("AUX-QA")).toBe(false);
  });

  it("feeds packaging and auxiliary QA into the packaging picker", () => {
    for (const code of ["PKG-INT", "PKG-EXT", "PKG-IMP", "AUX-QA"]) {
      expect(PACKAGING_CATEGORIES.has(code)).toBe(true);
    }
    expect(PACKAGING_CATEGORIES.has("SFG")).toBe(false);
  });
});

it("offers the units used across purchasing, R&D and QA", () => {
  expect(UOM_OPTIONS.map(([code]) => code)).toEqual(["kg", "gr", "pcs", "L", "ml"]);
});

describe("material tabs", () => {
  it("lists the five master material tabs in order", () => {
    expect(MATERIAL_TABS.map((t) => t.label)).toEqual([
      "Raw Material", "Packaging", "Premix", "SFG", "Auxiliary QA/QC",
    ]);
  });

  it("files each canonical category under its tab", () => {
    for (const code of ["RM-INT", "RM-EXT", "RM-IMP"]) expect(materialTabFor(code)).toBe("rm");
    for (const code of ["PKG-INT", "PKG-EXT", "PKG-IMP"]) expect(materialTabFor(code)).toBe("pkg");
    expect(materialTabFor("PREMIX")).toBe("premix");
    expect(materialTabFor("SFG")).toBe("sfg");
    expect(materialTabFor("AUX-QA")).toBe("aux");
  });

  it("collects legacy or unknown codes under other so they stay visible", () => {
    for (const code of ["RM", "PM", "JASA", ""]) expect(materialTabFor(code)).toBe("other");
  });
});
