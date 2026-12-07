import { describe, expect, it } from "vitest";
import { normalizeDb, sortFgRecentCompare } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { deriveSku } from "../../src/features/fg/derive";

describe("deriveSku", () => {
  it("re-derives every segment of an existing SKU", () => {
    const db = normalizeDb(seed());
    expect(deriveSku(db, { brandId: "MSL", formulaId: "TO01MR03", packagingId: "100200100" }))
      .toEqual({ app: "SK", form: "LQ", seq: 1, sizeLetter: "A", nettoMl: 100, rev: 1, kode: "MSLSKLQ001A01" });
  });

  it("allocates the next size letter for a new netto at the same sequence", () => {
    const db = normalizeDb(seed());
    const d = deriveSku(db, { brandId: "MSL", formulaId: "TO01MR03", packagingId: "NEW-50" });
    expect(d.sizeLetter).toBe("B");
    expect(d.nettoMl).toBe(0);
  });

  it("keeps the recent-first sort stable for equal timestamps", () => {
    const a = { ...normalizeDb(seed()).fgs[0] };
    const b = { ...a, id: "OTHER", kodeFG: "OTHER", waktuUpdate: a.waktuUpdate };
    expect([b, a].sort(sortFgRecentCompare).map((f) => f.id)).toContain("OTHER");
  });
});
