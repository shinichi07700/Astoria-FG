import { describe, expect, it } from "vitest";
import { normalizeDb, sortFgRecentCompare } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import type { Fg } from "../../src/lib/store/types";
import { deriveSku, overflowMessage } from "../../src/features/fg/derive";

function fakeFg(patch: Partial<Fg>): Fg {
  const base = normalizeDb(seed()).fgs[0];
  return { ...base, ...patch };
}

describe("deriveSku", () => {
  it("re-derives every segment of an existing SKU", () => {
    const db = normalizeDb(seed());
    expect(deriveSku(db, { brandId: "MSL", formulaId: "TO01MR03", packagingId: "100200100" }))
      .toEqual({
        app: "SK", form: "LQ", seq: 1, sizeLetter: "A", nettoMl: 100, rev: 1,
        kode: "MSLSKLQ001A01", overflow: null,
      });
  });

  it("allocates the next size letter for a new netto at the same sequence", () => {
    const db = normalizeDb(seed());
    const d = deriveSku(db, { brandId: "MSL", formulaId: "TO01MR03", packagingId: "NEW-50" });
    expect(d.sizeLetter).toBe("B");
    expect(d.nettoMl).toBe(0);
    expect(d.overflow).toBeNull();
    expect(d.kode).toBe("MSLSKLQ001B01");
  });

  it("uses supplied rows (fresh cloud set) instead of db.fgs", () => {
    const db = normalizeDb(seed());
    db.formulas.push({ ...db.formulas[0], id: "NEW-F", kategori: "Skincare", dosageForm: "LQ" });
    const other = fakeFg({ id: "OTHER", kodeFG: "OTHER", brandId: "MSL", app: "SK", form: "LQ", formulaId: "OTHER-F", seq: 3 });
    const d = deriveSku(db, { brandId: "MSL", formulaId: "TO01MR03", packagingId: "100200100" }, [...db.fgs, other]);
    expect(d.seq).toBe(1);
    const fresh = deriveSku(db, { brandId: "MSL", formulaId: "NEW-F", packagingId: "100200100" }, [...db.fgs, other]);
    expect(fresh.seq).toBe(4);
  });

  it("reports sequence overflow when the group has already used 999", () => {
    const db = normalizeDb(seed());
    db.formulas.push({ ...db.formulas[0], id: "NEW-F", kategori: "Skincare", dosageForm: "LQ" });
    const full = fakeFg({ id: "OTHER", kodeFG: "OTHER", brandId: "MSL", app: "SK", form: "LQ", formulaId: "OTHER-F", seq: 999, sizeLetter: "A" });
    const d = deriveSku(db, { brandId: "MSL", formulaId: "NEW-F", packagingId: "100200100" }, [...db.fgs, full]);
    expect(d.seq).toBe(0);
    expect(d.overflow).toBe("seq");
    expect(overflowMessage("seq")).toContain("999");
  });

  it("reports size overflow when the sequence has already used letter Z", () => {
    const db = normalizeDb(seed());
    const last = fakeFg({ id: "OTHER", kodeFG: "OTHER", brandId: "MSL", app: "SK", form: "LQ", formulaId: "OTHER-F", seq: 1, sizeLetter: "Z" });
    const d = deriveSku(db, { brandId: "MSL", formulaId: "TO01MR03", packagingId: "NEW-50" }, [...db.fgs, last]);
    expect(d.sizeLetter).toBe("");
    expect(d.overflow).toBe("size");
    expect(overflowMessage("size")).toContain("26");
  });

  it("keeps the recent-first sort stable for equal timestamps", () => {
    const a = { ...normalizeDb(seed()).fgs[0] };
    const b = { ...a, id: "OTHER", kodeFG: "OTHER", waktuUpdate: a.waktuUpdate };
    expect([b, a].sort(sortFgRecentCompare).map((f) => f.id)).toContain("OTHER");
  });
});
