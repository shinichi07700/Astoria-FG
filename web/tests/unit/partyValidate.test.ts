import { describe, expect, it } from "vitest";
import { nextSupplierCode, partyError } from "../../src/features/parties/validate";

describe("partyError", () => {
  it("requires a code and a name", () => {
    expect(partyError({ id: "", name: "X" }, [], true)).toBe("Code and name are required");
    expect(partyError({ id: "C1", name: " " }, [], true)).toBe("Code and name are required");
  });
  it("rejects duplicate codes on create only", () => {
    expect(partyError({ id: "C1", name: "X" }, [{ id: "C1" }], true)).toBe("Code already exists");
    expect(partyError({ id: "C1", name: "X" }, [{ id: "C1" }], false)).toBeNull();
  });
  it("accepts a valid new record", () => {
    expect(partyError({ id: "C2", name: "Y" }, [{ id: "C1" }], true)).toBeNull();
  });
});

describe("nextSupplierCode", () => {
  it("continues the SUP-#### sequence after the highest existing code", () => {
    expect(nextSupplierCode(["SUP-0001", "SUP-0326", "SUP-0054"])).toBe("SUP-0327");
  });

  it("starts at SUP-0001 when no numbered codes exist", () => {
    expect(nextSupplierCode([])).toBe("SUP-0001");
    expect(nextSupplierCode(["SUP-DEMO-CHEM"])).toBe("SUP-0001");
  });

  it("never reuses a retired code below the maximum", () => {
    expect(nextSupplierCode(["SUP-0044", "SUP-0054", "SUP-0078", "SUP-0080"])).toBe("SUP-0081");
  });
});
