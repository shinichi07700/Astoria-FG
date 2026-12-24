import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { crosswalkRows, masterCsvRows } from "../../src/lib/store/csv";
import type { Fg } from "../../src/lib/store/types";

function memoryStorage() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_k: string, next: string) => { value = next; } };
}
function fakeSync() {
  const marks: string[] = [];
  return {
    marks,
    mark: (t: string, k: string, op = "upsert") => { marks.push(`${t}:${k}:${op}`); },
    markAudit: () => { marks.push("audit"); },
    markAll: () => { marks.push("all"); },
    flushSoon: () => {},
  };
}
function freshStore() {
  const s = seed();
  s.fgs = [];
  s.boms = [];
  s.audit = [];
  const store = createStore({ storage: memoryStorage(), seed: () => s });
  const sync = fakeSync();
  store.bindSync(sync);
  return { store, sync };
}
function blankFg(patch: Partial<Fg>): Fg {
  return {
    id: "", ffs: "", fps: "", deskripsi: "", brandId: "", formulaId: "", packagingId: "",
    app: "", form: "", seq: 0, sizeLetter: "", nettoMl: 0, rev: 0, legacyCode: "",
    kodeNA: "", tglExpire: "", discontinue: false, diubahOleh: "", waktuUpdate: "",
    kodeFG: "", status: "", ...patch,
  };
}

describe("F/G mutations", () => {
  it("derives and stores the 13-char code for a new SKU", () => {
    const { store, sync } = freshStore();
    const saved = store.saveFG(blankFg({
      deskripsi: "Test Toner", brandId: "MSL", formulaId: "TO01MR03", packagingId: "100200100",
    }), true);
    expect(saved.id).toBe("MSLSKLQ001A01");
    expect(saved).toMatchObject({ app: "SK", form: "LQ", seq: 1, sizeLetter: "A", nettoMl: 100, rev: 1 });
    expect(saved.status).toBe("Pending BPOM");
    expect(store.get().audit[0].action).toBe("CREATE");
    expect(sync.marks).toContain("fg_master:MSLSKLQ001A01:upsert");
  });

  it("blocks sequence overflow when deriving a new SKU", () => {
    const { store } = freshStore();
    const base = store.get().formulas.find((f) => f.id === "TO01MR03")!;
    store.saveMaster("formula", { ...base, id: "NEW-F" }, true);
    store.get().fgs.push(blankFg({
      id: "MSLSKLQ999A01", kodeFG: "MSLSKLQ999A01", brandId: "MSL", formulaId: "OTHER-F", packagingId: "P",
      app: "SK", form: "LQ", seq: 999, sizeLetter: "A", rev: 1, nettoMl: 100,
    }));
    expect(() => store.saveFG(blankFg({
      deskripsi: "Overflow", brandId: "MSL", formulaId: "NEW-F", packagingId: "100200100",
    }), true)).toThrow(/Sequence overflow/);
  });

  it("falls back to the legacy FFS|FPS id when masters are absent", () => {
    const { store } = freshStore();
    const saved = store.saveFG(blankFg({ ffs: "FFS1", fps: "FPS1", deskripsi: "Legacy" }), true);
    expect(saved.id).toBe("FFS1|FPS1");
    expect(saved.kodeFG).toBe("FFS1-FPS1");
  });

  it("rejects a formula revision with a different category/form", () => {
    const store = createStore({ storage: memoryStorage() });
    const msl = store.get().fgs.find((f) => f.id === "MSLSKLQ001A01")!;
    store.saveMaster("formula", {
      id: "LIP-01", kategori: "Lip Makeup", dosageForm: "LS", customerId: "", urutan: 0, bj: 1,
      phMin: "", phMax: "", viscosity: "", stabTk: "-", stabTkul: "-", stabT50: "-", stabTm: "-",
      productName: "", variant: "", pdrNo: "", specialHandling: [], note: "", lines: [],
    }, true);
    expect(store.reviseFormulaFG(msl.id, "LIP-01")).toEqual({ error: "category" });
  });

  it("keeps the code on a formula revision and clears NA", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("formula", {
      id: "TO01MR03B", kategori: "Skincare", dosageForm: "LQ", customerId: "", urutan: 0, bj: 1,
      phMin: "", phMax: "", viscosity: "", stabTk: "-", stabTkul: "-", stabT50: "-", stabTm: "-",
      productName: "", variant: "", pdrNo: "", specialHandling: [], note: "", lines: [],
    }, true);
    const r = store.reviseFormulaFG("MSLSKLQ001A01", "TO01MR03B");
    expect(r && !("error" in r) && r.kodeFG).toBe("MSLSKLQ001A01");
    expect(store.fgById("MSLSKLQ001A01")).toMatchObject({ formulaId: "TO01MR03B", kodeNA: "", status: "Pending BPOM" });
  });

  it("discontinues the old row and issues the next packaging revision", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("packaging", {
      id: "100200101", customerId: "", urutanVarian: 0, productName: "", volumeMl: 100,
      fillTolPct: 0, revisi: 2, inkjetSyntax: "", note: "", variants: [], container: [],
      machines: [], steps: [], storageTemp: "", mboxQty: 0, fillMinMl: null, fillMaxMl: null, lines: [],
      fpsDocNo: "", docDate: "", bulkStatus: "", sourceDocName: "", printPositions: [],
    }, true);
    const r = store.revisePackagingFG("MSLSKLQ001A01", "100200101");
    expect(r && !("error" in r) && r.kodeFG).toBe("MSLSKLQ001A02");
    expect(store.fgById("MSLSKLQ001A01")).toMatchObject({ discontinue: true, status: "Non Aktif" });
  });

  it("rejects a packaging revision with a different netto", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("packaging", {
      id: "100200102", customerId: "", urutanVarian: 0, productName: "", volumeMl: 50,
      fillTolPct: 0, revisi: 2, inkjetSyntax: "", note: "", variants: [], container: [],
      machines: [], steps: [], storageTemp: "", mboxQty: 0, fillMinMl: null, fillMaxMl: null, lines: [],
      fpsDocNo: "", docDate: "", bulkStatus: "", sourceDocName: "", printPositions: [],
    }, true);
    expect(store.revisePackagingFG("MSLSKLQ001A01", "100200102")).toEqual({ error: "netto" });
  });

  it("recodes a legacy row in place and keeps the alias", () => {
    const { store, sync } = freshStore();
    const legacy = store.saveFG(blankFg({ ffs: "FFS1", fps: "FPS1", deskripsi: "Legacy" }), true);
    const r = store.recodeFG(legacy.id, {
      brand: "LVR", app: "SK", form: "LQ", seq: 3, size: "A", rev: 1,
      formulaId: "F1", packagingId: "P1", netto: 50,
    });
    expect(r).toMatchObject({ id: "FFS1|FPS1", kodeFG: "LVRSKLQ003A01", legacyCode: "FFS1-FPS1" });
    expect(sync.marks).toContain("fg_master:FFS1|FPS1:upsert");
    expect(crosswalkRows(store.get())).toContainEqual(["FFS1-FPS1", "LVRSKLQ003A01", "Legacy"]);
  });
});

describe("material / master / BOM mutations", () => {
  it("blocks deleting a material used by a BOM", () => {
    const store = createStore({ storage: memoryStorage() });
    expect(store.deleteMaterial("RM-1001")).toBe(false);
    store.saveMaterial({
      code: "RM-9999", name: "Spare", category: "RM-INT", unit: "gr", stockQty: 1,
      stocked: true, supplier: "", supplierId: "", moq: 0, leadDays: 0, supplierLinks: [],
    }, true);
    expect(store.deleteMaterial("RM-9999")).toBe(true);
  });

  it("writes and deletes a master row", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("supplier", {
      id: "SUP-1", name: "Vendor", address: "", pic: "", contact: "", terms: "", category: "RM-INT",
    }, true);
    expect(store.supplierById("SUP-1")?.name).toBe("Vendor");
    store.deleteMaster("supplier", "SUP-1");
    expect(store.supplierById("SUP-1")).toBeNull();
  });

  it("saves a BOM revision and audits the line count", () => {
    const store = createStore({ storage: memoryStorage() });
    const bom = { ...store.get().boms[0], revision: 1, status: "Draft" };
    store.saveBOM(bom, false);
    expect(store.get().audit[0]).toMatchObject({ action: "UPDATE", entity: "Bill of Material" });
    expect(store.get().audit[0].detail).toContain("18 lines");
  });

  it("builds the 18-column master CSV", () => {
    const store = createStore({ storage: memoryStorage() });
    const rows = masterCsvRows(store.get());
    expect(rows[0]).toHaveLength(18);
    expect(rows[0][0]).toBe("F/G Product Code");
    expect(rows[1][0]).toBe(store.get().fgs.slice().sort((a, b) => a.kodeFG.localeCompare(b.kodeFG))[0].kodeFG);
  });
});
