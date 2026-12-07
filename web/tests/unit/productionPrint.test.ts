import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { bmrHTML, btipHTML, packWoHTML } from "../../src/features/production/print";

function dbWithBulk() {
  const db = seed();
  db.workOrdersBulk.push({
    id: "WO-B1", woNo: "WO/XII/2026/001", campaignNo: "CMP-XII-2026-01", soId: "SO-1",
    fgId: "MSLSKLQ001A01", bulkCode: "TO01MR03TWB", mixerId: "MX-DJK200",
    batchSeq: 1, plannedKg: 120, status: "InProgress",
  });
  db.woBulkPhases.push(
    {
      id: "PH-2", woId: "WO-B1", phaseNo: 2, phaseName: "Cooling", materialCode: "RM-1002",
      materialName: "Emul", theoreticalKg: 20, actualKg: 19.5, vessel: "V2",
      homogenizerHz: 0, temperatureC: 45, startedAt: "", endedAt: "", operator: "<i>op</i>", note: "",
    },
    {
      id: "PH-1", woId: "WO-B1", phaseNo: 1, phaseName: "Disperse", materialCode: "RM-1001",
      materialName: "Aqua", theoreticalKg: 100, actualKg: 100, vessel: "V1",
      homogenizerHz: 50, temperatureC: 80, startedAt: "", endedAt: "", operator: "op", note: "",
    },
  );
  return db;
}

describe("production prints", () => {
  it("renders the BMR mixing record with sorted phases, totals and escaped operator", () => {
    const html = bmrHTML("WO-B1", dbWithBulk());
    expect(html).toContain("BATCH MANUFACTURING RECORD - MIXING (FR-QA-12 / FR-PR-23)");
    expect(html).toContain("Double jacket kettle 200 kg");
    expect(html).toContain("<b>120</b>");
    expect(html).toContain("<b>119.5</b>");
    expect(html).toContain("&lt;i&gt;op&lt;/i&gt;");
    expect(html).not.toContain("<i>op</i>");
    expect(html.indexOf("Disperse")).toBeLessThan(html.indexOf("Cooling"));
    expect(bmrHTML("WO-UNKNOWN", dbWithBulk())).toBe("");
  });

  it("renders the BTIP transfer with vessel, hopper, quantity and note", () => {
    const db = seed();
    db.btipTransfers.push({
      id: "BTIP-1", transferNo: "BTIP/XII/2026/001", woId: "WO-B1", campaignNo: "CMP-XII-2026-01",
      fromVessel: "Mixer A", toHopper: "Hopper 1", bulkCode: "TO01MR03TWB", qty: 450.5, uom: "kg",
      transferredBy: "prod@x", qaBy: "qa@x", transferredAt: "2026-12-07 10:00:00", status: "Transferred",
      note: "<x>",
    });
    const html = btipHTML("BTIP/XII/2026/001", db);
    expect(html).toContain("BULK TRANSFER IN-PROCESS (FR-PR-21 / FR-PR-22)");
    expect(html).toContain("Mixer A");
    expect(html).toContain("Hopper 1");
    expect(html).toContain("450.5");
    expect(html).toContain("Note: &lt;x&gt;");
    expect(btipHTML("BTIP/UNKNOWN", db)).toBe("");
  });

  it("renders the pack BMR with rendemen and only flags a variance when set", () => {
    const db = seed();
    db.workOrdersPack.push({
      id: "WOP-1", woNo: "WOP/XII/2026/001", campaignNo: "CMP-XII-2026-01", soId: "SO-1",
      fgId: "MSLSKLQ001A01", bulkWoId: "WO-B1", bulkCode: "TO01MR03TWB", status: "Done",
      theoreticalOutput: 1020, rejects: 20, actualYield: 1000, outputUnit: "pcs",
      laborHours: 8, machineHours: 6, rendemenPct: 98, varianceRemark: "",
      startedAt: "2026-12-07 08:00:00", doneAt: "2026-12-07 15:00:00", note: "",
    });
    const html = packWoHTML("WOP/XII/2026/001", db);
    expect(html).toContain("BATCH MANUFACTURING RECORD - FILLING &amp; PACKING (FR-QA-13)");
    expect(html).toContain("98 %");
    expect(html).toContain("Rendemen must fall within 95-100%; outside that band a variance remark is mandatory.");
    expect(html).not.toContain("Variance remark");

    db.workOrdersPack[0].varianceRemark = "Mixer downtime";
    expect(packWoHTML("WOP/XII/2026/001", db)).toContain("Variance remark: Mixer downtime");
    expect(packWoHTML("WOP/UNKNOWN", db)).toBe("");
  });
});
