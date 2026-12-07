import { Engine } from "../../lib/engine";
import type { Db } from "../../lib/store/types";
import { docShell, printHTML, type InfoPair } from "../../ui/doc";

export function bmrHTML(woId: string, db: Db): string {
  const esc = Engine.esc;
  const wo = db.workOrdersBulk.find((w) => String(w.id) === String(woId));
  if (!wo) return "";
  const phases = db.woBulkPhases
    .filter((p) => String(p.woId) === String(wo.id))
    .slice()
    .sort((a, b) => (Number(a.phaseNo) || 0) - (Number(b.phaseNo) || 0));
  const totT = phases.reduce((a, p) => a + (Number(p.theoreticalKg) || 0), 0);
  const totA = phases.reduce((a, p) => a + (Number(p.actualKg) || 0), 0);
  const rows = phases.map((p) =>
    `<tr><td class='c'>${p.phaseNo}</td><td>${esc(p.phaseName)}</td>` +
    `<td class='c'>${esc(p.materialCode)}</td><td>${esc(p.materialName)}</td>` +
    `<td class='r'>${Engine.fmtNum(p.theoreticalKg)}</td><td class='r'>${Engine.fmtNum(p.actualKg)}</td>` +
    `<td class='c'>${esc(p.vessel)}</td><td class='r'>${Engine.fmtNum(p.homogenizerHz, 1)}</td>` +
    `<td class='r'>${Engine.fmtNum(p.temperatureC, 1)}</td><td class='c'>${esc(p.operator)}</td></tr>`,
  ).join("");
  const table = "<table class='lines'><tr><th style='width:4%'>No</th><th style='width:14%'>Phase</th>" +
    "<th style='width:10%'>Material</th><th>Description</th><th style='width:9%'>Theor. kg</th>" +
    "<th style='width:9%'>Actual kg</th><th style='width:9%'>Vessel</th><th style='width:6%'>Hz</th>" +
    "<th style='width:6%'>°C</th><th style='width:10%'>Operator</th></tr>" + rows +
    "<tr><td colspan='4' class='r'><b>Total</b></td><td class='r'><b>" + Engine.fmtNum(totT, 2) +
    "</b></td><td class='r'><b>" + Engine.fmtNum(totA, 2) + "</b></td><td colspan='4'></td></tr></table>";
  const f = db.fgs.find((x) => x.id === wo.fgId);
  const mixer = db.mixers.find((m) => m.id === wo.mixerId);
  const info: InfoPair[] = [
    ["Campaign / WO", wo.campaignNo || wo.woNo], ["Batch seq", String(wo.batchSeq)],
    ["Finish Good", f ? f.kodeFG : (wo.fgId || "")], ["Bulk code", wo.bulkCode || "-"],
    ["Mixer", mixer ? mixer.name : (wo.mixerId || "-")], ["Planned kg", Engine.fmtNum(wo.plannedKg, 2)],
    ["Status", wo.status],
  ];
  return docShell(db.meta, "BATCH MANUFACTURING RECORD - MIXING (FR-QA-12 / FR-PR-23)", info, table,
    ["Diolah oleh (Produksi)", "Diperiksa oleh (QA)", "Disetujui oleh (Produksi Supervisor)"], "");
}

export function btipHTML(transferNo: string, db: Db): string {
  const esc = Engine.esc;
  const b = db.btipTransfers.find((x) => x.transferNo === transferNo);
  if (!b) return "";
  const table = "<table class='lines'><tr><th>From vessel</th><th>To hopper</th><th style='width:14%'>Bulk code</th>" +
    "<th style='width:12%'>Qty</th><th style='width:8%'>UoM</th><th style='width:14%'>Status</th></tr>" +
    `<tr><td>${esc(b.fromVessel || "-")}</td><td>${esc(b.toHopper || "-")}</td>` +
    `<td class='c'>${esc(b.bulkCode || "-")}</td><td class='r'>${Engine.fmtNum(b.qty)}</td>` +
    `<td class='c'>${esc(b.uom)}</td><td class='c'><b>${esc(b.status)}</b></td></tr></table>`;
  const info: InfoPair[] = [
    ["Transfer No", b.transferNo], ["Campaign", b.campaignNo || "-"],
    ["Transferred by", b.transferredBy || "-"], ["QA verified by", b.qaBy || "-"],
    ["Transferred at", b.transferredAt || "-"],
  ];
  return docShell(db.meta, "BULK TRANSFER IN-PROCESS (FR-PR-21 / FR-PR-22)", info, table,
    ["Diserahkan oleh (Produksi)", "Diperiksa oleh (QA)", "Diterima oleh (Filling)"],
    b.note ? "Note: " + esc(b.note) : "");
}

export function packWoHTML(woNo: string, db: Db): string {
  const esc = Engine.esc;
  const w = db.workOrdersPack.find((x) => x.woNo === woNo);
  if (!w) return "";
  const r = Number(w.rendemenPct) || 0;
  const bad = r < 95 || r > 100;
  const body = "<table class='lines'><tr><th>Theoretical output</th><th style='width:12%'>Rejects</th>" +
    "<th style='width:14%'>Actual yield</th><th style='width:12%'>Labor hrs</th>" +
    "<th style='width:12%'>Machine hrs</th><th style='width:14%'>Rendemen</th></tr>" +
    `<tr><td class='r'>${Engine.fmtNum(w.theoreticalOutput, 0)} ${esc(w.outputUnit)}</td>` +
    `<td class='r'>${Engine.fmtNum(w.rejects, 0)}</td><td class='r'>${Engine.fmtNum(w.actualYield, 0)}</td>` +
    `<td class='r'>${Engine.fmtNum(w.laborHours, 1)}</td><td class='r'>${Engine.fmtNum(w.machineHours, 1)}</td>` +
    `<td class='r'><b style='color:${bad ? "#c00" : "#080"}'>${Engine.fmtNum(r, 2)} %</b></td></tr></table>` +
    (w.varianceRemark ? "<div class='doc-note'>Variance remark: " + esc(w.varianceRemark) + "</div>" : "");
  const f = db.fgs.find((x) => x.id === w.fgId);
  const info: InfoPair[] = [
    ["Pack WO", w.woNo], ["Campaign", w.campaignNo || "-"],
    ["Finish Good", f ? f.kodeFG : (w.fgId || "")], ["Bulk code", w.bulkCode || "-"],
    ["Status", w.status], ["Started", w.startedAt || "-"], ["Done", w.doneAt || "-"],
  ];
  return docShell(db.meta, "BATCH MANUFACTURING RECORD - FILLING & PACKING (FR-QA-13)", info, body,
    ["Diisi oleh (Produksi)", "Diperiksa oleh (QA)", "Disetujui oleh (Produksi Supervisor)"],
    "Rendemen must fall within 95-100%; outside that band a variance remark is mandatory.");
}

export function printBmr(woId: string, db: Db): void {
  const html = bmrHTML(woId, db);
  if (html) printHTML(html);
}

export function printBtip(transferNo: string, db: Db): void {
  const html = btipHTML(transferNo, db);
  if (html) printHTML(html);
}

export function printPackWo(woNo: string, db: Db): void {
  const html = packWoHTML(woNo, db);
  if (html) printHTML(html);
}
