import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import type { SalesOrder } from "../../src/lib/store/types";

function memory() {
  const map: Record<string, string> = {};
  return { getItem: (k: string) => map[k] ?? null, setItem: (k: string, v: string) => { map[k] = v; } };
}
function order(store: ReturnType<typeof createStore>, patch: Partial<SalesOrder> = {}): SalesOrder {
  const rec: SalesOrder = {
    id: "SO-T1", noSo: "SO/VII/2026/001", customerId: "CUST-MSL", fgId: "MSLSKLQ001A01",
    kodeBarang: "MSLSKLQ001A01", nettoPerUnit: 0, orderQty: 1000, deliveryDate: "2026-10-01",
    status: "Draft", note: "", createdBy: "mkt@astoriaprima.co.id", ...patch,
  };
  store.saveSalesOrder(rec, true, null);
  return rec;
}

describe("demand store", () => {
  it("creates, transitions and deletes a sales order with audit", () => {
    const store = createStore({ storage: memory() });
    store.setUser({ name: "Marketing", email: "mkt@astoriaprima.co.id", role: "Marketing" });
    const rec = order(store);
    expect(store.get().salesOrders).toHaveLength(1);
    expect(store.get().audit[0].entity).toBe("Sales Order");
    expect(store.transitionSO(rec.id, "Confirmed")).toBe(true);
    expect(store.soById(rec.id)!.status).toBe("Confirmed");
    expect(store.transitionSO(rec.id, "Draft")).toBe(false);
    store.deleteSalesOrder(rec.id);
    expect(store.get().salesOrders).toHaveLength(0);
  });

  it("refuses a transition the role may not sign", () => {
    const store = createStore({ storage: memory() });
    store.setUser({ name: "PPIC", email: "ppic@astoriaprima.co.id", role: "PPIC" });
    const rec = order(store);
    expect(store.transitionSO(rec.id, "Confirmed")).toBe(false);
    expect(store.get().audit[0].action).toBe("DENY");
  });

  it("saves a PPIC run and supersedes only open rows for the same SO", () => {
    const store = createStore({ storage: memory() });
    const input = {
      soId: "SO-T1", noSo: "SO/VII/2026/001", fgId: "MSLSKLQ001A01", customerId: "CUST-MSL",
      bulkCode: "TO01MR03TWB", deliveryDate: "2026-10-01", date: "2026-07-15",
      prLines: [{ materialCode: "RM-1003", name: "Niacinamide PC", unit: "gr", net: 30, moq: 25, orderQty: 50, requiredBy: "2026-09-24", supplierId: "SUP-1", supplier: "Vendor" }],
      calloffLines: [{ materialCode: "30200004", name: "Sticker front", unit: "pcs", qty: 1030, requiredBy: "2026-09-21" }],
      batches: [{ mixerId: "MX-HIMIX1000", plannedKg: 103 }],
    };
    const first = store.savePpicRun(input);
    expect(first.reqNo).toBe("PR/VII/2026/001");
    expect(first.callOffNo).toBe("CO/VII/2026/001");
    expect(first.campaignNo).toBe("CAMP/VII/2026/001");
    const second = store.savePpicRun(input);
    expect(second.purged).toBe(3);
    expect(store.get().purchaseReqs).toHaveLength(1);
    expect(store.get().purchaseReqs[0].moq).toBe(25);
    expect(store.get().purchaseReqs[0].supplierId).toBe("SUP-1");
    expect(store.get().calloffs[0].customerId).toBe("CUST-MSL");
    expect(store.get().workOrdersBulk[0].batchSeq).toBe(1);
  });

  it("keeps progressed rows when a plan is re-run", () => {
    const store = createStore({ storage: memory() });
    const input = {
      soId: "SO-T1", noSo: "", fgId: "MSLSKLQ001A01", customerId: "", bulkCode: "", deliveryDate: "2026-10-01",
      date: "2026-07-15", calloffLines: [], batches: [],
      prLines: [{ materialCode: "RM-1001", name: "Aqua", unit: "gr", net: 10, moq: 0, orderQty: 10, requiredBy: "2026-09-24" }],
    };
    store.savePpicRun(input);
    const kept = store.get().purchaseReqs[0];
    kept.status = "Ordered";
    store.savePpicRun({ ...input, prLines: [] });
    expect(store.get().purchaseReqs).toHaveLength(1);
    expect(store.get().purchaseReqs[0].status).toBe("Ordered");
  });

  it("saves simulations and request documents", () => {
    const store = createStore({ storage: memory() });
    store.saveSim({ id: "SIM-1", noSim: "SIM-0001", date: "2026-07-15", fgId: "MSLSKLQ001A01", fgKode: "MSLSKLQ001A01", fgName: "Toner", bomId: "BOM-0001", noBom: "01/020/BoM/VII/2026", orderQty: 1000, lines: [], mrDocNo: "MR/VII/2026/001", prDocNo: "" });
    store.saveRequest({ id: "MR-1", type: "MR", noDoc: "MR/VII/2026/001", date: "2026-07-15", fgId: "MSLSKLQ001A01", fgKode: "MSLSKLQ001A01", fgName: "Toner", noBom: "01/020/BoM/VII/2026", orderQty: 1000, lines: [{ code: "RM-1001", name: "Aqua", unit: "gr", qty: 90, onHand: 850, remark: "Issue from warehouse (Astoria)" }] });
    expect(store.get().sims[0].noSim).toBe("SIM-0001");
    expect(store.get().requests[0].lines).toHaveLength(1);
    expect(store.get().audit[0].entity).toBe("Material Request");
  });

  it("deletes a simulation and a request document with audit and sync marks", () => {
    const store = createStore({ storage: memory() });
    const marks: string[] = [];
    store.bindSync({ mark: (t, k, op = "upsert") => { marks.push(`${t}:${k}:${op}`); }, markAudit: () => {}, markAll: () => {}, flushSoon: () => {} });
    store.saveSim({ id: "SIM-1", noSim: "SIM-0001", date: "2026-07-15", fgId: "MSLSKLQ001A01", fgKode: "MSLSKLQ001A01", fgName: "Toner", bomId: "BOM-0001", noBom: "01/020/BoM/VII/2026", orderQty: 1000, lines: [], mrDocNo: "", prDocNo: "" });
    store.saveRequest({ id: "PR-1", type: "PR", noDoc: "PR/VII/2026/001", date: "2026-07-15", fgId: "MSLSKLQ001A01", fgKode: "MSLSKLQ001A01", fgName: "Toner", noBom: "01/020/BoM/VII/2026", orderQty: 1000, lines: [] });

    store.deleteSim("SIM-1");
    expect(store.get().sims).toHaveLength(0);
    expect(store.get().audit[0]).toMatchObject({ action: "DELETE", entity: "Order Simulation" });
    expect(marks).toContain("sims:SIM-1:delete");

    store.deleteRequest("PR-1");
    expect(store.get().requests).toHaveLength(0);
    expect(store.get().audit[0]).toMatchObject({ action: "DELETE", entity: "Purchase Request" });
    expect(marks).toContain("requests:PR-1:delete");
  });
});
