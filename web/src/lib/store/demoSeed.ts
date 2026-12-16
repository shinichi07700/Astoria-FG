import { Engine } from "../engine";
import { Netting, type NetInput } from "../netting";
import { createRbac } from "../rbac";
import type { StagingPick, StoreApi } from "./createStore";
import type {
  Bom, Customer, Material, Mixer, PurchaseReq, SalesOrder, Supplier,
} from "./types";

export const DEMO_FG = "MSLSKLQ001A01";   /* Marieskinlian Glowing Skin Toner 100 ml */
export const CUST_ID = "CUST-DEMO-MARIESKIN";
export const ORDER_QTY = 9500;            /* pcs */

const NETTO = 0.1;      /* kg per unit (100 ml toner) */
const BJ = 1;           /* toner formula master is neutral density (BJ 1) */
const LOSS = 0.03;      /* 3% bulk process loss */
const YIELD_PCS = 9310; /* packed yield -> rendemen 98% (inside the 95-100% band) */
const REJECTS = 190;
const BATCH_LOT = "BATCH-DEMO-001";

const SUPPLIERS: Supplier[] = [
  { id: "SUP-DEMO-CHEM", category: "RM-INT", name: "PT Chemindo Nusantara", pic: "Andi", contact: "021-555-0101 / andi@chemindo.co.id", terms: "Net 30", address: "Kawasan Industri MM2100, Cikarang Barat, Bekasi" },
  { id: "SUP-DEMO-BASF", category: "RM-IMP", name: "BASF South East Asia Pte Ltd", pic: "Wijaya", contact: "021-555-0202 / wijaya@basf-sea.com", terms: "Net 45", address: "Menara BCA, Jl. MH Thamrin No.1, Jakarta Pusat" },
  { id: "SUP-DEMO-KEMAS", category: "PKG-INT", name: "PT Kemasindo Prima", pic: "Sari", contact: "021-555-0303 / sari@kemasindo.co.id", terms: "Net 30", address: "Jl. Raya Serpong KM 7, Tangerang Selatan" },
];

const MAT_ENRICH: Record<string, { links: { sup: string; moq: number; lead: number }[] }> = {
  "RM-1001": { links: [{ sup: "SUP-DEMO-CHEM", moq: 25, lead: 7 }] },
  "RM-1002": { links: [{ sup: "SUP-DEMO-CHEM", moq: 25, lead: 7 }] },
  "RM-1003": { links: [{ sup: "SUP-DEMO-BASF", moq: 5, lead: 30 }, { sup: "SUP-DEMO-CHEM", moq: 25, lead: 7 }] },
  "RM-1004": { links: [{ sup: "SUP-DEMO-CHEM", moq: 25, lead: 7 }] },
  "RM-1005": { links: [{ sup: "SUP-DEMO-BASF", moq: 5, lead: 30 }, { sup: "SUP-DEMO-CHEM", moq: 10, lead: 14 }] },
  "RM-1006": { links: [{ sup: "SUP-DEMO-BASF", moq: 1, lead: 30 }] },
  "RM-1007": { links: [{ sup: "SUP-DEMO-BASF", moq: 1, lead: 30 }] },
  "RM-1008": { links: [{ sup: "SUP-DEMO-CHEM", moq: 5, lead: 7 }] },
  "RM-1009": { links: [{ sup: "SUP-DEMO-BASF", moq: 5, lead: 30 }] },
  "20200001": { links: [{ sup: "SUP-DEMO-KEMAS", moq: 1000, lead: 14 }] },
  "20010004": { links: [{ sup: "SUP-DEMO-KEMAS", moq: 100, lead: 10 }] },
  "20010002": { links: [{ sup: "SUP-DEMO-KEMAS", moq: 10, lead: 10 }] },
};

/* Faithful copy of the PPIC view's BOM -> Netting.plan mapper, so the demo
   walks the exact same maths the live page does. A legacy BOM without a
   stored pct column falls back to the batch-weight ratio (BOM-0001 does). */
function buildPlanInput(inp: {
  bom: Bom;
  orderQty: number;
  nettoPerUnit: number;
  bj: number;
  lossFactor: number;
  deliveryDate: string;
  materials: Material[];
  mixers: Mixer[];
  allocated: (code: string) => number;
}): NetInput {
  const matMap: Record<string, Material> = {};
  inp.materials.forEach((m) => { matMap[m.code] = m; });
  function mi(code: string, unit: string) {
    const m = matMap[code];
    return {
      name: m?.name || `(unknown ${code})`,
      unit: unit || m?.unit || "",
      soh: Number(m?.stockQty) || 0,
      allocated: inp.allocated(code),
      moq: Number(m?.moq) || 0,
      leadDays: Number(m?.leadDays) || 0,
    };
  }
  const items = inp.bom.items || [];
  const fItems = items.filter((it) => it.section === "FORMULA");
  const kItems = items.filter((it) => it.section === "KEMAS");
  const pctSum = fItems.reduce((a, it) => a + (Number(it.pct) || 0), 0);
  const batchSum = fItems.reduce((a, it) => a + (Number(it.qtyPerBatch) || 0), 0);
  const useStored = Math.abs(pctSum - 100) < 0.5;
  const formulaLines = fItems.map((it) => {
    const info = mi(it.materialCode, it.unit);
    const pct = useStored
      ? (Number(it.pct) || 0)
      : (batchSum > 0 ? (Number(it.qtyPerBatch) || 0) / batchSum * 100 : 0);
    return {
      materialCode: it.materialCode, name: info.name, unit: info.unit || "gr",
      pct, lossPct: Number(it.lossPct) || 0, supportedBy: it.supportedBy || "Astoria",
      soh: info.soh, allocated: info.allocated, moq: info.moq, leadDays: info.leadDays,
    };
  });
  const packagingLines = kItems.map((it) => {
    const info = mi(it.materialCode, it.unit);
    return {
      materialCode: it.materialCode, name: info.name, unit: info.unit || "pcs",
      qtyPerUnit: Number(it.qtyPerUnit) || 0, scrapPct: Number(it.lossPct) || 0,
      supportedBy: it.supportedBy || "Astoria",
      soh: info.soh, allocated: info.allocated, moq: info.moq, leadDays: info.leadDays,
    };
  });
  return {
    orderQty: inp.orderQty, nettoPerUnit: inp.nettoPerUnit, bj: inp.bj, lossFactor: inp.lossFactor,
    deliveryDate: inp.deliveryDate, formulaLines, packagingLines, mixers: inp.mixers,
  };
}

export interface DemoResult {
  alreadyLoaded: boolean;
  ok?: boolean;
  soNo?: string;
  packWoNo?: string;
  releaseNo?: string;
  message: string;
}

export function buildDemoPipeline(store: StoreApi): DemoResult {
  const db = store.get();
  if (!createRbac(db.meta.user.role).isAdmin()) {
    throw new Error("Load the demo pipeline as Admin - the chain signs off every department's state machine.");
  }
  if (db.meta.demoLoaded) {
    return { alreadyLoaded: true, message: "Demo pipeline is already loaded - use 'Reset to sample data' first, then reload it." };
  }

  const fg = store.fgById(DEMO_FG);
  const bom = store.bomByFg(DEMO_FG);
  if (!fg || !bom) throw new Error("Demo product or its BOM is missing - 'Reset to sample data', then retry.");
  if (!db.mixers || !db.mixers.length) throw new Error("No mixers in the catalogue - the lot plan cannot be sized.");

  const today = Engine.todayISO();
  const delivery = Netting.addDays(today, 30);

  /* ---- 1. Master Customer ---- */
  const cust: Customer = {
    id: CUST_ID, name: "PT Marieskinlian Indonesia",
    address: "Jl. Gatot Subroto Kav. 31, Jakarta Selatan",
    pic: "Rina Marlina", contact: "021-555-0909 / rina@marieskinlian.co.id", email: "rina@marieskinlian.co.id", sales: "", salesIds: [], terms: "Net 30",
  };
  store.saveMaster("customer", cust, !store.customerById(CUST_ID), CUST_ID);

  /* ---- 2. Master Suppliers + link the raw & related materials ---- */
  SUPPLIERS.forEach((s) => { store.saveMaster("supplier", s, !store.supplierById(s.id), s.id); });
  const mm = store.matMap();
  let linked = 0;
  Object.keys(MAT_ENRICH).forEach((code) => {
    const m = mm[code];
    if (!m) return;
    const e = MAT_ENRICH[code];
    const links = (e.links || []).map((lk) => ({ supplierId: lk.sup, moq: lk.moq || 0, leadDays: lk.lead || 0 }));
    const primary = links[0] || { supplierId: "", moq: 0, leadDays: 0 };
    const sup = primary.supplierId ? store.supplierById(primary.supplierId) : null;
    store.saveMaterial({
      ...m,
      supplierLinks: links,
      supplierId: primary.supplierId || "",
      supplier: sup ? sup.name : (m.supplier || ""),
      moq: primary.moq || 0,
      leadDays: primary.leadDays || 0,
    }, false, code);
    linked += 1;
  });

  /* ---- 3. Confirmed Sales Order (Marketing) ---- */
  const so: SalesOrder = {
    id: store.uid("SO"), noSo: Engine.noRequest("SO", store.nextSeq("so"), today),
    customerId: CUST_ID, fgId: DEMO_FG, kodeBarang: "MSK-TONER-100ML",
    nettoPerUnit: NETTO, orderQty: ORDER_QTY, deliveryDate: delivery,
    status: "Draft", note: "Demo pipeline order", createdBy: "marketing@astoriaprima.co.id",
  };
  store.saveSalesOrder(so, true, null);
  store.transitionSO(so.id, "Confirmed");

  /* ---- 4. PPIC netting -> PR + call-off + campaign bulk batch ---- */
  const plan = Netting.plan(buildPlanInput({
    bom, orderQty: ORDER_QTY, nettoPerUnit: NETTO, bj: BJ, lossFactor: LOSS, deliveryDate: delivery,
    materials: db.materials, mixers: db.mixers, allocated: store.allocatedOf,
  }));
  const ppic = store.savePpicRun({
    soId: so.id, noSo: so.noSo, fgId: DEMO_FG, customerId: CUST_ID,
    bulkCode: bom.bulkCode || "", deliveryDate: delivery, date: today,
    prLines: plan.prLines, calloffLines: plan.calloffLines, batches: plan.campaign.batches,
  });

  /* ---- 5. Purchase Orders, one per supplier (Purchasing) ---- */
  const openPrs = db.purchaseReqs.filter((r) => String(r.soId) === String(so.id) && r.status === "Open");
  const bySup: Record<string, PurchaseReq[]> = {};
  openPrs.forEach((r) => {
    const k = r.supplierId || "_none";
    (bySup[k] = bySup[k] || []).push(r);
  });
  const poNos: string[] = [];
  let poLines = 0;
  Object.keys(bySup).forEach((sid) => {
    const prs = bySup[sid];
    const sup = sid === "_none" ? null : store.supplierById(sid);
    const prices: Record<string, number> = {};
    prs.forEach((r) => { prices[r.id] = 0; });
    const res = store.createPoFromPr(prs.map((r) => r.id), {
      supplierId: sup ? sup.id : "", supplier: sup ? sup.name : "",
      eta: delivery, prices, date: today, note: "Demo purchase order",
    });
    poNos.push(res.poNo);
    poLines += res.count;
  });

  /* ---- 6. Receive each PO line, then QA-release the lot ---- */
  db.purchaseOrders.filter((p) => poNos.indexOf(p.poNo) >= 0).forEach((po) => {
    const lot = store.receivePoLine(po.id, {
      qty: po.qty, lotNo: "LOT-" + po.materialCode + "-DEMO", receivedAt: today,
      coaRef: "COA-DEMO-" + po.materialCode, halalRef: "HALAL-DEMO", msdsRef: "MSDS-DEMO",
      expiry: Netting.addDays(today, 720), note: "Demo goods receipt",
    });
    if (lot) store.setLotStatus(lot.id, "Released");
  });

  /* ---- 7. Bulk mixing: clearance -> staging -> BMR phases -> BTIP ---- */
  const bulkWo = db.workOrdersBulk.filter((w) => String(w.soId) === String(so.id))[0] ?? null;
  let staged = 0;
  if (bulkWo) {
    const lcBulk = store.createLineClearance({
      clearanceType: "FR-QA-21", woType: "Bulk", woId: bulkWo.id, woRef: bulkWo.woNo,
      campaignNo: bulkWo.campaignNo, date: today, note: "Demo bulk line clearance",
      checklist: [
        { item: "Mixing line cleaned & cleared", ok: true, note: "" },
        { item: "No previous product or labels on the line", ok: true, note: "" },
        { item: "Weighing scale & homogenizer calibrated", ok: true, note: "" },
        { item: "BMR / formula sheet available", ok: true, note: "" },
      ],
    });
    store.setClearanceStatus(lcBulk.id, "Passed");
    store.transitionBulkWo(bulkWo.id, "Released");

    /* weigh & dispense the formula materials that have Released lots */
    const plannedKg = Number(bulkWo.plannedKg) || 0;
    const picks: StagingPick[] = [];
    plan.formula.forEach((l) => {
      const req = Engine.round4(plannedKg * (Number(l.pct) || 0) / 100);
      if (req <= 0) return;
      store.fefoPick(l.materialCode, req).picks.forEach((p) => { picks.push(p); });
    });
    if (picks.length) {
      store.createStaging({ date: today, docType: "FR-PP-01", woId: bulkWo.id, campaignNo: bulkWo.campaignNo, fgId: DEMO_FG, picks });
      db.stagings.filter((s) => String(s.woId) === String(bulkWo.id) && s.status === "Reserved")
        .forEach((s) => { store.dispenseStaging(s.id, "warehouse@astoriaprima.co.id"); staged += 1; });
    }

    store.transitionBulkWo(bulkWo.id, "InProgress");

    /* two BMR phase rows, theoretical = actual (a clean demo run) */
    function pctOf(code: string) {
      const l = plan.formula.find((x) => x.materialCode === code);
      return l ? (Number(l.pct) || 0) : 0;
    }
    [
      { no: 1, name: "Phase 1 - Demineralized water base", code: "RM-1001" },
      { no: 2, name: "Phase 2 - Actives, preservative & fragrance", code: "RM-1009" },
    ].forEach((ph) => {
      const theo = Engine.round4(plannedKg * pctOf(ph.code) / 100);
      store.saveBulkPhase({
        id: store.uid("PH"), woId: bulkWo.id, phaseNo: ph.no, phaseName: ph.name,
        materialCode: ph.code, materialName: (store.matMap()[ph.code] || {}).name || "",
        theoreticalKg: theo, actualKg: theo, vessel: "Himix 1000", homogenizerHz: 35, temperatureC: 28,
        startedAt: Engine.nowWIB(), endedAt: Engine.nowWIB(), operator: "production@astoriaprima.co.id", note: "Demo BMR phase",
      }, true, null);
    });

    store.transitionBulkWo(bulkWo.id, "Done");

    const btip = store.createBtipTransfer({
      woId: bulkWo.id, campaignNo: bulkWo.campaignNo, fromVessel: "Himix 1000", toHopper: "Packing Hopper A",
      bulkCode: bom.bulkCode || "", qty: plannedKg, uom: "Kg",
      transferredBy: "production@astoriaprima.co.id", qaBy: "qa@astoriaprima.co.id", date: today, note: "Demo BTIP",
    });
    btip.status = "Confirmed";
    store.saveBtipTransfer(btip, false, btip.id);
  }

  /* ---- 8. Packing: WO -> clearance -> yield -> Done ---- */
  let pack = store.createPackWo({
    campaignNo: bulkWo ? bulkWo.campaignNo : "", soId: so.id, fgId: DEMO_FG,
    bulkWoId: bulkWo ? bulkWo.id : "", bulkCode: bom.bulkCode || "",
    theoreticalOutput: ORDER_QTY, outputUnit: "pcs", date: today, note: "Demo packing work order",
  });
  const lcPack = store.createLineClearance({
    clearanceType: "FR-QA-22", woType: "Pack", woId: pack.id, woRef: pack.woNo,
    campaignNo: pack.campaignNo, date: today, note: "Demo packing line clearance",
    checklist: [
      { item: "Packing line cleared of previous product", ok: true, note: "" },
      { item: "Correct artwork, labels & carton on the line", ok: true, note: "" },
      { item: "Inkjet batch no. & expiry verified", ok: true, note: "" },
      { item: "Fill-weight scale calibrated", ok: true, note: "" },
    ],
  });
  store.setClearanceStatus(lcPack.id, "Passed");
  store.transitionPackWo(pack.id, "Released");
  store.transitionPackWo(pack.id, "InProgress");
  pack = store.packWoById(pack.id) || pack;
  pack.actualYield = YIELD_PCS;
  pack.rejects = REJECTS;
  store.saveWorkOrderPack(pack, false, pack.id);
  store.transitionPackWo(pack.id, "Done");

  /* ---- 9. Final release (FR-QC-06) -> Approved ---- */
  const rel = store.createRelease({
    woPackId: pack.id, fgId: DEMO_FG, campaignNo: pack.campaignNo, batchLot: BATCH_LOT,
    qaCopy: "QA release copy - demo", qcCopy: "QC certificate - demo", date: today, note: "Demo final release",
  });
  store.setReleaseDisposition(rel.id, "Approved");

  /* ---- 10. Mark + self-check + persist ---- */
  Object.assign(db.meta, {
    demoLoaded: true, demoSoId: so.id, demoFgId: DEMO_FG, demoPackWoId: pack.id,
  });

  const packNow = store.packWoById(pack.id) || pack;
  const ok = packNow.status === "Done"
    && store.releaseApproved(packNow.id)
    && store.soById(so.id)?.status === "Confirmed";
  store.audit("CREATE", "Demo pipeline",
    (ok ? "Loaded" : "Loaded (INCOMPLETE)") + " end-to-end sample for " + fg.kodeFG + " - SO " + so.noSo +
    ", " + ppic.prCount + " PR / " + ppic.calloffCount + " call-off / " + ppic.woCount + " bulk batch, " +
    poLines + " PO line(s), " + (packNow.woNo || pack.id) + " [" + packNow.status + "] rendemen " +
    Engine.fmtNum(packNow.rendemenPct, 2) + "%, release " + rel.releaseNo + " Approved");
  store.save();

  return {
    alreadyLoaded: false, ok, soNo: so.noSo, packWoNo: packNow.woNo, releaseNo: rel.releaseNo,
    message: (ok ? "Demo pipeline loaded" : "Demo pipeline loaded but INCOMPLETE - check the audit log") +
      " for " + fg.kodeFG + ": SO " + so.noSo + " (" + Engine.fmtNum(ORDER_QTY, 0) + " pcs, Confirmed), " +
      ppic.prCount + " PR + " + ppic.calloffCount + " call-off + " + ppic.woCount + " bulk batch, " +
      poNos.length + " PO (" + poLines + " line(s)) received & QA-released, " + staged + " staging line(s) dispensed, " +
      (bulkWo ? "bulk " + bulkWo.woNo + " Done + BTIP Confirmed, " : "") +
      "pack " + (packNow.woNo || "") + " Done (rendemen " + Engine.fmtNum(packNow.rendemenPct, 2) + "%), release " + rel.releaseNo + " APPROVED. " +
      linked + " materials linked to " + SUPPLIERS.length + " suppliers. " +
      "You can now raise the FG receipt (FR-PR-02) and the Surat Jalan live.",
  };
}
