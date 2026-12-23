import { Engine } from "../engine";
import { canonicalEntity, createRbac } from "../rbac";
import { seed } from "./seed";
import { exportCrosswalkCSV, exportMasterCSV } from "./csv";
import {
  SEQ_KEYS,
  type AuditEntry, type BackflushLine, type Bom, type Brand, type BtipTransfer, type Calloff,
  type ClearanceCheck, type ClearanceType, type Customer, type CustomerPo, type CustomerPoLine, type Db,
  type DeliveryLine, type DeliveryOrder,
  type Fg, type FgReceipt, type FgTxn,
  type Formula, type FormulaLab, type FormulaMachine, type FormulaStab,
  type Formulator,
  type InventoryLot, type InventoryTxn, type IpcCheck, type IpcRecord, type IpcType, type LineClearance, type Material,
  type Meta, type Mixer, type Packaging, type PurchaseOrder, type PurchaseReq, type Release, type RequestDoc,
  type SalesOrder, type SalesRep, type SimRecord, type Staging, type Supplier, type WoBulkPhase, type WorkOrderBulk,
  type WorkOrderPack,
} from "./types";
import { DEFAULT_SALES_REPS, parseSalesNames } from "../salesOptions";
import { brandCustomerIds } from "../brandOptions";

export const STORE_KEY = "astoria_fg_suite_v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface StoreSync {
  mark(table: string, key: string, op?: "upsert" | "delete"): void;
  markAudit(): void;
  markAll(): void;
  flushSoon(): void;
}

export interface PpicRunInput {
  soId: string;
  noSo: string;
  fgId: string;
  customerId: string;
  bulkCode: string;
  deliveryDate: string;
  date: string;
  prLines: {
    materialCode: string; name: string; unit: string; net: number; moq: number;
    orderQty: number; requiredBy: string; supplier?: string; supplierId?: string;
  }[];
  calloffLines: { materialCode: string; name: string; unit: string; qty: number; requiredBy: string }[];
  batches: { mixerId: string; plannedKg: number }[];
}
export interface PpicRunResult {
  reqNo: string;
  callOffNo: string;
  campaignNo: string;
  prCount: number;
  calloffCount: number;
  woCount: number;
  purged: number;
}

export interface PoCreateOpts {
  supplier?: string;
  supplierId?: string;
  eta?: string;
  leadDays?: number;
  prices?: Record<string, number>;
  note?: string;
  date?: string;
}

export interface ReceivePoData {
  qty: number;
  lotNo?: string;
  receivedAt?: string;
  expiry?: string;
  coaRef?: string;
  halalRef?: string;
  msdsRef?: string;
  note?: string;
}

export interface StagingPick {
  lotId: string;
  lotNo?: string;
  materialCode: string;
  materialName?: string;
  qty: number;
  uom?: string;
}

export interface StagingCreateInput {
  docType?: "FR-PP-01" | "FR-PP-04";
  woId?: string;
  campaignNo?: string;
  fgId?: string;
  picks: StagingPick[];
  date?: string;
}

export interface LineClearanceInput {
  clearanceType?: ClearanceType;
  woType?: "Bulk" | "Pack";
  woId?: string;
  woRef?: string;
  campaignNo?: string;
  checklist?: ClearanceCheck[];
  note?: string;
  date?: string;
}

export interface IpcInput {
  ipcType?: IpcType;
  woId?: string;
  woRef?: string;
  campaignNo?: string;
  fgId?: string;
  checks?: IpcCheck[];
  recordedAt?: string;
  note?: string;
  date?: string;
}

export interface BtipInput {
  woId?: string;
  campaignNo?: string;
  fromVessel?: string;
  toHopper?: string;
  bulkCode?: string;
  qty?: number;
  uom?: string;
  transferredBy?: string;
  qaBy?: string;
  transferredAt?: string;
  note?: string;
  date?: string;
}

export interface PackWoInput {
  campaignNo?: string;
  soId?: string;
  fgId?: string;
  bulkWoId?: string;
  bulkCode?: string;
  theoreticalOutput?: number;
  outputUnit?: string;
  note?: string;
  date?: string;
}

export interface ReleaseInput {
  woPackId?: string;
  fgId?: string;
  campaignNo?: string;
  batchLot?: string;
  qaCopy?: string;
  qcCopy?: string;
  note?: string;
  date?: string;
}

export interface FgReceiptInput {
  woPackId?: string;
  qty?: number | null;
  batchLot?: string;
  expiry?: string;
  uom?: string;
  kodeFg?: string;
  producedAt?: string;
  note?: string;
  date?: string;
}

export interface FgPickLine { fgReceiptId: string; batchLot: string; kodeFg: string; qty: number; uom: string }

export interface DeliveryInput {
  soId?: string;
  qty?: number;
  vehicle?: string;
  driver?: string;
  customerName?: string;
  note?: string;
  date?: string;
}

function emptySeq(): Record<string, number> {
  const seq: Record<string, number> = {};
  for (const k of SEQ_KEYS) seq[k] = 0;
  return seq;
}

export function refreshDerived(db: Db): void {
  db.fgs.forEach((f) => {
    if (!(f.brandId && f.seq)) f.kodeFG = Engine.kodeFG(f.ffs, f.fps);
    f.status = Engine.evaluateStatus(
      f.formulaId || f.ffs, f.packagingId || f.fps, f.kodeNA, f.tglExpire, f.discontinue,
    );
  });
}

export function normalizeDb(raw: Partial<Db> | null | undefined): Db {
  const base = raw && raw.meta && Array.isArray(raw.fgs) ? raw : seed();
  const meta: Meta = {
    app: "Astoria F/G Master & BOM Suite",
    version: 1,
    company: "PT ASTORIA PRIMA",
    ...(base.meta ?? {}),
    user: base.meta?.user ?? { name: "User", email: "", role: "PPIC" },
    seq: { ...emptySeq(), ...(base.meta?.seq ?? {}) },
    expWarnDays: base.meta?.expWarnDays ?? 90,
    lastExpiryAudit: base.meta?.lastExpiryAudit ?? "",
    fgStatus: base.meta?.fgStatus ?? {},
  };
  const salesReps: SalesRep[] = ((base.salesReps ?? DEFAULT_SALES_REPS) as SalesRep[]).map((r) => ({
    id: String(r.id), name: String(r.name ?? ""), active: r.active !== false,
  }));
  const salesIdByName = new Map(salesReps.map((r) => [r.name.trim().toLowerCase(), r.id]));
  const customers: Customer[] = ((base.customers ?? []) as Customer[]).map((c) => {
    const rawIds = Array.isArray(c.salesIds) ? c.salesIds.map(String).filter(Boolean) : [];
    const sales = c.sales ?? "";
    const salesIds = rawIds.length || !sales.trim()
      ? rawIds
      : parseSalesNames(sales)
        .map((name) => salesIdByName.get(name.toLowerCase()))
        .filter((id): id is string => !!id);
    return { ...c, email: c.email ?? "", sales, salesIds };
  });
  const db: Db = {
    meta,
    fgs: (base.fgs ?? []) as Fg[],
    materials: ((base.materials ?? []) as Material[]).map((m) => ({
      ...m, sediaan: m.sediaan ?? "", appearance: m.appearance ?? "", remark: m.remark ?? "",
    })),
    customers,
    salesReps,
    brands: ((base.brands ?? []) as Brand[]).map((b) => {
      const customerIds = brandCustomerIds(b);
      return { ...b, customerIds, customerId: customerIds[0] ?? "" };
    }),
    suppliers: base.suppliers ?? [],
    formulators: ((base.formulators ?? []) as Formulator[]).map((f) => ({
      id: String(f.id), name: String(f.name ?? ""), active: f.active !== false,
    })),
    formulas: ((base.formulas ?? []) as Formula[]).map((f) => ({ ...f, formulatorId: f.formulatorId ?? "" })),
    formulaLab: base.formulaLab ?? [],
    formulaStab: base.formulaStab ?? [],
    formulaMachine: base.formulaMachine ?? [],
    packagings: base.packagings ?? [],
    mixers: base.mixers ?? [],
    boms: (base.boms ?? []) as Bom[],
    customerPos: base.customerPos ?? [],
    customerPoLines: base.customerPoLines ?? [],
    salesOrders: base.salesOrders ?? [],
    purchaseReqs: base.purchaseReqs ?? [],
    calloffs: base.calloffs ?? [],
    workOrdersBulk: base.workOrdersBulk ?? [],
    purchaseOrders: base.purchaseOrders ?? [],
    inventoryLots: base.inventoryLots ?? [],
    inventoryTxns: base.inventoryTxns ?? [],
    stagings: base.stagings ?? [],
    lineClearances: base.lineClearances ?? [],
    ipcRecords: base.ipcRecords ?? [],
    woBulkPhases: base.woBulkPhases ?? [],
    btipTransfers: base.btipTransfers ?? [],
    workOrdersPack: base.workOrdersPack ?? [],
    releases: base.releases ?? [],
    fgReceipts: base.fgReceipts ?? [],
    fgTxns: base.fgTxns ?? [],
    deliveryOrders: base.deliveryOrders ?? [],
    deliveryLines: base.deliveryLines ?? [],
    sims: base.sims ?? [],
    requests: base.requests ?? [],
    audit: ((base.audit ?? []) as AuditEntry[]).map((a) => ({
      ...a, entity: canonicalEntity(String(a.entity ?? "")),
    })),
  };
  db.packagings.forEach((p) => {
    if (p.volumeMl == null) {
      const lo = Number((p as unknown as { fillMin?: number }).fillMin) || 0;
      const hi = Number((p as unknown as { fillMax?: number }).fillMax) || 0;
      p.volumeMl = lo;
      p.fillTolPct = lo > 0 && hi > lo ? Math.round(((hi - lo) / lo) * 10000) / 100 : 0;
    }
    if (p.fillTolPct == null) p.fillTolPct = 0;
  });
  refreshDerived(db);
  return db;
}

function waktuVal(s: string): number {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/.exec(String(s ?? "").trim());
  if (!m) return 0;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)).getTime();
}
export function sortFgCompare(a: Fg, b: Fg): number {
  return String(a.kodeFG || "").localeCompare(String(b.kodeFG || ""), undefined, { sensitivity: "base" })
    || String(a.deskripsi || "").localeCompare(String(b.deskripsi || ""), undefined, { sensitivity: "base" });
}
export function sortFgRecentCompare(a: Fg, b: Fg): number {
  return waktuVal(b.waktuUpdate) - waktuVal(a.waktuUpdate) || sortFgCompare(a, b);
}
export function sortFgDescCompare(a: Fg, b: Fg): number {
  return String(a.deskripsi || "").localeCompare(String(b.deskripsi || ""), undefined, { sensitivity: "base" })
    || String(a.kodeFG || "").localeCompare(String(b.kodeFG || ""), undefined, { sensitivity: "base" });
}

interface MasterMap {
  customer: Customer;
  sales: SalesRep;
  brand: Brand;
  supplier: Supplier;
  formulator: Formulator;
  formula: Formula;
  formulaLab: FormulaLab;
  formulaStab: FormulaStab;
  formulaMachine: FormulaMachine;
  packaging: Packaging;
  mixer: Mixer;
}
type MasterStore = "customers" | "salesReps" | "brands" | "suppliers" | "formulators" | "formulas"
  | "formulaLab" | "formulaStab" | "formulaMachine" | "packagings" | "mixers";

const MASTER_CFG = {
  customer: { table: "m_customer", store: "customers", label: "Master Customer", describe: (c: Customer) => `${c.id} ${c.name || ""}` },
  sales: { table: "m_sales", store: "salesReps", label: "Master Sales", describe: (s: SalesRep) => `${s.id} ${s.name || ""}` },
  brand: { table: "m_brand", store: "brands", label: "Master Brand", describe: (b: Brand) => `${b.id} ${b.name || ""}` },
  supplier: { table: "m_supplier", store: "suppliers", label: "Master Supplier", describe: (s: Supplier) => `${s.id} ${s.name || ""}` },
  formulator: { table: "m_formulator", store: "formulators", label: "Master Formulator", describe: (f: Formulator) => `${f.id} ${f.name || ""}` },
  formula: { table: "m_formula", store: "formulas", label: "Master Formula Code", describe: (f: Formula) => `${f.id} kategori ${f.kategori || "-"} BJ ${f.bj || 1}` },
  formulaLab: { table: "m_formula_lab", store: "formulaLab", label: "Formula Product Specification", describe: (r: FormulaLab) => `${r.id} ${r.specs.length} spec params (${r.status || "Draft"})` },
  formulaStab: { table: "m_formula_stab", store: "formulaStab", label: "Formula Test Result", describe: (r: FormulaStab) => `${r.id} week ${r.weeksObserved || 0}/${r.weeksTotal || 0} (${r.status || "Draft"})` },
  formulaMachine: { table: "m_formula_machine", store: "formulaMachine", label: "Formula Machine Setup", describe: (r: FormulaMachine) => `${r.id} ${r.mixerId || "-"} ${r.phases.length} phases (${r.status || "Draft"})` },
  packaging: { table: "m_packaging", store: "packagings", label: "Master Packaging Code", describe: (p: Packaging) => `${p.id} ${Engine.fmtNum(p.volumeMl || 0)} mL${p.fillTolPct ? ` ±${Engine.fmtNum(p.fillTolPct)}%` : ""}` },
  mixer: { table: "m_mixer", store: "mixers", label: "Mixer catalogue", describe: (m: Mixer) => `${m.id} ${m.name || ""} ${m.capacityKg || 0} kg` },
} satisfies Record<keyof MasterMap, { table: string; store: MasterStore; label: string; describe: (rec: never) => string }>;

export type MasterKind = keyof MasterMap;

export function createStore(opts: {
  storage?: StorageLike;
  seed?: () => Db;
  download?: (filename: string, text: string, mime?: string) => void;
} = {}) {
  const storage = opts.storage ?? window.localStorage;
  const seedFn = opts.seed ?? seed;
  const download = opts.download ?? Engine.download;
  let db: Db;
  let sync: StoreSync | null = null;
  let version = 0;
  const listeners = new Set<() => void>();

  function load(): Db {
    try {
      const raw = storage.getItem(STORE_KEY);
      return normalizeDb(raw ? (JSON.parse(raw) as Partial<Db>) : seedFn());
    } catch {
      return normalizeDb(seedFn());
    }
  }
  db = load();

  function notify() {
    version += 1;
    listeners.forEach((fn) => fn());
  }
  function save(): void {
    storage.setItem(STORE_KEY, JSON.stringify(db));
    notify();
    sync?.flushSoon();
  }
  function hydrate(next: Db): void {
    db = normalizeDb(next);
    storage.setItem(STORE_KEY, JSON.stringify(db));
    notify();
  }
  function setUser(user: Meta["user"]): void {
    db.meta.user = user;
    storage.setItem(STORE_KEY, JSON.stringify(db));
    notify();
  }
  function saveSettings(user: Meta["user"], expWarnDays: number): void {
    const days = Math.max(1, Math.round(Number(expWarnDays) || 90));
    const name = String(user.name || "").trim() || "User";
    db.meta.user = { name, email: String(user.email || "").trim(), role: user.role };
    db.meta.expWarnDays = days;
    audit("UPDATE", "Settings", `user ${name} (${user.role}), NA warning ${days} days`);
    save();
  }
  function exportJSON(): string {
    const text = JSON.stringify(db, null, 2);
    download(`astoria-fg-suite-backup-${Engine.todayISO()}.json`, text, "application/json");
    return text;
  }
  function importJSON(text: string): void {
    let obj: unknown;
    try { obj = JSON.parse(text); } catch { throw new Error("Not a valid backup file"); }
    const rec = obj as Partial<Db>;
    if (!rec || !Array.isArray(rec.fgs) || !Array.isArray(rec.materials)) {
      throw new Error("Not a valid backup file");
    }
    hydrate(rec as Db);
    audit("IMPORT", "Database", "Full backup restored");
    sync?.markAll();
    save();
  }
  function resetToSample(): void {
    hydrate(seedFn());
    sync?.markAll();
    save();
  }
  function audit(action: string, entity: string, detail: string): AuditEntry {
    const entry: AuditEntry = {
      ts: Engine.nowWIB(),
      user: db.meta.user.email || db.meta.user.name,
      role: db.meta.user.role,
      action, entity, detail: detail || "",
    };
    db.audit.unshift(entry);
    if (db.audit.length > 1000) db.audit.length = 1000;
    sync?.markAudit();
    notify();
    return entry;
  }
  function nextSeq(key: string): number {
    db.meta.seq[key] = (db.meta.seq[key] || 0) + 1;
    return db.meta.seq[key];
  }
  function uid(prefix: string): string {
    return `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, "0")}`;
  }
  function runExpiryAudit(): number {
    const today = Engine.todayISO();
    db.meta.lastExpiryAudit = db.meta.lastExpiryAudit || "";
    db.meta.fgStatus = db.meta.fgStatus || {};
    if (db.meta.lastExpiryAudit === today) return 0;
    const todayMs = Engine.parseDate(today)?.getTime() ?? 0;
    const prev = db.meta.fgStatus;
    const alive: Record<string, 1> = {};
    let flips = 0;
    db.fgs.forEach((f) => {
      alive[f.id] = 1;
      const next = Engine.evaluateStatus(f.ffs, f.fps, f.kodeNA, f.tglExpire, f.discontinue);
      f.status = next;
      const before = prev[f.id];
      prev[f.id] = next;
      if (before !== "Aktif" || next !== "Non Aktif" || f.discontinue) return;
      const d = Engine.parseDate(f.tglExpire);
      if (!d || d.getTime() >= todayMs) return;
      const head = `${f.kodeFG} (`;
      const dup = db.audit.some((a) => a.action === "EXPIRE" && a.entity === "Master F/G"
        && a.ts.slice(0, 10) === today && String(a.detail).indexOf(head) === 0);
      if (dup) return;
      db.audit.unshift({
        ts: Engine.nowWIB(), user: "system", role: "Regulatory gate", action: "EXPIRE", entity: "Master F/G",
        detail: `${head}${f.deskripsi}) - NA ${f.kodeNA || "-"} expired ${Engine.toISO(f.tglExpire)}; status Aktif → Non Aktif (auto)`,
      });
      flips += 1;
      sync?.markAudit();
    });
    Object.keys(prev).forEach((id) => { if (!alive[id]) delete prev[id]; });
    if (db.audit.length > 1000) db.audit.length = 1000;
    db.meta.lastExpiryAudit = today;
    save();
    return flips;
  }
  function matMap(): Record<string, Material> {
    const out: Record<string, Material> = {};
    db.materials.forEach((m) => { out[m.code] = m; });
    return out;
  }
  function fgById(id: string): Fg | null {
    return db.fgs.find((f) => f.id === id) ?? null;
  }
  function bomByFg(fgId: string): Bom | null {
    return db.boms.filter((b) => b.fgId === fgId).sort((a, b) => b.revision - a.revision)[0] ?? null;
  }

  function replaceRow<T>(arr: T[], keyField: keyof T, oldKey: string, rec: T, atEnd: boolean): void {
    const i = arr.findIndex((row) => String(row[keyField]) === String(oldKey));
    if (i >= 0) { arr[i] = rec; return; }
    if (atEnd) arr.push(rec); else arr.unshift(rec);
  }
  /* ---------- Master F/G ---------- */
  function saveFG(rec: Fg, isNew: boolean, oldId?: string | null): Fg {
    if (rec.brandId && rec.formulaId && rec.packagingId) {
      const formula = masterById("formula", rec.formulaId);
      const pack = masterById("packaging", rec.packagingId);
      if (formula && !rec.app) rec.app = Engine.appOf(formula.kategori);
      if (formula && !rec.form) rec.form = formula.dosageForm;
      if (pack && !rec.nettoMl) rec.nettoMl = Number(pack.volumeMl) || 0;
      if (pack && !rec.rev) rec.rev = Number(pack.revisi) || 1;
      if (!rec.seq) {
        rec.seq = Engine.seqFor(db.fgs, rec.brandId, rec.app, rec.form, rec.formulaId);
        if (!rec.seq) throw new Error("Sequence overflow — max 999 for this brand/category/form");
      }
      if (!rec.sizeLetter) {
        rec.sizeLetter = Engine.sizeFor(db.fgs, rec.brandId, rec.app, rec.form, rec.seq, rec.nettoMl);
        if (!rec.sizeLetter) throw new Error("Size overflow — max 26 sizes for this sequence");
      }
      rec.kodeFG = Engine.skuCode({ brand: rec.brandId, app: rec.app, form: rec.form, seq: rec.seq, size: rec.sizeLetter, rev: rec.rev });
      if (!Engine.validSkuCode(rec.kodeFG)) throw new Error("Invalid SKU code");
      if (isNew) rec.id = rec.kodeFG;
    } else {
      rec.kodeFG = Engine.kodeFG(rec.ffs, rec.fps);
      if (isNew) rec.id = `${rec.ffs || ""}|${rec.fps || ""}`;
    }
    rec.status = Engine.evaluateStatus(rec.formulaId || rec.ffs, rec.packagingId || rec.fps, rec.kodeNA, rec.tglExpire, rec.discontinue);
    rec.diubahOleh = db.meta.user.email || db.meta.user.name;
    rec.waktuUpdate = Engine.nowWIB();
    replaceRow(db.fgs, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "Master F/G", `${rec.kodeFG} (${rec.deskripsi}) - status ${rec.status}`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("fg_master", oldId, "delete");
    sync?.mark("fg_master", rec.id);
    save();
    return rec;
  }
  function deleteFG(id: string): void {
    const f = fgById(id);
    db.fgs = db.fgs.filter((x) => x.id !== id);
    if (f) audit("DELETE", "Master F/G", `${f.kodeFG} (${f.deskripsi})`);
    sync?.mark("fg_master", id, "delete");
    save();
  }
  function reviseFG(oldId: string, newFfs: string, newFps: string): Fg | null {
    const old = fgById(oldId);
    if (!old) return null;
    const rec: Fg = JSON.parse(JSON.stringify(old)) as Fg;
    rec.ffs = newFfs; rec.fps = newFps;
    rec.id = `${newFfs}|${newFps}`;
    rec.kodeNA = ""; rec.tglExpire = ""; rec.discontinue = false;
    old.discontinue = true;
    saveFG(old, false, oldId);
    saveFG(rec, true, null);
    audit("REVISION", "Master F/G", `${old.kodeFG} superseded by ${rec.kodeFG} (${rec.deskripsi}) - NA cleared for BPOM recertification`);
    save();
    return rec;
  }
  function reviseFormulaFG(oldId: string, newFormulaId: string): Fg | { error: "form" | "category" } | null {
    const old = fgById(oldId);
    const f = masterById("formula", newFormulaId);
    if (!old || !f) return null;
    if (!f.dosageForm) return { error: "form" };
    if (Engine.appOf(f.kategori) !== old.app || f.dosageForm !== old.form) return { error: "category" };
    old.formulaId = newFormulaId;
    old.ffs = newFormulaId;
    old.kodeNA = ""; old.tglExpire = "";
    saveFG(old, false, oldId);
    audit("REVISION", "Master F/G", `${old.kodeFG} formula revised to ${newFormulaId} - NA cleared for BPOM recertification`);
    save();
    return old;
  }
  function revisePackagingFG(oldId: string, newPackagingId: string): Fg | { error: "netto" | "rev" } | null {
    const old = fgById(oldId);
    const pack = masterById("packaging", newPackagingId);
    if (!old || !pack) return null;
    if (Number(pack.volumeMl) !== Number(old.nettoMl)) return { error: "netto" };
    if ((Number(pack.revisi) || 1) <= old.rev) return { error: "rev" };
    const rec: Fg = JSON.parse(JSON.stringify(old)) as Fg;
    rec.packagingId = pack.id; rec.fps = pack.id;
    rec.rev = Number(pack.revisi) || 1;
    rec.kodeNA = ""; rec.tglExpire = ""; rec.discontinue = false;
    old.discontinue = true;
    saveFG(old, false, oldId);
    saveFG(rec, true, null);
    audit("REVISION", "Master F/G", `${old.kodeFG} superseded by ${rec.kodeFG} (packaging rev ${rec.rev}) - NA cleared for BPOM recertification`);
    save();
    return rec;
  }
  function recodeFG(id: string, seg: {
    brand: string; app: string; form: string; seq: number; size: string; rev: number;
    formulaId: string; packagingId: string; netto: number;
  }): Fg | null {
    const f = fgById(id);
    if (!f) return null;
    f.brandId = seg.brand; f.formulaId = seg.formulaId; f.packagingId = seg.packagingId;
    f.ffs = seg.formulaId; f.fps = seg.packagingId;
    f.app = seg.app; f.form = seg.form; f.seq = seg.seq; f.sizeLetter = seg.size;
    f.nettoMl = seg.netto; f.rev = seg.rev;
    f.legacyCode = f.kodeFG;
    f.kodeFG = Engine.skuCode({ brand: seg.brand, app: seg.app, form: seg.form, seq: seg.seq, size: seg.size, rev: seg.rev });
    f.status = Engine.evaluateStatus(f.formulaId, f.packagingId, f.kodeNA, f.tglExpire, f.discontinue);
    f.diubahOleh = db.meta.user.email || db.meta.user.name;
    f.waktuUpdate = Engine.nowWIB();
    audit("RECODE", "Master F/G", `${f.legacyCode} -> ${f.kodeFG} (${f.deskripsi})`);
    sync?.mark("fg_master", f.id);
    save();
    return f;
  }
  /* ---------- Sales Order ---------- */
  function soById(id: string): SalesOrder | null {
    return db.salesOrders.find((x) => String(x.id) === String(id)) ?? null;
  }
  function saveSalesOrder(rec: SalesOrder, isNew: boolean, oldId?: string | null): SalesOrder {
    const poError = checkSoAgainstPo(rec);
    if (poError) throw new Error(poError);
    replaceRow(db.salesOrders, "id", oldId || rec.id, rec, false);
    const fg = fgById(rec.fgId);
    audit(isNew ? "CREATE" : "UPDATE", "Sales Order",
      `${rec.noSo} - ${fg ? fg.kodeFG : rec.fgId} x ${Engine.fmtNum(rec.orderQty, 0)} pcs, delivery ${rec.deliveryDate || "-"} [${rec.status}]`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_sales_order", oldId, "delete");
    sync?.mark("t_sales_order", rec.id);
    save();
    return rec;
  }
  function transitionSO(id: string, to: string): boolean {
    const so = soById(id);
    if (!so) return false;
    const ok = createRbac(db.meta.user.role).canTransition("salesOrder", so.status, to);
    if (!ok) {
      audit("DENY", "Sales Order", `${so.noSo} - ${so.status} -> ${to} not allowed for ${db.meta.user.role}`);
      save();
      return false;
    }
    const from = so.status;
    so.status = to;
    audit("TRANSITION", "Sales Order", `${so.noSo} - ${from} -> ${to}`);
    sync?.mark("t_sales_order", so.id);
    save();
    return true;
  }
  function deleteSalesOrder(id: string): void {
    const so = soById(id);
    db.salesOrders = db.salesOrders.filter((x) => String(x.id) !== String(id));
    if (so) audit("DELETE", "Sales Order", so.noSo);
    sync?.mark("t_sales_order", id, "delete");
    save();
  }
  function customerPoById(id: string): CustomerPo | null {
    return db.customerPos.find((x) => String(x.id) === String(id)) ?? null;
  }
  function customerPoLinesFor(poId: string): CustomerPoLine[] {
    return db.customerPoLines
      .filter((l) => String(l.poId) === String(poId))
      .sort((a, b) => a.lineNo - b.lineNo);
  }
  function sosForPoLine(lineId: string): SalesOrder[] {
    return db.salesOrders.filter((s) => !!lineId && String(s.poLineId || "") === String(lineId));
  }
  function poLineOpenedQty(lineId: string, exceptSoId?: string): number {
    return Engine.round4(sosForPoLine(lineId)
      .filter((s) => !exceptSoId || String(s.id) !== String(exceptSoId))
      .reduce((a, s) => a + (Number(s.orderQty) || 0), 0));
  }
  function poLineOpenQty(lineId: string, exceptSoId?: string): number {
    const ln = db.customerPoLines.find((l) => String(l.id) === String(lineId));
    if (!ln) return 0;
    return Math.max(0, Engine.round4((Number(ln.qty) || 0) - poLineOpenedQty(lineId, exceptSoId)));
  }
  function poLineProgress(lineId: string): "Not opened" | "Partial" | "Fully opened" {
    if (poLineOpenedQty(lineId) <= 0) return "Not opened";
    return poLineOpenQty(lineId) > 0 ? "Partial" : "Fully opened";
  }
  function poHasSos(poId: string): boolean {
    return customerPoLinesFor(poId).some((l) => sosForPoLine(l.id).length > 0);
  }
  function checkSoAgainstPo(so: SalesOrder): string | null {
    const previous = soById(so.id);
    if (previous?.poLineId && previous.poLineId !== so.poLineId) return "The linked customer PO line cannot change";
    if (!so.poLineId) return null;
    const ln = db.customerPoLines.find((l) => String(l.id) === String(so.poLineId));
    const po = ln ? customerPoById(ln.poId) : null;
    if (!ln || !po) return "The linked customer PO line no longer exists";
    if (po.status !== "Open") return `This customer PO is ${po.status}`;
    if (so.customerId !== po.customerId) return "The SO customer must match the customer PO";
    if (String(so.fgId) !== String(ln.fgId)) return "The SO Finish Good must match the PO line";
    const open = poLineOpenQty(ln.id, so.id);
    if ((Number(so.orderQty) || 0) > open) return `Quantity exceeds the PO line open qty ${Engine.fmtNum(open, 0)}`;
    return null;
  }
  function saveCustomerPo(
    rec: CustomerPo, lines: CustomerPoLine[], isNew: boolean,
  ): { po: CustomerPo } | { error: string } {
    if (!createRbac(db.meta.user.role).canEditCustomerPo()) return { error: "Only Marketing or Admin may edit customer POs" };
    const previous = customerPoById(rec.id);
    if (previous && poHasSos(rec.id) && previous.customerId !== rec.customerId) {
      return { error: "This PO already has sales orders - its customer cannot change" };
    }
    const poNo = rec.poNo.trim();
    if (!rec.customerId) return { error: "Select a customer" };
    if (!poNo) return { error: "Customer PO number is required" };
    if (!lines.length) return { error: "Add at least one PO line" };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.fgId) return { error: `Line ${i + 1}: select a Finish Good` };
      if (!((Number(l.qty) || 0) > 0)) return { error: `Line ${i + 1}: quantity must be positive` };
      if (!l.deliveryDate) return { error: `Line ${i + 1}: delivery date is required` };
    }
    const dup = db.customerPos.find((p) => String(p.id) !== String(rec.id)
      && p.customerId === rec.customerId && p.poNo.trim().toLowerCase() === poNo.toLowerCase());
    if (dup) return { error: `${dup.poNo} is already registered for this customer` };
    const before = isNew ? [] : customerPoLinesFor(rec.id);
    for (const old of before) {
      const opened = poLineOpenedQty(old.id);
      if (!sosForPoLine(old.id).length) continue;
      const next = lines.find((l) => l.id === old.id);
      if (!next) return { error: `Line ${old.lineNo} already has sales orders - it cannot be removed` };
      if (next.fgId !== old.fgId) return { error: `Line ${old.lineNo} already has sales orders - its Finish Good cannot change` };
      if ((Number(next.qty) || 0) < opened) {
        return { error: `Line ${old.lineNo} already has ${Engine.fmtNum(opened, 0)} pcs in sales orders - qty cannot go below that` };
      }
    }
    const po: CustomerPo = { ...rec, poNo, note: rec.note.trim() };
    if (isNew) {
      po.id = uid("CPO");
      po.status = "Open";
      po.createdBy = db.meta.user.email || db.meta.user.name || "";
    }
    const nextLines: CustomerPoLine[] = lines.map((l, i) => ({
      ...l, id: l.id || uid("CPL"), poId: po.id, lineNo: i + 1, note: l.note.trim(),
    }));
    const keep = new Set(nextLines.map((l) => l.id));
    before.filter((l) => !keep.has(l.id)).forEach((l) => sync?.mark("t_customer_po_line", l.id, "delete"));
    db.customerPoLines = db.customerPoLines.filter((l) => String(l.poId) !== String(po.id)).concat(nextLines);
    replaceRow(db.customerPos, "id", po.id, po, false);
    sync?.mark("t_customer_po", po.id);
    nextLines.forEach((l) => sync?.mark("t_customer_po_line", l.id));
    const cust = customerById(po.customerId);
    audit(isNew ? "CREATE" : "UPDATE", "Customer PO",
      `${po.poNo} - ${cust ? cust.name : po.customerId}, ${nextLines.length} line(s) [${po.status}]`);
    save();
    return { po };
  }
  function cancelCustomerPo(id: string): string | null {
    if (!createRbac(db.meta.user.role).canEditCustomerPo()) return "Only Marketing or Admin may edit customer POs";
    const po = customerPoById(id);
    if (!po) return "Customer PO not found";
    if (poHasSos(id)) return "This PO already has sales orders - it cannot be cancelled";
    po.status = "Cancelled";
    sync?.mark("t_customer_po", po.id);
    audit("CANCEL", "Customer PO", po.poNo);
    save();
    return null;
  }
  function deleteCustomerPo(id: string): string | null {
    if (!createRbac(db.meta.user.role).canEditCustomerPo()) return "Only Marketing or Admin may edit customer POs";
    const po = customerPoById(id);
    if (!po) return "Customer PO not found";
    if (poHasSos(id)) return "This PO already has sales orders - it cannot be deleted";
    customerPoLinesFor(id).forEach((l) => sync?.mark("t_customer_po_line", l.id, "delete"));
    db.customerPoLines = db.customerPoLines.filter((l) => String(l.poId) !== String(id));
    db.customerPos = db.customerPos.filter((x) => String(x.id) !== String(id));
    sync?.mark("t_customer_po", id, "delete");
    audit("DELETE", "Customer PO", po.poNo);
    save();
    return null;
  }
  /* ---------- PPIC netting output ---------- */
  function savePpicRun(inp: PpicRunInput): PpicRunResult {
    const date = inp.date || Engine.todayISO();
    const soId = inp.soId || "";
    let purged = 0;
    if (soId) {
      db.purchaseReqs = db.purchaseReqs.filter((r) => {
        if (r.soId === soId && r.status === "Open") { sync?.mark("t_purchase_req", r.id, "delete"); purged += 1; return false; }
        return true;
      });
      db.calloffs = db.calloffs.filter((r) => {
        if (r.soId === soId && r.status === "Open") { sync?.mark("t_calloff", r.id, "delete"); purged += 1; return false; }
        return true;
      });
      db.workOrdersBulk = db.workOrdersBulk.filter((r) => {
        if (r.soId === soId && r.status === "Planned") { sync?.mark("t_work_order_bulk", r.id, "delete"); purged += 1; return false; }
        return true;
      });
    }

    let reqNo = "";
    let callOffNo = "";
    let campaignNo = "";
    let prCount = 0;
    let calloffCount = 0;
    let woCount = 0;

    const mm = matMap();
    inp.prLines.forEach((l) => {
      if (!reqNo) reqNo = Engine.noRequest("PR", nextSeq("pr"), date);
      const m = mm[l.materialCode] ?? { name: "", unit: "", supplier: "", supplierId: "" };
      const rec: PurchaseReq = {
        id: uid("PR"), reqNo, soId, fgId: inp.fgId || "",
        materialCode: l.materialCode, materialName: l.name || m.name || "",
        qty: l.orderQty, netQty: l.net, unit: l.unit || m.unit || "", moq: l.moq || 0,
        supplier: l.supplier || m.supplier || "", supplierId: l.supplierId || m.supplierId || "",
        requiredBy: l.requiredBy || "", status: "Open",
      };
      db.purchaseReqs.unshift(rec);
      sync?.mark("t_purchase_req", rec.id);
      prCount += 1;
    });

    inp.calloffLines.forEach((l) => {
      if (!callOffNo) callOffNo = `CO/${Engine.romanMonth(date)}/${Engine.yearOf(date)}/${Engine.pad(nextSeq("calloff"), 3)}`;
      const rec: Calloff = {
        id: uid("CO"), callOffNo, soId, fgId: inp.fgId || "",
        customerId: inp.customerId || "", materialCode: l.materialCode, materialName: l.name || "",
        qty: l.qty, unit: l.unit || "", requiredBy: l.requiredBy || "", status: "Open",
      };
      db.calloffs.unshift(rec);
      sync?.mark("t_calloff", rec.id);
      calloffCount += 1;
    });

    inp.batches.forEach((b, i) => {
      if (!campaignNo) campaignNo = `CAMP/${Engine.romanMonth(date)}/${Engine.yearOf(date)}/${Engine.pad(nextSeq("campaign"), 3)}`;
      const rec: WorkOrderBulk = {
        id: uid("WO"), woNo: Engine.noRequest("WO", nextSeq("wo"), date), campaignNo,
        soId, fgId: inp.fgId || "", bulkCode: inp.bulkCode || "",
        mixerId: b.mixerId || "", batchSeq: i + 1, plannedKg: b.plannedKg || 0, status: "Planned",
      };
      db.workOrdersBulk.unshift(rec);
      sync?.mark("t_work_order_bulk", rec.id);
      woCount += 1;
    });

    const fg = fgById(inp.fgId);
    audit("CREATE", "PPIC Netting",
      `${inp.noSo ? inp.noSo + " - " : ""}${fg ? fg.kodeFG : inp.fgId}` +
      `: ${prCount} PR line(s)${reqNo ? ` [${reqNo}]` : ""}` +
      `, ${calloffCount} call-off(s)${callOffNo ? ` [${callOffNo}]` : ""}` +
      `, ${woCount} bulk batch(es)${campaignNo ? ` [${campaignNo}]` : ""}` +
      (purged ? `; superseded ${purged} prior row(s)` : ""));
    save();
    return { reqNo, callOffNo, campaignNo, prCount, calloffCount, woCount, purged };
  }
  /* ---------- stock ledger (append-only) ----------
     materials.stockQty is the running cache; the opening balance (stock
     that predates the ledger) is derived, never stored. Signed qty:
     RECEIPT / ADJUST-up positive, ISSUE negative. */
  function txnById(id: string): InventoryTxn | null {
    return db.inventoryTxns.find((x) => String(x.id) === String(id)) ?? null;
  }
  function netLedger(code: string): number {
    return db.inventoryTxns.reduce((a, t) => (t.materialCode === code ? a + (Number(t.qty) || 0) : a), 0);
  }
  function sohOf(code: string): number {
    return Number(matMap()[code]?.stockQty) || 0;
  }
  function openingOf(code: string): number {
    return Engine.round4(sohOf(code) - netLedger(code));
  }
  function allocatedOf(code: string): number {
    return db.stagings.reduce(
      (a, s) => (s.status === "Reserved" && s.materialCode === code ? a + (Number(s.qty) || 0) : a), 0);
  }
  function availableOf(code: string): number {
    return Math.max(0, Engine.round4(sohOf(code) - allocatedOf(code)));
  }
  function ledgerFor(code: string): { txn: InventoryTxn; balance: number }[] {
    const rows = db.inventoryTxns.filter((t) => t.materialCode === code).slice()
      .sort((a, b) => String(a.txnAt || "").localeCompare(String(b.txnAt || ""))
        || String(a.id).localeCompare(String(b.id)));
    let bal = openingOf(code);
    return rows.map((t) => { bal = Engine.round4(bal + (Number(t.qty) || 0)); return { txn: t, balance: bal }; });
  }
  function postTxn(t: Partial<InventoryTxn>): InventoryTxn {
    const m = matMap()[t.materialCode ?? ""] ?? null;
    const rec: InventoryTxn = {
      id: t.id || uid("TXN"), txnType: t.txnType || "ADJUST",
      materialCode: t.materialCode || "", materialName: t.materialName || (m?.name ?? "") || "",
      lotId: t.lotId || "", woId: t.woId || "", qty: Number(t.qty) || 0,
      uom: t.uom || (m?.unit ?? ""), refType: t.refType || "", refId: t.refId || "",
      note: t.note || "", txnAt: t.txnAt || Engine.nowWIB(),
    };
    db.inventoryTxns.unshift(rec);
    if (m) m.stockQty = Engine.round4((Number(m.stockQty) || 0) + rec.qty);
    sync?.mark("t_inventory_txn", rec.id);
    if (m) sync?.mark("materials", m.code);
    return rec;
  }
  /* ---------- purchase order (FR-PP-14) ---------- */
  function poById(id: string): PurchaseOrder | null {
    return db.purchaseOrders.find((x) => String(x.id) === String(id)) ?? null;
  }
  function createPoFromPr(prIds: string[], opts: PoCreateOpts = {}): { poNo: string; count: number } {
    const date = opts.date || Engine.todayISO();
    const mm = matMap();
    const poNo = Engine.noRequest("PO", nextSeq("po"), date);
    let count = 0;
    prIds.forEach((pid) => {
      const pr = db.purchaseReqs.find((r) => String(r.id) === String(pid));
      if (!pr) return;
      const m = mm[pr.materialCode] ?? null;
      const rec: PurchaseOrder = {
        id: uid("PO"), poNo, prId: pr.id,
        supplier: opts.supplier || pr.supplier || m?.supplier || "",
        supplierId: opts.supplierId || pr.supplierId || m?.supplierId || "",
        materialCode: pr.materialCode, materialName: pr.materialName || m?.name || "",
        qty: Number(pr.qty) || 0, receivedQty: 0,
        unitPrice: Number((opts.prices || {})[pr.id]) || 0,
        unit: pr.unit || m?.unit || "",
        leadDays: Number(opts.leadDays != null ? opts.leadDays : (m?.leadDays ?? 0)) || 0,
        eta: opts.eta || "", status: "Open", note: opts.note || "",
      };
      db.purchaseOrders.unshift(rec);
      sync?.mark("t_purchase_order", rec.id);
      if (pr.status === "Open") { pr.status = "Ordered"; sync?.mark("t_purchase_req", pr.id); }
      count += 1;
    });
    audit("CREATE", "Purchase Order",
      `${poNo} - ${count} line(s)${opts.supplier ? " from " + opts.supplier : ""}`);
    save();
    return { poNo, count };
  }
  function savePurchaseOrder(rec: PurchaseOrder, isNew: boolean, oldId?: string | null): PurchaseOrder {
    replaceRow(db.purchaseOrders, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "Purchase Order",
      `${rec.poNo} - ${rec.materialCode} x ${Engine.fmtNum(rec.qty, 2)} [${rec.status}]`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_purchase_order", oldId, "delete");
    sync?.mark("t_purchase_order", rec.id);
    save();
    return rec;
  }
  function receivePoLine(poId: string, data: ReceivePoData): InventoryLot | null {
    const po = poById(poId);
    if (!po) return null;
    const qty = Number(data.qty) || 0;
    if (qty <= 0) return null;
    const mm = matMap()[po.materialCode] ?? null;
    const lot: InventoryLot = {
      id: uid("LOT"), lotNo: data.lotNo || "", materialCode: po.materialCode,
      materialName: po.materialName || mm?.name || "", poId: po.id,
      qty, qtyReceived: qty, uom: po.unit || mm?.unit || "",
      receivedAt: data.receivedAt || Engine.todayISO(),
      coaRef: data.coaRef || "", halalRef: data.halalRef || "", msdsRef: data.msdsRef || "",
      expiry: data.expiry || "", status: "Quarantine", note: data.note || "",
    };
    db.inventoryLots.unshift(lot);
    sync?.mark("t_inventory_lot", lot.id);
    postTxn({
      txnType: "RECEIPT", materialCode: po.materialCode, materialName: lot.materialName,
      lotId: lot.id, qty, uom: lot.uom, refType: "PO", refId: po.id,
      note: `Receipt ${po.poNo}${lot.lotNo ? " lot " + lot.lotNo : ""}`,
    });
    po.receivedQty = Engine.round4((Number(po.receivedQty) || 0) + qty);
    po.status = po.receivedQty >= (Number(po.qty) || 0) ? "Closed" : "Partial";
    sync?.mark("t_purchase_order", po.id);
    audit("RECEIPT", "Inventory Lot",
      `${po.materialCode} + ${Engine.fmtNum(qty, 2)} ${lot.uom} (${lot.lotNo || "no lot"}) against ${po.poNo} - Quarantine`);
    save();
    return lot;
  }
  /* ---------- inventory lots & QA gate ---------- */
  function lotById(id: string): InventoryLot | null {
    return db.inventoryLots.find((x) => String(x.id) === String(id)) ?? null;
  }
  function saveLot(rec: InventoryLot, isNew: boolean): InventoryLot {
    replaceRow(db.inventoryLots, "id", rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "Inventory Lot",
      `${rec.materialCode} ${rec.lotNo || rec.id} x ${Engine.fmtNum(rec.qty, 2)} ${rec.uom} [${rec.status}]`);
    sync?.mark("t_inventory_lot", rec.id);
    save();
    return rec;
  }
  function setLotStatus(id: string, status: string): boolean {
    const lot = lotById(id);
    if (!lot) return false;
    if (!createRbac(db.meta.user.role).canTransition("lot", lot.status, status)) {
      audit("DENY", "Inventory Lot",
        `${lot.lotNo || lot.id} - ${lot.status} -> ${status} not allowed for ${db.meta.user.role}`);
      save();
      return false;
    }
    const from = lot.status;
    lot.status = status;
    if (status === "Rejected" && (Number(lot.qty) || 0) > 0) {
      const qty = Number(lot.qty) || 0;
      lot.qty = 0;
      postTxn({
        txnType: "ADJUST", materialCode: lot.materialCode, materialName: lot.materialName,
        lotId: lot.id, qty: -qty, uom: lot.uom, refType: "QA", refId: lot.id,
        note: `Rejected lot ${lot.lotNo || lot.id}`,
      });
    }
    audit("TRANSITION", "Inventory Lot", `${lot.lotNo || lot.id} - ${from} -> ${status}`);
    sync?.mark("t_inventory_lot", lot.id);
    save();
    return true;
  }
  function reservedOnLot(lotId: string): number {
    return db.stagings.reduce(
      (a, s) => (s.status === "Reserved" && String(s.lotId) === String(lotId) ? a + (Number(s.qty) || 0) : a), 0);
  }
  function releasedLots(code: string): InventoryLot[] {
    return db.inventoryLots
      .filter((l) => l.materialCode === code && l.status === "Released" && (Number(l.qty) || 0) > 0)
      .slice()
      .sort((a, b) => String(a.expiry || "9999-12-31").localeCompare(String(b.expiry || "9999-12-31"))
        || String(a.receivedAt || "").localeCompare(String(b.receivedAt || ""))
        || String(a.id).localeCompare(String(b.id)));
  }
  function fefoPick(code: string, qty: number): { picks: StagingPick[]; short: number } {
    let need = Number(qty) || 0;
    const picks: StagingPick[] = [];
    releasedLots(code).forEach((lot) => {
      if (need <= 0) return;
      const free = Engine.round4((Number(lot.qty) || 0) - reservedOnLot(lot.id));
      if (free <= 0) return;
      const take = Math.min(free, need);
      picks.push({
        lotId: lot.id, lotNo: lot.lotNo, materialCode: lot.materialCode,
        materialName: lot.materialName, qty: take, uom: lot.uom,
      });
      need = Engine.round4(need - take);
    });
    return { picks, short: Math.max(0, Engine.round4(need)) };
  }
  /* ---------- staging (FR-PP-01 / FR-PP-04) ---------- */
  function stagingById(id: string): Staging | null {
    return db.stagings.find((x) => String(x.id) === String(id)) ?? null;
  }
  function createStaging(inp: StagingCreateInput): { stagingNo: string; count: number } {
    const date = inp.date || Engine.todayISO();
    const stagingNo = Engine.noRequest("STG", nextSeq("staging"), date);
    const mm = matMap();
    let count = 0;
    inp.picks.forEach((p) => {
      if (!p || !p.lotId || !p.materialCode || !(Number(p.qty) > 0)) return;
      const lot = lotById(p.lotId);
      const m = mm[p.materialCode] ?? null;
      const rec: Staging = {
        id: uid("STG"), stagingNo, docType: inp.docType || "FR-PP-01",
        woId: inp.woId || "", campaignNo: inp.campaignNo || "", fgId: inp.fgId || "",
        materialCode: p.materialCode, materialName: p.materialName || lot?.materialName || m?.name || "",
        lotId: p.lotId, lotNo: p.lotNo || lot?.lotNo || "",
        qty: Number(p.qty) || 0, uom: p.uom || lot?.uom || m?.unit || "",
        status: "Reserved", weighedBy: "", weighedAt: "", note: "",
      };
      db.stagings.unshift(rec);
      sync?.mark("t_staging", rec.id);
      count += 1;
    });
    audit("CREATE", "Staging", `${stagingNo} - ${count} pick line(s)`);
    save();
    return { stagingNo, count };
  }
  function dispenseStaging(id: string, weighedBy?: string): boolean {
    const stg = stagingById(id);
    if (!stg || stg.status !== "Reserved") return false;
    stg.status = "Dispensed";
    stg.weighedBy = weighedBy || db.meta.user.email || db.meta.user.name;
    stg.weighedAt = Engine.nowWIB();
    const lot = lotById(stg.lotId);
    if (lot) {
      lot.qty = Engine.round4((Number(lot.qty) || 0) - (Number(stg.qty) || 0));
      sync?.mark("t_inventory_lot", lot.id);
    }
    postTxn({
      txnType: "ISSUE", materialCode: stg.materialCode, materialName: stg.materialName,
      lotId: stg.lotId, woId: stg.woId, qty: -(Number(stg.qty) || 0), uom: stg.uom,
      refType: "STAGING", refId: stg.id, note: `Dispense ${stg.stagingNo}`,
    });
    audit("DISPENSE", "Staging", `${stg.stagingNo} - ${stg.materialCode} ${Engine.fmtNum(stg.qty, 2)} ${stg.uom}`);
    sync?.mark("t_staging", stg.id);
    save();
    return true;
  }
  function cancelStaging(id: string): boolean {
    const stg = stagingById(id);
    if (!stg || stg.status !== "Reserved") return false;
    stg.status = "Cancelled";
    audit("CANCEL", "Staging", `${stg.stagingNo} - ${stg.materialCode} ${Engine.fmtNum(stg.qty, 2)} ${stg.uom}`);
    sync?.mark("t_staging", stg.id);
    save();
    return true;
  }
  /* ---------- QA gates: line clearance (FR-QA-21/22/23) ---------- */
  function lcById(id: string): LineClearance | null {
    return db.lineClearances.find((x) => String(x.id) === String(id)) ?? null;
  }
  function clearancesFor(woId: string): LineClearance[] {
    return db.lineClearances.filter((c) => String(c.woId) === String(woId));
  }
  function clearancePassed(woId: string, type: ClearanceType): boolean {
    return db.lineClearances.some(
      (c) => String(c.woId) === String(woId) && c.clearanceType === type && c.status === "Passed");
  }
  function createLineClearance(inp: LineClearanceInput): LineClearance {
    const date = inp.date || Engine.todayISO();
    const rec: LineClearance = {
      id: uid("LC"),
      clearanceNo: `LC/${Engine.romanMonth(date)}/${Engine.yearOf(date)}/${Engine.pad(nextSeq("lc"), 3)}`,
      clearanceType: inp.clearanceType || "FR-QA-21", woType: inp.woType || "Bulk",
      woId: inp.woId || "", woRef: inp.woRef || "", campaignNo: inp.campaignNo || "",
      checklist: inp.checklist || [], status: "Open", qcSigner: "", qcTime: "", note: inp.note || "",
    };
    db.lineClearances.unshift(rec);
    sync?.mark("t_line_clearance", rec.id);
    audit("CREATE", "Line Clearance", `${rec.clearanceNo} ${rec.clearanceType} for ${rec.woRef || rec.woId}`);
    save();
    return rec;
  }
  function saveLineClearance(rec: LineClearance, isNew: boolean, oldId?: string | null): LineClearance {
    replaceRow(db.lineClearances, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "Line Clearance", `${rec.clearanceNo} ${rec.clearanceType} [${rec.status}]`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_line_clearance", oldId, "delete");
    sync?.mark("t_line_clearance", rec.id);
    save();
    return rec;
  }
  function setClearanceStatus(id: string, status: string): boolean {
    const lc = lcById(id);
    if (!lc) return false;
    const ok = createRbac(db.meta.user.role).canTransition("lineClearance", lc.status, status);
    if (!ok) {
      audit("DENY", "Line Clearance", `${lc.clearanceNo} - ${lc.status} \u2192 ${status} not allowed`);
      save();
      return false;
    }
    const from = lc.status;
    lc.status = status;
    if (status !== "Open") { lc.qcSigner = db.meta.user.email || db.meta.user.name; lc.qcTime = Engine.nowWIB(); }
    audit("TRANSITION", "Line Clearance", `${lc.clearanceNo} ${lc.clearanceType} - ${from} \u2192 ${status}`);
    sync?.mark("t_line_clearance", lc.id);
    save();
    return true;
  }
  /* ---------- IPC record (FR-QA-25 / FR-QC-05 / process) ---------- */
  function ipcById(id: string): IpcRecord | null {
    return db.ipcRecords.find((x) => String(x.id) === String(id)) ?? null;
  }
  function ipcLimit(fgId: string, param: string): { min: number | null; max: number | null; unit: string } | null {
    const bom = fgId ? bomByFg(fgId) : null;
    if (!bom) return null;
    if (param === "ph") {
      const fm = bom.formulaId ? formulaById(bom.formulaId) : null;
      if (!fm) return null;
      const lo = fm.phMin === "" || fm.phMin == null ? null : Number(fm.phMin);
      const hi = fm.phMax === "" || fm.phMax == null ? null : Number(fm.phMax);
      return lo == null && hi == null ? null : { min: lo, max: hi, unit: "pH" };
    }
    if (param === "fill" || param === "weight") {
      const pk = bom.packagingId ? packagingById(bom.packagingId) : null;
      if (!pk) return null;
      const fmin = pk.fillMinMl == null ? null : Number(pk.fillMinMl);
      const fmax = pk.fillMaxMl == null ? null : Number(pk.fillMaxMl);
      if (fmin != null && fmax != null && !isNaN(fmin) && !isNaN(fmax)) {
        return { min: Engine.round4(fmin), max: Engine.round4(fmax), unit: "ml" };
      }
      const vol = Number(pk.volumeMl) || 0;
      if (!vol) return null;
      const tol = Number(pk.fillTolPct) || 0;
      return {
        min: Engine.round4(vol * (1 - tol / 100)),
        max: Engine.round4(vol * (1 + tol / 100)),
        unit: "ml",
      };
    }
    return null;
  }
  function checkPass(c: IpcCheck): boolean {
    const v = Number(c.value);
    if (isNaN(v)) return c.pass !== false;
    if (c.min != null && c.min !== "" && v < Number(c.min)) return false;
    if (c.max != null && c.max !== "" && v > Number(c.max)) return false;
    return true;
  }
  function saveIpcRecord(rec: IpcRecord, isNew: boolean, oldId?: string | null): IpcRecord {
    (rec.checks || []).forEach((c) => { c.pass = checkPass(c); });
    rec.result = (rec.checks || []).some((c) => c.pass === false) ? "Fail" : "Pass";
    replaceRow(db.ipcRecords, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "IPC Record", `${rec.ipcNo || rec.id} ${rec.ipcType} - ${rec.result}`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_ipc_record", oldId, "delete");
    sync?.mark("t_ipc_record", rec.id);
    save();
    return rec;
  }
  function createIpcRecord(inp: IpcInput): IpcRecord {
    const date = inp.date || Engine.todayISO();
    const rec: IpcRecord = {
      id: uid("IPC"),
      ipcNo: `IPC/${Engine.romanMonth(date)}/${Engine.yearOf(date)}/${Engine.pad(nextSeq("ipc"), 3)}`,
      ipcType: inp.ipcType || "FR-QA-25", woId: inp.woId || "", woRef: inp.woRef || "",
      campaignNo: inp.campaignNo || "", fgId: inp.fgId || "", checks: inp.checks || [],
      result: "Pass", inspector: db.meta.user.email || db.meta.user.name,
      recordedAt: inp.recordedAt || Engine.nowWIB(), note: inp.note || "",
    };
    return saveIpcRecord(rec, true, null);
  }
  /* ---------- bulk WO execution: BMR phases + BTIP transfer ---------- */
  function phaseById(id: string): WoBulkPhase | null {
    return db.woBulkPhases.find((x) => String(x.id) === String(id)) ?? null;
  }
  function phasesFor(woId: string): WoBulkPhase[] {
    return db.woBulkPhases
      .filter((p) => String(p.woId) === String(woId))
      .slice()
      .sort((a, b) => (Number(a.phaseNo) || 0) - (Number(b.phaseNo) || 0));
  }
  function saveBulkPhase(rec: WoBulkPhase, isNew: boolean, oldId?: string | null): WoBulkPhase {
    replaceRow(db.woBulkPhases, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "BMR Phase",
      `${rec.phaseName || rec.phaseNo} ${rec.materialCode} actual ${Engine.fmtNum(rec.actualKg, 2)} kg`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_wo_bulk_phase", oldId, "delete");
    sync?.mark("t_wo_bulk_phase", rec.id);
    save();
    return rec;
  }
  function deleteBulkPhase(id: string): void {
    const p = phaseById(id);
    if (!p) return;
    db.woBulkPhases = db.woBulkPhases.filter((x) => String(x.id) !== String(id));
    audit("DELETE", "BMR Phase", `${p.phaseName || p.phaseNo} ${p.materialCode}`);
    sync?.mark("t_wo_bulk_phase", id, "delete");
    save();
  }
  function transitionBulkWo(id: string, status: string): boolean {
    const wo = db.workOrdersBulk.find((w) => String(w.id) === String(id));
    if (!wo) return false;
    const ok = createRbac(db.meta.user.role).canTransition("workOrderBulk", wo.status, status);
    if (!ok) {
      audit("DENY", "Bulk WO", `${wo.woNo || id} - ${wo.status} \u2192 ${status} not allowed`);
      save();
      return false;
    }
    if (status === "InProgress" && !clearancePassed(id, "FR-QA-21")) {
      audit("DENY", "Bulk WO", `${wo.woNo || id} - FR-QA-21 line clearance not Passed`);
      save();
      return false;
    }
    const from = wo.status;
    wo.status = status;
    audit("TRANSITION", "Bulk WO", `${wo.woNo || id} - ${from} \u2192 ${status}`);
    sync?.mark("t_work_order_bulk", wo.id);
    save();
    return true;
  }
  function btipById(id: string): BtipTransfer | null {
    return db.btipTransfers.find((x) => String(x.id) === String(id)) ?? null;
  }
  function createBtipTransfer(inp: BtipInput): BtipTransfer {
    const date = inp.date || Engine.todayISO();
    const rec: BtipTransfer = {
      id: uid("BTIP"),
      transferNo: `BTIP/${Engine.romanMonth(date)}/${Engine.yearOf(date)}/${Engine.pad(nextSeq("btip"), 3)}`,
      woId: inp.woId || "", campaignNo: inp.campaignNo || "",
      fromVessel: inp.fromVessel || "", toHopper: inp.toHopper || "",
      bulkCode: inp.bulkCode || "", qty: Number(inp.qty) || 0, uom: inp.uom || "Kg",
      transferredBy: inp.transferredBy || db.meta.user.email || db.meta.user.name, qaBy: inp.qaBy || "",
      transferredAt: inp.transferredAt || Engine.nowWIB(), status: "Draft", note: inp.note || "",
    };
    db.btipTransfers.unshift(rec);
    sync?.mark("t_btip_transfer", rec.id);
    audit("CREATE", "BTIP Transfer",
      `${rec.transferNo} ${rec.fromVessel} \u2192 ${rec.toHopper} ${Engine.fmtNum(rec.qty, 2)} ${rec.uom}`);
    save();
    return rec;
  }
  function saveBtipTransfer(rec: BtipTransfer, isNew: boolean, oldId?: string | null): BtipTransfer {
    replaceRow(db.btipTransfers, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "BTIP Transfer", `${rec.transferNo} [${rec.status}]`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_btip_transfer", oldId, "delete");
    sync?.mark("t_btip_transfer", rec.id);
    save();
    return rec;
  }
  /* ---------- pack WO execution (BMR filling & packing FR-QA-13) ---------- */
  function packWoById(id: string): WorkOrderPack | null {
    return db.workOrdersPack.find((x) => String(x.id) === String(id)) ?? null;
  }
  function rendemenOf(theoretical: number, actualYield: number): number {
    const t = Number(theoretical) || 0;
    const a = Number(actualYield) || 0;
    return t > 0 ? Engine.round4((a / t) * 100) : 0;
  }
  function saveWorkOrderPack(rec: WorkOrderPack, isNew: boolean, oldId?: string | null): WorkOrderPack {
    rec.rendemenPct = rendemenOf(rec.theoreticalOutput, rec.actualYield);
    replaceRow(db.workOrdersPack, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "Pack WO",
      `${rec.woNo || rec.id} rendemen ${Engine.fmtNum(rec.rendemenPct, 2)}% [${rec.status}]`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_work_order_pack", oldId, "delete");
    sync?.mark("t_work_order_pack", rec.id);
    save();
    return rec;
  }
  function createPackWo(inp: PackWoInput): WorkOrderPack {
    const date = inp.date || Engine.todayISO();
    const rec: WorkOrderPack = {
      id: uid("WOP"),
      woNo: `WOP/${Engine.romanMonth(date)}/${Engine.yearOf(date)}/${Engine.pad(nextSeq("wop"), 3)}`,
      campaignNo: inp.campaignNo || "", soId: inp.soId || "", fgId: inp.fgId || "",
      bulkWoId: inp.bulkWoId || "", bulkCode: inp.bulkCode || "",
      status: "Planned", theoreticalOutput: Number(inp.theoreticalOutput) || 0, rejects: 0, actualYield: 0,
      outputUnit: inp.outputUnit || "pcs", laborHours: 0, machineHours: 0, rendemenPct: 0, varianceRemark: "",
      startedAt: "", doneAt: "", note: inp.note || "",
    };
    return saveWorkOrderPack(rec, true, null);
  }
  function transitionPackWo(id: string, status: string): boolean {
    const wo = packWoById(id);
    if (!wo) return false;
    const ok = createRbac(db.meta.user.role).canTransition("workOrderPack", wo.status, status);
    if (!ok) {
      audit("DENY", "Pack WO", `${wo.woNo || id} - ${wo.status} \u2192 ${status} not allowed`);
      save();
      return false;
    }
    if (status === "InProgress" && !clearancePassed(id, "FR-QA-22")) {
      audit("DENY", "Pack WO", `${wo.woNo || id} - FR-QA-22 line clearance not Passed`);
      save();
      return false;
    }
    if (status === "InProgress" && !wo.startedAt) wo.startedAt = Engine.nowWIB();
    if (status === "Done") {
      const r = rendemenOf(wo.theoreticalOutput, wo.actualYield);
      if ((r < 95 || r > 100) && !(wo.varianceRemark && String(wo.varianceRemark).trim())) {
        audit("DENY", "Pack WO",
          `${wo.woNo || id} - rendemen ${Engine.fmtNum(r, 2)}% outside 95-100% and no variance remark`);
        save();
        return false;
      }
      wo.rendemenPct = r;
      wo.doneAt = Engine.nowWIB();
    }
    const from = wo.status;
    wo.status = status;
    audit("TRANSITION", "Pack WO",
      `${wo.woNo || id} - ${from} \u2192 ${status}${status === "Done" ? ` (rendemen ${Engine.fmtNum(wo.rendemenPct, 2)}%)` : ""}`);
    sync?.mark("t_work_order_pack", wo.id);
    save();
    return true;
  }
  /* ---------- release / disposition (FR-QC-06) ---------- */
  function releaseById(id: string): Release | null {
    return db.releases.find((x) => String(x.id) === String(id)) ?? null;
  }
  function createRelease(inp: ReleaseInput): Release {
    const date = inp.date || Engine.todayISO();
    const rec: Release = {
      id: uid("REL"),
      releaseNo: `REL/${Engine.romanMonth(date)}/${Engine.yearOf(date)}/${Engine.pad(nextSeq("rel"), 3)}`,
      woPackId: inp.woPackId || "", fgId: inp.fgId || "", campaignNo: inp.campaignNo || "",
      batchLot: inp.batchLot || "", disposition: "Pending",
      qaCopy: inp.qaCopy || "", qcCopy: inp.qcCopy || "", signer: "", releasedAt: "", note: inp.note || "",
    };
    db.releases.unshift(rec);
    sync?.mark("t_release", rec.id);
    audit("CREATE", "Release", `${rec.releaseNo} ${rec.batchLot || rec.fgId} - Pending`);
    save();
    return rec;
  }
  function saveRelease(rec: Release, isNew: boolean, oldId?: string | null): Release {
    replaceRow(db.releases, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "Release", `${rec.releaseNo} [${rec.disposition}]`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_release", oldId, "delete");
    sync?.mark("t_release", rec.id);
    save();
    return rec;
  }
  function setReleaseDisposition(id: string, disposition: string): boolean {
    const rel = releaseById(id);
    if (!rel) return false;
    const ok = createRbac(db.meta.user.role).canTransition("release", rel.disposition, disposition);
    if (!ok) {
      audit("DENY", "Release", `${rel.releaseNo} - ${rel.disposition} \u2192 ${disposition} not allowed`);
      save();
      return false;
    }
    const from = rel.disposition;
    rel.disposition = disposition;
    if (disposition === "Approved" || disposition === "Rejected") {
      rel.signer = db.meta.user.email || db.meta.user.name;
      rel.releasedAt = Engine.nowWIB();
    }
    audit("TRANSITION", "Release", `${rel.releaseNo} - ${from} \u2192 ${disposition}`);
    sync?.mark("t_release", rel.id);
    save();
    return true;
  }
  function releaseApproved(woPackId: string): boolean {
    return db.releases.some((r) => String(r.woPackId) === String(woPackId) && r.disposition === "Approved");
  }
  /* ---------- FG ledger (Kartu Stock Barang Jadi) ---------- */
  function fgTxnById(id: string): FgTxn | null {
    return db.fgTxns.find((x) => String(x.id) === String(id)) ?? null;
  }
  function fgNet(kodeFg: string): number {
    return db.fgTxns.reduce((a, t) => (t.kodeFg === kodeFg ? a + (Number(t.qty) || 0) : a), 0);
  }
  function fgSoh(kodeFg: string): number {
    return Engine.round4(fgNet(kodeFg));
  }
  function postFgTxn(t: Partial<FgTxn>): FgTxn {
    const rec: FgTxn = {
      id: t.id || uid("FGT"), txnType: t.txnType || "RECEIPT",
      fgId: t.fgId || "", kodeFg: t.kodeFg || "", fgReceiptId: t.fgReceiptId || "", doId: t.doId || "",
      qty: Number(t.qty) || 0, uom: t.uom || "pcs",
      refType: t.refType || "", refId: t.refId || "", note: t.note || "",
      txnAt: t.txnAt || Engine.nowWIB(),
    };
    db.fgTxns.unshift(rec);
    sync?.mark("t_fg_txn", rec.id);
    return rec;
  }
  function fgLedgerFor(kodeFg: string): { txn: FgTxn; balance: number }[] {
    const rows = db.fgTxns.filter((t) => t.kodeFg === kodeFg).slice()
      .sort((a, b) => String(a.txnAt || "").localeCompare(String(b.txnAt || ""))
        || String(a.id).localeCompare(String(b.id)));
    let bal = 0;
    return rows.map((t) => { bal = Engine.round4(bal + (Number(t.qty) || 0)); return { txn: t, balance: bal }; });
  }

  /* ---------- FG receipt / lot (FR-PR-02) ---------- */
  function fgReceiptById(id: string): FgReceipt | null {
    return db.fgReceipts.find((x) => String(x.id) === String(id)) ?? null;
  }
  function fgLotsFor(fgId: string): FgReceipt[] {
    return db.fgReceipts
      .filter((r) => String(r.fgId) === String(fgId) && (Number(r.qtyOnHand) || 0) > 0)
      .sort((a, b) => String(a.producedAt || "").localeCompare(String(b.producedAt || ""))
        || String(a.id).localeCompare(String(b.id)));
  }
  function fgReservedOnReceipt(receiptId: string): number {
    const open: Record<string, boolean> = {};
    db.deliveryOrders.forEach((d) => { if (d.status === "Open") open[String(d.id)] = true; });
    return db.deliveryLines.reduce(
      (a, l) => (open[String(l.doId)] && String(l.fgReceiptId) === String(receiptId) ? a + (Number(l.qty) || 0) : a), 0);
  }
  function fgAvailableOnReceipt(receiptId: string): number {
    const r = fgReceiptById(receiptId);
    if (!r) return 0;
    return Math.max(0, Engine.round4((Number(r.qtyOnHand) || 0) - fgReservedOnReceipt(receiptId)));
  }
  function fgPick(fgId: string, qty: number): { picks: FgPickLine[]; short: number } {
    let need = Number(qty) || 0;
    const picks: FgPickLine[] = [];
    if (need > 0) {
      fgLotsFor(fgId).forEach((r) => {
        if (need <= 0) return;
        const take = Math.min(need, fgAvailableOnReceipt(r.id));
        if (take > 0) {
          picks.push({ fgReceiptId: r.id, batchLot: r.batchLot, kodeFg: r.kodeFg, qty: Engine.round4(take), uom: r.uom });
          need = Engine.round4(need - take);
        }
      });
    }
    return { picks, short: Engine.round4(Math.max(0, need)) };
  }
  function backflushRequirement(fgId: string, fgQty: number, bulkWoId?: string): BackflushLine[] {
    const bom = bomByFg(fgId);
    if (!bom) return [];
    const ex = Engine.explode(bom, Number(fgQty) || 0, matMap());
    const dispensed: Record<string, number> = {};
    db.stagings.forEach((s) => {
      if (s.status === "Dispensed" && (!bulkWoId || String(s.woId) === String(bulkWoId))) {
        dispensed[s.materialCode] = Engine.round4((dispensed[s.materialCode] || 0) + (Number(s.qty) || 0));
      }
    });
    return ex.lines.map((l) => {
      const req = Engine.round4(l.gross);
      const dis = Engine.round4(dispensed[l.materialCode] || 0);
      return {
        materialCode: l.materialCode, materialName: l.name, section: l.section,
        required: req, dispensed: dis, toIssue: Engine.round4(Math.max(0, req - dis)), uom: l.unit || "",
      };
    }).filter((r) => r.toIssue > 0);
  }
  function createFgReceipt(inp: FgReceiptInput): { receipt: FgReceipt } | { error: string } {
    const pack = packWoById(inp.woPackId ?? "");
    if (!pack) return { error: "Pack work order not found" };
    if (!releaseApproved(pack.id)) return { error: "Only an APPROVED release (FR-QC-06) may be received into FG stock" };
    if (db.fgReceipts.some((r) => String(r.woPackId) === String(pack.id))) {
      return { error: "This pack work order has already been received into FG stock" };
    }
    const fg = fgById(pack.fgId);
    const kodeFg = (fg && fg.kodeFG) || inp.kodeFg || pack.fgId || "";
    const qty = Number(inp.qty != null ? inp.qty : pack.actualYield) || 0;
    if (qty <= 0) return { error: "Received quantity must be greater than zero" };
    const rel = db.releases.find((r) => String(r.woPackId) === String(pack.id) && r.disposition === "Approved") ?? null;
    const date = inp.date || Engine.todayISO();
    const rec: FgReceipt = {
      id: uid("FGR"),
      receiptNo: `FGR/${Engine.romanMonth(date)}/${Engine.yearOf(date)}/${Engine.pad(nextSeq("fgr"), 3)}`,
      woPackId: pack.id, releaseId: rel ? rel.id : "", fgId: pack.fgId || "", kodeFg,
      batchLot: inp.batchLot || (rel && rel.batchLot) || pack.bulkCode || "", campaignNo: pack.campaignNo || "",
      qty, qtyOnHand: qty, uom: inp.uom || pack.outputUnit || "pcs",
      expiry: inp.expiry || "", producedAt: inp.producedAt || Engine.nowWIB(),
      receivedAt: date, receivedBy: db.meta.user.email || db.meta.user.name || "", backflush: [], note: inp.note || "",
    };
    backflushRequirement(pack.fgId, qty, pack.bulkWoId).forEach((r) => {
      const picked = fefoPick(r.materialCode, r.toIssue);
      const picks: { lotNo: string; lotId: string; qty: number }[] = [];
      picked.picks.forEach((p) => {
        const lot = lotById(p.lotId);
        if (lot) {
          lot.qty = Engine.round4(Math.max(0, (Number(lot.qty) || 0) - p.qty));
          sync?.mark("t_inventory_lot", lot.id);
        }
        postTxn({
          txnType: "ISSUE", materialCode: r.materialCode, materialName: r.materialName,
          lotId: p.lotId, woId: pack.bulkWoId || "", qty: -p.qty, uom: p.uom,
          refType: "BACKFLUSH", refId: rec.id, note: `Backflush FG receipt ${rec.receiptNo} lot ${p.lotNo || ""}`,
        });
        picks.push({ lotNo: p.lotNo || "", lotId: p.lotId, qty: p.qty });
      });
      r.issued = Engine.round4(picked.picks.reduce((a, p) => a + p.qty, 0));
      r.short = picked.short;
      r.picks = picks;
      rec.backflush.push(r);
    });
    db.fgReceipts.unshift(rec);
    sync?.mark("t_fg_receipt", rec.id);
    postFgTxn({
      txnType: "RECEIPT", fgId: rec.fgId, kodeFg, fgReceiptId: rec.id,
      qty, uom: rec.uom, refType: "FG_RECEIPT", refId: rec.id,
      note: `FG receipt ${rec.receiptNo} batch ${rec.batchLot || "-"}`,
    });
    audit("RECEIPT", "FG Receipt",
      `${rec.receiptNo} ${kodeFg} + ${Engine.fmtNum(qty, 0)} ${rec.uom} (batch ${rec.batchLot || "-"}) from ` +
      `${pack.woNo || pack.id}; backflushed ${rec.backflush.length} component line(s)`);
    save();
    return { receipt: rec };
  }
  function saveFgReceipt(rec: FgReceipt, isNew: boolean, oldId?: string | null): FgReceipt {
    replaceRow(db.fgReceipts, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "FG Receipt",
      `${rec.receiptNo} ${rec.kodeFg} on-hand ${Engine.fmtNum(rec.qtyOnHand, 0)}`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_fg_receipt", oldId, "delete");
    sync?.mark("t_fg_receipt", rec.id);
    save();
    return rec;
  }
  /* ---------- delivery order / Surat Jalan (outbound) ---------- */
  function deliveryById(id: string): DeliveryOrder | null {
    return db.deliveryOrders.find((x) => String(x.id) === String(id)) ?? null;
  }
  function deliveryLinesFor(doId: string): DeliveryLine[] {
    return db.deliveryLines.filter((l) => String(l.doId) === String(doId));
  }
  function deliveryQty(doId: string): number {
    return Engine.round4(deliveryLinesFor(doId).reduce((a, l) => a + (Number(l.qty) || 0), 0));
  }
  function soDeliveredQty(soId: string): number {
    const closed: Record<string, boolean> = {};
    db.deliveryOrders.forEach((d) => { if (d.status === "Closed" && String(d.soId) === String(soId)) closed[String(d.id)] = true; });
    return Engine.round4(db.deliveryLines.reduce(
      (a, l) => (closed[String(l.doId)] ? a + (Number(l.qty) || 0) : a), 0));
  }
  function soRemainingQty(soId: string): number {
    const so = soById(soId);
    if (!so) return 0;
    return Math.max(0, Engine.round4((Number(so.orderQty) || 0) - soDeliveredQty(soId)));
  }
  function createDeliveryOrder(inp: DeliveryInput): { do: DeliveryOrder; short: number } | { error: string } {
    const so = soById(inp.soId ?? "");
    if (!so) return { error: "Sales order not found" };
    if (so.status !== "Confirmed") return { error: "Only a CONFIRMED sales order may be delivered" };
    const qty = Number(inp.qty) || 0;
    if (qty <= 0) return { error: "Delivery quantity must be greater than zero" };
    const remaining = soRemainingQty(so.id);
    if (qty > remaining) return { error: `Quantity exceeds the SO remaining ${Engine.fmtNum(remaining, 0)}` };
    const fg = fgById(so.fgId);
    const kodeFg = (fg && fg.kodeFG) || so.fgId || "";
    const picked = fgPick(so.fgId, qty);
    if (!picked.picks.length) return { error: `No finished-goods stock for ${kodeFg} - receive an Approved pack WO first` };
    const date = inp.date || Engine.todayISO();
    const cust = so.customerId ? customerById(so.customerId) : null;
    const rec: DeliveryOrder = {
      id: uid("SJ"), sjNo: Engine.noRequest("SJ", nextSeq("sj"), date),
      soId: so.id, customerId: so.customerId || "", customerName: (cust && cust.name) || inp.customerName || "",
      fgId: so.fgId || "", kodeFg, vehicle: inp.vehicle || "", driver: inp.driver || "",
      status: "Open", deliveredAt: "", note: inp.note || "",
    };
    db.deliveryOrders.unshift(rec);
    sync?.mark("t_delivery_order", rec.id);
    picked.picks.forEach((p) => {
      const line: DeliveryLine = {
        id: uid("DL"), doId: rec.id, fgReceiptId: p.fgReceiptId, batchLot: p.batchLot || "",
        kodeFg: p.kodeFg || kodeFg, qty: p.qty, uom: p.uom || "pcs", note: "",
      };
      db.deliveryLines.unshift(line);
      sync?.mark("t_delivery_line", line.id);
    });
    audit("CREATE", "Delivery Order",
      `${rec.sjNo} - ${kodeFg} x ${Engine.fmtNum(deliveryQty(rec.id), 0)} against ${so.noSo || so.id}` +
      `${picked.short > 0 ? ` (short ${Engine.fmtNum(picked.short, 0)})` : ""}`);
    save();
    return { do: rec, short: picked.short };
  }
  function saveDeliveryOrder(rec: DeliveryOrder, isNew: boolean, oldId?: string | null): DeliveryOrder {
    replaceRow(db.deliveryOrders, "id", oldId || rec.id, rec, false);
    audit(isNew ? "CREATE" : "UPDATE", "Delivery Order", `${rec.sjNo} [${rec.status}]`);
    if (!isNew && oldId && oldId !== rec.id) sync?.mark("t_delivery_order", oldId, "delete");
    sync?.mark("t_delivery_order", rec.id);
    save();
    return rec;
  }
  function closeDeliveryOrder(id: string): boolean {
    const d = deliveryById(id);
    if (!d) return false;
    const ok = createRbac(db.meta.user.role).canTransition("deliveryOrder", d.status, "Closed");
    if (!ok) {
      audit("DENY", "Delivery Order", `${d.sjNo} - ${d.status} \u2192 Closed not allowed`);
      save();
      return false;
    }
    deliveryLinesFor(d.id).forEach((l) => {
      const r = fgReceiptById(l.fgReceiptId);
      if (r) {
        r.qtyOnHand = Engine.round4(Math.max(0, (Number(r.qtyOnHand) || 0) - (Number(l.qty) || 0)));
        sync?.mark("t_fg_receipt", r.id);
      }
      postFgTxn({
        txnType: "ISSUE", fgId: d.fgId, kodeFg: l.kodeFg || d.kodeFg, fgReceiptId: l.fgReceiptId, doId: d.id,
        qty: -(Number(l.qty) || 0), uom: l.uom || "pcs", refType: "SJ", refId: d.id,
        note: `Surat Jalan ${d.sjNo} batch ${l.batchLot || "-"}`,
      });
    });
    d.status = "Closed";
    d.deliveredAt = Engine.nowWIB();
    sync?.mark("t_delivery_order", d.id);
    audit("TRANSITION", "Delivery Order", `${d.sjNo} - Open \u2192 Closed (${Engine.fmtNum(deliveryQty(d.id), 0)} shipped)`);
    const so = soById(d.soId);
    if (so && so.status === "Confirmed" && soDeliveredQty(so.id) >= (Number(so.orderQty) || 0)) {
      so.status = "Closed";
      sync?.mark("t_sales_order", so.id);
      audit("TRANSITION", "Sales Order", `${so.noSo} - Confirmed \u2192 Closed (fully delivered via ${d.sjNo})`);
    }
    save();
    return true;
  }
  function voidDeliveryOrder(id: string): boolean {
    const d = deliveryById(id);
    if (!d || d.status !== "Open") return false;
    const ok = createRbac(db.meta.user.role).canTransition("deliveryOrder", d.status, "Void");
    if (!ok) {
      audit("DENY", "Delivery Order", `${d.sjNo} - Void not allowed`);
      save();
      return false;
    }
    d.status = "Void";
    sync?.mark("t_delivery_order", d.id);
    audit("CANCEL", "Delivery Order", `${d.sjNo} voided - FG reservation released`);
    save();
    return true;
  }
  /* ---------- Simulation & request documents ---------- */
  function saveSim(rec: SimRecord): void {
    db.sims.unshift(rec);
    audit("CREATE", "Order Simulation", `${rec.noSim} ${rec.fgKode} x ${rec.orderQty}`);
    sync?.mark("sims", rec.id);
    save();
  }
  function saveRequest(rec: RequestDoc): void {
    db.requests.unshift(rec);
    audit("CREATE", rec.type === "MR" ? "Material Request" : "Purchase Request",
      `${rec.noDoc} (${rec.lines.length} lines) for ${rec.fgKode}`);
    sync?.mark("requests", rec.id);
    save();
  }
  function deleteSim(id: string): void {
    const rec = db.sims.find((x) => x.id === id);
    db.sims = db.sims.filter((x) => x.id !== id);
    if (rec) audit("DELETE", "Order Simulation", `${rec.noSim} ${rec.fgKode} x ${rec.orderQty}`);
    sync?.mark("sims", id, "delete");
    save();
  }
  function deleteRequest(id: string): void {
    const rec = db.requests.find((x) => x.id === id);
    db.requests = db.requests.filter((x) => x.id !== id);
    if (rec) audit("DELETE", rec.type === "MR" ? "Material Request" : "Purchase Request",
      `${rec.noDoc} (${rec.lines.length} lines) for ${rec.fgKode}`);
    sync?.mark("requests", id, "delete");
    save();
  }
  /* ---------- Material ---------- */
  function saveMaterial(rec: Material, isNew: boolean, oldCode?: string | null): Material {
    replaceRow(db.materials, "code", oldCode || rec.code, rec, true);
    audit(isNew ? "CREATE" : "UPDATE", "Master Material",
      `${rec.code} ${rec.name} (stock ${Engine.fmtNum(rec.stockQty)} ${rec.unit})`);
    if (!isNew && oldCode && oldCode !== rec.code) sync?.mark("materials", oldCode, "delete");
    sync?.mark("materials", rec.code);
    save();
    return rec;
  }
  function deleteMaterial(code: string): boolean {
    const used = db.boms.some((b) => b.items.some((it) => it.materialCode === code));
    if (used) return false;
    const m = matMap()[code];
    db.materials = db.materials.filter((x) => x.code !== code);
    if (m) audit("DELETE", "Master Material", `${code} ${m.name}`);
    sync?.mark("materials", code, "delete");
    save();
    return true;
  }
  /* ---------- pipeline masters ---------- */
  function saveMaster<K extends MasterKind>(which: K, rec: MasterMap[K], isNew: boolean, oldId?: string | null): MasterMap[K] {
    const cfg = MASTER_CFG[which];
    const list = db[cfg.store] as unknown as MasterMap[K][];
    const recId = (rec as unknown as { id: string }).id;
    replaceRow(list, "id" as keyof MasterMap[K], oldId || recId, rec, true);
    audit(isNew ? "CREATE" : "UPDATE", cfg.label, (cfg.describe as (r: MasterMap[K]) => string)(rec));
    if (!isNew && oldId && oldId !== recId) sync?.mark(cfg.table, oldId, "delete");
    sync?.mark(cfg.table, recId);
    save();
    return rec;
  }
  function deleteMaster(which: MasterKind, id: string): void {
    const cfg = MASTER_CFG[which];
    const list = db[cfg.store] as unknown as { id: string }[];
    const rec = list.find((x) => String(x.id) === String(id));
    db[cfg.store] = list.filter((x) => String(x.id) !== String(id)) as never;
    if (rec) audit("DELETE", cfg.label, (cfg.describe as (r: never) => string)(rec as never));
    sync?.mark(cfg.table, id, "delete");
    save();
  }
  function masterById<K extends MasterKind>(which: K, id: string): MasterMap[K] | null {
    const cfg = MASTER_CFG[which];
    const list = db[cfg.store] as unknown as MasterMap[K][];
    return list.find((r) => String((r as unknown as { id: string }).id) === String(id)) ?? null;
  }
  const customerById = (id: string) => masterById("customer", id);
  const salesById = (id: string) => masterById("sales", id);
  const brandById = (id: string) => masterById("brand", id);
  const supplierById = (id: string) => masterById("supplier", id);
  const formulatorById = (id: string) => masterById("formulator", id);
  const formulaById = (id: string) => masterById("formula", id);
  const formulaLabById = (id: string) => masterById("formulaLab", id);
  const formulaStabById = (id: string) => masterById("formulaStab", id);
  const formulaMachineById = (id: string) => masterById("formulaMachine", id);
  const packagingById = (id: string) => masterById("packaging", id);
  const mixerById = (id: string) => masterById("mixer", id);
  /* ---------- BOM ---------- */
  function saveBOM(rec: Bom, isNew: boolean): Bom {
    replaceRow(db.boms, "id", rec.id, rec, false);
    const fg = fgById(rec.fgId);
    audit(isNew ? "CREATE" : "UPDATE", "Bill of Material",
      `${rec.noBom} rev ${rec.revision} for ${fg ? fg.kodeFG : rec.fgId} [${rec.status}] ${rec.items.length} lines`);
    sync?.mark("boms", rec.id);
    save();
    return rec;
  }
  function deleteBOM(id: string): void {
    const b = db.boms.find((x) => x.id === id);
    db.boms = db.boms.filter((x) => x.id !== id);
    if (b) audit("DELETE", "Bill of Material", b.noBom);
    sync?.mark("boms", id, "delete");
    save();
  }
  const exportMasterCsv = () => exportMasterCSV(db);
  const exportCrosswalkCsv = () => exportCrosswalkCSV(db);

  return {
    get: () => db,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    version: () => version,
    bindSync(next: StoreSync | null) { sync = next; },
    setUser, saveSettings, exportJSON, importJSON, resetToSample,
    save, hydrate, audit, nextSeq, uid, runExpiryAudit,
    matMap, fgById, bomByFg,
    saveFG, deleteFG, reviseFG, reviseFormulaFG, revisePackagingFG, recodeFG,
    saveMaterial, deleteMaterial, saveMaster, deleteMaster, masterById,
    customerById, salesById, brandById, supplierById, formulaById, formulaLabById,
    formulaStabById, formulaMachineById, packagingById, mixerById, formulatorById,
    saveBOM, deleteBOM,
    soById, saveSalesOrder, transitionSO, deleteSalesOrder, savePpicRun,
    customerPoById, customerPoLinesFor, sosForPoLine, poLineOpenedQty, poLineOpenQty, poLineProgress,
    checkSoAgainstPo, saveCustomerPo, cancelCustomerPo, deleteCustomerPo,
    txnById, sohOf, openingOf, allocatedOf, availableOf, ledgerFor, postTxn,
    poById, createPoFromPr, savePurchaseOrder, receivePoLine,
    lotById, saveLot, setLotStatus, reservedOnLot, releasedLots, fefoPick,
    stagingById, createStaging, dispenseStaging, cancelStaging,
    lcById, clearancesFor, clearancePassed, createLineClearance, saveLineClearance, setClearanceStatus,
    ipcById, ipcLimit, createIpcRecord, saveIpcRecord,
    phaseById, phasesFor, saveBulkPhase, deleteBulkPhase, transitionBulkWo,
    btipById, createBtipTransfer, saveBtipTransfer,
    packWoById, rendemenOf, createPackWo, saveWorkOrderPack, transitionPackWo,
    releaseById, createRelease, saveRelease, setReleaseDisposition, releaseApproved,
    fgTxnById, fgNet, fgSoh, postFgTxn, fgLedgerFor,
    fgReceiptById, fgLotsFor, fgReservedOnReceipt, fgAvailableOnReceipt, fgPick,
    backflushRequirement, createFgReceipt, saveFgReceipt,
    deliveryById, deliveryLinesFor, deliveryQty, soDeliveredQty, soRemainingQty,
    createDeliveryOrder, saveDeliveryOrder, closeDeliveryOrder, voidDeliveryOrder,
    saveSim, saveRequest, deleteSim, deleteRequest,
    exportMasterCSV: exportMasterCsv, exportCrosswalkCSV: exportCrosswalkCsv,
  };
}

export type StoreApi = ReturnType<typeof createStore>;
