import { describe, expect, it } from "vitest";
import { packagingError } from "../../src/features/packagings/validate";

const base = {
  id: "100200100", volumeMl: 100, revisi: 1, fillTolPct: 2,
  fillMinMl: 98, fillMaxMl: 102,
};

describe("packagingError", () => {
  it("accepts a valid record", () => {
    expect(packagingError(base)).toBeNull();
  });
  it("requires a code and positive volume", () => {
    expect(packagingError({ ...base, id: " " })).toBe("Packaging Code is required");
    expect(packagingError({ ...base, volumeMl: 0 })).toBe("Volume must be greater than 0");
  });
  it("accepts revision 0 through 99 and bounds the fill band", () => {
    expect(packagingError({ ...base, revisi: 0 })).toBeNull();
    expect(packagingError({ ...base, revisi: 99 })).toBeNull();
    expect(packagingError({ ...base, revisi: -1 })).toBe("Revision must be between 0 and 99");
    expect(packagingError({ ...base, revisi: 100 })).toBe("Revision must be between 0 and 99");
    expect(packagingError({ ...base, fillMinMl: 110 })).toBe("Fill max must be ≥ fill min");
    expect(packagingError({ ...base, fillTolPct: 101 })).toBe("Tolerance must be between 0 and 100%");
  });
});
