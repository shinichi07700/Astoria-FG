import { describe, expect, it } from "vitest";
import { emptyFormula } from "../../src/features/formulas/helpers";
import {
  mapToFormulaDraft, matchCustomer, matchFormulator, matchMaterial, norm, num, stab,
} from "../../src/features/formulas/ocrDrafts";
import type { OcrDb } from "../../src/features/formulas/ocrDrafts";
import type { Formula, Material } from "../../src/lib/store/types";

function mat(code: string, name: string, category: string): Material {
  return {
    code, name, category, unit: "gr", stockQty: 0, stocked: true,
    supplier: "", supplierId: "", moq: 0, leadDays: 0, supplierLinks: [],
  };
}

const EXISTING: Formula = { ...emptyFormula(), id: "MR03-BN-01", kategori: "Cream" };

const DB: OcrDb = {
  customers: [
    { id: "C-001", name: "PT ABC Beauty", address: "", pic: "", contact: "", terms: "" },
    { id: "C-002", name: "CV Sinar Jaya", address: "", pic: "", contact: "", terms: "" },
  ],
  materials: [
    mat("RM-1001", "Glycerin USP", "RM-INT"),
    mat("RM-1002", "Xanthan Gum", "RM-EXT"),
    mat("RM-1003", "Zinc Oxide", "RM-IMP"),
    mat("PR-2001", "Premix A", "PREMIX"),
    mat("SFG-4001", "Base Gel", "SFG"),
    mat("PK-3001", "Pump Bottle 100 mL", "KEMAS-INT"),
  ],
  formulas: [EXISTING],
  formulators: [
    { id: "FRM-001", name: "Yuliyanti", active: true },
    { id: "FRM-002", name: "Siti Daryanti", active: true },
    { id: "FRM-003", name: "Restia Putri Ramadhan", active: true },
  ],
};

describe("ocr draft utilities", () => {
  it("normalises punctuation and whitespace", () => {
    expect(norm("PT. ABC  Beauty")).toBe("pt abc beauty");
    expect(norm(null)).toBe("");
  });

  it("parses numbers with dot or comma decimals", () => {
    expect(num("1.02")).toBe(1.02);
    expect(num("62,5")).toBe(62.5);
    expect(num("")).toBeNull();
    expect(num("abc")).toBeNull();
  });

  it("maps stability words to their canonical form", () => {
    expect(stab("pass")).toBe("OK");
    expect(stab("OK")).toBe("OK");
    expect(stab(" Running ")).toBe("Obs");
    expect(stab("Pararel")).toBe("Obs");
    expect(stab("FAIL")).toBe("FAIL");
    expect(stab("-")).toBe("-");
    expect(stab("")).toBe("-");
    expect(stab("n/a")).toBe("-");
  });
});

describe("master matching cascade", () => {
  it("matches customers by id, name and normalised name", () => {
    expect(matchCustomer("C-002", DB).id).toBe("C-002");
    expect(matchCustomer("pt abc beauty", DB).id).toBe("C-001");
    expect(matchCustomer("PT.  ABC Beauty", DB).id).toBe("C-001");
    expect(matchCustomer("Unknown Co", DB)).toEqual({ id: "", how: "none" });
    expect(matchCustomer("", DB).id).toBe("");
  });

  it("matches materials inside the formula pool only", () => {
    expect(matchMaterial("RM-1001", DB).code).toBe("RM-1001");
    expect(matchMaterial("glycerin usp", DB).code).toBe("RM-1001");
    expect(matchMaterial("Xanthan  Gum", DB).code).toBe("RM-1002");
    expect(matchMaterial("Zinc Oxide", DB).code).toBe("RM-1003");
    expect(matchMaterial("Premix A", DB).code).toBe("PR-2001");
    expect(matchMaterial("Base Gel", DB).code).toBe("SFG-4001");
    expect(matchMaterial("PK-3001", DB).code).toBe("");
    expect(matchMaterial("Mystery Powder", DB).code).toBe("");
    expect(matchMaterial("", DB).code).toBe("");
  });

  it("matches formulators by id, name and normalised name, stripping the degree suffix", () => {
    expect(matchFormulator("Yuliyanti, S.Farm", DB).id).toBe("FRM-001");
    expect(matchFormulator("yuliyanti", DB).id).toBe("FRM-001");
    expect(matchFormulator("Siti  Daryanti", DB).id).toBe("FRM-002");
    expect(matchFormulator("FRM-003", DB).id).toBe("FRM-003");
    expect(matchFormulator("Christine Farida, S.Si", DB)).toEqual({ id: "", how: "none" });
    expect(matchFormulator("", DB).id).toBe("");
  });
});

describe("mapToFormulaDraft golden payload", () => {
  const PAYLOAD = {
    ok: true,
    document: { fileName: "MR03-BN-01.pdf", pages: 2, parser: "openai" },
    formula: {
      ffs: " MR03-BN-01 ",
      kategori: "Cream",
      customer: "PT. ABC  Beauty",
      productName: " Foundation Cream ",
      variant: " Natural Beige ",
      note: "mix at 60C",
      density: 0.99,
      lines: [
        { materialName: "Glycerin USP", materialCode: "", pct: 62.5, note: "" },
        { materialName: "Mystery Powder", materialCode: "", pct: 37.5, note: "from supplier X" },
        { materialName: "", materialCode: "", pct: 10, note: "" },
        { materialName: "Xanthan Gum", materialCode: "RM-1002", pct: 5, note: "" },
      ],
    },
    warnings: ["n8n warning about something"],
  };

  it("maps the document onto the Formula record", () => {
    const { draft, warnings, existing } = mapToFormulaDraft(PAYLOAD, DB);
    expect(draft.id).toBe("MR03-BN-01");
    expect(draft.kategori).toBe("Cream");
    expect(draft.customerId).toBe("C-001");
    expect(draft.productName).toBe("Foundation Cream");
    expect(draft.variant).toBe("Natural Beige");
    expect(draft.note).toBe("mix at 60C");
    expect(draft.bj).toBe(1);
    expect(draft.phMin).toBe("");
    expect(draft.viscosity).toBe("");
    expect(draft.stabTk).toBe("-");
    expect(draft.urutan).toBe(0);
    expect(draft.lines).toHaveLength(3);
    expect(draft.lines[0]).toMatchObject({ materialCode: "RM-1001", pct: 62.5 });
    expect(draft.lines[1].materialCode).toBe("");
    expect(draft.lines[1].note).toBe("from supplier X [unmatched: Mystery Powder]");
    expect(draft.lines[2].materialCode).toBe("RM-1002");

    const sigma = warnings.find((w) => w.includes("sum to 105.000%"));
    const materialW = warnings.find((w) => w.includes("Mystery Powder"));
    expect(sigma).toBeDefined();
    expect(materialW).toBeDefined();
    expect(warnings.some((w) => w.includes("Customer"))).toBe(false);
    expect(warnings).toContain("n8n warning about something");
    expect(existing?.id).toBe("MR03-BN-01");
  });

  it("fills safe defaults when fields are missing", () => {
    const { draft, warnings, existing } = mapToFormulaDraft({ ok: true, formula: { kategori: "Lotion" } }, DB);
    expect(draft.id).toBe("");
    expect(draft.productName).toBe("");
    expect(draft.variant).toBe("");
    expect(draft.bj).toBe(1);
    expect(draft.stabTk + draft.stabTkul + draft.stabT50 + draft.stabTm).toBe("----");
    expect(warnings.filter((w) => w.includes("Customer not found in the document")).length).toBe(1);
    expect(existing).toBeNull();
    expect(warnings.filter((w) => w.includes("sum to")).length).toBe(0);
  });

  it("normalises dosage form codes, labels and aliases", () => {
    expect(mapToFormulaDraft({ formula: { dosageForm: "LQ" } }, DB).draft.dosageForm).toBe("LQ");
    expect(mapToFormulaDraft({ formula: { dosageForm: "liquid" } }, DB).draft.dosageForm).toBe("LQ");
    expect(mapToFormulaDraft({ formula: { dosage_form: "Semi Solid" } }, DB).draft.dosageForm).toBe("SS");
    expect(mapToFormulaDraft({ formula: { sediaan: "Compact Powder" } }, DB).draft.dosageForm).toBe("CP");
    const unknown = mapToFormulaDraft({ formula: { dosageForm: "Serum" } }, DB);
    expect(unknown.draft.dosageForm).toBe("");
    expect(unknown.warnings).toContain("Dosage form 'Serum' not recognized - pick it manually");
  });

  it("links the formulator from the issued-by name, warns when unmatched, stays silent when absent", () => {
    const hit = mapToFormulaDraft({ formula: { formulator: "Yuliyanti, S.Farm" } }, DB);
    expect(hit.draft.formulatorId).toBe("FRM-001");
    expect(hit.warnings.some((w) => w.includes("Formulator"))).toBe(false);

    const miss = mapToFormulaDraft({ formula: { formulator: "Christine Farida, S.Si" } }, DB);
    expect(miss.draft.formulatorId).toBe("");
    expect(miss.warnings).toContain("Formulator 'Christine Farida, S.Si' not found in master - pick it manually");

    const absent = mapToFormulaDraft({ formula: {} }, DB);
    expect(absent.draft.formulatorId).toBe("");
    expect(absent.warnings.some((w) => w.includes("Formulator"))).toBe(false);
  });
});
