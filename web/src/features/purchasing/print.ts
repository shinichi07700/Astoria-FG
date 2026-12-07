import { Engine } from "../../lib/engine";
import type { Db } from "../../lib/store/types";
import { docShell, printHTML, type InfoPair } from "../../ui/doc";

export function purchaseOrderHTML(poNo: string, db: Db): string {
  const esc = Engine.esc;
  const lines = db.purchaseOrders.filter((p) => p.poNo === poNo);
  if (!lines.length) return "";
  const first = lines[0];
  const total = lines.reduce((a, p) => a + (Number(p.qty) || 0) * (Number(p.unitPrice) || 0), 0);
  const info: InfoPair[] = [
    ["PO No", poNo], ["Supplier", first.supplier || "-"],
    ["ETA", first.eta || "-"], ["Status", first.status || "Open"],
    ["Lead time (days)", String(first.leadDays || 0)], ["Lines", String(lines.length)],
  ];
  let rows = "";
  lines.forEach((p, i) => {
    const amt = (Number(p.qty) || 0) * (Number(p.unitPrice) || 0);
    rows += `<tr><td class='c'>${i + 1}</td><td class='c'>${esc(p.materialCode)}</td>` +
      `<td>${esc(p.materialName)}</td><td class='r'>${Engine.fmtNum(p.qty)}</td>` +
      `<td class='c'>${esc(p.unit)}</td>` +
      `<td class='r'>${p.unitPrice ? Engine.fmtNum(p.unitPrice, 2) : "-"}</td>` +
      `<td class='r'>${amt ? Engine.fmtNum(amt, 2) : "-"}</td></tr>`;
  });
  const table = "<table class='lines'><tr><th style='width:5%'>No</th><th style='width:16%'>Material</th>" +
    "<th>Description</th><th style='width:12%'>Qty</th><th style='width:8%'>Unit</th>" +
    "<th style='width:14%'>Unit price</th><th style='width:15%'>Amount</th></tr>" + rows +
    `<tr><td colspan='6' class='r'><b>Total</b></td><td class='r'><b>${Engine.fmtNum(total, 2)}</b></td></tr></table>`;
  return docShell(db.meta, "PURCHASE ORDER (FR-PP-14)", info, table,
    ["Dibuat oleh (Purchasing)", "Diperiksa oleh (Manager)", "Disetujui oleh (Direktur)"],
    first.note ? `Note: ${esc(first.note)}` : "");
}

export function printPurchaseOrder(poNo: string, db: Db): void {
  const html = purchaseOrderHTML(poNo, db);
  if (html) printHTML(html);
}
