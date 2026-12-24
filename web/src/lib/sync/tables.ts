import type { Db } from "../store/types";
import type { SyncChild, SyncTable } from "./types";
import {
  normalizePrintPositions, normalizeVariants, parseRevisi,
} from "../../features/packagings/normalize";

type Row = Record<string, unknown>;
const str = (v: unknown) => (v == null ? "" : String(v));
const num = (v: unknown) => Number(v) || 0;
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const nullable = (v: unknown) => (v === "" || v == null ? null : v);

export interface StoreChild extends SyncChild { order?: string }
export interface StoreTable extends SyncTable {
  key: string;
  store: string;
  fromRow(row: Row): Row;
  nest?(db: Db, rows: Record<string, Row[]>): void;
  children?: StoreChild[];
}

function fgRow(f: Row): Row {
  return {
    id: f.id, ffs: f.ffs, fps: f.fps, deskripsi: str(f.deskripsi),
    kode_na: str(f.kodeNA), tgl_expire: str(f.tglExpire), discontinue: !!f.discontinue,
    kode_fg: str(f.kodeFG), status: str(f.status), diubah_oleh: str(f.diubahOleh), waktu_update: str(f.waktuUpdate),
    brand_id: nullable(f.brandId), formula_id: nullable(f.formulaId), packaging_id: nullable(f.packagingId),
    app: str(f.app), form: str(f.form), seq: num(f.seq), size_letter: str(f.sizeLetter),
    netto_ml: num(f.nettoMl), rev: num(f.rev), legacy_code: str(f.legacyCode),
  };
}
function fgFrom(r: Row): Row {
  return {
    id: r.id, ffs: r.ffs, fps: r.fps, deskripsi: r.deskripsi, kodeNA: r.kode_na, tglExpire: r.tgl_expire,
    discontinue: !!r.discontinue, diubahOleh: r.diubah_oleh, waktuUpdate: r.waktu_update,
    kodeFG: r.kode_fg, status: r.status, brandId: str(r.brand_id), formulaId: str(r.formula_id),
    packagingId: str(r.packaging_id), app: str(r.app), form: str(r.form), seq: num(r.seq),
    sizeLetter: str(r.size_letter), nettoMl: num(r.netto_ml), rev: num(r.rev), legacyCode: str(r.legacy_code),
  };
}
function matRow(m: Row): Row {
  return {
    code: m.code, name: m.name, category: m.category, unit: m.unit,
    stock_qty: num(m.stockQty), stocked: m.stocked !== false, supplier: str(m.supplier),
    moq: num(m.moq), lead_days: num(m.leadDays), supplier_id: nullable(m.supplierId),
    supplier_links: arr(m.supplierLinks),
    sediaan: str(m.sediaan), appearance: str(m.appearance), remark: str(m.remark),
  };
}
function matFrom(r: Row): Row {
  const links = arr<{ supplierId: string; moq: number; leadDays: number }>(r.supplier_links);
  const primary = (links[0] ?? {}) as { supplierId?: string; moq?: number; leadDays?: number };
  return {
    code: r.code, name: r.name, category: r.category, unit: r.unit,
    stockQty: num(r.stock_qty), stocked: !!r.stocked, supplier: str(r.supplier),
    supplierId: primary.supplierId || str(r.supplier_id),
    moq: num(primary.moq) || num(r.moq), leadDays: num(primary.leadDays) || num(r.lead_days),
    supplierLinks: links,
    sediaan: str(r.sediaan), appearance: str(r.appearance), remark: str(r.remark),
  };
}
function formulaRow(f: Row): Row {
  return {
    id: f.id, kategori: str(f.kategori), customer_id: nullable(f.customerId), urutan: num(f.urutan),
    bj: num(f.bj) || 1, ph_min: nullable(f.phMin), ph_max: nullable(f.phMax), viscosity: str(f.viscosity),
    stab_tk: str(f.stabTk) || "-", stab_tkul: str(f.stabTkul) || "-", stab_t50: str(f.stabT50) || "-",
    stab_tm: str(f.stabTm) || "-", note: str(f.note), lines: arr(f.lines),
    product_name: str(f.productName), variant: str(f.variant), pdr_no: str(f.pdrNo),
    special_handling: arr(f.specialHandling), dosage_form: str(f.dosageForm),
    formulator_id: nullable(f.formulatorId),
  };
}
function formulaFrom(r: Row): Row {
  return {
    id: r.id, kategori: r.kategori, customerId: str(r.customer_id), urutan: num(r.urutan),
    bj: num(r.bj) || 1, phMin: r.ph_min == null ? "" : num(r.ph_min), phMax: r.ph_max == null ? "" : num(r.ph_max),
    viscosity: str(r.viscosity), stabTk: str(r.stab_tk), stabTkul: str(r.stab_tkul),
    stabT50: str(r.stab_t50), stabTm: str(r.stab_tm), productName: str(r.product_name),
    variant: str(r.variant), pdrNo: str(r.pdr_no), specialHandling: arr(r.special_handling),
    dosageForm: str(r.dosage_form), formulatorId: str(r.formulator_id), note: str(r.note), lines: arr(r.lines),
  };
}
function labRow(r: Row): Row {
  return {
    id: r.id, ph_result: r.phResult == null ? null : num(r.phResult), viscosity: str(r.viscosity),
    bj: r.bj == null ? null : num(r.bj), appearance: str(r.appearance), odor: str(r.odor),
    tpc: str(r.tpc), ym: str(r.ym), test_date: str(r.testDate), lab_ref: str(r.labRef),
    analyst: str(r.analyst), note: str(r.note), status: str(r.status) || "Draft",
    updated: str(r.updated), by: str(r.by), specs: arr(r.specs), expiry: str(r.expiry),
    spr_ref: str(r.sprRef), storage_temp: str(r.storageTemp),
  };
}
function labFrom(r: Row): Row {
  return {
    id: r.id, phResult: r.ph_result == null ? null : num(r.ph_result), viscosity: str(r.viscosity),
    bj: r.bj == null ? null : num(r.bj), appearance: str(r.appearance), odor: str(r.odor),
    tpc: str(r.tpc), ym: str(r.ym), testDate: str(r.test_date), labRef: str(r.lab_ref),
    analyst: str(r.analyst), specs: arr(r.specs), expiry: str(r.expiry), sprRef: str(r.spr_ref),
    storageTemp: str(r.storage_temp), note: str(r.note), status: str(r.status) || "Draft",
    updated: str(r.updated), by: str(r.by),
  };
}
function stabRow(r: Row): Row {
  return {
    id: r.id, start_date: str(r.startDate), protocol: str(r.protocol),
    weeks_total: num(r.weeksTotal), weeks_observed: num(r.weeksObserved), obs: arr(r.obs),
    note: str(r.note), status: str(r.status) || "Draft", updated: str(r.updated), by: str(r.by),
    panel_ref: str(r.panelRef), micro_ref: str(r.microRef), compat_ref: str(r.compatRef), stab_ref: str(r.stabRef),
  };
}
function stabFrom(r: Row): Row {
  return {
    id: r.id, startDate: str(r.start_date), protocol: str(r.protocol), weeksTotal: num(r.weeks_total),
    weeksObserved: num(r.weeks_observed), obs: arr(r.obs), panelRef: str(r.panel_ref),
    microRef: str(r.micro_ref), compatRef: str(r.compat_ref), stabRef: str(r.stab_ref),
    note: str(r.note), status: str(r.status) || "Draft", updated: str(r.updated), by: str(r.by),
  };
}
function machineRow(r: Row): Row {
  return {
    id: r.id, mixer_id: str(r.mixerId), mixer_name: str(r.mixerName), vessel: str(r.vessel),
    phases: arr(r.phases), vacuum: str(r.vacuum), note: str(r.note),
    status: str(r.status) || "Draft", updated: str(r.updated), by: str(r.by), equipment: arr(r.equipment),
  };
}
function machineFrom(r: Row): Row {
  return {
    id: r.id, mixerId: str(r.mixer_id), mixerName: str(r.mixer_name), vessel: str(r.vessel),
    phases: arr(r.phases), equipment: arr(r.equipment), vacuum: str(r.vacuum), note: str(r.note),
    status: str(r.status) || "Draft", updated: str(r.updated), by: str(r.by),
  };
}
function packRow(p: Row): Row {
  return {
    id: p.id, customer_id: nullable(p.customerId), urutan_varian: num(p.urutanVarian),
    inkjet_syntax: str(p.inkjetSyntax), note: str(p.note), volume_ml: num(p.volumeMl),
    fill_tol_pct: num(p.fillTolPct), lines: arr(p.lines), product_name: str(p.productName),
    variants: normalizeVariants(p.variants), container: arr(p.container), machines: arr(p.machines), steps: arr(p.steps),
    storage_temp: str(p.storageTemp), mbox_qty: num(p.mboxQty),
    fill_min_ml: p.fillMinMl == null ? null : num(p.fillMinMl),
    fill_max_ml: p.fillMaxMl == null ? null : num(p.fillMaxMl), revisi: parseRevisi(p.revisi, 0),
    fps_doc_no: str(p.fpsDocNo), doc_date: str(p.docDate), bulk_status: str(p.bulkStatus),
    source_doc_name: str(p.sourceDocName), print_positions: normalizePrintPositions(p.printPositions),
  };
}
function packFrom(r: Row): Row {
  return {
    id: r.id, customerId: str(r.customer_id), urutanVarian: num(r.urutan_varian),
    productName: str(r.product_name), volumeMl: num(r.volume_ml), fillTolPct: num(r.fill_tol_pct),
    revisi: parseRevisi(r.revisi, 0), inkjetSyntax: str(r.inkjet_syntax), note: str(r.note),
    variants: normalizeVariants(r.variants), container: arr(r.container), machines: arr(r.machines),
    steps: arr(r.steps), storageTemp: str(r.storage_temp), mboxQty: num(r.mbox_qty),
    fillMinMl: r.fill_min_ml == null ? null : num(r.fill_min_ml),
    fillMaxMl: r.fill_max_ml == null ? null : num(r.fill_max_ml), lines: arr(r.lines),
    fpsDocNo: str(r.fps_doc_no), docDate: str(r.doc_date), bulkStatus: str(r.bulk_status),
    sourceDocName: str(r.source_doc_name), printPositions: normalizePrintPositions(r.print_positions),
  };
}
function bomRow(b: Row): Row {
  return {
    id: b.id, no_bom: b.noBom, fg_id: b.fgId, revision: num(b.revision), mulai_berlaku: str(b.mulaiBerlaku),
    customer: str(b.customer), no_customer: str(b.noCustomer), bulk_code: str(b.bulkCode),
    batch_size: str(b.batchSize), batch_yield: num(b.batchYield), status: str(b.status),
    formula_id: nullable(b.formulaId), packaging_id: nullable(b.packagingId), customer_id: nullable(b.customerId),
  };
}
function bomFrom(r: Row): Row {
  return {
    id: r.id, noBom: r.no_bom, fgId: r.fg_id, revision: num(r.revision), mulaiBerlaku: str(r.mulai_berlaku),
    customer: str(r.customer), noCustomer: str(r.no_customer), bulkCode: str(r.bulk_code),
    batchSize: str(r.batch_size), batchYield: num(r.batch_yield), status: str(r.status),
    formulaId: str(r.formula_id), packagingId: str(r.packaging_id), customerId: str(r.customer_id), items: [],
  };
}
function bomLineRows(b: Row): Row[] {
  return arr<Row>(b.items).map((it, i) => ({
    bom_id: b.id, sort: i, section: it.section, material_code: it.materialCode,
    qty_per_unit: num(it.qtyPerUnit), qty_per_batch: num(it.qtyPerBatch), unit: str(it.unit),
    supported_by: str(it.supportedBy), loss_pct: num(it.lossPct), note: str(it.note), pct: num(it.pct),
  }));
}

function soRow(s: Row): Row {
  return {
    id: s.id, no_so: str(s.noSo), customer_id: nullable(s.customerId), fg_id: nullable(s.fgId),
    kode_barang: str(s.kodeBarang), netto_per_unit: num(s.nettoPerUnit), order_qty: num(s.orderQty),
    delivery_date: nullable(s.deliveryDate), status: str(s.status) || "Draft",
    note: str(s.note), created_by: str(s.createdBy), po_line_id: nullable(s.poLineId),
  };
}
function soFrom(r: Row): Row {
  return {
    id: r.id, noSo: str(r.no_so), customerId: str(r.customer_id), fgId: str(r.fg_id),
    kodeBarang: str(r.kode_barang), nettoPerUnit: num(r.netto_per_unit), orderQty: num(r.order_qty),
    deliveryDate: str(r.delivery_date), status: str(r.status) || "Draft",
    note: str(r.note), createdBy: str(r.created_by), poLineId: str(r.po_line_id),
  };
}
function cpoRow(p: Row): Row {
  return {
    id: p.id, po_no: str(p.poNo), customer_id: nullable(p.customerId), po_date: nullable(p.poDate),
    status: str(p.status) || "Open", note: str(p.note), created_by: str(p.createdBy),
  };
}
function cpoFrom(r: Row): Row {
  return {
    id: r.id, poNo: str(r.po_no), customerId: str(r.customer_id), poDate: str(r.po_date),
    status: str(r.status) || "Open", note: str(r.note), createdBy: str(r.created_by),
  };
}
function cplRow(l: Row): Row {
  return {
    id: l.id, po_id: nullable(l.poId), line_no: num(l.lineNo), fg_id: nullable(l.fgId),
    kode_barang: str(l.kodeBarang), qty: num(l.qty), delivery_date: nullable(l.deliveryDate), note: str(l.note),
  };
}
function cplFrom(r: Row): Row {
  return {
    id: r.id, poId: str(r.po_id), lineNo: num(r.line_no), fgId: str(r.fg_id),
    kodeBarang: str(r.kode_barang), qty: num(r.qty), deliveryDate: str(r.delivery_date), note: str(r.note),
  };
}
function prRow(p: Row): Row {
  return {
    id: p.id, req_no: str(p.reqNo), so_id: nullable(p.soId), fg_id: nullable(p.fgId),
    material_code: str(p.materialCode), material_name: str(p.materialName),
    qty: num(p.qty), net_qty: num(p.netQty), unit: str(p.unit), moq: num(p.moq),
    supplier: str(p.supplier), supplier_id: nullable(p.supplierId),
    required_by: nullable(p.requiredBy), status: str(p.status) || "Open",
  };
}
function prFrom(r: Row): Row {
  return {
    id: r.id, reqNo: str(r.req_no), soId: str(r.so_id), fgId: str(r.fg_id),
    materialCode: str(r.material_code), materialName: str(r.material_name),
    qty: num(r.qty), netQty: num(r.net_qty), unit: str(r.unit), moq: num(r.moq),
    supplier: str(r.supplier), supplierId: str(r.supplier_id),
    requiredBy: str(r.required_by), status: str(r.status) || "Open",
  };
}
function coRow(c: Row): Row {
  return {
    id: c.id, call_off_no: str(c.callOffNo), so_id: nullable(c.soId), fg_id: nullable(c.fgId),
    customer_id: nullable(c.customerId), material_code: str(c.materialCode),
    material_name: str(c.materialName), qty: num(c.qty), unit: str(c.unit),
    required_by: nullable(c.requiredBy), status: str(c.status) || "Open",
  };
}
function coFrom(r: Row): Row {
  return {
    id: r.id, callOffNo: str(r.call_off_no), soId: str(r.so_id), fgId: str(r.fg_id),
    customerId: str(r.customer_id), materialCode: str(r.material_code),
    materialName: str(r.material_name), qty: num(r.qty), unit: str(r.unit),
    requiredBy: str(r.required_by), status: str(r.status) || "Open",
  };
}
function woRow(w: Row): Row {
  return {
    id: w.id, wo_no: str(w.woNo), campaign_no: str(w.campaignNo), so_id: nullable(w.soId),
    fg_id: nullable(w.fgId), bulk_code: str(w.bulkCode), mixer_id: nullable(w.mixerId),
    batch_seq: num(w.batchSeq) || 1, planned_kg: num(w.plannedKg), status: str(w.status) || "Planned",
  };
}
function woFrom(r: Row): Row {
  return {
    id: r.id, woNo: str(r.wo_no), campaignNo: str(r.campaign_no), soId: str(r.so_id),
    fgId: str(r.fg_id), bulkCode: str(r.bulk_code), mixerId: str(r.mixer_id),
    batchSeq: num(r.batch_seq) || 1, plannedKg: num(r.planned_kg), status: str(r.status) || "Planned",
  };
}
function poRow(p: Row): Row {
  return {
    id: p.id, po_no: str(p.poNo), pr_id: nullable(p.prId), supplier: str(p.supplier),
    supplier_id: nullable(p.supplierId),
    material_code: str(p.materialCode), material_name: str(p.materialName),
    qty: num(p.qty), received_qty: num(p.receivedQty), unit_price: num(p.unitPrice),
    unit: str(p.unit), lead_days: num(p.leadDays), eta: nullable(p.eta),
    status: str(p.status) || "Open", note: str(p.note),
  };
}
function poFrom(r: Row): Row {
  return {
    id: r.id, poNo: str(r.po_no), prId: str(r.pr_id), supplier: str(r.supplier),
    supplierId: str(r.supplier_id), materialCode: str(r.material_code),
    materialName: str(r.material_name), qty: num(r.qty), receivedQty: num(r.received_qty),
    unitPrice: num(r.unit_price), unit: str(r.unit), leadDays: num(r.lead_days),
    eta: str(r.eta), status: str(r.status) || "Open", note: str(r.note),
  };
}
function lotRow(l: Row): Row {
  return {
    id: l.id, lot_no: str(l.lotNo), material_code: str(l.materialCode),
    material_name: str(l.materialName), po_id: nullable(l.poId), qty: num(l.qty),
    qty_received: num(l.qtyReceived), uom: str(l.uom), received_at: nullable(l.receivedAt),
    coa_ref: str(l.coaRef), halal_ref: str(l.halalRef), msds_ref: str(l.msdsRef),
    expiry: nullable(l.expiry), status: str(l.status) || "Quarantine", note: str(l.note),
  };
}
function lotFrom(r: Row): Row {
  return {
    id: r.id, lotNo: str(r.lot_no), materialCode: str(r.material_code),
    materialName: str(r.material_name), poId: str(r.po_id), qty: num(r.qty),
    qtyReceived: num(r.qty_received), uom: str(r.uom), receivedAt: str(r.received_at),
    coaRef: str(r.coa_ref), halalRef: str(r.halal_ref), msdsRef: str(r.msds_ref),
    expiry: str(r.expiry), status: str(r.status) || "Quarantine", note: str(r.note),
  };
}
function txnRow(t: Row): Row {
  return {
    id: t.id, txn_type: str(t.txnType) || "ADJUST", material_code: str(t.materialCode),
    material_name: str(t.materialName), lot_id: nullable(t.lotId), wo_id: nullable(t.woId),
    qty: num(t.qty), uom: str(t.uom), ref_type: str(t.refType), ref_id: str(t.refId),
    note: str(t.note), txn_at: str(t.txnAt),
  };
}
function txnFrom(r: Row): Row {
  return {
    id: r.id, txnType: str(r.txn_type) || "ADJUST", materialCode: str(r.material_code),
    materialName: str(r.material_name), lotId: str(r.lot_id), woId: str(r.wo_id),
    qty: num(r.qty), uom: str(r.uom), refType: str(r.ref_type), refId: str(r.ref_id),
    note: str(r.note), txnAt: str(r.txn_at),
  };
}
function stgRow(s: Row): Row {
  return {
    id: s.id, staging_no: str(s.stagingNo), doc_type: str(s.docType) || "FR-PP-01",
    wo_id: nullable(s.woId), campaign_no: str(s.campaignNo), fg_id: nullable(s.fgId),
    material_code: str(s.materialCode), material_name: str(s.materialName),
    lot_id: nullable(s.lotId), lot_no: str(s.lotNo), qty: num(s.qty), uom: str(s.uom),
    status: str(s.status) || "Reserved", weighed_by: str(s.weighedBy),
    weighed_at: str(s.weighedAt), note: str(s.note),
  };
}
function stgFrom(r: Row): Row {
  return {
    id: r.id, stagingNo: str(r.staging_no), docType: str(r.doc_type) || "FR-PP-01",
    woId: str(r.wo_id), campaignNo: str(r.campaign_no), fgId: str(r.fg_id),
    materialCode: str(r.material_code), materialName: str(r.material_name),
    lotId: str(r.lot_id), lotNo: str(r.lot_no), qty: num(r.qty), uom: str(r.uom),
    status: str(r.status) || "Reserved", weighedBy: str(r.weighed_by),
    weighedAt: str(r.weighed_at), note: str(r.note),
  };
}
function payloadFrom(r: Row): Row {
  const payload = (r.payload && typeof r.payload === "object" ? r.payload : {}) as Row;
  return { ...payload, id: str(payload.id) || str(r.id) };
}

/* ---- migration 005: QA gates + production execution ---- */
function lcRow(c: Row): Row {
  return {
    id: c.id, clearance_no: str(c.clearanceNo), clearance_type: str(c.clearanceType) || "FR-QA-21",
    wo_type: str(c.woType) || "Bulk", wo_id: str(c.woId), wo_ref: str(c.woRef), campaign_no: str(c.campaignNo),
    checklist: arr(c.checklist), status: str(c.status) || "Open",
    qc_signer: str(c.qcSigner), qc_time: str(c.qcTime), note: str(c.note),
  };
}
function lcFrom(r: Row): Row {
  return {
    id: r.id, clearanceNo: str(r.clearance_no), clearanceType: str(r.clearance_type) || "FR-QA-21",
    woType: str(r.wo_type) || "Bulk", woId: str(r.wo_id), woRef: str(r.wo_ref), campaignNo: str(r.campaign_no),
    checklist: arr(r.checklist), status: str(r.status) || "Open",
    qcSigner: str(r.qc_signer), qcTime: str(r.qc_time), note: str(r.note),
  };
}
function ipcRow(p: Row): Row {
  return {
    id: p.id, ipc_no: str(p.ipcNo), ipc_type: str(p.ipcType) || "FR-QA-25",
    wo_id: str(p.woId), wo_ref: str(p.woRef), campaign_no: str(p.campaignNo), fg_id: nullable(p.fgId),
    checks: arr(p.checks), result: str(p.result) || "Pass", inspector: str(p.inspector),
    recorded_at: str(p.recordedAt), note: str(p.note),
  };
}
function ipcFrom(r: Row): Row {
  return {
    id: r.id, ipcNo: str(r.ipc_no), ipcType: str(r.ipc_type) || "FR-QA-25",
    woId: str(r.wo_id), woRef: str(r.wo_ref), campaignNo: str(r.campaign_no), fgId: str(r.fg_id),
    checks: arr(r.checks), result: str(r.result) || "Pass", inspector: str(r.inspector),
    recordedAt: str(r.recorded_at), note: str(r.note),
  };
}
function phaseRow(p: Row): Row {
  return {
    id: p.id, wo_id: nullable(p.woId), phase_no: num(p.phaseNo) || 1, phase_name: str(p.phaseName),
    material_code: str(p.materialCode), material_name: str(p.materialName),
    theoretical_kg: num(p.theoreticalKg), actual_kg: num(p.actualKg),
    vessel: str(p.vessel), homogenizer_hz: num(p.homogenizerHz), temperature_c: num(p.temperatureC),
    started_at: str(p.startedAt), ended_at: str(p.endedAt), operator: str(p.operator), note: str(p.note),
  };
}
function phaseFrom(r: Row): Row {
  return {
    id: r.id, woId: str(r.wo_id), phaseNo: num(r.phase_no) || 1, phaseName: str(r.phase_name),
    materialCode: str(r.material_code), materialName: str(r.material_name),
    theoreticalKg: num(r.theoretical_kg), actualKg: num(r.actual_kg),
    vessel: str(r.vessel), homogenizerHz: num(r.homogenizer_hz), temperatureC: num(r.temperature_c),
    startedAt: str(r.started_at), endedAt: str(r.ended_at), operator: str(r.operator), note: str(r.note),
  };
}
function btipRow(b: Row): Row {
  return {
    id: b.id, transfer_no: str(b.transferNo), wo_id: nullable(b.woId), campaign_no: str(b.campaignNo),
    from_vessel: str(b.fromVessel), to_hopper: str(b.toHopper), bulk_code: str(b.bulkCode),
    qty: num(b.qty), uom: str(b.uom) || "Kg", transferred_by: str(b.transferredBy), qa_by: str(b.qaBy),
    transferred_at: str(b.transferredAt), status: str(b.status) || "Draft", note: str(b.note),
  };
}
function btipFrom(r: Row): Row {
  return {
    id: r.id, transferNo: str(r.transfer_no), woId: str(r.wo_id), campaignNo: str(r.campaign_no),
    fromVessel: str(r.from_vessel), toHopper: str(r.to_hopper), bulkCode: str(r.bulk_code),
    qty: num(r.qty), uom: str(r.uom) || "Kg", transferredBy: str(r.transferred_by), qaBy: str(r.qa_by),
    transferredAt: str(r.transferred_at), status: str(r.status) || "Draft", note: str(r.note),
  };
}
function wopRow(w: Row): Row {
  return {
    id: w.id, wo_no: str(w.woNo), campaign_no: str(w.campaignNo), so_id: nullable(w.soId),
    fg_id: nullable(w.fgId), bulk_wo_id: nullable(w.bulkWoId), bulk_code: str(w.bulkCode),
    status: str(w.status) || "Planned", theoretical_output: num(w.theoreticalOutput),
    rejects: num(w.rejects), actual_yield: num(w.actualYield), output_unit: str(w.outputUnit) || "pcs",
    labor_hours: num(w.laborHours), machine_hours: num(w.machineHours),
    rendemen_pct: num(w.rendemenPct), variance_remark: str(w.varianceRemark),
    started_at: str(w.startedAt), done_at: str(w.doneAt), note: str(w.note),
  };
}
function wopFrom(r: Row): Row {
  return {
    id: r.id, woNo: str(r.wo_no), campaignNo: str(r.campaign_no), soId: str(r.so_id),
    fgId: str(r.fg_id), bulkWoId: str(r.bulk_wo_id), bulkCode: str(r.bulk_code),
    status: str(r.status) || "Planned", theoreticalOutput: num(r.theoretical_output),
    rejects: num(r.rejects), actualYield: num(r.actual_yield), outputUnit: str(r.output_unit) || "pcs",
    laborHours: num(r.labor_hours), machineHours: num(r.machine_hours),
    rendemenPct: num(r.rendemen_pct), varianceRemark: str(r.variance_remark),
    startedAt: str(r.started_at), doneAt: str(r.done_at), note: str(r.note),
  };
}
function relRow(x: Row): Row {
  return {
    id: x.id, release_no: str(x.releaseNo), wo_pack_id: nullable(x.woPackId), fg_id: nullable(x.fgId),
    campaign_no: str(x.campaignNo), batch_lot: str(x.batchLot), disposition: str(x.disposition) || "Pending",
    qa_copy: str(x.qaCopy), qc_copy: str(x.qcCopy), signer: str(x.signer), released_at: str(x.releasedAt), note: str(x.note),
  };
}
function relFrom(r: Row): Row {
  return {
    id: r.id, releaseNo: str(r.release_no), woPackId: str(r.wo_pack_id), fgId: str(r.fg_id),
    campaignNo: str(r.campaign_no), batchLot: str(r.batch_lot), disposition: str(r.disposition) || "Pending",
    qaCopy: str(r.qa_copy), qcCopy: str(r.qc_copy), signer: str(r.signer), releasedAt: str(r.released_at), note: str(r.note),
  };
}

/* ---- migration 006: FG receipt / FG ledger / delivery order / line ---- */
function fgrRow(r: Row): Row {
  return {
    id: r.id, receipt_no: str(r.receiptNo), wo_pack_id: nullable(r.woPackId), release_id: nullable(r.releaseId),
    fg_id: nullable(r.fgId), kode_fg: str(r.kodeFg), batch_lot: str(r.batchLot), campaign_no: str(r.campaignNo),
    qty: num(r.qty), qty_on_hand: num(r.qtyOnHand), uom: str(r.uom) || "pcs",
    expiry: nullable(r.expiry), produced_at: str(r.producedAt), received_at: nullable(r.receivedAt),
    received_by: str(r.receivedBy), backflush: arr(r.backflush), note: str(r.note),
  };
}
function fgrFrom(r: Row): Row {
  return {
    id: r.id, receiptNo: str(r.receipt_no), woPackId: str(r.wo_pack_id), releaseId: str(r.release_id),
    fgId: str(r.fg_id), kodeFg: str(r.kode_fg), batchLot: str(r.batch_lot), campaignNo: str(r.campaign_no),
    qty: num(r.qty), qtyOnHand: num(r.qty_on_hand), uom: str(r.uom) || "pcs",
    expiry: str(r.expiry), producedAt: str(r.produced_at), receivedAt: str(r.received_at),
    receivedBy: str(r.received_by), backflush: arr(r.backflush), note: str(r.note),
  };
}
function fgtRow(t: Row): Row {
  return {
    id: t.id, txn_type: str(t.txnType) || "RECEIPT", fg_id: nullable(t.fgId), kode_fg: str(t.kodeFg),
    fg_receipt_id: nullable(t.fgReceiptId), do_id: nullable(t.doId), qty: num(t.qty), uom: str(t.uom) || "pcs",
    ref_type: str(t.refType), ref_id: str(t.refId), note: str(t.note), txn_at: str(t.txnAt),
  };
}
function fgtFrom(r: Row): Row {
  return {
    id: r.id, txnType: str(r.txn_type) || "RECEIPT", fgId: str(r.fg_id), kodeFg: str(r.kode_fg),
    fgReceiptId: str(r.fg_receipt_id), doId: str(r.do_id), qty: num(r.qty), uom: str(r.uom) || "pcs",
    refType: str(r.ref_type), refId: str(r.ref_id), note: str(r.note), txnAt: str(r.txn_at),
  };
}
function doRow(d: Row): Row {
  return {
    id: d.id, sj_no: str(d.sjNo), so_id: nullable(d.soId), customer_id: nullable(d.customerId),
    customer_name: str(d.customerName), fg_id: nullable(d.fgId), kode_fg: str(d.kodeFg),
    vehicle: str(d.vehicle), driver: str(d.driver), status: str(d.status) || "Open",
    delivered_at: str(d.deliveredAt), note: str(d.note),
  };
}
function doFrom(r: Row): Row {
  return {
    id: r.id, sjNo: str(r.sj_no), soId: str(r.so_id), customerId: str(r.customer_id),
    customerName: str(r.customer_name), fgId: str(r.fg_id), kodeFg: str(r.kode_fg),
    vehicle: str(r.vehicle), driver: str(r.driver), status: str(r.status) || "Open",
    deliveredAt: str(r.delivered_at), note: str(r.note),
  };
}
function dlRow(l: Row): Row {
  return {
    id: l.id, do_id: nullable(l.doId), fg_receipt_id: nullable(l.fgReceiptId), batch_lot: str(l.batchLot),
    kode_fg: str(l.kodeFg), qty: num(l.qty), uom: str(l.uom) || "pcs", note: str(l.note),
  };
}
function dlFrom(r: Row): Row {
  return {
    id: r.id, doId: str(r.do_id), fgReceiptId: str(r.fg_receipt_id), batchLot: str(r.batch_lot),
    kodeFg: str(r.kode_fg), qty: num(r.qty), uom: str(r.uom) || "pcs", note: str(r.note),
  };
}

export const TABLES: StoreTable[] = [
  { name: "m_supplier", pk: "id", key: "id", store: "suppliers",
    toRow: (r) => ({ id: r.id, name: str(r.name), address: str(r.address), pic: str(r.pic), contact: str(r.contact), terms: str(r.terms), category: str(r.category) }),
    fromRow: (r) => ({ id: r.id, name: r.name, address: r.address, pic: r.pic, contact: r.contact, terms: r.terms, category: str(r.category) }) },
  { name: "m_brand", pk: "id", key: "id", store: "brands",
    toRow: (r) => ({ id: r.id, name: str(r.name), customer_id: nullable(r.customerId), customer_ids: arr(r.customerIds) }),
    fromRow: (r) => {
      const customerIds = arr<string>(r.customer_ids).map(String).filter(Boolean);
      const primary = str(r.customer_id) || customerIds[0] || "";
      return { id: r.id, name: str(r.name), customerId: primary, customerIds: customerIds.length ? customerIds : (primary ? [primary] : []) };
    } },
  { name: "fg_master", pk: "id", key: "id", store: "fgs", toRow: (r) => fgRow(r), fromRow: fgFrom },
  { name: "materials", pk: "code", key: "code", store: "materials", toRow: (r) => matRow(r), fromRow: matFrom },
  { name: "m_sales", pk: "id", key: "id", store: "salesReps",
    toRow: (r) => ({ id: r.id, name: str(r.name), active: r.active !== false }),
    fromRow: (r) => ({ id: r.id, name: str(r.name), active: r.active !== false }) },
  { name: "m_customer", pk: "id", key: "id", store: "customers",
    toRow: (r) => ({ id: r.id, name: str(r.name), address: str(r.address), pic: str(r.pic), contact: str(r.contact), email: str(r.email), sales: str(r.sales), sales_ids: arr(r.salesIds), terms: str(r.terms) }),
    fromRow: (r) => ({ id: r.id, name: r.name, address: r.address, pic: r.pic, contact: r.contact, email: str(r.email), sales: str(r.sales), salesIds: arr<string>(r.sales_ids).map(String), terms: r.terms }) },
  { name: "m_formulator", pk: "id", key: "id", store: "formulators",
    toRow: (r) => ({ id: r.id, name: str(r.name), active: r.active !== false }),
    fromRow: (r) => ({ id: r.id, name: str(r.name), active: r.active !== false }) },
  { name: "m_formula", pk: "id", key: "id", store: "formulas", toRow: (r) => formulaRow(r), fromRow: formulaFrom },
  { name: "m_formula_lab", pk: "id", key: "id", store: "formulaLab", toRow: (r) => labRow(r), fromRow: labFrom },
  { name: "m_formula_stab", pk: "id", key: "id", store: "formulaStab", toRow: (r) => stabRow(r), fromRow: stabFrom },
  { name: "m_formula_machine", pk: "id", key: "id", store: "formulaMachine", toRow: (r) => machineRow(r), fromRow: machineFrom },
  { name: "m_packaging", pk: "id", key: "id", store: "packagings", toRow: (r) => packRow(r), fromRow: packFrom },
  { name: "m_mixer", pk: "id", key: "id", store: "mixers",
    toRow: (r) => ({ id: r.id, name: str(r.name), vessel: str(r.vessel), capacity_kg: num(r.capacityKg), active: r.active !== false }),
    fromRow: (r) => ({ id: r.id, name: r.name, vessel: r.vessel, capacityKg: num(r.capacity_kg), active: !!r.active }) },
  { name: "boms", pk: "id", key: "id", store: "boms", toRow: (r) => bomRow(r), fromRow: bomFrom,
    children: [{ name: "bom_lines", fk: "bom_id", order: "bom_id,sort", flatten: bomLineRows }],
    nest(db, rows) {
      const byBom: Record<string, (Row & { sort: number })[]> = {};
      (rows.bom_lines ?? []).forEach((l) => {
        (byBom[String(l.bom_id)] = byBom[String(l.bom_id)] ?? []).push(l as Row & { sort: number });
      });
      db.boms.forEach((b) => {
        b.items = (byBom[b.id] ?? [])
          .slice().sort((x, y) => num(x.sort) - num(y.sort))
          .map((l) => ({
            section: l.section as string, materialCode: l.material_code as string,
            qtyPerUnit: num(l.qty_per_unit), qtyPerBatch: num(l.qty_per_batch),
            unit: l.unit as string, supportedBy: l.supported_by as string,
            lossPct: num(l.loss_pct), pct: num(l.pct), note: l.note as string,
          })) as never;
      });
    } },
  { name: "t_customer_po", pk: "id", key: "id", store: "customerPos", toRow: (r) => cpoRow(r), fromRow: cpoFrom },
  { name: "t_customer_po_line", pk: "id", key: "id", store: "customerPoLines", toRow: (r) => cplRow(r), fromRow: cplFrom },
  { name: "t_sales_order", pk: "id", key: "id", store: "salesOrders", toRow: (r) => soRow(r), fromRow: soFrom },
  { name: "t_purchase_req", pk: "id", key: "id", store: "purchaseReqs", toRow: (r) => prRow(r), fromRow: prFrom },
  { name: "t_calloff", pk: "id", key: "id", store: "calloffs", toRow: (r) => coRow(r), fromRow: coFrom },
  { name: "t_work_order_bulk", pk: "id", key: "id", store: "workOrdersBulk", toRow: (r) => woRow(r), fromRow: woFrom },
  { name: "t_purchase_order", pk: "id", key: "id", store: "purchaseOrders", toRow: (r) => poRow(r), fromRow: poFrom },
  { name: "t_inventory_lot", pk: "id", key: "id", store: "inventoryLots", toRow: (r) => lotRow(r), fromRow: lotFrom },
  { name: "t_inventory_txn", pk: "id", key: "id", store: "inventoryTxns", toRow: (r) => txnRow(r), fromRow: txnFrom },
  { name: "t_staging", pk: "id", key: "id", store: "stagings", toRow: (r) => stgRow(r), fromRow: stgFrom },
  { name: "t_line_clearance", pk: "id", key: "id", store: "lineClearances", toRow: (r) => lcRow(r), fromRow: lcFrom },
  { name: "t_ipc_record", pk: "id", key: "id", store: "ipcRecords", toRow: (r) => ipcRow(r), fromRow: ipcFrom },
  { name: "t_wo_bulk_phase", pk: "id", key: "id", store: "woBulkPhases", toRow: (r) => phaseRow(r), fromRow: phaseFrom },
  { name: "t_btip_transfer", pk: "id", key: "id", store: "btipTransfers", toRow: (r) => btipRow(r), fromRow: btipFrom },
  { name: "t_work_order_pack", pk: "id", key: "id", store: "workOrdersPack", toRow: (r) => wopRow(r), fromRow: wopFrom },
  { name: "t_release", pk: "id", key: "id", store: "releases", toRow: (r) => relRow(r), fromRow: relFrom },
  { name: "t_fg_receipt", pk: "id", key: "id", store: "fgReceipts", toRow: (r) => fgrRow(r), fromRow: fgrFrom },
  { name: "t_delivery_order", pk: "id", key: "id", store: "deliveryOrders", toRow: (r) => doRow(r), fromRow: doFrom },
  { name: "t_delivery_line", pk: "id", key: "id", store: "deliveryLines", toRow: (r) => dlRow(r), fromRow: dlFrom },
  { name: "t_fg_txn", pk: "id", key: "id", store: "fgTxns", toRow: (r) => fgtRow(r), fromRow: fgtFrom },
  { name: "sims", pk: "id", key: "id", store: "sims",
    toRow: (r) => ({ id: r.id, no_sim: str(r.noSim), payload: r }),
    fromRow: payloadFrom },
  { name: "requests", pk: "id", key: "id", store: "requests",
    toRow: (r) => ({ id: r.id, type: str(r.type), no_doc: str(r.noDoc), payload: r }),
    fromRow: payloadFrom },
];

export function rowsForStore(db: Db, store: string, keys: string[]): Row[] {
  const table = TABLES.find((t) => t.store === store);
  if (!table) return [];
  const list = (db as unknown as Record<string, Row[]>)[store] ?? [];
  return list.filter((r) => keys.includes(String(r[table.key]))).map(table.toRow);
}
/* Unmapped records for the engine, which applies table.toRow itself. */
export function rowsForStoreRaw(db: Db, store: string, keys: string[]): Row[] {
  const table = TABLES.find((t) => t.store === store);
  if (!table) return [];
  const list = (db as unknown as Record<string, Row[]>)[store] ?? [];
  return list.filter((r) => keys.includes(String(r[table.key])));
}
export function allTableRows(db: Db): { table: StoreTable; rows: Row[] }[] {
  return TABLES.map((table) => ({
    table,
    rows: ((db as unknown as Record<string, Row[]>)[table.store] ?? []).map(table.toRow),
  }));
}
export function auditInsertRows(db: Db, count: number): Row[] {
  return db.audit.slice(0, count).map((a) => ({
    ts: a.ts, user_name: a.user, role: a.role, action: a.action, entity: a.entity, detail: a.detail,
  })).reverse();
}
export function metaValue(db: Db): { key: string; value: Row } {
  return { key: "app", value: { seq: db.meta.seq, expWarnDays: db.meta.expWarnDays, company: db.meta.company } };
}
