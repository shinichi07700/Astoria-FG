import { describe, expect, it } from "vitest";
import { deriveBrandCode } from "../../src/lib/brandCode";

describe("deriveBrandCode", () => {
  it("builds readable 3-letter codes from brand names", () => {
    expect(deriveBrandCode("Aybeautyskin")).toBe("AYB");
    expect(deriveBrandCode("BBYU Beloved By You")).toBe("BBY");
    expect(deriveBrandCode("Berl")).toBe("BRL");
    expect(deriveBrandCode("dr. Rifkana Beautycare")).toBe("DRB");
    expect(deriveBrandCode("Lovra")).toBe("LVR");
    expect(deriveBrandCode("Setia Beauty")).toBe("STB");
    expect(deriveBrandCode("True To Skin")).toBe("TTS");
    expect(deriveBrandCode("MAD")).toBe("MAD");
    expect(deriveBrandCode("WSC")).toBe("WSC");
    expect(deriveBrandCode("Café Beauté")).toMatch(/^[A-Z]{3}$/);
  });

  it("skips codes already in use and stays three uppercase letters", () => {
    const first = deriveBrandCode("Glow Lab");
    expect(first).toBe("GLW");
    const next = deriveBrandCode("Glow Lab", ["GLW"]);
    expect(next).not.toBe("GLW");
    expect(next).toMatch(/^[A-Z]{3}$/);
    const third = deriveBrandCode("Glow Lab", ["GLW", next]);
    expect([ "GLW", next ]).not.toContain(third);
    expect(third).toMatch(/^[A-Z]{3}$/);
  });

  it("falls back to an alphabetic suffix when every name candidate is taken", () => {
    expect(deriveBrandCode("Cv X", ["CVX"])).toBe("CVA");
  });

  it("returns an empty code when the name has no letters", () => {
    expect(deriveBrandCode("")).toBe("");
    expect(deriveBrandCode("  123  ")).toBe("");
  });
});
