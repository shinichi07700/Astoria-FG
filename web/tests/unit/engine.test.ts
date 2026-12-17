import { describe, expect, it } from "vitest";
import { Engine } from "../../src/lib/engine";
import type { Fg } from "../../src/lib/store/types";

function fgRow(patch: Partial<Fg>): Fg {
  return {
    id: "X", ffs: "", fps: "", deskripsi: "", brandId: "", formulaId: "", packagingId: "",
    app: "", form: "", seq: 0, sizeLetter: "", nettoMl: 0, rev: 0, legacyCode: "",
    kodeNA: "", tglExpire: "", discontinue: false, diubahOleh: "", waktuUpdate: "",
    kodeFG: "", status: "", ...patch,
  };
}

describe("Engine", () => {
  it("builds the 13-char SKU code", () => {
    expect(Engine.skuCode({ brand: "MSL", app: "SK", form: "LQ", seq: 1, size: "A", rev: 1 }))
      .toBe("MSLSKLQ001A01");
    expect(Engine.validSkuCode("MSLSKLQ001A01")).toBe(true);
    expect(Engine.validSkuCode("MSLSKLQ000A01")).toBe(false);
    expect(Engine.validSkuCode("MSLXX")).toBe(false);
  });

  it("evaluates the F/G status ladder", () => {
    expect(Engine.evaluateStatus("", "", "", "", false)).toBe("");
    expect(Engine.evaluateStatus("FFS", "", "", "", false)).toBe("Non Aktif");
    expect(Engine.evaluateStatus("FFS", "FPS", "", "", false)).toBe("Pending BPOM");
    expect(Engine.evaluateStatus("FFS", "FPS", "NA1", "2099-01-01", false)).toBe("Aktif");
    expect(Engine.evaluateStatus("FFS", "FPS", "NA1", "2000-01-01", false)).toBe("Non Aktif");
    expect(Engine.evaluateStatus("FFS", "FPS", "NA1", "2099-01-01", true)).toBe("Non Aktif");
  });

  it("reuses seq per (brand,app,form,formula) and allocates size letters", () => {
    const rows = [
      fgRow({ brandId: "MSL", app: "SK", form: "LQ", formulaId: "F1", seq: 1, sizeLetter: "A", nettoMl: 100 }),
      fgRow({ brandId: "MSL", app: "SK", form: "LQ", formulaId: "F2", seq: 1, sizeLetter: "A", nettoMl: 100 }),
    ];
    expect(Engine.seqFor(rows, "MSL", "SK", "LQ", "F1")).toBe(1);
    expect(Engine.seqFor(rows, "MSL", "SK", "LQ", "F9")).toBe(2);
    expect(Engine.sizeFor(rows, "MSL", "SK", "LQ", 1, 100)).toBe("A");
    expect(Engine.sizeFor(rows, "MSL", "SK", "LQ", 1, 50)).toBe("B");
  });

  it("numbers BOM documents with roman months", () => {
    expect(Engine.noBom(1, "020", "2026-07-15")).toBe("01/020/BoM/VII/2026");
    expect(Engine.fmtNum(0.00005)).toBe("0.0001");
    expect(Engine.pad(3, 3)).toBe("003");
  });

  it("round-trips CSV", () => {
    const rows = [["a", "b,c"], ["1", "\"q\""]];
    expect(Engine.parseCSV(Engine.toCSV(rows))).toEqual(rows);
  });
});
