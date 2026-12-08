import { describe, expect, it } from "vitest";
import { expiryWatch, feedEntries, readiness, statusCounts, uniqueCodeCount, zeroStock } from "../../src/features/dashboard/stats";
import type { AuditEntry, Bom, Fg, Material } from "../../src/lib/store/types";

function fg(code: string, status: string, ffs: string, fps: string, exp: string): Fg {
  return {
    id: code, ffs, fps, deskripsi: code, brandId: "B", formulaId: ffs, packagingId: fps,
    app: "SK", form: "LQ", seq: 1, sizeLetter: "A", nettoMl: 100, rev: 1,
    legacyCode: "", kodeNA: "NA1", tglExpire: exp, discontinue: false,
    diubahOleh: "", waktuUpdate: "", kodeFG: code, status,
  };
}
function mat(code: string, stockQty: number, unit = "gr"): Material {
  return { code, name: code, category: "RM-INT", unit, stockQty, stocked: true, supplier: "", supplierId: "", moq: 0, leadDays: 0, supplierLinks: [] };
}
function bom(id: string, fgId: string, items: Bom["items"]): Bom {
  return {
    id, noBom: id, fgId, revision: 0, mulaiBerlaku: "", customer: "", noCustomer: "",
    bulkCode: "", batchSize: "", batchYield: 0, status: "Aktif", formulaId: "", packagingId: "",
    customerId: "", items,
  };
}

const FGS = [
  fg("A", "Aktif", "F1", "P1", "2026-12-20"),
  fg("B", "Aktif", "F1", "P2", ""),
  fg("C", "Pending BPOM", "F2", "P1", "2027-01-10"),
  fg("D", "Non Aktif", "F3", "P2", "2026-12-01"),
];

describe("dashboard stats", () => {
  it("counts each status and unique formula/kemas codes", () => {
    expect(statusCounts(FGS)).toEqual({ Aktif: 2, "Pending BPOM": 1, "Non Aktif": 1 });
    expect(uniqueCodeCount(FGS, "ffs")).toBe(3);
    expect(uniqueCodeCount(FGS, "fps")).toBe(2);
  });

  it("orders expiry watch by urgency and skips empty dates", () => {
    const rows = expiryWatch(FGS, "2026-12-08");
    expect(rows.map((r) => r.fg.kodeFG)).toEqual(["D", "A", "C"]);
    expect(rows[0].days).toBe(-7);
    expect(rows[1].days).toBe(12);
  });

  it("bounds readiness by the binding material and ignores missing ones", () => {
    const mats = { "RM-1": mat("RM-1", 1000), "RM-2": mat("RM-2", 500) };
    const rows = readiness(
      [bom("B1", "A", [
        { section: "FORMULA", materialCode: "RM-1", qtyPerUnit: 2, qtyPerBatch: 0, unit: "gr", supportedBy: "", lossPct: 0, pct: 0, note: "" },
        { section: "FORMULA", materialCode: "RM-2", qtyPerUnit: 3, qtyPerBatch: 0, unit: "gr", supportedBy: "", lossPct: 10, pct: 0, note: "" },
        { section: "KEMAS", materialCode: "MISSING", qtyPerUnit: 1, qtyPerBatch: 0, unit: "pcs", supportedBy: "", lossPct: 0, pct: 0, note: "" },
      ])],
      (id) => FGS.find((f) => f.kodeFG === id) ?? null,
      mats,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].units).toBe(151);
    expect(rows[0].constraint?.code).toBe("RM-2");
  });

  it("lists zero-stock materials and filters the feed by visibility", () => {
    expect(zeroStock([mat("X", 0), mat("Y", 4)]).map((m) => m.code)).toEqual(["X"]);
    const audit: AuditEntry[] = [
      { ts: "2026-12-08 09:00:00", user: "u", role: "Admin", action: "UPDATE", entity: "Sales Order", detail: "SO" },
      { ts: "2026-12-08 08:00:00", user: "u", role: "Admin", action: "CREATE", entity: "Master F/G", detail: "FG" },
    ];
    expect(feedEntries(audit, (e) => e === "Master F/G").map((a) => a.detail)).toEqual(["FG"]);
  });
});
