import { Engine } from "../../lib/engine";
import type { Db } from "../../lib/store/types";
import { docShell, printHTML, type InfoPair } from "../../ui/doc";

export function clearanceHTML(clearanceNo: string, db: Db): string {
  const esc = Engine.esc;
  const c = db.lineClearances.find((x) => x.clearanceNo === clearanceNo);
  if (!c) return "";
  const rows = c.checklist.map((x, i) =>
    `<tr><td class='c'>${i + 1}</td><td>${esc(x.item)}</td>` +
    `<td class='c'>${x.ok ? "&#10003;" : "&mdash;"}</td><td>${esc(x.note)}</td></tr>`,
  ).join("");
  const table = "<table class='lines'><tr><th style='width:6%'>No</th><th>Checklist item</th>" +
    "<th style='width:10%'>OK</th><th style='width:30%'>Remark</th></tr>" + rows + "</table>";
  const info: InfoPair[] = [
    ["Clearance No", c.clearanceNo], ["Work order", c.woRef || c.woId || "-"],
    ["Campaign", c.campaignNo || "-"], ["WO type", c.woType],
    ["Status", c.status], ["QC signer", c.qcSigner || "-"], ["QC time", c.qcTime || "-"],
  ];
  return docShell(db.meta, `LINE CLEARANCE (${c.clearanceType})`, info, table,
    ["Dibuat oleh (Produksi)", "Diperiksa oleh (QA)", "Disetujui oleh (QA Manager)"],
    c.note ? "Note: " + esc(c.note) : "");
}

export function ipcHTML(ipcNo: string, db: Db): string {
  const esc = Engine.esc;
  const r = db.ipcRecords.find((x) => x.ipcNo === ipcNo);
  if (!r) return "";
  const rows = r.checks.map((c, i) =>
    `<tr><td class='c'>${i + 1}</td><td>${esc(c.param)}</td>` +
    `<td class='r'>${Engine.fmtNum(c.value)}</td><td class='c'>${esc(c.unit)}</td>` +
    `<td class='r'>${c.min === "" ? "-" : Engine.fmtNum(c.min)}</td>` +
    `<td class='r'>${c.max === "" ? "-" : Engine.fmtNum(c.max)}</td>` +
    `<td class='c'>${c.pass === false ? "FAIL" : "PASS"}</td></tr>`,
  ).join("");
  const table = "<table class='lines'><tr><th style='width:6%'>No</th><th>Parameter</th>" +
    "<th style='width:12%'>Value</th><th style='width:10%'>Unit</th><th style='width:12%'>Min</th>" +
    "<th style='width:12%'>Max</th><th style='width:12%'>Result</th></tr>" + rows + "</table>";
  const info: InfoPair[] = [
    ["IPC No", r.ipcNo], ["Work order", r.woRef || r.woId || "-"],
    ["Campaign", r.campaignNo || "-"], ["Result", r.result],
    ["Inspector", r.inspector || "-"], ["Recorded", r.recordedAt || "-"],
  ];
  return docShell(db.meta, `IN-PROCESS CONTROL (${r.ipcType})`, info, table,
    ["Diukur oleh (QC)", "Diperiksa oleh (QA)", "Disetujui oleh (QA Manager)"],
    r.note ? "Note: " + esc(r.note) : "");
}

export function releaseHTML(releaseNo: string, db: Db): string {
  const esc = Engine.esc;
  const r = db.releases.find((x) => x.releaseNo === releaseNo);
  if (!r) return "";
  const w = r.woPackId ? db.workOrdersPack.find((x) => String(x.id) === String(r.woPackId)) ?? null : null;
  const f = db.fgs.find((x) => x.id === r.fgId);
  const table = "<table class='lines'><tr><th>Finish Good</th><th style='width:18%'>Batch / lot</th>" +
    "<th style='width:14%'>Actual yield</th><th style='width:14%'>Rendemen</th>" +
    "<th style='width:16%'>Disposition</th></tr>" +
    `<tr><td>${esc(f ? f.kodeFG + " - " + f.deskripsi : (r.fgId || "-"))}</td>` +
    `<td class='c'>${esc(r.batchLot || "-")}</td>` +
    `<td class='r'>${w ? Engine.fmtNum(w.actualYield, 0) + " " + esc(w.outputUnit) : "-"}</td>` +
    `<td class='r'>${w ? Engine.fmtNum(w.rendemenPct, 2) + " %" : "-"}</td>` +
    `<td class='c'><b>${esc(r.disposition)}</b></td></tr></table>`;
  const info: InfoPair[] = [
    ["Release No", r.releaseNo], ["Campaign", r.campaignNo || "-"],
    ["Pack WO", w ? w.woNo : (r.woPackId || "-")], ["Signer", r.signer || "-"],
    ["Released at", r.releasedAt || "-"], ["QA copy", r.qaCopy || "-"], ["QC copy", r.qcCopy || "-"],
  ];
  return docShell(db.meta, "RELEASE CERTIFICATE (FR-QC-06)", info, table,
    ["Diperiksa oleh (QC)", "Disetujui oleh (QA)", "Diketahui oleh (Regulatory)"],
    (r.note ? "Note: " + esc(r.note) + " " : "") +
    "Only an APPROVED release may proceed to finished-goods receipt.");
}

export function printClearance(clearanceNo: string, db: Db): void {
  const html = clearanceHTML(clearanceNo, db);
  if (html) printHTML(html);
}

export function printIpc(ipcNo: string, db: Db): void {
  const html = ipcHTML(ipcNo, db);
  if (html) printHTML(html);
}

export function printRelease(releaseNo: string, db: Db): void {
  const html = releaseHTML(releaseNo, db);
  if (html) printHTML(html);
}
