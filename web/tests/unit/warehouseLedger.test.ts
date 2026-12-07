import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";

function mem() {
  const m: Record<string, string> = {};
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } };
}

describe("stock ledger", () => {
  it("keeps the materials cache in step and derives opening", () => {
    const store = createStore({ storage: mem() });
    const before = store.sohOf("RM-1001");
    store.postTxn({ txnType: "RECEIPT", materialCode: "RM-1001", qty: 100, refType: "PO", refId: "po1" });
    expect(store.sohOf("RM-1001")).toBe(before + 100);
    expect(store.openingOf("RM-1001")).toBe(before);
    const rows = store.ledgerFor("RM-1001");
    expect(rows.at(-1)?.balance).toBe(before + 100);
  });

  it("available = SOH minus Reserved staging lines", () => {
    const store = createStore({ storage: mem() });
    const soh = store.sohOf("RM-1001");
    store.get().stagings.push({
      id: "STG-T", stagingNo: "STG/1", docType: "FR-PP-01", woId: "", campaignNo: "", fgId: "",
      materialCode: "RM-1001", materialName: "", lotId: "", lotNo: "", qty: 50, uom: "gr",
      status: "Reserved", weighedBy: "", weighedAt: "", note: "",
    });
    expect(store.allocatedOf("RM-1001")).toBe(50);
    expect(store.availableOf("RM-1001")).toBe(soh - 50);
  });
});
