import { describe, expect, it } from "vitest";
import { deriveBrandCode, reviewBrandCode } from "../../src/lib/brandCode";

describe("deriveBrandCode", () => {
  it("prefers readable, pronounceable codes from the brand name", () => {
    expect(deriveBrandCode("Aybeautyskin")).toBe("AYB");
    expect(deriveBrandCode("BBYU Beloved By You")).toBe("BBE");
    expect(deriveBrandCode("Berl")).toBe("BER");
    expect(deriveBrandCode("dr. Rifkana Beautycare")).toBe("DRI");
    expect(deriveBrandCode("Lovra")).toBe("LOV");
    expect(deriveBrandCode("Setia Beauty")).toBe("SET");
    expect(deriveBrandCode("True To Skin")).toBe("TRU");
    expect(deriveBrandCode("Glow Lab")).toBe("GLO");
    expect(deriveBrandCode("MAD")).toBe("MAD");
    expect(deriveBrandCode("WSC")).toBe("WSC");
    expect(deriveBrandCode("Café Beauté")).toBe("CAF");
  });

  it("skips codes already in use and stays three uppercase letters", () => {
    const first = deriveBrandCode("Glow Lab");
    expect(first).toBe("GLO");
    const next = deriveBrandCode("Glow Lab", [first]);
    expect(next).not.toBe(first);
    expect(next).toMatch(/^[A-Z]{3}$/);
    const third = deriveBrandCode("Glow Lab", [first, next]);
    expect(third).not.toBe(first);
    expect(third).not.toBe(next);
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

describe("reviewBrandCode", () => {
  it("rates vowel codes as sounding good", () => {
    expect(reviewBrandCode("GLO")).toMatchObject({ tone: "good", label: "Sounds good" });
    expect(reviewBrandCode("AYB").tone).toBe("good");
  });

  it("rates Y codes as readable and consonant-only codes as hard to pronounce", () => {
    expect(reviewBrandCode("BBY")).toMatchObject({ tone: "ok", label: "Readable" });
    expect(reviewBrandCode("DRB")).toMatchObject({ tone: "weak", label: "Hard to pronounce" });
  });

  it("flags incomplete codes", () => {
    expect(reviewBrandCode("").label).toBe("Incomplete");
    expect(reviewBrandCode("GL").label).toBe("Incomplete");
  });
});
