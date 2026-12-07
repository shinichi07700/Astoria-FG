import type { Db } from "../store/types";
import type { SyncChild, SyncTable } from "./types";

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
  };
}
function formulaFrom(r: Row): Row {
  return {
    id: r.id, kategori: r.kategori, customerId: str(r.customer_id), urutan: num(r.urutan),
    bj: num(r.bj) || 1, phMin: r.ph_min == null ? "" : num(r.ph_min), phMax: r.ph_max == null ? "" : num(r.ph_max),
    viscosity: str(r.viscosity), stabTk: str(r.stab_tk), stabTkul: str(r.stab_tkul),
    stabT50: str(r.stab_t50), stabTm: str(r.stab_tm), productName: str(r.product_name),
    variant: str(r.variant), pdrNo: str(r.pdr_no), specialHandling: arr(r.special_handling),
    dosageForm: str(r.dosage_form), note: str(r.note), lines: arr(r.lines),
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
    variants: arr(p.variants), container: arr(p.container), machines: arr(p.machines), steps: arr(p.steps),
    storage_temp: str(p.storageTemp), mbox_qty: num(p.mboxQty),
    fill_min_ml: p.fillMinMl == null ? null : num(p.fillMinMl),
    fill_max_ml: p.fillMaxMl == null ? null : num(p.fillMaxMl), revisi: num(p.revisi) || 1,
  };
}
function packFrom(r: Row): Row {
  return {
    id: r.id, customerId: str(r.customer_id), urutanVarian: num(r.urutan_varian),
    productName: str(r.product_name), volumeMl: num(r.volume_ml), fillTolPct: num(r.fill_tol_pct),
    revisi: num(r.revisi) || 1, inkjetSyntax: str(r.inkjet_syntax), note: str(r.note),
    variants: arr(r.variants), container: arr(r.container), machines: arr(r.machines),
    steps: arr(r.steps), storageTemp: str(r.storage_temp), mboxQty: num(r.mbox_qty),
    fillMinMl: r.fill_min_ml == null ? null : num(r.fill_min_ml),
    fillMaxMl: r.fill_max_ml == null ? null : num(r.fill_max_ml), lines: arr(r.lines),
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
    note: str(s.note), created_by: str(s.createdBy),
  };
}
function soFrom(r: Row): Row {
  return {
    id: r.id, noSo: str(r.no_so), customerId: str(r.customer_id), fgId: str(r.fg_id),
    kodeBarang: str(r.kode_barang), nettoPerUnit: num(r.netto_per_unit), orderQty: num(r.order_qty),
    deliveryDate: str(r.delivery_date), status: str(r.status) || "Draft",
    note: str(r.note), createdBy: str(r.created_by),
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
function payloadFrom(r: Row): Row {
  const payload = (r.payload && typeof r.payload === "object" ? r.payload : {}) as Row;
  return { ...payload, id: str(payload.id) || str(r.id) };
}

export const TABLES: StoreTable[] = [
  { name: "m_supplier", pk: "id", key: "id", store: "suppliers",
    toRow: (r) => ({ id: r.id, name: str(r.name), address: str(r.address), pic: str(r.pic), contact: str(r.contact), terms: str(r.terms), category: str(r.category) }),
    fromRow: (r) => ({ id: r.id, name: r.name, address: r.address, pic: r.pic, contact: r.contact, terms: r.terms, category: str(r.category) }) },
  { name: "m_brand", pk: "id", key: "id", store: "brands",
    toRow: (r) => ({ id: r.id, name: str(r.name), customer_id: nullable(r.customerId) }),
    fromRow: (r) => ({ id: r.id, name: str(r.name), customerId: str(r.customer_id) }) },
  { name: "fg_master", pk: "id", key: "id", store: "fgs", toRow: (r) => fgRow(r), fromRow: fgFrom },
  { name: "materials", pk: "code", key: "code", store: "materials", toRow: (r) => matRow(r), fromRow: matFrom },
  { name: "m_customer", pk: "id", key: "id", store: "customers",
    toRow: (r) => ({ id: r.id, name: str(r.name), address: str(r.address), pic: str(r.pic), contact: str(r.contact), terms: str(r.terms) }),
    fromRow: (r) => ({ id: r.id, name: r.name, address: r.address, pic: r.pic, contact: r.contact, terms: r.terms }) },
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
  { name: "t_sales_order", pk: "id", key: "id", store: "salesOrders", toRow: (r) => soRow(r), fromRow: soFrom },
  { name: "t_purchase_req", pk: "id", key: "id", store: "purchaseReqs", toRow: (r) => prRow(r), fromRow: prFrom },
  { name: "t_calloff", pk: "id", key: "id", store: "calloffs", toRow: (r) => coRow(r), fromRow: coFrom },
  { name: "t_work_order_bulk", pk: "id", key: "id", store: "workOrdersBulk", toRow: (r) => woRow(r), fromRow: woFrom },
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
