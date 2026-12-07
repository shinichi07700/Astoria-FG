import { describe, expect, it, vi } from "vitest";
import { createStore, normalizeDb } from "../../src/lib/store/createStore";
import { Engine } from "../../src/lib/engine";

function memoryStorage(seedValue: string | null = null) {
  let value = seedValue;
  return {
    getItem: () => value,
    setItem: (_k: string, v: string) => { value = v; },
    read: () => value,
  };
}

describe("store lifecycle", () => {
  it("boots from the seed when storage is empty", () => {
    const store = createStore({ storage: memoryStorage() });
    const db = store.get();
    expect(db.fgs.length).toBe(16);
    expect(db.materials.length).toBeGreaterThan(10);
    expect(db.fgs[0].kodeFG).toMatch(/^[A-Z]{3}(EY|FC|LP|SK|CL|SN|BD|HC)(LQ|CR|SS|LP|CP|LS|ST)\d{3}[A-Z]\d{2}$/);
  });

  it("rehydrates a persisted working copy and normalizes arrays", () => {
    const persisted = JSON.stringify({ meta: { user: { name: "A", email: "a@x", role: "PPIC" } }, fgs: [], materials: [] });
    const store = createStore({ storage: memoryStorage(persisted) });
    expect(store.get().customers).toEqual([]);
    expect(store.get().meta.seq.bom).toBe(0);
  });

  it("recomputes status and kodeFG on normalize", () => {
    const db = normalizeDb({
      meta: {} as never, audit: [],
      fgs: [{ id: "A|B", ffs: "A", fps: "B", deskripsi: "x", brandId: "", formulaId: "", packagingId: "", app: "", form: "", seq: 0, sizeLetter: "", nettoMl: 0, rev: 0, legacyCode: "", kodeNA: "", tglExpire: "", discontinue: false, diubahOleh: "", waktuUpdate: "", kodeFG: "", status: "" }],
      materials: [], customers: [], brands: [], suppliers: [], formulas: [],
      formulaLab: [], formulaStab: [], formulaMachine: [], packagings: [], mixers: [], boms: [],
    });
    expect(db.fgs[0].kodeFG).toBe("A-B");
    expect(db.fgs[0].status).toBe("Pending BPOM");
  });

  it("notifies subscribers with a new version", () => {
    const store = createStore({ storage: memoryStorage() });
    const fn = vi.fn();
    store.subscribe(fn);
    const v = store.version();
    store.audit("UPDATE", "Test", "x");
    expect(store.version()).toBe(v + 1);
    expect(fn).toHaveBeenCalled();
  });

  it("runs the daily expiry audit once and writes one EXPIRE row", () => {
    const store = createStore({ storage: memoryStorage() });
    const fg = store.get().fgs[0];
    fg.tglExpire = "2020-01-01";
    fg.kodeNA = "NA1";
    store.get().meta.lastExpiryAudit = "";
    store.get().meta.fgStatus[fg.id] = "Aktif";
    const flips = store.runExpiryAudit();
    expect(flips).toBe(1);
    expect(store.get().audit[0].action).toBe("EXPIRE");
    expect(store.get().meta.lastExpiryAudit).toBe(Engine.todayISO());
    expect(store.runExpiryAudit()).toBe(0);
  });

  it("allocates sequences and ids", () => {
    const store = createStore({ storage: memoryStorage() });
    expect(store.nextSeq("bom")).toBe(2);
    expect(store.uid("BOM")).toMatch(/^BOM-[0-9A-Z]+$/);
  });
});
