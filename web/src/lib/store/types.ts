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
  /* demo pipeline flags written by the Admin seed (Plan 5) */
  demoLoaded?: boolean;
  demoSoId?: string;
  demoFgId?: string;
  demoPackWoId?: string;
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
  sediaan: string;
  appearance: string;
  remark: string;
}

export interface Customer { id: string; name: string; address: string; pic: string; contact: string; email: string; sales: string; salesIds: string[]; terms: string }
export interface SalesRep { id: string; name: string; active: boolean }
export interface Formulator { id: string; name: string; active: boolean }
export interface Brand { id: string; name: string; customerId: string; customerIds: string[] }
export interface Supplier { id: string; name: string; address: string; pic: string; contact: string; terms: string; category: string }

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
  formulatorId: string;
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
export interface PackagingVariant { name: string; na: string }
export interface PrintPosition {
  id: string;
  caption: string;
  variant: string;
  storagePath: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}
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
  variants: PackagingVariant[];
  container: string[];
  machines: string[];
  steps: PackStep[];
  storageTemp: string;
  mboxQty: number;
  fillMinMl: number | null;
  fillMaxMl: number | null;
  lines: PackagingLine[];
  fpsDocNo: string;
  docDate: string;
  bulkStatus: string;
  sourceDocName: string;
  printPositions: PrintPosition[];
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
  poLineId?: string;
}

export interface CustomerPo {
  id: string;
  poNo: string;
  customerId: string;
  poDate: string;
  status: string;
  note: string;
  createdBy: string;
}

export interface CustomerPoLine {
  id: string;
  poId: string;
  lineNo: number;
  fgId: string;
  kodeBarang: string;
  qty: number;
  deliveryDate: string;
  note: string;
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

export type ClearanceType = "FR-QA-21" | "FR-QA-22" | "FR-QA-23";
export interface ClearanceCheck { item: string; ok: boolean; note: string }
export interface LineClearance {
  id: string;
  clearanceNo: string;
  clearanceType: ClearanceType;
  woType: "Bulk" | "Pack";
  woId: string;
  woRef: string;
  campaignNo: string;
  checklist: ClearanceCheck[];
  status: string;
  qcSigner: string;
  qcTime: string;
  note: string;
}

export type IpcType = "FR-QA-25" | "FR-QC-05" | "PROCESS";
export interface IpcCheck { param: string; value: number; unit: string; min: number | ""; max: number | ""; pass?: boolean }
export interface IpcRecord {
  id: string;
  ipcNo: string;
  ipcType: IpcType;
  woId: string;
  woRef: string;
  campaignNo: string;
  fgId: string;
  checks: IpcCheck[];
  result: "Pass" | "Fail";
  inspector: string;
  recordedAt: string;
  note: string;
}

export interface WoBulkPhase {
  id: string;
  woId: string;
  phaseNo: number;
  phaseName: string;
  materialCode: string;
  materialName: string;
  theoreticalKg: number;
  actualKg: number;
  vessel: string;
  homogenizerHz: number;
  temperatureC: number;
  startedAt: string;
  endedAt: string;
  operator: string;
  note: string;
}

export interface BtipTransfer {
  id: string;
  transferNo: string;
  woId: string;
  campaignNo: string;
  fromVessel: string;
  toHopper: string;
  bulkCode: string;
  qty: number;
  uom: string;
  transferredBy: string;
  qaBy: string;
  transferredAt: string;
  status: string;
  note: string;
}

export interface WorkOrderPack {
  id: string;
  woNo: string;
  campaignNo: string;
  soId: string;
  fgId: string;
  bulkWoId: string;
  bulkCode: string;
  status: string;
  theoreticalOutput: number;
  rejects: number;
  actualYield: number;
  outputUnit: string;
  laborHours: number;
  machineHours: number;
  rendemenPct: number;
  varianceRemark: string;
  startedAt: string;
  doneAt: string;
  note: string;
}

export interface Release {
  id: string;
  releaseNo: string;
  woPackId: string;
  fgId: string;
  campaignNo: string;
  batchLot: string;
  disposition: string;
  qaCopy: string;
  qcCopy: string;
  signer: string;
  releasedAt: string;
  note: string;
}

export interface BackflushPick { lotNo: string; lotId: string; qty: number }
export interface BackflushLine {
  materialCode: string;
  materialName: string;
  section: string;
  required: number;
  dispensed: number;
  toIssue: number;
  uom: string;
  issued?: number;
  short?: number;
  picks?: BackflushPick[];
}

export interface FgReceipt {
  id: string;
  receiptNo: string;
  woPackId: string;
  releaseId: string;
  fgId: string;
  kodeFg: string;
  batchLot: string;
  campaignNo: string;
  qty: number;
  qtyOnHand: number;
  uom: string;
  expiry: string;
  producedAt: string;
  receivedAt: string;
  receivedBy: string;
  backflush: BackflushLine[];
  note: string;
}

export interface FgTxn {
  id: string;
  txnType: "RECEIPT" | "ISSUE" | "ADJUST";
  fgId: string;
  kodeFg: string;
  fgReceiptId: string;
  doId: string;
  qty: number;
  uom: string;
  refType: string;
  refId: string;
  note: string;
  txnAt: string;
}

export interface DeliveryOrder {
  id: string;
  sjNo: string;
  soId: string;
  customerId: string;
  customerName: string;
  fgId: string;
  kodeFg: string;
  vehicle: string;
  driver: string;
  status: string;
  deliveredAt: string;
  note: string;
}

export interface DeliveryLine {
  id: string;
  doId: string;
  fgReceiptId: string;
  batchLot: string;
  kodeFg: string;
  qty: number;
  uom: string;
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
  salesReps: SalesRep[];
  brands: Brand[];
  suppliers: Supplier[];
  formulators: Formulator[];
  formulas: Formula[];
  formulaLab: FormulaLab[];
  formulaStab: FormulaStab[];
  formulaMachine: FormulaMachine[];
  packagings: Packaging[];
  mixers: Mixer[];
  boms: Bom[];
  customerPos: CustomerPo[];
  customerPoLines: CustomerPoLine[];
  salesOrders: SalesOrder[];
  purchaseReqs: PurchaseReq[];
  calloffs: Calloff[];
  workOrdersBulk: WorkOrderBulk[];
  purchaseOrders: PurchaseOrder[];
  inventoryLots: InventoryLot[];
  inventoryTxns: InventoryTxn[];
  stagings: Staging[];
  lineClearances: LineClearance[];
  ipcRecords: IpcRecord[];
  woBulkPhases: WoBulkPhase[];
  btipTransfers: BtipTransfer[];
  workOrdersPack: WorkOrderPack[];
  releases: Release[];
  fgReceipts: FgReceipt[];
  fgTxns: FgTxn[];
  deliveryOrders: DeliveryOrder[];
  deliveryLines: DeliveryLine[];
  sims: SimRecord[];
  requests: RequestDoc[];
  audit: AuditEntry[];
}
