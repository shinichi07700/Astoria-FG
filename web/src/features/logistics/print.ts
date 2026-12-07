import { Engine } from "../../lib/engine";
import type { Db } from "../../lib/store/types";
import { docShell, printHTML, type InfoPair } from "../../ui/doc";

export function fgReceiptHTML(receiptNo: string, db: Db): string {
  const esc = Engine.esc;
  const r = db.fgReceipts.find((x) => x.receiptNo === receiptNo);
  if (!r) return "";
  const pack = r.woPackId ? db.workOrdersPack.find((w) => String(w.id) === String(r.woPackId)) : null;
  const rel = r.releaseId ? db.releases.find((x) => String(x.id) === String(r.releaseId)) : null;
  const info: InfoPair[] = [
    ["Receipt No (FR-PR-02)", r.receiptNo], ["Finish Good", r.kodeFg || r.fgId],
    ["Batch / Lot", r.batchLot || "-"], ["Campaign", r.campaignNo || "-"],
    ["Qty received", Engine.fmtNum(r.qty, 0) + " " + (r.uom || "pcs")], ["Expiry", r.expiry || "-"],
    ["Source pack WO", pack ? pack.woNo : "-"],
    ["Release (FR-QC-06)", rel ? (rel.releaseNo + " - " + rel.disposition) : "-"],
    ["Received by", r.receivedBy || "-"], ["Received at", r.receivedAt || "-"],
  ];
  const rows = r.backflush.map((b, i) =>
    `<tr><td class='c'>${i + 1}</td><td class='c'>${esc(b.materialCode)}</td>` +
    `<td>${esc(b.materialName)}</td><td class='c'>${esc(b.section)}</td>` +
    `<td class='r'>${Engine.fmtNum(b.required)}</td><td class='r'>${Engine.fmtNum(b.dispensed)}</td>` +
    `<td class='r'>${Engine.fmtNum(b.issued || 0)}</td><td class='r'>${Engine.fmtNum(b.short || 0)}</td>` +
    `<td class='c'>${esc(b.uom)}</td></tr>`,
  ).join("");
  const table = "<table class='lines'><tr><th style='width:5%'>No</th><th style='width:14%'>Material</th>" +
    "<th>Description</th><th style='width:10%'>Section</th><th style='width:10%'>Required</th>" +
    "<th style='width:9%'>Staged</th><th style='width:9%'>Issued</th><th style='width:8%'>Short</th>" +
    "<th style='width:8%'>UoM</th></tr>" +
    (rows || "<tr><td colspan='9' class='c'>No component backflushed.</td></tr>") + "</table>";
  return docShell(db.meta, "FINISHED GOODS RECEIPT (FR-PR-02)", info, table,
    ["Diterima oleh (Warehouse)", "Diperiksa oleh (QA)", "Disetujui oleh (PPIC)"],
    "Received into the Kartu Stock Barang Jadi; component lots backflushed FEFO net of staging already dispensed.");
}

export function suratJalanHTML(sjNo: string, db: Db): string {
  const esc = Engine.esc;
  const d = db.deliveryOrders.find((x) => x.sjNo === sjNo);
  if (!d) return "";
  const so = d.soId ? db.salesOrders.find((x) => String(x.id) === String(d.soId)) : null;
  const lines = db.deliveryLines
    .filter((l) => String(l.doId) === String(d.id))
    .slice()
    .reverse();
  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0), 0);
  const info: InfoPair[] = [
    ["Surat Jalan No", d.sjNo], ["Sales Order", so ? so.noSo : (d.soId || "-")],
    ["Customer", d.customerName || "-"], ["Finish Good", d.kodeFg || d.fgId],
    ["Total qty", Engine.fmtNum(total, 0) + " pcs"], ["Vehicle", d.vehicle || "-"],
    ["Driver", d.driver || "-"], ["Status", d.status],
    ["Delivered at", d.deliveredAt || "-"], ["Date", Engine.todayISO()],
  ];
  const rows = lines.map((l, i) =>
    `<tr><td class='c'>${i + 1}</td><td class='c'>${esc(l.batchLot || "-")}</td>` +
    `<td class='c'>${esc(l.kodeFg)}</td><td class='r'>${Engine.fmtNum(l.qty, 0)}</td>` +
    `<td class='c'>${esc(l.uom || "pcs")}</td></tr>`,
  ).join("");
  const table = "<table class='lines'><tr><th style='width:8%'>No</th><th style='width:32%'>Batch / Lot</th>" +
    "<th style='width:30%'>Kode FG</th><th style='width:18%'>Qty</th><th style='width:12%'>UoM</th></tr>" +
    (rows || "<tr><td colspan='5' class='c'>No pick line.</td></tr>") + "</table>";
  return docShell(db.meta, "SURAT JALAN / DELIVERY ORDER", info, table,
    ["Dikirim oleh (Warehouse)", "Diperiksa oleh (Expedisi)", "Diterima oleh (Customer)"],
    "Goods shipped against the sales order above; FG stock drawn down FIFO on closure.");
}

export function printFgReceipt(receiptNo: string, db: Db): void {
  const html = fgReceiptHTML(receiptNo, db);
  if (html) printHTML(html);
}

export function printSuratJalan(sjNo: string, db: Db): void {
  const html = suratJalanHTML(sjNo, db);
  if (html) printHTML(html);
}
