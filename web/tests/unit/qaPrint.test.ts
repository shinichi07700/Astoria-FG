import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { clearanceHTML, ipcHTML, releaseHTML } from "../../src/features/qa/print";

describe("QA prints", () => {
  it("renders the line clearance with ticks, signer and note", () => {
    const db = seed();
    db.lineClearances.push({
      id: "LC-1", clearanceNo: "LC/XII/2026/001", clearanceType: "FR-QA-21", woType: "Bulk",
      woId: "WO-1", woRef: "WO/XII/2026/001", campaignNo: "CMP-XII-2026-01",
      checklist: [
        { item: "Area bersih", ok: true, note: "" },
        { item: "Mesin kosong", ok: false, note: "<b>sisa</b>" },
      ],
      status: "Passed", qcSigner: "qa@x", qcTime: "2026-12-07 09:00:00", note: "<n>",
    });
    const html = clearanceHTML("LC/XII/2026/001", db);
    expect(html).toContain("LINE CLEARANCE (FR-QA-21)");
    expect(html).toContain("Area bersih");
    expect(html).toContain("&#10003;");
    expect(html).toContain("&mdash;");
    expect(html).toContain("qa@x");
    expect(html).toContain("Note: &lt;n&gt;");
    expect(html).not.toContain("<b>sisa</b>");
    expect(clearanceHTML("LC/UNKNOWN", db)).toBe("");
  });

  it("renders the IPC with PASS/FAIL rows and a dash for empty limits", () => {
    const db = seed();
    db.ipcRecords.push({
      id: "IPC-1", ipcNo: "IPC/XII/2026/001", ipcType: "FR-QA-25", woId: "WO-2",
      woRef: "WO/XII/2026/002", campaignNo: "CMP-XII-2026-01", fgId: "MSLSKLQ001A01",
      checks: [
        { param: "ph", value: 7, unit: "pH", min: 5, max: 6, pass: false },
        { param: "fill", value: 100, unit: "ml", min: "", max: "", pass: true },
      ],
      result: "Fail", inspector: "qc@x", recordedAt: "2026-12-07 10:00:00", note: "",
    });
    const html = ipcHTML("IPC/XII/2026/001", db);
    expect(html).toContain("IN-PROCESS CONTROL (FR-QA-25)");
    expect(html).toContain("FAIL");
    expect(html).toContain("PASS");
    expect(html).toContain("<td class='r'>-</td>");
    expect(html).toContain("qc@x");
    expect(ipcHTML("IPC/UNKNOWN", db)).toBe("");
  });

  it("renders the release certificate with yield, rendemen and the APPROVED note", () => {
    const db = seed();
    db.workOrdersPack.push({
      id: "WOP-1", woNo: "WOP/XII/2026/001", campaignNo: "CMP-XII-2026-01", soId: "SO-1",
      fgId: "MSLSKLQ001A01", bulkWoId: "WO-B1", bulkCode: "TO01MR03TWB", status: "Done",
      theoreticalOutput: 1020, rejects: 20, actualYield: 1000, outputUnit: "pcs",
      laborHours: 8, machineHours: 6, rendemenPct: 98, varianceRemark: "",
      startedAt: "", doneAt: "", note: "",
    });
    db.releases.push({
      id: "REL-1", releaseNo: "REL/XII/2026/001", woPackId: "WOP-1", fgId: "MSLSKLQ001A01",
      campaignNo: "CMP-XII-2026-01", batchLot: "TO01MR03TWB", disposition: "Approved",
      qaCopy: "qa@x", qcCopy: "qc@x", signer: "qa@x", releasedAt: "2026-12-07 16:00:00", note: "",
    });
    const html = releaseHTML("REL/XII/2026/001", db);
    expect(html).toContain("RELEASE CERTIFICATE (FR-QC-06)");
    expect(html).toContain("1000 pcs");
    expect(html).toContain("98 %");
    expect(html).toContain("Approved");
    expect(html).toContain("Only an APPROVED release may proceed to finished-goods receipt.");
    expect(releaseHTML("REL/UNKNOWN", db)).toBe("");
  });
});
