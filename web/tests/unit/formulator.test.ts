import { describe, expect, it } from "vitest";
import { nextFormulatorCode } from "../../src/features/parties/validate";
import { createStore, normalizeDb } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { TABLES } from "../../src/lib/sync/tables";
import { createRbac, DASH_ENTITIES } from "../../src/lib/rbac";
import type { Formula } from "../../src/lib/store/types";

function memoryStorage() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_k: string, next: string) => { value = next; } };
}

describe("nextFormulatorCode", () => {
  it("continues the FRM-### sequence after the highest existing code", () => {
    expect(nextFormulatorCode(["FRM-001", "FRM-045", "FRM-012"])).toBe("FRM-046");
  });

  it("starts at FRM-001 when no numbered codes exist", () => {
    expect(nextFormulatorCode([])).toBe("FRM-001");
    expect(nextFormulatorCode(["FRM-DEMO"])).toBe("FRM-001");
  });

  it("never reuses a retired code below the maximum", () => {
    expect(nextFormulatorCode(["FRM-003", "FRM-009", "FRM-002"])).toBe("FRM-010");
  });
});

describe("formulator state", () => {
  it("stores and updates a formulator through saveMaster", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("formulator", { id: "FRM-001", name: "Andi", active: true }, true);
    expect(store.formulatorById("FRM-001")).toMatchObject({ name: "Andi", active: true });
    store.saveMaster("formulator", { id: "FRM-001", name: "Andi", active: false }, false, "FRM-001");
    expect(store.formulatorById("FRM-001")?.active).toBe(false);
    expect(store.get().audit[0]).toMatchObject({ entity: "Master Formulator", action: "UPDATE" });
  });

  it("defaults the formulator list and the formula formulatorId when normalizing", () => {
    const raw = seed();
    const legacy = { ...raw.formulas[0] } as Formula;
    delete (legacy as Partial<Formula>).formulatorId;
    const db = normalizeDb({ ...raw, formulators: undefined as never, formulas: [legacy] });
    expect(db.formulators).toEqual([]);
    expect(db.formulas[0].formulatorId).toBe("");
  });
});

describe("formulator sync", () => {
  it("round-trips formulators through snake_case", () => {
    const t = TABLES.find((x) => x.name === "m_formulator")!;
    expect(t.toRow({ id: "FRM-001", name: "Andi", active: true })).toEqual({ id: "FRM-001", name: "Andi", active: true });
    expect(t.fromRow({ id: "FRM-002", name: "Budi", active: false })).toEqual({ id: "FRM-002", name: "Budi", active: false });
  });

  it("round-trips the formula formulator_id link", () => {
    const t = TABLES.find((x) => x.name === "m_formula")!;
    expect(t.toRow({ id: "F1", formulatorId: "FRM-001" })).toMatchObject({ formulator_id: "FRM-001" });
    expect(t.toRow({ id: "F2" })).toMatchObject({ formulator_id: null });
    expect(t.fromRow({ id: "F2" })).toMatchObject({ formulatorId: "" });
  });
});

describe("formulator rbac", () => {
  it("lets RND Formula and Admin edit the formulator master, not other roles", () => {
    expect(createRbac("RND Formula").canEditMaster("formulators")).toBe(true);
    expect(createRbac("Admin").canEditMaster("formulators")).toBe(true);
    expect(createRbac("Marketing").canEditMaster("formulators")).toBe(false);
    expect(createRbac("RND Packaging").canEditMaster("formulators")).toBe(false);
  });

  it("shows Master Formulator activity to RND Formula", () => {
    expect(DASH_ENTITIES["RND Formula"]).toContain("Master Formulator");
    expect(createRbac("RND Formula").canSeeActivity("Master Formulator")).toBe(true);
    expect(createRbac("Marketing").canSeeActivity("Master Formulator")).toBe(false);
  });
});