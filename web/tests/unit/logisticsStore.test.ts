import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import type { Staging } from "../../src/lib/store/types";

function mem() {
  const m: Record<string, string> = {};
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } };
}
const as = (store: ReturnType<typeof createStore>, role: string) =>
  store.setUser({ name: `${role} Demo`, email: `${role.toLowerCase()}@astoriaprima.co.id`, role });

function setup() {
  const store = createStore({ storage: mem() });
  store.get().workOrdersPack.push({
    id: "WOP-1", woNo: "WOP/XII/2026/001", campaignNo: "CMP-XII-2026-01", soId: "SO-1",
    fgId: "MSLSKLQ001A01", bulkWoId: "WO-B1", bulkCode: "TO01MR03TWB", status: "Done",
    theoreticalOutput: 1000, rejects: 0, actualYield: 1000, outputUnit: "pcs",
    laborHours: 0, machineHours: 0, rendemenPct: 100, varianceRemark: "",
    startedAt: "", doneAt: "2026-12-07 15:00:00", note: "",
  });
  return store;
}
function approve(store: ReturnType<typeof createStore>) {
  as(store, "QA");
  const rel = store.createRelease({ woPackId: "WOP-1", fgId: "MSLSKLQ001A01", batchLot: "TO01MR03TWB" });
  expect(store.setReleaseDisposition(rel.id, "Approved")).toBe(true);
}
function rmLot(store: ReturnType<typeof createStore>) {
  store.get().inventoryLots.push({
    id: "LOT-1", lotNo: "CIKC001", materialCode: "RM-1001", materialName: "Aqua (Demineralized Water)",
    poId: "PO-1", qty: 1000, qtyReceived: 1000, uom: "gr", receivedAt: "2026-12-01",
    coaRef: "", halalRef: "", msdsRef: "", expiry: "2027-01-01", status: "Released", note: "",
  });
}
function dispensed(id: string, qty: number): Staging {
  return {
    id, stagingNo: `STG/XII/2026/${id.slice(-1)}`, docType: "FR-PP-04", woId: "WO-B1",
    campaignNo: "CMP-XII-2026-01", fgId: "MSLSKLQ001A01", materialCode: "RM-1001",
    materialName: "Aqua (Demineralized Water)", lotId: "LOT-1", lotNo: "CIKC001",
    qty, uom: "gr", status: "Dispensed", weighedBy: "op", weighedAt: "2026-12-07 09:00:00", note: "",
  };
}

describe("FG receipt and backflush", () => {
  it("refuses without an approved release, backflushes FEFO, posts the receipt", () => {
    const store = setup();
    const early = store.createFgReceipt({ woPackId: "WOP-1" });
    expect("error" in early && early.error).toContain("APPROVED");

    approve(store);
    rmLot(store);
    store.get().stagings.push(dispensed("STG-1", 40), dispensed("STG-2", 20));

    const req = store.backflushRequirement("MSLSKLQ001A01", 1000, "WO-B1");
    const rm = req.find((r) => r.materialCode === "RM-1001")!;
    expect(rm).toMatchObject({ required: 90, dispensed: 60, toIssue: 30 });
    expect(req.every((r) => r.toIssue > 0)).toBe(true);

    const res = store.createFgReceipt({ woPackId: "WOP-1", date: "2026-12-07" });
    if (!("receipt" in res)) throw new Error("expected a receipt");
    const rec = res.receipt;
    expect(rec.receiptNo).toBe("FGR/XII/2026/001");
    expect(rec.qty).toBe(1000);
    expect(rec.batchLot).toBe("TO01MR03TWB");
    expect(rec.backflush[0]).toMatchObject({ materialCode: "RM-1001", required: 90, dispensed: 60, issued: 30, short: 0 });
    expect(store.fgSoh("MSLSKLQ001A01")).toBe(1000);
    expect(store.lotById("LOT-1")?.qty).toBe(970);
    const issue = store.ledgerFor("RM-1001").at(-1)!;
    expect(issue.txn.refType).toBe("BACKFLUSH");
    expect(issue.txn.qty).toBe(-30);

    const again = store.createFgReceipt({ woPackId: "WOP-1" });
    expect("error" in again).toBe(true);
  });

  it("runs the Kartu Stock ledger from zero with signed moves", () => {
    const store = setup();
    approve(store);
    rmLot(store);
    expect("receipt" in store.createFgReceipt({ woPackId: "WOP-1", date: "2026-12-07" })).toBe(true);
    expect(store.fgSoh("MSLSKLQ001A01")).toBe(1000);
    store.get().fgTxns[0].txnAt = "2026-12-07 09:00:00";

    store.postFgTxn({
      txnType: "ISSUE", fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01",
      qty: -400, uom: "pcs", refType: "ADJUST", refId: "ADJ-1",
      txnAt: "2026-12-07 09:00:01",
    });
    expect(store.fgSoh("MSLSKLQ001A01")).toBe(600);
    const rows = store.fgLedgerFor("MSLSKLQ001A01");
    expect(rows[0].balance).toBe(1000);
    expect(rows.at(-1)?.balance).toBe(600);
  });
});

function so(id: string, status: string, qty: number, fgId = "MSLSKLQ001A01") {
  return {
    id, noSo: `SO/XII/2026/${id.slice(-1)}`, customerId: "CUST-MSL", fgId, kodeBarang: fgId,
    nettoPerUnit: 100, orderQty: qty, deliveryDate: "2026-12-31", status, note: "", createdBy: "mkt@x",
  };
}
function fgr(id: string, qty: number, producedAt: string) {
  return {
    id, receiptNo: `FGR/XII/2026/00${id.slice(-1)}`, woPackId: `WOP-${id}`, releaseId: "REL-1",
    fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01", batchLot: `B-${id}`, campaignNo: "C",
    qty, qtyOnHand: qty, uom: "pcs", expiry: "", producedAt, receivedAt: "2026-12-01",
    receivedBy: "wh@x", backflush: [], note: "",
  };
}
function deliverySetup() {
  const store = createStore({ storage: mem() });
  const db = store.get();
  db.salesOrders.push(so("SO-1", "Confirmed", 600), so("SO-2", "Draft", 1000), so("SO-3", "Confirmed", 500, "LVRCLQ001A01"));
  db.fgReceipts.push(fgr("FGR-1", 300, "2026-12-01 10:00:00"), fgr("FGR-2", 300, "2026-12-05 10:00:00"));
  db.fgTxns.push(
    { id: "FGT-R1", txnType: "RECEIPT", fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01", fgReceiptId: "FGR-1", doId: "", qty: 300, uom: "pcs", refType: "FG_RECEIPT", refId: "FGR-1", note: "", txnAt: "2026-12-01 10:00:00" },
    { id: "FGT-R2", txnType: "RECEIPT", fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01", fgReceiptId: "FGR-2", doId: "", qty: 300, uom: "pcs", refType: "FG_RECEIPT", refId: "FGR-2", note: "", txnAt: "2026-12-05 10:00:00" },
  );
  return store;
}

describe("delivery orders", () => {
  it("FIFO-picks FG lots, closes the SJ and closes the SO when fully delivered", () => {
    const store = deliverySetup();
    expect("error" in store.createDeliveryOrder({ soId: "SO-2", qty: 100 })).toBe(true);
    expect("error" in store.createDeliveryOrder({ soId: "SO-3", qty: 100 })).toBe(true);
    const over = store.createDeliveryOrder({ soId: "SO-1", qty: 1500 });
    expect("error" in over && over.error).toContain("exceeds");

    const res = store.createDeliveryOrder({
      soId: "SO-1", qty: 400, vehicle: "B 1234 CD", driver: "Budi", date: "2026-12-07",
    });
    if (!("do" in res)) throw new Error("expected a delivery order");
    const doc = res.do;
    expect(doc.sjNo).toBe("SJ/XII/2026/001");
    expect(doc.customerName).toBe("Marieskinlian");
    expect(res.short).toBe(0);
    const lines = store.deliveryLinesFor(doc.id);
    expect(lines.find((l) => l.batchLot === "B-FGR-1")?.qty).toBe(300);
    expect(lines.find((l) => l.batchLot === "B-FGR-2")?.qty).toBe(100);
    expect(store.deliveryQty(doc.id)).toBe(400);
    expect(store.fgAvailableOnReceipt("FGR-1")).toBe(0);
    expect(store.fgAvailableOnReceipt("FGR-2")).toBe(200);

    as(store, "Production");
    expect(store.closeDeliveryOrder(doc.id)).toBe(false);
    as(store, "Warehouse");
    expect(store.closeDeliveryOrder(doc.id)).toBe(true);
    expect(store.fgReceiptById("FGR-1")?.qtyOnHand).toBe(0);
    expect(store.fgReceiptById("FGR-2")?.qtyOnHand).toBe(200);
    expect(store.fgSoh("MSLSKLQ001A01")).toBe(200);
    expect(store.soById("SO-1")?.status).toBe("Confirmed");

    const rest = store.createDeliveryOrder({ soId: "SO-1", qty: 200, date: "2026-12-08" });
    if (!("do" in rest)) throw new Error("expected a delivery order");
    expect(store.closeDeliveryOrder(rest.do.id)).toBe(true);
    expect(store.soById("SO-1")?.status).toBe("Closed");
  });

  it("voids an open SJ without drawing stock", () => {
    const store = deliverySetup();
    as(store, "Warehouse");
    const res = store.createDeliveryOrder({ soId: "SO-1", qty: 100, date: "2026-12-07" });
    if (!("do" in res)) throw new Error("expected a delivery order");
    expect(store.voidDeliveryOrder(res.do.id)).toBe(true);
    expect(store.deliveryById(res.do.id)?.status).toBe("Void");
    expect(store.fgReceiptById("FGR-1")?.qtyOnHand).toBe(300);
    expect(store.fgAvailableOnReceipt("FGR-1")).toBe(300);
  });
});
