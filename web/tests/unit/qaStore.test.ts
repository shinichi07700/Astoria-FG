import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";

function mem() {
  const m: Record<string, string> = {};
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } };
}
const as = (store: ReturnType<typeof createStore>, role: string) =>
  store.setUser({ name: `${role} Demo`, email: `${role.toLowerCase()}@astoriaprima.co.id`, role });

describe("IPC records", () => {
  it("resolves master limits and auto-fails a checkpoint outside its band", () => {
    const store = createStore({ storage: mem() });
    const db = store.get();
    const formula = db.formulas.find((f) => f.id === "TO01MR03")!;
    formula.phMin = 5;
    formula.phMax = 6;
    const pack = db.packagings.find((p) => p.id === "100200100")!;
    pack.fillMinMl = 98;
    pack.fillMaxMl = 102;

    expect(store.ipcLimit("MSLSKLQ001A01", "ph")).toEqual({ min: 5, max: 6, unit: "pH" });
    expect(store.ipcLimit("MSLSKLQ001A01", "fill")).toEqual({ min: 98, max: 102, unit: "ml" });
    expect(store.ipcLimit("MSLSKLQ001A01", "seal")).toBeNull();

    /* without an absolute band the nominal volume +/- tolerance applies */
    pack.fillMinMl = null;
    pack.fillMaxMl = null;
    pack.volumeMl = 100;
    pack.fillTolPct = 2;
    expect(store.ipcLimit("MSLSKLQ001A01", "fill")).toEqual({ min: 98, max: 102, unit: "ml" });
    pack.fillMinMl = 98;
    pack.fillMaxMl = 102;

    const fail = store.createIpcRecord({
      woId: "WO-1", fgId: "MSLSKLQ001A01", date: "2026-12-07",
      checks: [
        { param: "ph", value: 7, unit: "pH", min: 5, max: 6 },
        { param: "fill", value: 100, unit: "ml", min: 98, max: 102 },
      ],
    });
    expect(fail.ipcNo).toBe("IPC/XII/2026/001");
    expect(fail.checks[0].pass).toBe(false);
    expect(fail.checks[1].pass).toBe(true);
    expect(fail.result).toBe("Fail");
    expect(fail.inspector).toBe("ppic@astoriaprima.co.id");

    const nan = store.createIpcRecord({
      woId: "WO-1", fgId: "MSLSKLQ001A01", date: "2026-12-07",
      checks: [{ param: "ph", value: Number("abc"), unit: "pH", min: 5, max: 6 }],
    });
    expect(nan.result).toBe("Pass");
    expect(store.ipcById(fail.id)?.result).toBe("Fail");
  });
});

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

describe("releases", () => {
  it("gates disposition to QA and signs on approve", () => {
    const store = createStore({ storage: mem() });
    const rel = store.createRelease({
      woPackId: "WOP-1", fgId: "MSLSKLQ001A01", campaignNo: "CMP-XII-2026-01",
      batchLot: "TO01MR03TWB", date: "2026-12-07",
    });
    expect(rel.releaseNo).toBe("REL/XII/2026/001");
    expect(rel.disposition).toBe("Pending");
    expect(store.releaseApproved("WOP-1")).toBe(false);

    as(store, "Production");
    expect(store.setReleaseDisposition(rel.id, "Approved")).toBe(false);

    as(store, "QA");
    expect(store.setReleaseDisposition(rel.id, "Approved")).toBe(true);
    const signed = store.releaseById(rel.id)!;
    expect(signed.disposition).toBe("Approved");
    expect(signed.signer).toBe("qa@astoriaprima.co.id");
    expect(signed.releasedAt).not.toBe("");
    expect(store.releaseApproved("WOP-1")).toBe(true);

    const held = store.createRelease({ woPackId: "WOP-2", fgId: "MSLSKLQ001A01", batchLot: "B-2" });
    expect(store.setReleaseDisposition(held.id, "Hold")).toBe(true);
    expect(store.setReleaseDisposition(held.id, "Approved")).toBe(true);
    expect(store.releaseApproved("WOP-2")).toBe(true);
  });
});
