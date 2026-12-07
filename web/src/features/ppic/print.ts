import { Engine } from "../../lib/engine";
import type { NetPlan } from "../../lib/netting";
import type { Db } from "../../lib/store/types";
import { docShell, printHTML, type InfoPair } from "../../ui/doc";

export interface NettingRun {
  mode: "so" | "manual";
  soId: string;
  noSo: string;
  soStatus: string;
  customerId: string;
  fgId: string;
  fgCode: string;
  bomNo: string;
  bomRevision: number;
  bulkCode: string;
  deliveryDate: string;
  orderQty: number;
  bj: number;
  lossFactor: number;
  plan: NetPlan;
}

interface ColSpec<T> { label: string; w?: string; align?: "l" | "c" | "r"; get(row: T, i: number): string }

function linesTable<T>(cols: ColSpec<T>[], rows: T[]): string {
  const esc = Engine.esc;
  let html = "<table class='lines'><tr>";
  cols.forEach((c) => { html += `<th style='width:${c.w || "auto"}'>${esc(c.label)}</th>`; });
  html += "</tr>";
  rows.forEach((row, i) => {
    html += "<tr>";
    cols.forEach((c) => { html += `<td class='${c.align || "l"}'>${c.get(row, i)}</td>`; });
    html += "</tr>";
  });
  return html + "</table>";
}

const sourceOf = (run: NettingRun) => (run.mode === "so" ? run.noSo : "Manual what-if");

export function nettingPrHTML(run: NettingRun, db: Db): string {
  const esc = Engine.esc;
  const info: InfoPair[] = [
    ["Source", sourceOf(run)], ["Finish Good", run.fgCode],
    ["Delivery", run.deliveryDate || "-"], ["Bulk kg", Engine.fmtNum(run.plan.grossBulkKg)],
    ["PR lines", String(run.plan.prLines.length)], ["BOM", `${run.bomNo} rev ${run.bomRevision}`],
  ];
  const tbl = linesTable([
    { label: "No", w: "5%", align: "c", get: (_l, i) => String(i + 1) },
    { label: "Item Code", w: "14%", align: "c", get: (l) => esc(l.materialCode) },
    { label: "Description", get: (l) => esc(l.name) },
    { label: "Net", w: "10%", align: "r", get: (l) => Engine.fmtNum(l.net) },
    { label: "MOQ", w: "8%", align: "r", get: (l) => (l.moq ? Engine.fmtNum(l.moq) : "-") },
    { label: "Order Qty", w: "12%", align: "r", get: (l) => `<b>${Engine.fmtNum(l.orderQty)}</b>` },
    { label: "Unit", w: "7%", align: "c", get: (l) => esc(l.unit) },
    { label: "Required by", w: "12%", align: "c", get: (l) => esc(l.requiredBy || "-") },
  ], run.plan.prLines);
  return docShell(db.meta, "PURCHASE REQUEST (FR-PP-11)", info, tbl,
    ["Diminta oleh (PPIC)", "Diperiksa oleh (Purchasing)", "Disetujui oleh (Manager)"],
    "Astoria-supplied shortfalls from PPIC netting; order quantity is the net requirement rounded UP to the supplier MOQ.");
}

export function nettingCalloffHTML(run: NettingRun, db: Db): string {
  const esc = Engine.esc;
  const cust = db.customers.find((c) => c.id === run.customerId);
  const info: InfoPair[] = [
    ["Source", sourceOf(run)], ["Customer", cust?.name || "-"],
    ["Finish Good", run.fgCode], ["Delivery", run.deliveryDate || "-"],
    ["Call-off lines", String(run.plan.calloffLines.length)], ["BOM", `${run.bomNo} rev ${run.bomRevision}`],
  ];
  const tbl = linesTable([
    { label: "No", w: "6%", align: "c", get: (_l, i) => String(i + 1) },
    { label: "Item Code", w: "18%", align: "c", get: (l) => esc(l.materialCode) },
    { label: "Description", get: (l) => esc(l.name) },
    { label: "Qty", w: "14%", align: "r", get: (l) => `<b>${Engine.fmtNum(l.qty)}</b>` },
    { label: "Unit", w: "10%", align: "c", get: (l) => esc(l.unit) },
    { label: "Required by", w: "16%", align: "c", get: (l) => esc(l.requiredBy || "-") },
  ], run.plan.calloffLines);
  return docShell(db.meta, "CUSTOMER CALL-OFF INSTRUCTION", info, tbl,
    ["Dibuat oleh (PPIC)", "Diketahui oleh (Marketing)", "Disetujui oleh (Manager)"],
    "Customer-supplied components are never Astoria stock; required-by = delivery date minus the component lead time.");
}

export function nettingCampaignHTML(run: NettingRun, db: Db): string {
  const esc = Engine.esc;
  const info: InfoPair[] = [
    ["Source", sourceOf(run)], ["Finish Good", run.fgCode],
    ["Bulk code", run.bulkCode || "-"], ["Bulk kg", Engine.fmtNum(run.plan.grossBulkKg)],
    ["Batches", String(run.plan.campaign.batchCount)], ["Delivery", run.deliveryDate || "-"],
  ];
  const tbl = linesTable([
    { label: "Batch #", w: "12%", align: "c", get: (_l, i) => String(i + 1) },
    { label: "Mixer", get: (l) => esc(l.mixerName || l.mixerId) },
    { label: "Vessel", w: "24%", get: (l) => esc(l.vessel || "-") },
    { label: "Capacity kg", w: "16%", align: "r", get: (l) => Engine.fmtNum(l.capacityKg, 0) },
    { label: "Planned kg", w: "16%", align: "r", get: (l) => `<b>${Engine.fmtNum(l.plannedKg)}</b>` },
  ], run.plan.campaign.batches);
  return docShell(db.meta, "BULK CAMPAIGN WORK ORDER (lot plan)", info, tbl,
    ["Direncanakan oleh (PPIC)", "Diperiksa oleh (Production)", "Disetujui oleh (Manager)"],
    "Mixer-sized batches minimising the batch count; the largest vessel runs full batches and the remainder is right-sized.");
}

export type NettingDoc = "pr" | "calloff" | "campaign";

export function printNettingDoc(kind: NettingDoc, run: NettingRun, db: Db): void {
  const html = kind === "pr" ? nettingPrHTML(run, db)
    : kind === "calloff" ? nettingCalloffHTML(run, db)
      : nettingCampaignHTML(run, db);
  printHTML(html);
}
