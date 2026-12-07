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

    store.postFgTxn({
      txnType: "ISSUE", fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01",
      qty: -400, uom: "pcs", refType: "ADJUST", refId: "ADJ-1",
    });
    expect(store.fgSoh("MSLSKLQ001A01")).toBe(600);
    const rows = store.fgLedgerFor("MSLSKLQ001A01");
    expect(rows[0].balance).toBe(1000);
    expect(rows.at(-1)?.balance).toBe(600);
  });
});
