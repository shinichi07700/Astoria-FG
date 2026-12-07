import { Engine } from "../../lib/engine";
import type { Db, SalesOrder } from "../../lib/store/types";
import { docShell, printHTML, type InfoPair } from "../../ui/doc";

export function salesOrderHTML(order: SalesOrder, db: Db): string {
  const esc = Engine.esc;
  const customer = db.customers.find((c) => c.id === order.customerId);
  const fg = db.fgs.find((f) => f.id === order.fgId);
  const info: InfoPair[] = [
    ["No SO", order.noSo], ["Status", order.status || "Draft"],
    ["Customer", customer?.name ?? order.customerId ?? "-"], ["Delivery date", order.deliveryDate || "-"],
    ["F/G Code", order.kodeBarang || "-"], ["Created by", order.createdBy || "-"],
  ];
  const table = "<table class='lines'><tr><th style='width:6%'>No</th><th style='width:20%'>F/G Code</th>" +
    "<th>Product Description</th><th style='width:14%'>Order Qty (pcs)</th></tr>" +
    `<tr><td class='c'>1</td><td class='c'>${esc(fg?.kodeFG ?? (order.fgId || "-"))}</td>` +
    `<td>${esc(fg?.deskripsi ?? "")}</td>` +
    `<td class='r'><b>${Engine.fmtNum(order.orderQty, 0)}</b></td></tr></table>`;
  return docShell(
    db.meta,
    "SALES ORDER (FR-MK-03)",
    info,
    table,
    ["Dibuat oleh (Marketing)", "Diperiksa oleh (PPIC)", "Disetujui oleh (Manager)"],
    order.note ? `Note: ${esc(order.note)}` : "",
  );
}

export function printSalesOrder(order: SalesOrder, db: Db): void {
  printHTML(salesOrderHTML(order, db));
}
