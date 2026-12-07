import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";

function mem() {
  const m: Record<string, string> = {};
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } };
}

describe("line clearances", () => {
  it("numbers, signs and gates the FR-QA-21/22/23 checklist", () => {
    const store = createStore({ storage: mem() });
    const lc = store.createLineClearance({
      clearanceType: "FR-QA-21", woType: "Bulk", woId: "WO-1", woRef: "WO/XII/2026/001",
      campaignNo: "CMP-XII-2026-01",
      checklist: [{ item: "Area bersih", ok: true, note: "" }],
      date: "2026-12-07",
    });
    expect(lc.clearanceNo).toBe("LC/XII/2026/001");
    expect(lc.status).toBe("Open");
    expect(lc.checklist).toHaveLength(1);
    expect(store.clearancePassed("WO-1", "FR-QA-21")).toBe(false);

    store.setUser({ name: "PPIC Demo", email: "ppic@astoriaprima.co.id", role: "PPIC" });
    expect(store.setClearanceStatus(lc.id, "Passed")).toBe(false);
    expect(store.lcById(lc.id)?.status).toBe("Open");

    store.setUser({ name: "QA Demo", email: "qa@astoriaprima.co.id", role: "QA" });
    expect(store.setClearanceStatus(lc.id, "Passed")).toBe(true);
    const signed = store.lcById(lc.id)!;
    expect(signed.status).toBe("Passed");
    expect(signed.qcSigner).toBe("qa@astoriaprima.co.id");
    expect(signed.qcTime).not.toBe("");
    expect(store.clearancePassed("WO-1", "FR-QA-21")).toBe(true);
    expect(store.clearancePassed("WO-1", "FR-QA-22")).toBe(false);
    expect(store.clearancesFor("WO-1")).toHaveLength(1);
  });
});
