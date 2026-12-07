import { describe, expect, it } from "vitest";
import { unitForCategory } from "../../src/features/materials/units";

describe("unitForCategory", () => {
  it("keeps bulk materials in grams", () => {
    expect(unitForCategory("RM-INT")).toBe("gr");
    expect(unitForCategory("RM-EXT")).toBe("gr");
    expect(unitForCategory("PREMIX")).toBe("gr");
  });
  it("counts packaging and auxiliary items in pcs", () => {
    expect(unitForCategory("PKG-INT")).toBe("pcs");
    expect(unitForCategory("PKG-EXT")).toBe("pcs");
    expect(unitForCategory("AUX-QA")).toBe("pcs");
    expect(unitForCategory("PM")).toBe("pcs");
    expect(unitForCategory("AX")).toBe("pcs");
  });
});
