import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { buildDemoPipeline, CUST_ID, DEMO_FG, ORDER_QTY } from "../../src/lib/store/demoSeed";

function memoryStorage() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_k: string, next: string) => { value = next; } };
}

function adminStore() {
  const store = createStore({ storage: memoryStorage(), seed });
  store.setUser({ name: "Admin Demo", email: "admin@astoriaprima.co.id", role: "Admin" });
  return store;
}

describe("demo pipeline seed", () => {
  it("builds the chain up to an approved packing work order", () => {
    const store = adminStore();
    const res = buildDemoPipeline(store);
    expect(res.ok).toBe(true);
    expect(res.alreadyLoaded).toBe(false);

    const db = store.get();
    expect(db.meta.demoLoaded).toBe(true);
    const so = store.soById(db.meta.demoSoId ?? "");
    expect(so?.status).toBe("Confirmed");
    expect(so?.orderQty).toBe(ORDER_QTY);
    const pack = store.packWoById(db.meta.demoPackWoId ?? "");
    expect(pack?.status).toBe("Done");
    expect(store.releaseApproved(pack?.id ?? "")).toBe(true);

    expect(db.customers.some((c) => c.id === CUST_ID)).toBe(true);
    expect(db.fgs.some((f) => f.id === DEMO_FG)).toBe(true);
    const prs = db.purchaseReqs.filter((r) => r.soId === so?.id);
    expect(prs.length).toBeGreaterThan(0);
    expect(prs.every((r) => r.supplierId)).toBe(true);
    expect(new Set(db.purchaseOrders.map((p) => p.poNo)).size).toBe(3);
    expect(db.calloffs.some((r) => r.soId === so?.id)).toBe(true);
    expect(db.workOrdersBulk.filter((w) => w.soId === so?.id)).toHaveLength(1);
    expect(db.inventoryLots.length).toBeGreaterThan(0);
    expect(db.inventoryLots.every((l) => l.status === "Released")).toBe(true);
    expect(db.stagings.some((s) => s.status === "Dispensed")).toBe(true);
    expect(db.btipTransfers.some((b) => b.status === "Confirmed")).toBe(true);
    expect(db.fgReceipts).toHaveLength(0);
    expect(db.deliveryOrders).toHaveLength(0);
    expect(db.audit[0].detail.startsWith("Loaded end-to-end sample for MSLSKLQ001A01")).toBe(true);
  });

  it("refuses a second build without touching the dataset", () => {
    const store = adminStore();
    buildDemoPipeline(store);
    const soCount = store.get().salesOrders.length;
    const res = buildDemoPipeline(store);
    expect(res.alreadyLoaded).toBe(true);
    expect(store.get().salesOrders.length).toBe(soCount);
  });

  it("requires the Admin role", () => {
    const store = adminStore();
    store.setUser({ name: "U", email: "u@x", role: "PPIC" });
    expect(() => buildDemoPipeline(store)).toThrow(
      "Load the demo pipeline as Admin - the chain signs off every department's state machine.",
    );
  });
});
