import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";

function mem() {
  const m: Record<string, string> = {};
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } };
}
function storeWithBulkWo() {
  const store = createStore({ storage: mem() });
  store.get().workOrdersBulk.push({
    id: "WO-B1", woNo: "WO/XII/2026/001", campaignNo: "CMP-XII-2026-01", soId: "SO-1",
    fgId: "MSLSKLQ001A01", bulkCode: "TO01MR03TWB", mixerId: "MX-HIMIX1000", batchSeq: 1,
    plannedKg: 90, status: "Planned",
  });
  return store;
}
const as = (store: ReturnType<typeof createStore>, role: string) =>
  store.setUser({ name: `${role} Demo`, email: `${role.toLowerCase()}@astoriaprima.co.id`, role });

describe("bulk work order execution", () => {
  it("gates mixing behind a passed FR-QA-21 and walks the RBAC states", () => {
    const store = storeWithBulkWo();
    expect(store.transitionBulkWo("WO-B1", "Released")).toBe(true);

    as(store, "Production");
    expect(store.transitionBulkWo("WO-B1", "InProgress")).toBe(false);
    expect(store.get().workOrdersBulk[0].status).toBe("Released");

    as(store, "QA");
    const lc = store.createLineClearance({
      clearanceType: "FR-QA-21", woType: "Bulk", woId: "WO-B1",
      woRef: "WO/XII/2026/001", date: "2026-12-07",
    });
    expect(store.setClearanceStatus(lc.id, "Passed")).toBe(true);

    as(store, "Production");
    expect(store.transitionBulkWo("WO-B1", "InProgress")).toBe(true);
    expect(store.transitionBulkWo("WO-B1", "Done")).toBe(true);
    expect(store.get().workOrdersBulk[0].status).toBe("Done");
  });

  it("stores BMR phases sorted by phase number", () => {
    const store = createStore({ storage: mem() });
    const phase = (id: string, phaseNo: number, name: string, actualKg: number) => ({
      id, woId: "WO-B1", phaseNo, phaseName: name, materialCode: "RM-1001", materialName: "Aqua",
      theoreticalKg: 90, actualKg, vessel: "Himix", homogenizerHz: 3000, temperatureC: 75,
      startedAt: "", endedAt: "", operator: "op", note: "",
    });
    store.saveBulkPhase(phase("PH-2", 2, "Main mix", 89), true);
    store.saveBulkPhase(phase("PH-1", 1, "Pre-mix", 44), true);

    expect(store.phasesFor("WO-B1").map((p) => p.phaseNo)).toEqual([1, 2]);
    store.saveBulkPhase(phase("PH-2", 2, "Main mix", 88), false);
    expect(store.phaseById("PH-2")?.actualKg).toBe(88);
    store.deleteBulkPhase("PH-1");
    expect(store.phasesFor("WO-B1")).toHaveLength(1);
  });

  it("numbers BTIP transfers as drafts", () => {
    const store = createStore({ storage: mem() });
    const b = store.createBtipTransfer({
      woId: "WO-B1", campaignNo: "CMP-XII-2026-01", fromVessel: "Himix",
      toHopper: "Hopper A", bulkCode: "TO01MR03TWB", qty: 90, date: "2026-12-07",
    });
    expect(b.transferNo).toBe("BTIP/XII/2026/001");
    expect(b.status).toBe("Draft");
    expect(b.uom).toBe("Kg");
    expect(b.transferredBy).toBe("ppic@astoriaprima.co.id");
    expect(store.btipById(b.id)?.transferNo).toBe("BTIP/XII/2026/001");
  });
});

describe("pack work orders", () => {
  it("computes rendemen and gates packing behind FR-QA-22 and the 95-100% band", () => {
    const store = createStore({ storage: mem() });
    expect(store.rendemenOf(1000, 980)).toBe(98);

    const wo = store.createPackWo({
      campaignNo: "CMP-XII-2026-01", soId: "SO-1", fgId: "MSLSKLQ001A01",
      bulkWoId: "WO-B1", bulkCode: "TO01MR03TWB", theoreticalOutput: 1000, date: "2026-12-07",
    });
    expect(wo.woNo).toBe("WOP/XII/2026/001");
    expect(wo.status).toBe("Planned");
    expect(store.transitionPackWo(wo.id, "Released")).toBe(true);

    as(store, "Production");
    expect(store.transitionPackWo(wo.id, "InProgress")).toBe(false);

    as(store, "QA");
    const lc = store.createLineClearance({
      clearanceType: "FR-QA-22", woType: "Pack", woId: wo.id, date: "2026-12-07",
    });
    expect(store.setClearanceStatus(lc.id, "Passed")).toBe(true);

    as(store, "Production");
    expect(store.transitionPackWo(wo.id, "InProgress")).toBe(true);
    expect(store.packWoById(wo.id)?.startedAt).not.toBe("");

    const rec = store.packWoById(wo.id)!;
    rec.actualYield = 900;
    store.saveWorkOrderPack(rec, false);
    expect(store.packWoById(wo.id)?.rendemenPct).toBe(90);
    expect(store.transitionPackWo(wo.id, "Done")).toBe(false);

    const withRemark = store.packWoById(wo.id)!;
    withRemark.varianceRemark = "Viscosity high - reworked lot";
    store.saveWorkOrderPack(withRemark, false);
    expect(store.transitionPackWo(wo.id, "Done")).toBe(true);
    const done = store.packWoById(wo.id)!;
    expect(done.doneAt).not.toBe("");
    expect(done.rendemenPct).toBe(90);
    expect(done.status).toBe("Done");
  });
});
