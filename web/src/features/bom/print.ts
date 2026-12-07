import { Engine } from "../../lib/engine";
import type { Bom, BomItem, Db } from "../../lib/store/types";

export interface PrintRow { item: BomItem; name: string }

export function bomPrintRows(bom: Bom, db: Db): PrintRow[] {
  const nameOf = (code: string) => db.materials.find((m) => m.code === code)?.name ?? code;
  return bom.items
    .map((item, index) => ({ item, index, name: nameOf(item.materialCode) }))
    .sort((a, b) => {
      const sa = a.item.section === "FORMULA" ? 0 : 1;
      const sb = b.item.section === "FORMULA" ? 0 : 1;
      return sa - sb || a.index - b.index;
    })
    .map(({ item, name }) => ({ item, name }));
}

export function bomPrintHTML(bom: Bom, db: Db): string {
  const esc = Engine.esc;
  const fg = db.fgs.find((f) => f.id === bom.fgId);
  const rows = bomPrintRows(bom, db).map(({ item, name }) => (
    `<tr><td>${esc(item.section)}</td><td>${esc(item.materialCode)}</td><td>${esc(name)}</td>` +
    `<td class='num'>${Engine.fmtNum(item.qtyPerUnit)}</td><td class='num'>${Engine.fmtNum(item.qtyPerBatch)}</td>` +
    `<td>${esc(item.unit)}</td><td>${esc(item.supportedBy)}</td><td class='num'>${Engine.fmtNum(item.lossPct)}</td>` +
    `<td>${esc(item.note)}</td></tr>`
  )).join("");
  const signs = ["Dibuat oleh", "Diperiksa oleh", "Disetujui oleh"].map((s) =>
    `<div class='sign-cell'><div>${esc(s)}</div><div class='sign-space'></div>` +
    `<div class='sign-line'>( &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; )</div></div>`,
  ).join("");
  return "<div class='doc'>" +
    "<table class='doc-head'><tr>" +
    `<td class='logo-cell' rowspan='2'><img src='${import.meta.env.BASE_URL}logo.png' alt='PT Astoria Prima' style='height:44px;width:auto'></td>` +
    `<td class='doc-co'>${esc(db.meta.company)}</td>` +
    "<td style='width:12%'><b>No Dokumen</b></td><td style='width:10%'><b>Revisi</b></td>" +
    "<td style='width:14%'><b>Mulai Berlaku</b></td><td style='width:12%'><b>Halaman</b></td>" +
    "</tr><tr>" +
    "<td class='doc-title'>BILL OF MATERIAL</td>" +
    `<td style='text-align:center'>${esc(bom.noBom)}</td><td style='text-align:center'>${bom.revision}</td>` +
    `<td style='text-align:center'>${esc(bom.mulaiBerlaku)}</td><td style='text-align:center'>1 dari 1</td>` +
    "</tr></table>" +
    "<table class='info' style='margin-top:8px'>" +
    `<tr><td class='lbl'>F/G Product Code</td><td>: ${esc(fg?.kodeFG || bom.fgId)}</td><td class='lbl' style='width:80px'>Customer</td><td>: ${esc(bom.customer)}</td></tr>` +
    `<tr><td class='lbl'>Product Description</td><td>: ${esc(fg?.deskripsi ?? "")}</td><td class='lbl'>No. Customer</td><td>: ${esc(bom.noCustomer)}</td></tr>` +
    `<tr><td class='lbl'>Bulk Code</td><td>: ${esc(bom.bulkCode)}</td><td class='lbl'>Batch Size</td><td>: ${esc(bom.batchSize)}</td></tr>` +
    `<tr><td class='lbl'>Batch Yield</td><td>: ${Engine.fmtNum(bom.batchYield)} pcs</td><td class='lbl'>Status</td><td>: ${esc(bom.status)}</td></tr>` +
    "</table>" +
    "<table class='tbl' style='margin-top:8px'><thead><tr>" +
    "<th>Section</th><th>Material Code</th><th>Description</th><th>Qty/unit</th><th>Qty/batch</th>" +
    "<th>Unit</th><th>Supported by</th><th>Loss %</th><th>Note</th></tr></thead>" +
    `<tbody>${rows}</tbody></table>` +
    `<div class='sign-block'>${signs}</div>` +
    `<div class='doc-foot'><span>${esc(db.meta.company)} - generated ${Engine.nowWIB()} WIB by ${esc(db.meta.user.name)}</span><span>Controlled document</span></div>` +
    "</div>";
}

export function printBom(bom: Bom, db: Db): void {
  const area = document.getElementById("print-area");
  if (!area) return;
  area.innerHTML = bomPrintHTML(bom, db);
  setTimeout(() => window.print(), 60);
}
