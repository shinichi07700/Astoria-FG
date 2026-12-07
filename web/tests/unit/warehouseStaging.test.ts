import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import type { InventoryLot } from "../../src/lib/store/types";

function mem() {
  const m: Record<string, string> = {};
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } };
}

function lot(over: Partial<InventoryLot>): InventoryLot {
  return {
    id: "LOT-1", lotNo: "CIKC001", materialCode: "RM-1001", materialName: "Aqua",
    poId: "", qty: 100, qtyReceived: 100, uom: "gr", receivedAt: "2026-12-01",
    coaRef: "", halalRef: "", msdsRef: "", expiry: "2027-06-30",
    status: "Released", note: "", ...over,
  };
}

describe("lot gate and staging", () => {
  it("allots FEFO: earliest expiry first, then receivedAt", () => {
    const store = createStore({ storage: mem() });
    store.get().inventoryLots.push(
      lot({ id: "LOT-JAN", expiry: "2027-01-31", receivedAt: "2026-12-02" }),
      lot({ id: "LOT-DEC", expiry: "2026-12-31", receivedAt: "2026-12-01" }),
      lot({ id: "LOT-NOEXP", expiry: "", receivedAt: "2026-11-01" }),
    );
    const r = store.fefoPick("RM-1001", 150);
    expect(r.picks.map((p) => [p.lotId, p.qty])).toEqual([["LOT-DEC", 100], ["LOT-JAN", 50]]);
    expect(r.short).toBe(0);
    const over = store.fefoPick("RM-1001", 500);
    expect(over.picks.map((p) => p.lotId)).toEqual(["LOT-DEC", "LOT-JAN", "LOT-NOEXP"]);
    expect(over.short).toBe(200);
  });

  it("QA release is gated by role; rejecting writes the stock off", () => {
    const store = createStore({ storage: mem() });
    store.get().inventoryLots.push(lot({ id: "LOT-Q", status: "Quarantine", qty: 400, qtyReceived: 400 }));
    const soh = store.sohOf("RM-1001");

    store.setUser({ name: "QA", email: "qa@astoriaprima.co.id", role: "PPIC" });
    expect(store.setLotStatus("LOT-Q", "Released")).toBe(false);
    expect(store.get().inventoryLots[0].status).toBe("Quarantine");

    store.setUser({ name: "QA", email: "qa@astoriaprima.co.id", role: "QA" });
    expect(store.setLotStatus("LOT-Q", "Rejected")).toBe(true);
    const l = store.get().inventoryLots[0];
    expect(l).toMatchObject({ status: "Rejected", qty: 0 });
    expect(store.sohOf("RM-1001")).toBe(soh - 400);
    expect(store.get().inventoryTxns[0]).toMatchObject({ txnType: "ADJUST", qty: -400, refType: "QA" });
  });

  it("stages a pick list, dispenses the ISSUE and cancels reservations", () => {
    const store = createStore({ storage: mem() });
    store.get().inventoryLots.push(lot({ id: "LOT-R", qty: 500, qtyReceived: 500 }));
    const soh = store.sohOf("RM-1001");

    const res = store.createStaging({
      docType: "FR-PP-01", campaignNo: "CAMP/XII/2026/001", fgId: "MSLSKLQ001A01",
      picks: [{ lotId: "LOT-R", lotNo: "CIKC001", materialCode: "RM-1001", materialName: "Aqua", qty: 100, uom: "gr" }],
    });
    expect(res).toEqual({ stagingNo: "STG/XII/2026/001", count: 1 });
    expect(store.allocatedOf("RM-1001")).toBe(100);
    expect(store.availableOf("RM-1001")).toBe(soh - 100);

    const stg = store.get().stagings[0];
    expect(store.dispenseStaging(stg.id, "wh@astoriaprima.co.id")).toBe(true);
    expect(store.get().stagings[0]).toMatchObject({ status: "Dispensed", weighedBy: "wh@astoriaprima.co.id" });
    expect(store.sohOf("RM-1001")).toBe(soh - 100);
    expect(store.get().inventoryLots[0].qty).toBe(400);
    expect(store.get().inventoryTxns[0]).toMatchObject({ txnType: "ISSUE", qty: -100, refType: "STAGING" });
    expect(store.allocatedOf("RM-1001")).toBe(0);
    expect(store.dispenseStaging(stg.id)).toBe(false);

    const res2 = store.createStaging({
      picks: [{ lotId: "LOT-R", materialCode: "RM-1001", qty: 50 }],
    });
    expect(res2.count).toBe(1);
    const stg2 = store.get().stagings[0];
    expect(store.cancelStaging(stg2.id)).toBe(true);
    expect(store.allocatedOf("RM-1001")).toBe(0);
  });
});
