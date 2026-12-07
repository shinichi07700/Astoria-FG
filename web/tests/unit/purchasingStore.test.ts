import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import type { PurchaseReq } from "../../src/lib/store/types";

function mem() {
  const m: Record<string, string> = {};
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } };
}

function prLine(over: Partial<PurchaseReq> = {}): PurchaseReq {
  return {
    id: "PR-1", reqNo: "PR/XII/2026/001", soId: "", fgId: "MSLSKLQ001A01",
    materialCode: "RM-1001", materialName: "Aqua (Demineralized Water)",
    qty: 1000, netQty: 979, unit: "gr", moq: 0, supplier: "Local supplier",
    supplierId: "", requiredBy: "2026-12-20", status: "Open", ...over,
  };
}

describe("purchasing store", () => {
  it("creates one PO line per requisition and marks the PR Ordered", () => {
    const store = createStore({ storage: mem() });
    store.get().purchaseReqs.push(prLine());
    const res = store.createPoFromPr(["PR-1"], {
      supplierId: "SUP-1", supplier: "PT Sumber Kimia", eta: "2026-12-18", leadDays: 7,
      prices: { "PR-1": 12.5 }, note: "Split shipment ok",
    });
    expect(res.count).toBe(1);
    expect(res.poNo).toMatch(/^PO\/[IVX]+\/2026\/001$/);
    const po = store.get().purchaseOrders[0];
    expect(po).toMatchObject({
      poNo: res.poNo, prId: "PR-1", supplier: "PT Sumber Kimia", supplierId: "SUP-1",
      materialCode: "RM-1001", qty: 1000, receivedQty: 0, unitPrice: 12.5,
      unit: "gr", leadDays: 7, eta: "2026-12-18", status: "Open",
    });
    expect(store.get().purchaseReqs[0].status).toBe("Ordered");
  });

  it("receives into a Quarantine lot and walks the PO Open -> Partial -> Closed", () => {
    const store = createStore({ storage: mem() });
    store.get().purchaseReqs.push(prLine());
    store.createPoFromPr(["PR-1"], { supplier: "PT Sumber Kimia" });
    const poId = store.get().purchaseOrders[0].id;
    const soh = store.sohOf("RM-1001");

    const lot = store.receivePoLine(poId, { qty: 400, lotNo: "CIKC2412", expiry: "2028-01-31" });
    expect(lot).toMatchObject({ materialCode: "RM-1001", qty: 400, qtyReceived: 400, status: "Quarantine" });
    expect(store.get().purchaseOrders[0]).toMatchObject({ receivedQty: 400, status: "Partial" });
    expect(store.sohOf("RM-1001")).toBe(soh + 400);
    const receipt = store.get().inventoryTxns.find((t) => t.txnType === "RECEIPT");
    expect(receipt).toMatchObject({ qty: 400, lotId: lot!.id, refType: "PO", refId: poId });

    store.receivePoLine(poId, { qty: 600 });
    expect(store.get().purchaseOrders[0]).toMatchObject({ receivedQty: 1000, status: "Closed" });
  });

  it("rejects non-positive receipts", () => {
    const store = createStore({ storage: mem() });
    store.get().purchaseReqs.push(prLine());
    store.createPoFromPr(["PR-1"], {});
    expect(store.receivePoLine(store.get().purchaseOrders[0].id, { qty: 0 })).toBeNull();
  });
});
