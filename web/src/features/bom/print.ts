import { Engine } from "../../lib/engine";
import type { Bom, BomItem, Db } from "../../lib/store/types";
import { docShell, printHTML, type InfoPair } from "../../ui/doc";

export function bomRows(bom: Bom): BomItem[] {
  return [...bom.items.filter((i) => i.section === "FORMULA"), ...bom.items.filter((i) => i.section === "KEMAS")];
}

export function bomTableHTML(bom: Bom, db: Db): string {
  const esc = Engine.esc;
  const nameOf = (code: string) => db.materials.find((m) => m.code === code)?.name ?? "";
  let n = 0;
  const row = (it: BomItem) => {
    n++;
    const name = nameOf(it.materialCode) || it.materialCode;
    return `<tr><td class='c'>${n}</td><td>${esc(name)}` +
      (it.note ? ` <i>(${esc(it.note)})</i>` : "") + "</td>" +
      `<td class='c'>${esc(it.materialCode)}</td>` +
      `<td class='r'>${Engine.fmtNum(it.qtyPerUnit)}</td><td class='c'>${esc(it.unit)}</td>` +
      `<td class='r'>${Engine.fmtNum(it.qtyPerBatch)}</td>` +
      `<td class='c'>${it.lossPct ? Engine.fmtNum(it.lossPct) : "-"}</td>` +
      `<td class='c'>${esc(it.supportedBy)}</td></tr>`;
  };
  let h = "<table class='lines'><tr>" +
    "<th style='width:4%'>No</th><th>Description</th><th style='width:11%'>Item Code</th>" +
    "<th style='width:9%'>Qty / Unit</th><th style='width:6%'>Unit</th><th style='width:10%'>Qty / Batch</th>" +
    "<th style='width:9%'>Loss %</th><th style='width:10%'>Supported by</th></tr>";
  const formula = bom.items.filter((i) => i.section === "FORMULA");
  const kemas = bom.items.filter((i) => i.section === "KEMAS");
  if (formula.length) {
    h += "<tr class='sec-row'><td colspan='8'>A. BULK / FORMULA MATERIALS - per batch " +
      `${esc(bom.batchSize || "-")} = ${Engine.fmtNum(bom.batchYield)} pcs (bulk code ${esc(bom.bulkCode || "-")})</td></tr>`;
    formula.forEach((it) => { h += row(it); });
  }
  if (kemas.length) {
    h += "<tr class='sec-row'><td colspan='8'>B. KEMAS / PACKAGING MATERIALS - per 1 pcs finish good</td></tr>";
    kemas.forEach((it) => { h += row(it); });
  }
  return h + "</table>";
}

export function bomPrintHTML(bom: Bom, db: Db): string {
  const fg = db.fgs.find((f) => f.id === bom.fgId);
  const info: InfoPair[] = [
    ["No BOM", bom.noBom], ["Date", bom.mulaiBerlaku],
    ["Customer", bom.customer || "-"], ["No Customer", bom.noCustomer || "-"],
    ["Product Description", fg ? fg.deskripsi : "-"], ["F/G Code", fg ? fg.kodeFG : "-"],
    ["Revision", String(bom.revision)], ["Status", bom.status],
  ];
  const note = "Complete material list: section A covers all raw materials consumed to produce the bulk (formula), " +
    "section B covers all packaging (kemas) components including auxiliary. Qty/Unit already includes stated loss. " +
    "Item codes are the codes used by finance in the Accurate system.";
  return docShell(db.meta, "BILL OF MATERIAL REQUEST", info, bomTableHTML(bom, db),
    ["Dibuat oleh (RND)", "Diperiksa oleh (PPIC)", "Disetujui oleh (QA)"], note);
}

export function printBom(bom: Bom, db: Db): void {
  printHTML(bomPrintHTML(bom, db));
}
