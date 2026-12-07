export interface MetaUser { name: string; email: string; role: string }

export interface Meta {
  app: string;
  version: number;
  company: string;
  user: MetaUser;
  seq: Record<string, number>;
  expWarnDays: number;
  lastExpiryAudit: string;
  fgStatus: Record<string, string>;
}

export const SEQ_KEYS = [
  "bom", "mr", "pr", "sim", "so", "po", "rcv", "wo", "btip", "qc", "sj",
  "calloff", "campaign", "staging", "wop", "lc", "ipc", "rel", "fgr",
] as const;

export interface Fg {
  id: string;
  ffs: string;
  fps: string;
  deskripsi: string;
  brandId: string;
  formulaId: string;
  packagingId: string;
  app: string;
  form: string;
  seq: number;
  sizeLetter: string;
  nettoMl: number;
  rev: number;
  legacyCode: string;
  kodeNA: string;
  tglExpire: string;
  discontinue: boolean;
  diubahOleh: string;
  waktuUpdate: string;
  kodeFG: string;
  status: string;
}

export interface SupplierLink { supplierId: string; moq: number; leadDays: number }

export interface Material {
  code: string;
  name: string;
  category: string;
  unit: string;
  stockQty: number;
  stocked: boolean;
  supplier: string;
  supplierId: string;
  moq: number;
  leadDays: number;
  supplierLinks: SupplierLink[];
}

export interface Customer { id: string; name: string; address: string; pic: string; contact: string; terms: string }
export interface Brand { id: string; name: string; customerId: string }
export interface Supplier extends Customer { category: string }

export interface FormulaLine { materialCode: string; pct: number; note: string }
export interface SpecialHandlingRow { material: string; handling: string }

export interface Formula {
  id: string;
  kategori: string;
  customerId: string;
  urutan: number;
  bj: number;
  phMin: number | "";
  phMax: number | "";
  viscosity: string;
  stabTk: string;
  stabTkul: string;
  stabT50: string;
  stabTm: string;
  productName: string;
  variant: string;
  pdrNo: string;
  specialHandling: SpecialHandlingRow[];
  dosageForm: string;
  note: string;
  lines: FormulaLine[];
}

export interface SpecRow { parameter: string; std: string; method: string }
export interface FormulaLab {
  id: string;
  specs: SpecRow[];
  expiry: string;
  sprRef: string;
  storageTemp: string;
  note: string;
  status: string;
  updated: string;
  by: string;
  /* migration 017 cache columns; still written by the row mapper */
  phResult: number | null;
  viscosity: string;
  bj: number | null;
  appearance: string;
  odor: string;
  tpc: string;
  ym: string;
  testDate: string;
  labRef: string;
  analyst: string;
}

export interface ObsRow { cond: string; status: string; week: number; note: string }
export interface FormulaStab {
  id: string;
  startDate: string;
  protocol: string;
  weeksTotal: number;
  weeksObserved: number;
  obs: ObsRow[];
  panelRef: string;
  microRef: string;
  compatRef: string;
  stabRef: string;
  note: string;
  status: string;
  updated: string;
  by: string;
}

export interface MixerParam {
  mixerId: string; batchLabel: string; suhu: string; homogenizer: string;
  disperser: string; mixer: string; scraper: string; time: string; timeType: string;
}
export interface MachineStep {
  materials: string[]; instruction: string; vessel: string; outputLabel: string;
  ccp: boolean; ccpNote: string; params: MixerParam[];
}
export interface MachinePhase {
  name: string;
  steps: MachineStep[];
}
export interface FormulaMachine {
  id: string;
  mixerId: string;
  mixerName: string;
  vessel: string;
  equipment: string[];
  phases: MachinePhase[];
  vacuum: string;
  note: string;
  status: string;
  updated: string;
  by: string;
}

export interface PackagingLine { materialCode: string; qty: number; supportedBy: "Astoria" | "Customer"; note: string }
export interface PackStep { step: string; param: string }
export interface Packaging {
  id: string;
  customerId: string;
  urutanVarian: number;
  productName: string;
  volumeMl: number;
  fillTolPct: number;
  revisi: number;
  inkjetSyntax: string;
  note: string;
  variants: string[];
  container: string[];
  machines: string[];
  steps: PackStep[];
  storageTemp: string;
  mboxQty: number;
  fillMinMl: number | null;
  fillMaxMl: number | null;
  lines: PackagingLine[];
}

export interface Mixer { id: string; name: string; vessel: string; capacityKg: number; active: boolean }

export interface BomItem {
  section: "FORMULA" | "KEMAS";
  materialCode: string;
  qtyPerUnit: number;
  qtyPerBatch: number;
  unit: string;
  supportedBy: string;
  lossPct: number;
  pct: number;
  note: string;
}
export interface Bom {
  id: string;
  noBom: string;
  fgId: string;
  revision: number;
  mulaiBerlaku: string;
  customer: string;
  noCustomer: string;
  bulkCode: string;
  batchSize: string;
  batchYield: number;
  status: string;
  formulaId: string;
  packagingId: string;
  customerId: string;
  items: BomItem[];
}

export interface SalesOrder {
  id: string;
  noSo: string;
  customerId: string;
  fgId: string;
  kodeBarang: string;
  nettoPerUnit: number;
  orderQty: number;
  deliveryDate: string;
  status: string;
  note: string;
  createdBy: string;
}

export interface PurchaseReq {
  id: string;
  reqNo: string;
  soId: string;
  fgId: string;
  materialCode: string;
  materialName: string;
  qty: number;
  netQty: number;
  unit: string;
  moq: number;
  supplier: string;
  supplierId: string;
  requiredBy: string;
  status: string;
}

export interface Calloff {
  id: string;
  callOffNo: string;
  soId: string;
  fgId: string;
  customerId: string;
  materialCode: string;
  materialName: string;
  qty: number;
  unit: string;
  requiredBy: string;
  status: string;
}

export interface WorkOrderBulk {
  id: string;
  woNo: string;
  campaignNo: string;
  soId: string;
  fgId: string;
  bulkCode: string;
  mixerId: string;
  batchSeq: number;
  plannedKg: number;
  status: string;
}

export interface PurchaseOrder {
  id: string;
  poNo: string;
  prId: string;
  supplier: string;
  supplierId: string;
  materialCode: string;
  materialName: string;
  qty: number;
  receivedQty: number;
  unitPrice: number;
  unit: string;
  leadDays: number;
  eta: string;
  status: string;
  note: string;
}

export interface InventoryLot {
  id: string;
  lotNo: string;
  materialCode: string;
  materialName: string;
  poId: string;
  qty: number;
  qtyReceived: number;
  uom: string;
  receivedAt: string;
  coaRef: string;
  halalRef: string;
  msdsRef: string;
  expiry: string;
  status: string;
  note: string;
}

export interface InventoryTxn {
  id: string;
  txnType: "RECEIPT" | "ISSUE" | "TRANSFER" | "ADJUST";
  materialCode: string;
  materialName: string;
  lotId: string;
  woId: string;
  qty: number;
  uom: string;
  refType: string;
  refId: string;
  note: string;
  txnAt: string;
}

export interface Staging {
  id: string;
  stagingNo: string;
  docType: "FR-PP-01" | "FR-PP-04";
  woId: string;
  campaignNo: string;
  fgId: string;
  materialCode: string;
  materialName: string;
  lotId: string;
  lotNo: string;
  qty: number;
  uom: string;
  status: string;
  weighedBy: string;
  weighedAt: string;
  note: string;
}

export interface SimLine {
  section: string;
  materialCode: string;
  name: string;
  unit: string;
  supportedBy: string;
  lossPct: number;
  perUnit: number;
  gross: number;
  onHand: number;
  stocked: boolean;
  mrQty: number;
  prQty: number;
}

export interface SimRecord {
  id: string;
  noSim: string;
  date: string;
  fgId: string;
  fgKode: string;
  fgName: string;
  bomId: string;
  noBom: string;
  orderQty: number;
  lines: SimLine[];
  mrDocNo: string;
  prDocNo: string;
}

export interface RequestLine { code: string; name: string; unit: string; qty: number; onHand: number; remark: string }

export interface RequestDoc {
  id: string;
  type: "MR" | "PR";
  noDoc: string;
  date: string;
  fgId: string;
  fgKode: string;
  fgName: string;
  noBom: string;
  orderQty: number;
  lines: RequestLine[];
}

export interface AuditEntry { ts: string; user: string; role: string; action: string; entity: string; detail: string }

export interface Db {
  meta: Meta;
  fgs: Fg[];
  materials: Material[];
  customers: Customer[];
  brands: Brand[];
  suppliers: Supplier[];
  formulas: Formula[];
  formulaLab: FormulaLab[];
  formulaStab: FormulaStab[];
  formulaMachine: FormulaMachine[];
  packagings: Packaging[];
  mixers: Mixer[];
  boms: Bom[];
  salesOrders: SalesOrder[];
  purchaseReqs: PurchaseReq[];
  calloffs: Calloff[];
  workOrdersBulk: WorkOrderBulk[];
  purchaseOrders: PurchaseOrder[];
  inventoryLots: InventoryLot[];
  inventoryTxns: InventoryTxn[];
  stagings: Staging[];
  sims: SimRecord[];
  requests: RequestDoc[];
  audit: AuditEntry[];
}
