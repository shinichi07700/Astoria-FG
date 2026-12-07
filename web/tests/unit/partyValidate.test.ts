import { describe, expect, it } from "vitest";
import { partyError } from "../../src/features/parties/validate";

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
