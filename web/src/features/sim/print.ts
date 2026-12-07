import { Engine } from "../../lib/engine";
import type { Db, RequestDoc, SimRecord } from "../../lib/store/types";
import { docShell, printHTML, type InfoPair } from "../../ui/doc";

function requestTableHTML(doc: RequestDoc): string {
  const esc = Engine.esc;
  let h = "<table class='lines'><tr><th style='width:4%'>No</th><th style='width:12%'>Item Code</th><th>Description</th>" +
    "<th style='width:7%'>Unit</th><th style='width:10%'>On Hand</th><th style='width:12%'>Qty Requested</th><th style='width:20%'>Remark</th></tr>";
  doc.lines.forEach((l, i) => {
    h += `<tr><td class='c'>${i + 1}</td><td class='c'>${esc(l.code)}</td><td>${esc(l.name)}</td>` +
      `<td class='c'>${esc(l.unit)}</td><td class='r'>${Engine.fmtNum(l.onHand)}</td>` +
      `<td class='r'><b>${Engine.fmtNum(l.qty)}</b></td><td>${esc(l.remark || "")}</td></tr>`;
  });
  return h + "</table>";
}

export function requestHTML(doc: RequestDoc, db: Db): string {
  const info: InfoPair[] = [
    [`No ${doc.type}`, doc.noDoc], ["Date", doc.date],
    ["F/G Code", doc.fgKode], ["Product Description", doc.fgName || "-"],
    ["No BOM", doc.noBom || "-"], ["Order Qty", `${Engine.fmtNum(doc.orderQty, 0)} pcs`],
  ];
  const note = doc.type === "MR"
    ? "Material Request: quantities to be issued from warehouse stock for the production order above."
    : "Purchase Request: quantities to be purchased (stock shortage or non-stock item). Codes are the Accurate item codes.";
  return docShell(db.meta, doc.type === "MR" ? "MATERIAL REQUEST" : "PURCHASE REQUEST",
    info, requestTableHTML(doc),
    ["Diminta oleh (PPIC)", "Diperiksa oleh (WH/Purchasing)", "Disetujui oleh (Manager)"], note);
}

export function printRequest(doc: RequestDoc, db: Db): void {
  printHTML(requestHTML(doc, db));
}

function simTableHTML(rec: SimRecord): string {
  const esc = Engine.esc;
  let h = "<table class='lines'><tr><th style='width:4%'>No</th><th style='width:4%'>Sec</th><th style='width:11%'>Item Code</th><th>Description</th>" +
    "<th style='width:6%'>Unit</th><th style='width:9%'>Qty/Unit</th><th style='width:9%'>Gross Req</th><th style='width:8%'>On Hand</th>" +
    "<th style='width:8%'>MR Qty</th><th style='width:8%'>PR Qty</th></tr>";
  (rec.lines || []).forEach((l, i) => {
    h += `<tr><td class='c'>${i + 1}</td><td class='c'>${l.section === "FORMULA" ? "A" : "B"}</td>` +
      `<td class='c'>${esc(l.materialCode)}</td><td>${esc(l.name)}</td><td class='c'>${esc(l.unit)}</td>` +
      `<td class='r'>${Engine.fmtNum(l.perUnit)}</td><td class='r'>${Engine.fmtNum(l.gross)}</td>` +
      `<td class='r'>${Engine.fmtNum(l.onHand)}</td>` +
      `<td class='r'>${l.mrQty ? Engine.fmtNum(l.mrQty) : "-"}</td>` +
      `<td class='r'>${l.prQty ? Engine.fmtNum(l.prQty) : "-"}</td></tr>`;
  });
  return h + "</table>";
}

export function simulationHTML(rec: SimRecord, db: Db): string {
  const info: InfoPair[] = [
    ["Simulation No", rec.noSim], ["Date", rec.date],
    ["F/G Code", rec.fgKode], ["Product Description", rec.fgName || "-"],
    ["No BOM", rec.noBom || "-"], ["Order Qty", `${Engine.fmtNum(rec.orderQty, 0)} pcs`],
    ["Material Request", rec.mrDocNo || "-"], ["Purchase Request", rec.prDocNo || "-"],
  ];
  return docShell(db.meta, "ORDER SIMULATION - MATERIAL REQUIREMENT PLAN", info, simTableHTML(rec),
    ["Disimulasikan oleh (PPIC)", "Diperiksa oleh (Purchasing)", "Disetujui oleh (Manager)"],
    "Quick projection of material requirements from an incoming order. MR = issue from warehouse, PR = purchase (shortage or non-stock).");
}

export function printSimulation(rec: SimRecord, db: Db): void {
  printHTML(simulationHTML(rec, db));
}
