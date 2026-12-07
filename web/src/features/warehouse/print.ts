import { Engine } from "../../lib/engine";
import type { Db, Staging } from "../../lib/store/types";
import { docShell, printHTML, type InfoPair } from "../../ui/doc";

export function stagingPickHTML(stagingNo: string, db: Db): string {
  const esc = Engine.esc;
  const lines = db.stagings.filter((s) => s.stagingNo === stagingNo);
  if (!lines.length) return "";
  const first = lines[0];
  const f = first.fgId ? db.fgs.find((x) => x.id === first.fgId) : null;
  const title = first.docType === "FR-PP-04"
    ? "PACKAGING STAGING / PICK LIST (FR-PP-04)"
    : "RAW MATERIAL STAGING / PICK LIST (FR-PP-01)";
  const info: InfoPair[] = [
    ["Staging No", stagingNo], ["Doc type", first.docType],
    ["Campaign / WO", first.campaignNo || "-"], ["Finish Good", f ? f.kodeFG : (first.fgId || "-")],
    ["Date", Engine.todayISO()], ["Lines", String(lines.length)],
  ];
  let rows = "";
  lines.forEach((s, i) => {
    rows += `<tr><td class='c'>${i + 1}</td><td class='c'>${esc(s.materialCode)}</td>` +
      `<td>${esc(s.materialName)}</td><td class='c'>${esc(s.lotNo || "-")}</td>` +
      `<td class='r'>${Engine.fmtNum(s.qty)}</td><td class='c'>${esc(s.uom)}</td>` +
      `<td class='c'>${esc(s.status)}</td><td class='c'>${esc(s.weighedBy || "-")}</td></tr>`;
  });
  const table = "<table class='lines'><tr><th style='width:5%'>No</th><th style='width:15%'>Material</th>" +
    "<th>Description</th><th style='width:16%'>Lot / No. Analisa</th><th style='width:11%'>Qty</th>" +
    "<th style='width:8%'>UoM</th><th style='width:12%'>Status</th><th style='width:14%'>Weighed by</th></tr>" +
    rows + "</table>";
  return docShell(db.meta, title, info, table,
    ["Disiapkan oleh (Warehouse)", "Diperiksa oleh (QA)", "Diterima oleh (Produksi)"]);
}

export function stagingTagHTML(s: Staging, db: Db): string {
  const esc = Engine.esc;
  const f = s.fgId ? db.fgs.find((x) => x.id === s.fgId) : null;
  const info: InfoPair[] = [
    ["Material code", s.materialCode], ["Material name", s.materialName || "-"],
    ["Lot / No. Analisa", s.lotNo || "-"], ["Qty weighed", `${Engine.fmtNum(s.qty)} ${s.uom}`],
    ["Staging No", s.stagingNo], ["Doc type", s.docType],
    ["Campaign / WO", s.campaignNo || "-"], ["Finish Good", f ? f.kodeFG : (s.fgId || "-")],
    ["Weighed by", s.weighedBy || "-"], ["Weighed at", s.weighedAt || "-"],
    ["Status", s.status],
  ];
  const table = "<table class='lines'><tr><th style='width:20%'>Lot / No. Analisa</th>" +
    "<th style='width:20%'>Qty</th><th style='width:20%'>UoM</th><th>Material</th></tr>" +
    `<tr><td class='c'><b>${esc(s.lotNo || "-")}</b></td><td class='r'><b>${Engine.fmtNum(s.qty)}</b></td>` +
    `<td class='c'>${esc(s.uom)}</td><td>${esc(s.materialCode)} - ${esc(s.materialName)}</td></tr></table>`;
  return docShell(db.meta, "WEIGHING IDENTIFICATION TAG (FR-PP-10)", info, table,
    ["Ditimbang oleh", "Diperiksa oleh (QA)", "Diketahui oleh (Produksi)"],
    "Affix this tag to the dispensed container before transfer to production.");
}

export function printStagingPick(stagingNo: string, db: Db): void {
  const html = stagingPickHTML(stagingNo, db);
  if (html) printHTML(html);
}

export function printStagingTag(s: Staging, db: Db): void {
  printHTML(stagingTagHTML(s, db));
}
