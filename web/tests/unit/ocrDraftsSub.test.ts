import { describe, expect, it } from "vitest";
import { emptyFormula, emptyLab, emptyMachine, emptyStab } from "../../src/features/formulas/helpers";
import {
  mapToLabDraft, mapToMachineDraft, mapToStabDraft,
} from "../../src/features/formulas/ocrDrafts";
import type { OcrDb } from "../../src/features/formulas/ocrDrafts";

const DB: OcrDb = {
  formulas: [{ ...emptyFormula(), id: "MR03-BN-01", kategori: "Cream" }],
  mixers: [{ id: "MX-HIMIX1000", name: "Himix 1,000 kg", vessel: "V1", capacityKg: 1000, active: true }],
  formulaLab: [emptyLab("MR03-BN-01")],
  formulaStab: [emptyStab("MR03-BN-01")],
  formulaMachine: [emptyMachine("MR03-BN-01")],
};

describe("mapToLabDraft", () => {
  it("maps specs aliases and shelf-life fields", () => {
    const { draft, warnings, existing } = mapToLabDraft({
      ok: true,
      lab: {
        formulaCode: "MR03-BN-01",
        specs: [
          { parameter: "pH", std: "4.5-5.5", method: "pH meter" },
          { param: "Viscosity", spec: "4000 cps" },
          { parameter: "", std: "", method: "" },
        ],
        shelfLife: "24 months",
        spr: "SPR-1",
        storage: "Cool dry",
      },
      warnings: [],
    }, DB);
    expect(draft.id).toBe("MR03-BN-01");
    expect(draft.specs).toEqual([
      { parameter: "pH", std: "4.5-5.5", method: "pH meter" },
      { parameter: "Viscosity", std: "4000 cps", method: "" },
    ]);
    expect(draft.expiry).toBe("24 months");
    expect(draft.sprRef).toBe("SPR-1");
    expect(draft.storageTemp).toBe("Cool dry");
    expect(draft.status).toBe("Draft");
    expect(warnings).toEqual([]);
    expect(existing?.id).toBe("MR03-BN-01");
  });

  it("warns and keeps the raw code when the formula is unknown", () => {
    const missing = mapToLabDraft({ lab: {} }, DB);
    expect(missing.draft.id).toBe("");
    expect(missing.existing).toBeNull();
    expect(missing.warnings).toContain("Formula Code not found in the document - pick it manually");

    const unknown = mapToLabDraft({ specification: { ffs: "ZZZ-1" } }, DB);
    expect(unknown.draft.id).toBe("ZZZ-1");
    expect(unknown.warnings).toContain("Formula 'ZZZ-1' not found in Master Formula - pick it manually");
  });
});

describe("mapToStabDraft", () => {
  it("keeps known conditions and ignores unknown ones with a warning", () => {
    const { draft, warnings } = mapToStabDraft({
      stability: {
        ffs: "MR03-BN-01",
        startDate: "2026-11-01",
        protocol: "4 weeks",
        weeksTotal: "8",
        weeksObserved: "4",
        panelRef: "P-1",
        obs: [
          { cond: "tk", status: "pass", note: "ok", week: "4" },
          { cond: "XYZ", status: "Pass" },
          { cond: "TM", status: "n/a" },
        ],
      },
    }, DB);
    expect(draft.id).toBe("MR03-BN-01");
    expect(draft.weeksTotal).toBe(8);
    expect(draft.weeksObserved).toBe(4);
    expect(draft.panelRef).toBe("P-1");
    expect(draft.obs).toEqual([
      { cond: "TK", status: "Pass", note: "ok", week: 4 },
      { cond: "TM", status: "-", note: "", week: 0 },
    ]);
    expect(warnings).toContain("Unknown stability condition 'XYZ' - ignored");
    expect(draft.status).toBe("Draft");
  });
});

describe("mapToMachineDraft", () => {
  it("maps phases, equipment and the legacy flat phase", () => {
    const { draft, warnings } = mapToMachineDraft({
      machine: {
        ffs: "MR03-BN-01",
        mixer: "himix 1,000 kg",
        vessel: "V1",
        equipment: ["Homogenizer", { name: "Vacuum pump" }],
        vacuum: "0.8 bar",
        note: "keep 25C",
        phases: [
          {
            name: "Phase 1",
            steps: [{
              materials: ["RM-1001", "RM-1002"],
              instruction: "Heat",
              vessel: "K1",
              ccp: true,
              ccpNote: "80C",
              output: "Oily",
              params: [{
                machine: "MX-HIMIX1000", batchLabel: "B1", suhu: "80",
                homogenizer: "35", timeType: "Mixing", time: "10",
              }],
            }],
          },
          { name: "Legacy", note: "slow add", rpm: "120", temp: "25", minutes: "5", mixer: "himix 1,000 kg" },
        ],
      },
    }, DB);
    expect(draft.id).toBe("MR03-BN-01");
    expect(draft.mixerId).toBe("MX-HIMIX1000");
    expect(draft.mixerName).toBe("Himix 1,000 kg");
    expect(draft.equipment).toEqual(["Homogenizer", "Vacuum pump"]);
    expect(draft.vacuum).toBe("0.8 bar");
    expect(warnings).toEqual([]);

    const step = draft.phases[0].steps[0];
    expect(step).toMatchObject({
      materials: ["RM-1001", "RM-1002"], instruction: "Heat", vessel: "K1",
      ccp: true, ccpNote: "80C", outputLabel: "Oily",
    });
    expect(step.params[0]).toMatchObject({
      mixerId: "MX-HIMIX1000", batchLabel: "B1", suhu: "80",
      homogenizer: "35", time: "10", timeType: "Mixing",
    });

    const legacy = draft.phases[1].steps[0];
    expect(legacy.instruction).toBe("slow add [speed: 120 rpm]");
    expect(legacy.params[0]).toMatchObject({ suhu: "25", time: "5", timeType: "Pengadukan" });
  });

  it("warns when the mixer is not in the catalogue", () => {
    const { draft, warnings } = mapToMachineDraft({ machine: { ffs: "MR03-BN-01", mixer: "Unicorn 9" } }, DB);
    expect(draft.mixerId).toBe("");
    expect(draft.mixerName).toBe("Unicorn 9");
    expect(warnings).toContain("Mixer 'Unicorn 9' not found in catalogue - pick it manually");
  });
});
