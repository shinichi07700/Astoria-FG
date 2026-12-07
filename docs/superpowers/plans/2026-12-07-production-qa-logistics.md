# Production, QA/QC & Logistics Implementation Plan (Plan 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the outbound half of the MES: run the PPIC campaign on the floor (BMR phases, BTIP transfer, pack WOs with a rendemen gate), sign the QA gates (line clearances, IPC, release disposition), then receive approved batches into FG stock (FR-PR-02 backflush + Kartu Stock Barang Jadi) and ship them on a Surat Jalan.

**Architecture:** Ten new entities (`lineClearances`, `ipcRecords`, `woBulkPhases`, `btipTransfers`, `workOrdersPack`, `releases`, `fgReceipts`, `fgTxns`, `deliveryOrders`, `deliveryLines`) join `Db` and the sync registry, mirroring migrations 005/006 and `assets/js/sync.js` Phase 4–6 verbatim. Store logic is ported line-for-line from `assets/js/store.js` Phase 4–5 (RBAC-gated transitions, clearance-gated InProgress, rendemen 95–100% + variance remark, FEFO backflush, FIFO FG picking). Three React pages (`/production`, `/qa`, `/logistics`) reuse the existing primitives and print via `docShell`.

**Tech Stack:** Vite 8, React 19, TypeScript strict, TanStack Router/Query, supabase-js v2, Vitest + Testing Library (jsdom), Playwright (mocked Supabase). No new dependencies.

**Spec:** [2026-12-07-mes-rewrite-foundation.md](file:///G:/My%20Drive/Qoder/Astoria/FG/docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md) (roadmap item "Plan 4 — Production, QA/QC, Logistics"), legacy sources `assets/js/views-production.js`, `assets/js/views-qa.js`, `assets/js/views-logistics.js`, `assets/js/store.js` Phase 4–5, `assets/js/sync.js` Phase 4–6, `supabase/migrations/005_qa_production_execution.sql`, `supabase/migrations/006_fg_logistics.sql`.

## Global Constraints

- Work in the local clone `C:/Qoder/Astoria-FG` on branch `mes-rewrite`; every shell block starts with `cd /c/Qoder/Astoria-FG/web`.
- TypeScript strict; no `any` in public signatures; no new npm dependencies.
- Store logic is ported **verbatim** from `assets/js/store.js`: state walks go through `createRbac(db.meta.user.role).canTransition(key, from, to)` (Admin bypass), audit strings keep the legacy wording, and `sync?.mark(table, id)` fires exactly where `Sync.mark` did.
- Bulk and pack WOs may not enter `InProgress` without a `Passed` clearance of the matching type (`FR-QA-21` bulk, `FR-QA-22` pack). Pack WOs may not enter `Done` when rendemen is outside 95–100% unless a variance remark is present.
- Only a `Done` pack WO with an `Approved` release may be received into FG stock; one FG receipt per pack WO. FG SOH is derived from the append-only ledger (no opening balance).
- Backflush issues component lots FEFO, net of staging already `Dispensed` against the linked bulk WO (`Store.backflushRequirement` semantics).
- Delivery orders fit only `Confirmed` sales orders; closing draws FG lots FIFO, posts the ISSUE and closes the SO once fully delivered.
- Numbering: `Engine.noRequest(type, nextSeq(key), date)` with keys already in `SEQ_KEYS` (`lc`, `ipc`, `btip`, `wop`, `rel`, `fgr`, `sj`).
- Print output goes to `#print-area` via `docShell`; all interpolated values pass `Engine.esc`.
- UI copy in English; keep the rose/cream tokens exactly.
- Out of scope for Plan 4: settings/users/audit/recode (Plan 5), OCR UI, parity cutover.

---

### Task 1: Entities, sync mappers, normalizeDb and seed

**Files:**
- Modify: `src/lib/store/types.ts`
- Modify: `src/lib/store/createStore.ts` (normalizeDb only)
- Modify: `src/lib/store/seed.ts`
- Modify: `src/lib/sync/tables.ts`
- Test: `tests/unit/syncTables.test.ts`

**Interfaces:**
- Produces: types `LineClearance`, `IpcRecord`, `WoBulkPhase`, `BtipTransfer`, `WorkOrderPack`, `Release`, `FgReceipt`, `FgTxn`, `DeliveryOrder`, `DeliveryLine` (+ `ClearanceCheck`, `IpcCheck`, `BackflushLine`, `BackflushPick`).
- Produces: `Db.lineClearances`, `ipcRecords`, `woBulkPhases`, `btipTransfers`, `workOrdersPack`, `releases`, `fgReceipts`, `fgTxns`, `deliveryOrders`, `deliveryLines`.
- Produces (sync): ten `StoreTable` entries `t_line_clearance`, `t_ipc_record`, `t_wo_bulk_phase`, `t_btip_transfer`, `t_work_order_pack`, `t_release`, `t_fg_receipt`, `t_delivery_order`, `t_delivery_line`, `t_fg_txn`.

- [ ] **Step 1: Extend the registry-name test** in `tests/unit/syncTables.test.ts`: the expected name list becomes 32 entries, ending

```ts
"t_work_order_bulk", "t_purchase_order", "t_inventory_lot", "t_inventory_txn", "t_staging",
"t_line_clearance", "t_ipc_record", "t_wo_bulk_phase", "t_btip_transfer",
"t_work_order_pack", "t_release", "t_fg_receipt", "t_delivery_order",
"t_delivery_line", "t_fg_txn", "sims", "requests",
```

Add round-trip tests: a line clearance (checklist `[{item,ok,note}]` survives JSON), an IPC record (`checks` carry `min:""` / `max:""` through), an FG receipt with `expiry: ""` mapping to `null` and a `backflush` array, an FG txn with signed `qty: -40`, and a delivery line. Run `npx vitest --run tests/unit/syncTables.test.ts` → FAIL.

- [ ] **Step 2: Add the types** to `types.ts` after `Staging`.

```ts
export type ClearanceType = "FR-QA-21" | "FR-QA-22" | "FR-QA-23";
export interface ClearanceCheck { item: string; ok: boolean; note: string }
export interface LineClearance {
  id: string; clearanceNo: string; clearanceType: ClearanceType;
  woType: "Bulk" | "Pack"; woId: string; woRef: string; campaignNo: string;
  checklist: ClearanceCheck[]; status: string; qcSigner: string; qcTime: string; note: string;
}
export type IpcType = "FR-QA-25" | "FR-QC-05" | "PROCESS";
export interface IpcCheck { param: string; value: number; unit: string; min: number | ""; max: number | ""; pass?: boolean }
export interface IpcRecord {
  id: string; ipcNo: string; ipcType: IpcType; woId: string; woRef: string; campaignNo: string;
  fgId: string; checks: IpcCheck[]; result: "Pass" | "Fail";
  inspector: string; recordedAt: string; note: string;
}
export interface WoBulkPhase {
  id: string; woId: string; phaseNo: number; phaseName: string;
  materialCode: string; materialName: string; theoreticalKg: number; actualKg: number;
  vessel: string; homogenizerHz: number; temperatureC: number;
  startedAt: string; endedAt: string; operator: string; note: string;
}
export interface BtipTransfer {
  id: string; transferNo: string; woId: string; campaignNo: string;
  fromVessel: string; toHopper: string; bulkCode: string; qty: number; uom: string;
  transferredBy: string; qaBy: string; transferredAt: string; status: string; note: string;
}
export interface WorkOrderPack {
  id: string; woNo: string; campaignNo: string; soId: string; fgId: string;
  bulkWoId: string; bulkCode: string; status: string;
  theoreticalOutput: number; rejects: number; actualYield: number; outputUnit: string;
  laborHours: number; machineHours: number; rendemenPct: number; varianceRemark: string;
  startedAt: string; doneAt: string; note: string;
}
export interface Release {
  id: string; releaseNo: string; woPackId: string; fgId: string; campaignNo: string;
  batchLot: string; disposition: string; qaCopy: string; qcCopy: string;
  signer: string; releasedAt: string; note: string;
}
export interface BackflushPick { lotNo: string; lotId: string; qty: number }
export interface BackflushLine {
  materialCode: string; materialName: string; section: string;
  required: number; dispensed: number; toIssue: number; uom: string;
  issued?: number; short?: number; picks?: BackflushPick[];
}
export interface FgReceipt {
  id: string; receiptNo: string; woPackId: string; releaseId: string;
  fgId: string; kodeFg: string; batchLot: string; campaignNo: string;
  qty: number; qtyOnHand: number; uom: string; expiry: string;
  producedAt: string; receivedAt: string; receivedBy: string;
  backflush: BackflushLine[]; note: string;
}
export interface FgTxn {
  id: string; txnType: "RECEIPT" | "ISSUE" | "ADJUST";
  fgId: string; kodeFg: string; fgReceiptId: string; doId: string;
  qty: number; uom: string; refType: string; refId: string; note: string; txnAt: string;
}
export interface DeliveryOrder {
  id: string; sjNo: string; soId: string; customerId: string; customerName: string;
  fgId: string; kodeFg: string; vehicle: string; driver: string;
  status: string; deliveredAt: string; note: string;
}
export interface DeliveryLine {
  id: string; doId: string; fgReceiptId: string; batchLot: string;
  kodeFg: string; qty: number; uom: string; note: string;
}
```

Add to `Db` after `stagings`:

```ts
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
```

- [ ] **Step 3: normalizeDb + seed defaults** — in `normalizeDb` add `lineClearances: base.lineClearances ?? []`, and the same for the other nine. In `seed()` add the ten empty arrays to the returned object.

- [ ] **Step 4: Mappers + registrations** in `tables.ts` — copy `lcRow/lcFrom`, `ipcRow/ipcFrom`, `phaseRow/phaseFrom`, `btipRow/btipFrom`, `wopRow/wopFrom`, `relRow/relFrom`, `fgrRow/fgrFrom`, `fgtRow/fgtFrom`, `doRow/doFrom`, `dlRow/dlFrom` verbatim from `assets/js/sync.js` lines 572–736 (same snake_case columns, `nullable()` for ids/dates, `num()` for numerics, JSONB arrays passed through). Register after `t_staging`, in parent-before-child order exactly as migration 005/006:

```ts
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
```

- [ ] **Step 5: Gate** — `npx vitest --run tests/unit/syncTables.test.ts`, `npx tsc -b` → PASS. Commit `feat(web): production, QA and logistics entities + sync tables`.

---

### Task 2: Line clearances store (FR-QA-21/22/23)

**Files:** Modify `src/lib/store/createStore.ts`; Test `tests/unit/qaStore.test.ts` (new).

**Interfaces:**
- Produces: `lcById(id)`, `clearancesFor(woId): LineClearance[]`, `clearancePassed(woId, type): boolean`, `createLineClearance(inp: LineClearanceInput): LineClearance`, `saveLineClearance(rec, isNew, oldId?)`, `setClearanceStatus(id, status): boolean`.
- `LineClearanceInput = { clearanceType?: ClearanceType; woType?: "Bulk"|"Pack"; woId?: string; woRef?: string; campaignNo?: string; checklist?: ClearanceCheck[]; note?: string; date?: string }`.

- [ ] **Step 1: Failing tests** — create with defaults → `clearanceNo` equals `LC/${Engine.romanMonth("2026-12-07")}/2026/001`, status `Open`, checklist preserved; `setClearanceStatus` as `PPIC` returns false (no state change), as `QA` returns true, sets `qcSigner` to the QA email and `qcTime` non-empty; `clearancePassed` is true only for `Passed` + matching type.

- [ ] **Step 2: Implement verbatim** from `assets/js/store.js` lines 810–846, using `Engine.noRequest("LC", nextSeq("lc"), date)`. On any non-`Open` status stamp `qcSigner = db.meta.user.email || db.meta.user.name`, `qcTime = Engine.nowWIB()`. Audit entity `"Line Clearance"`, `sync?.mark("t_line_clearance", id)`.

- [ ] **Step 3: Gate** — `npx vitest --run tests/unit/qaStore.test.ts`, `npx tsc -b`. Commit `feat(web): QA line clearance store`.

---

### Task 3: IPC records and master limits

**Files:** Modify `src/lib/store/createStore.ts`; Test `tests/unit/qaStore.test.ts`.

**Interfaces:**
- Produces: `ipcById(id)`, `ipcLimit(fgId, param): { min: number | null; max: number | null; unit: string } | null`, `createIpcRecord(inp: IpcInput): IpcRecord`, `saveIpcRecord(rec, isNew, oldId?)`.
- `IpcInput = { ipcType?: IpcType; woId?: string; woRef?: string; campaignNo?: string; fgId?: string; checks?: IpcCheck[]; note?: string; date?: string }`.

- [ ] **Step 1: Failing tests** — seed formula `TO01MR03` with `phMin: 5, phMax: 6`; `ipcLimit("MSLSKLQ001A01", "ph")` returns `{min:5,max:6,unit:"pH"}`. Packaging `100200100` with `fillMinMl: 98, fillMaxMl: 102` → fill limit is the absolute band even when `fillTolPct` is 0; without a band, `volumeMl ± fillTolPct` applies. A check `value: 7` against the pH band saves with `pass:false` and `result:"Fail"`; a non-numeric value keeps `pass !== false`; inspector is stamped from `db.meta.user`.

- [ ] **Step 2: Implement verbatim** from `assets/js/store.js` lines 851–906 (`ipcLimit` resolves through `bomByFg(fgId)` → formula / packaging; `checkPass` treats NaN as pass; `saveIpcRecord` recomputes per-check `pass` and record `result`). Numbering `Engine.noRequest("IPC", nextSeq("ipc"), date)`.

- [ ] **Step 3: Gate** — tests + `npx tsc -b`. Commit `feat(web): IPC records with master limit validation`.

---

### Task 4: Bulk execution — BMR phases, BTIP, gated transitions

**Files:** Modify `src/lib/store/createStore.ts`; Test `tests/unit/productionStore.test.ts` (new).

**Interfaces:**
- Produces: `phaseById`, `phasesFor(woId)` (sorted by `phaseNo`), `saveBulkPhase(rec, isNew, oldId?)`, `deleteBulkPhase(id)`, `transitionBulkWo(id, status): boolean`.
- Produces: `btipById`, `createBtipTransfer(inp: BtipInput): BtipTransfer`, `saveBtipTransfer(rec, isNew, oldId?)`.
- `BtipInput = { woId?: string; campaignNo?: string; fromVessel?: string; toHopper?: string; bulkCode?: string; qty?: number; uom?: string; qaBy?: string; note?: string; date?: string }`.

- [ ] **Step 1: Failing tests** — seed one bulk WO `Planned`; PPIC `transitionBulkWo(id, "Released")` true; Production `InProgress` false before a passed `FR-QA-21`, true after; QA `Done` true. `saveBulkPhase` audits and `phasesFor` sorts by `phaseNo`; `deleteBulkPhase` removes. `createBtipTransfer` numbers `BTIP/<roman>/2026/001`, status `Draft`, defaults `transferredBy` from the user.

- [ ] **Step 2: Implement verbatim** from `assets/js/store.js` lines 908–963. `transitionBulkWo` refuses `InProgress` without `clearancePassed(id, "FR-QA-21")` (audit `DENY`, no save of the status change), otherwise walks the RBAC machine and marks `t_work_order_bulk`.

- [ ] **Step 3: Gate** — tests + `npx tsc -b`. Commit `feat(web): BMR phases, BTIP and clearance-gated bulk work orders`.

---

### Task 5: Pack work orders and the rendemen gate

**Files:** Modify `src/lib/store/createStore.ts`; Test `tests/unit/productionStore.test.ts`.

**Interfaces:**
- Produces: `packWoById(id)`, `rendemenOf(theoretical, actualYield): number`, `createPackWo(inp: PackWoInput): WorkOrderPack`, `saveWorkOrderPack(rec, isNew, oldId?)`, `transitionPackWo(id, status): boolean`.
- `PackWoInput = { campaignNo?: string; soId?: string; fgId?: string; bulkWoId?: string; bulkCode?: string; theoreticalOutput?: number; outputUnit?: string; note?: string; date?: string }`.

- [ ] **Step 1: Failing tests** — `rendemenOf(1000, 980)` = 98. `createPackWo` → `Planned`, `woNo` `WOP/.../001`, zero yields. PPIC `Released`; Production `InProgress` refused without `FR-QA-22`, allowed after QA pass; `InProgress` stamps `startedAt`. `Done` with `actualYield` 900 / theoretical 1000 (90%) and no remark returns false; with `varianceRemark` set returns true, stamps `doneAt`, `rendemenPct` 90. `saveWorkOrderPack` recomputes `rendemenPct`.

- [ ] **Step 2: Implement verbatim** from `assets/js/store.js` lines 965–1011.

- [ ] **Step 3: Gate** — tests + `npx tsc -b`. Commit `feat(web): pack work orders with rendemen gate`.

---

### Task 6: Release / disposition

**Files:** Modify `src/lib/store/createStore.ts`; Test `tests/unit/qaStore.test.ts`.

**Interfaces:**
- Produces: `releaseById(id)`, `createRelease(inp: ReleaseInput): Release`, `saveRelease(rec, isNew, oldId?)`, `setReleaseDisposition(id, disposition): boolean`, `releaseApproved(woPackId): boolean`.
- `ReleaseInput = { woPackId?: string; fgId?: string; campaignNo?: string; batchLot?: string; qaCopy?: string; qcCopy?: string; note?: string; date?: string }`.

- [ ] **Step 1: Failing tests** — create → `releaseNo` `REL/.../001`, disposition `Pending`; Production `setReleaseDisposition` false; QA `Approved` true, stamps `signer` + `releasedAt`; `releaseApproved` flips only after approval; `Hold → Approved` allowed by the machine.

- [ ] **Step 2: Implement verbatim** from `assets/js/store.js` lines 1013–1047.

- [ ] **Step 3: Gate** — tests + `npx tsc -b`. Commit `feat(web): release disposition store`.

---

### Task 7: FG ledger, FG receipt and FEFO backflush

**Files:** Modify `src/lib/store/createStore.ts`; Test `tests/unit/logisticsStore.test.ts` (new).

**Interfaces:**
- Produces: `fgTxnById`, `fgNet(kodeFg)`, `fgSoh(kodeFg)`, `postFgTxn(t: Partial<FgTxn>): FgTxn`, `fgLedgerFor(kodeFg): { txn: FgTxn; balance: number }[]`.
- Produces: `fgReceiptById`, `fgLotsFor(fgId)`, `fgReservedOnReceipt(receiptId)`, `fgAvailableOnReceipt(receiptId)`, `fgPick(fgId, qty): { picks: { fgReceiptId; batchLot; kodeFg; qty; uom }[]; short: number }`.
- Produces: `backflushRequirement(fgId, fgQty, bulkWoId?): BackflushLine[]`, `createFgReceipt(inp: FgReceiptInput): { receipt: FgReceipt } | { error: string }`, `saveFgReceipt(rec, isNew, oldId?)`.
- `FgReceiptInput = { woPackId?: string; qty?: number | null; batchLot?: string; expiry?: string; note?: string; date?: string }`.

- [ ] **Step 1: Failing tests** — receipt refused without an Approved release and refused a second time for the same pack WO. With a Done pack WO (actualYield 1000, bulkWoId set), an Approved release, one Released RM-1001 lot (1000 gr), and two Dispensed staging rows against that bulk WO (40 + 20 gr): `backflushRequirement` reports required 90, dispensed 60, toIssue 30; `createFgReceipt` issues 30 FEFO (`refType:"BACKFLUSH"`), decrements the lot, records `backflush[0]` `{required:90, dispensed:60, issued:30, short:0}`, posts FG RECEIPT and `fgSoh(kodeFG) === 1000`. `fgLedgerFor` returns a running balance from zero. An ISSUE of −400 brings SOH to 600.

- [ ] **Step 2: Implement verbatim** from `assets/js/store.js` lines 1056–1191. `backflushRequirement` calls `Engine.explode(bom, fgQty, matMap())`, subtracts staging rows with `status === "Dispensed"` and (`!bulkWoId || String(s.woId) === String(bulkWoId)`), and returns only `toIssue > 0` lines. `createFgReceipt` resolves `batchLot` from the release or bulk code, backflushes through `fefoPick` + `postTxn` (ISSUE, `refType:"BACKFLUSH"`, `refId` receipt id), then `postFgTxn` RECEIPT and audit `RECEIPT`/`FG Receipt` with the legacy detail string.

- [ ] **Step 3: Gate** — tests + `npx tsc -b`. Commit `feat(web): FG ledger, receipt and FEFO backflush`.

---

### Task 8: Delivery orders / Surat Jalan

**Files:** Modify `src/lib/store/createStore.ts`; Test `tests/unit/logisticsStore.test.ts`.

**Interfaces:**
- Produces: `deliveryById`, `deliveryLinesFor(doId)`, `deliveryQty(doId)`, `soDeliveredQty(soId)`, `soRemainingQty(soId)`, `createDeliveryOrder(inp: DeliveryInput): { do: DeliveryOrder; short: number } | { error: string }`, `saveDeliveryOrder(rec, isNew, oldId?)`, `closeDeliveryOrder(id): boolean`, `voidDeliveryOrder(id): boolean`.
- `DeliveryInput = { soId?: string; qty?: number; vehicle?: string; driver?: string; note?: string; date?: string }`.

- [ ] **Step 1: Failing tests** — Draft SO refused; qty above SO remaining refused; no FG stock refused; with two FG receipts (300 older, 300 newer) and qty 400, the DO gets two lines (300 + 100) and reserves them (`fgAvailableOnReceipt` drops). `closeDeliveryOrder` as Production false; as Warehouse true, draws `qtyOnHand` down, posts ISSUE, and closes the SO when fully delivered. `voidDeliveryOrder` leaves `qtyOnHand` untouched.

- [ ] **Step 2: Implement verbatim** from `assets/js/store.js` lines 1193–1282. `sjNo` uses `Engine.noRequest("SJ", nextSeq("sj"), date)`.

- [ ] **Step 3: Gate** — tests + `npx tsc -b`. Commit `feat(web): delivery orders and Surat Jalan closure`.

---

### Task 9: Production print documents

**Files:** Create `src/features/production/print.ts`; Test `tests/unit/productionPrint.test.ts` (new).

**Interfaces:**
- Produces: `bmrHTML(woId, db): string`, `btipHTML(transferNo, db): string`, `packWoHTML(woNo, db): string`, `printBmr`, `printBtip`, `printPackWo`.
- `bmrHTML` returns `""` when the WO is unknown (pages guard first).

- [ ] **Step 1: Failing tests** — BMR title `BATCH MANUFACTURING RECORD - MIXING (FR-QA-12 / FR-PR-23)`, total theoretical/actual row (`Engine.fmtNum` has no thousands separators: 120 → `"120"`), escaped operator name; BTIP title `BULK TRANSFER IN-PROCESS (FR-PR-21 / FR-PR-22)` with vessel/hop/qty; pack title `BATCH MANUFACTURING RECORD - FILLING & PACKING (FR-QA-13)` with rendemen `98 %`, and the variance remark note only when set.

- [ ] **Step 2: Implement** mirroring `assets/js/views-production.js` lines 415–469 through `docShell`, sign blocks: BMR `["Diolah oleh (Produksi)", "Diperiksa oleh (QA)", "Disetujui oleh (Produksi Supervisor)"]`; BTIP `["Diserahkan oleh (Produksi)", "Diperiksa oleh (QA)", "Diterima oleh (Filling)"]`; pack `["Diisi oleh (Produksi)", "Diperiksa oleh (QA)", "Disetujui oleh (Produksi Supervisor)"]` with the note `"Rendemen must fall within 95-100%; outside that band a variance remark is mandatory."`.

- [ ] **Step 3: Gate** — tests + `npx tsc -b`. Commit `feat(web): production print documents`.

---

### Task 10: QA print documents

**Files:** Create `src/features/qa/print.ts`; Test `tests/unit/qaPrint.test.ts` (new).

**Interfaces:**
- Produces: `clearanceHTML(clearanceNo, db): string`, `ipcHTML(ipcNo, db): string`, `releaseHTML(releaseNo, db): string`, `printClearance`, `printIpc`, `printRelease`.

- [ ] **Step 1: Failing tests** — clearance title `LINE CLEARANCE (FR-QA-21)` with checklist ticks and quc signer; IPC title `IN-PROCESS CONTROL (FR-QA-25)` with PASS/FAIL per checkpoint and `-` for empty min/max; release title `RELEASE CERTIFICATE (FR-QC-06)` with disposition, rendemen from the pack WO and the closing note containing `APPROVED`.

- [ ] **Step 2: Implement** mirroring `assets/js/views-qa.js` lines 452–502 with sign blocks verbatim from legacy.

- [ ] **Step 3: Gate** — tests + `npx tsc -b`. Commit `feat(web): QA print documents`.

---

### Task 11: Logistics print documents

**Files:** Create `src/features/logistics/print.ts`; Test `tests/unit/logisticsPrint.test.ts` (new).

**Interfaces:**
- Produces: `fgReceiptHTML(receiptNo, db): string`, `suratJalanHTML(sjNo, db): string`, `printFgReceipt`, `printSuratJalan`.

- [ ] **Step 1: Failing tests** — receipt title `FINISHED GOODS RECEIPT (FR-PR-02)` with backflush columns (required/staged/issued/short) and the note `Received into the Kartu Stock Barang Jadi`; unknown receipt → `""`. Surat Jalan title `SURAT JALAN / DELIVERY ORDER` with picked batch rows and total qty; escaped driver name.

- [ ] **Step 2: Implement** mirroring `assets/js/views-logistics.js` lines 396–451 (sign blocks verbatim).

- [ ] **Step 3: Gate** — tests + `npx tsc -b`. Commit `feat(web): logistics print documents`.

---

### Task 12: Production page

**Files:** Create `src/features/production/ProductionPage.tsx`; Modify `src/routes/router.tsx` (`production: ProductionPage`).

**Interfaces:** consumes every Task 4/5/9 export and `useDb/useStore/useRbac/useToast/useConfirm`.

- [ ] **Step 1: Build the page** — one `Card` per section with three `Chip`s (`Bulk work orders (BMR mixing)`, `BTIP transfer`, `Pack work orders`):

  - **Bulk**: search + status `Select`; columns Campaign/WO, Batch, Finish Good, Bulk code, Planned kg, Mixer, FR-QA-21 pill (`Passed` → `aktif`, else `pending`), Status (`StatusPill`), actions. Actions: `BMR` (modal), every `rbac.transitionsFrom("workOrderBulk", w.status)` as a button labelled `t.to` (`Void` → danger, else primary), `Print` → `printBmr`.
  - **BMR modal** (`wide`): kv Status/Mixer/Planned/FR-QA-21; when `rbac.canProduce()` an inline add-phase toolbar (`#`, Phase name, Material `ComboBox` from `db.materials` sorted, theoretical kg, actual kg, vessel, Hz, °C, operator, `Add phase`); phase table with editable Actual kg (on `change` → `store.saveBulkPhase(p, false)`), `Del` confirm `Delete BMR phase <n> (<code>)?`; footer hint `Total theoretical X kg / actual Y kg (planned Z kg)`; modal actions `Seed phases from BOM` (formula items, theoretical = pct/100 × plannedKg, note `Seeded from BOM (<pct>%)`) and `Print BMR`.
  - **BTIP**: search + status; columns Transfer No, Campaign, From vessel, To hopper, Bulk code, Qty, By/QA, Status pill (Draft pending / Confirmed aktif / Void nonaktif), actions. `New transfer` modal (WO combo from Released/InProgress/Done bulk WOs, from/to vessel, bulk code, qty, uom `Kg`, QA by, note) → toast `BTIP <no> created (Draft)`; `Confirm` when `canProduce` and `Draft` (confirm `Confirm BTIP transfer <no> (<qty> <uom> <from> → <to>)?`) → saves `status:"Confirmed"`; `Print`.
  - **Pack**: search + status; columns Pack WO, Campaign, FG, Theoretical, Rejects, Actual yield, Rendemen (red when outside 95–100), FR-QA-22 pill, Status, actions. `New pack WO` modal (Done bulk WO combo, theoretical output, output unit `pcs/Kg/unit/box`, note) → toast `Pack WO <no> created (Planned)`. `Record yield` when `canProduce` and status Released/InProgress → modal with Rejects, Actual yield, Labor hours, Machine hours, Variance remark textarea and a live preview line `Rendemen = <pct> % (within 95-100%)` / `(outside 95-100% - a variance remark is required to close)`; save → `store.saveWorkOrderPack`, toast `Yield saved - rendemen <pct> %`. Transition buttons + `Print`.
  - Read-only hint when `!rbac.canProduce()`: `Read-only for <role> - production execution is run by Production.`

- [ ] **Step 2: Verify** in the mocked app (see Task 15) that `/production` renders and buttons gate by role; `npx tsc -b`; `npx oxlint src`.

- [ ] **Step 3: Commit** `feat(web): production execution page`.

---

### Task 13: QA / QC page

**Files:** Create `src/features/qa/QaPage.tsx`; Modify `src/routes/router.tsx` (`qa: QaPage`).

- [ ] **Step 1: Build the page** — three `Chip` tabs (`Line clearances`, `In-process control`, `Release`):

  - **Clearances**: search + type + status filters; columns Clearance No, Type (`Tag`), Work order (`woRef || woId`), Campaign, Checks `n / total`, QC signer, Status pill, actions. `New clearance` (when `canInspect`) → WO `ComboBox` combining bulk (`BULK <campaign|woNo> · batch <seq> · <kode> [status]`) and pack (`PACK <woNo|campaign> · <kode> [status]`) WOs; type `Select`; checklist rendered from the legacy `CHECKLISTS` constant (FR-QA-21 / 22 / 23 arrays copied verbatim from `assets/js/views-qa.js` lines 21–31) with a checkbox + remark input per item, rebuilt on type change; note; create → toast `Line clearance <no> created (Open)`. Row `Pass`/`Fail` (from `rbac.transitionsFrom("lineClearance", "Open")`) with confirm `Pass line clearance <no> (<type>) for <ref>?` / `Fail ... The work order stays blocked.` → `store.setClearanceStatus`, toast `Clearance passed` / `Clearance failed`; failure toast `QA disposition not allowed for your role`. `View` modal (kv + checklist table), `Print`.
  - **IPC**: search + type filter; columns IPC No, Type, Work order, Checkpoints, Inspector, Recorded, Result pill (Fail → `nonaktif`), actions. `New IPC record` (when `canInspect`) → WO combo, type `Select` (`FR-QA-25`, `FR-QC-05`, `PROCESS`), parameter `Select` (`fill`, `ph`, `seal`, `homogenizer_hz`, `temperature_c`, `other`), value input, `Add checkpoint` resolving `store.ipcLimit(fgOf, param)` into `{param, value, unit, min, max}` (empty min/max as `""`), preview table with per-row Pass/Fail via a local `localPass` mirroring `checkPass`, `Remove`; `Save IPC record` requires ≥1 checkpoint → toast `IPC <no> saved - <result>` (`ok` on Pass, `err` on Fail). `View` + `Print`.
  - **Release**: search + disposition filter; columns Release No, FG, Batch/lot, Campaign, Signer, Disposition pill (Approved aktif / Rejected nonaktif / Hold info / else pending), actions. `New release` (when `canRelease`) from `Done` pack WOs (`<woNo> · <kode> · yield <n> <unit> · rendemen <pct>%`), batch/lot, QA copy, QC copy, note → toast `Release <no> created (Pending)`. Disposition buttons from `rbac.transitionsFrom("release", r.disposition)` with confirm `Set release <no> (batch <lot>) to <to>?` (+ ` Approved batches may proceed to FG receipt.`) → toast `Release <to>`; failure `Disposition not allowed for your role`. `View` + `Print`.
  - Read-only hint when `!rbac.canInspect()`: `Read-only for <role> - QA/QC signs clearances, IPC and releases.`

- [ ] **Step 2: Verify** mocked `/qa` renders and gates; `npx tsc -b`; `npx oxlint src`; commit `feat(web): QA/QC page`.

---

### Task 14: FG & Logistics page

**Files:** Create `src/features/logistics/LogisticsPage.tsx`; Modify `src/routes/router.tsx` (`logistics: LogisticsPage`).

- [ ] **Step 1: Build the page** — three `Chip` tabs (`FG receipts`, `Kartu Stock Barang Jadi`, `Surat Jalan`):

  - **Receipts**: search; columns Receipt No, FG, Batch/lot, Campaign, Received, On hand, Backflush `n line(s)`, actions. `New FG receipt` (when `canReceiveFg`) → only `eligiblePacks` (Done pack WO + `releaseApproved` + not already received), validation toast `No done pack WO with an Approved release to receive`; fields Received qty (blank = actualYield), Batch/lot, Expiry, Note; live preview `Backflush will issue <n> component line(s) FEFO (net of staging already dispensed).` or `No BOM / component requirement to backflush for this FG.`; `Receive into FG stock` → `store.createFgReceipt`, error toast from `res.error`, success toast `FG receipt <no> created - <qty> <uom> into Kartu Stock`. `View` modal: kv (FG, batch, campaign, received, on hand, expiry, produced, received by, source pack WO + rendemen, release + disposition, note), backflush table (Material, Name, Section, Required, Staged, Issued, Short in red, UoM), FG ledger rows for that receipt; `Print FR-PR-02`.
  - **Kartu Stock**: FG `ComboBox` built from receipt `kodeFg` codes sorted (`<code> - <deskripsi>  (SOH <soh>)`); kv `Finished-goods SOH`, `Reserved on open Surat Jalan`, `Available to ship`; ledger table When, Type, Batch, Ref, In/Out (green `+` / red), Balance, Note.
  - **Surat Jalan**: search + status; columns Surat Jalan, Sales Order, Customer, FG, Qty, Delivered, Status pill, actions. `New Surat Jalan` (when `canDeliver`) → `deliverableSos` (Confirmed, remaining > 0) combo `<noSo> · <customer> · <kode> · remaining <n>`; on select prefill ship qty with `soRemainingQty` and hint `FG available for <kode>: <n> pcs. The Surat Jalan FIFO-picks released FG batches; closing it draws the stock down.`; vehicle, driver, note; create → error toast or `Surat Jalan <no> created` (+ ` - WARNING short <n> pcs (insufficient FG stock)` in `err` when short). `View` modal (kv + picked batch table), `Close / ship` confirm `Close Surat Jalan <no> (<qty> pcs of <kode>)? This draws the FG lots down FIFO, posts the ISSUE to the Kartu Stock Barang Jadi and closes the sales order once fully delivered.` → toast `Surat Jalan closed - stock shipped`; `Void` confirm `Void Surat Jalan <no>? The reserved finished-goods stock is released.`; `Print SJ` / `Print`.
  - Read-only hint when `!rbac.canReceiveFg() && !rbac.canDeliver()`: `Read-only for <role> - Warehouse/Production receive FG stock and Warehouse ships it.`

- [ ] **Step 2: Verify** mocked `/logistics` renders and gates; `npx tsc -b`; `npx oxlint src`; commit `feat(web): FG and logistics page`.

---

### Task 15: E2E, full gate, completion note

**Files:** Create `tests/e2e/production.mock.spec.ts`; update `docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md`.

- [ ] **Step 1: E2E spec** — copy the `mockCloud` harness and `runManualNetting` helper from `warehouse.mock.spec.ts`. One full-chain test plus one read-only test:

```ts
test("campaign runs through QA gates into FG stock and a Surat Jalan", async ({ page }) => {
  const state = await mockCloud(page, "PPIC");
  await runManualNetting(page, 20000);

  // QA raises and passes the FR-QA-21 mixing clearance.
  state.role = "QA";
  await page.goto("/qa");
  await page.getByRole("button", { name: "New clearance" }).click();
  await page.locator(".modal-body .combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "BULK" }).first().click();
  await page.getByRole("button", { name: "Create clearance" }).click();
  const bulkLc = page.locator(".tbl tbody tr", { hasText: "FR-QA-21" }).first();
  await bulkLc.getByRole("button", { name: "Pass" }).click();
  await page.getByRole("button", { name: "Pass clearance" }).click();
  await expect(page.locator("#toast-root")).toContainText("Clearance passed");

  // PPIC releases the bulk batch; Production mixes it; BMR phases and print.
  state.role = "PPIC";
  await page.goto("/production");
  const bulkRow = page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first();
  await bulkRow.getByRole("button", { name: "Released", exact: true }).click();
  state.role = "Production";
  await page.goto("/production");
  await bulkRow.getByRole("button", { name: "InProgress", exact: true }).click();
  await bulkRow.getByRole("button", { name: "Done", exact: true }).click();
  await bulkRow.getByRole("button", { name: "BMR" }).click();
  await page.getByRole("button", { name: "Seed phases from BOM" }).click();
  await expect(page.locator(".modal-body .tbl tbody tr").first()).toContainText("RM-1001");
  await page.getByRole("button", { name: "Print BMR" }).click();
  await expect(page.locator("#print-area .doc")).toContainText("BATCH MANUFACTURING RECORD - MIXING");

  // Pack WO → PPIC release, QA FR-QA-22, Production yield, Done.
  // (switch tabs via getByRole chip "Pack work orders")
  // ... create from the Done bulk batch, theoretical 1000, then:
  //     PPIC Released → QA New clearance type FR-QA-22 (Pass) →
  //     Production InProgress → Record yield (Actual 1000) → Save yield → Done.

  // QA release → Approved.
  // Warehouse FG receipt → Kartu Stock +1000.
  // Marketing creates and confirms a 1000-pc SO; Warehouse Surat Jalan → close/ship → SO Closed.
  // Prints: clearance FR-QA-21, pack FR-QA-13, release FR-QC-06, receipt FR-PR-02, SJ title.
});

test("marketing sees production read-only", async ({ page }) => {
  await mockCloud(page, "Marketing");
  await page.goto("/production");
  await expect(page.getByText(/Read-only for Marketing/)).toBeVisible();
  await expect(page.getByRole("button", { name: "New transfer" })).toHaveCount(0);
});
```

  Fill in the pack/release/receipt/order steps with the same selector style as the warehouse spec (labels: `Theoretical output`, `Actual yield`, `Received qty`, `Ship qty`, `Batch / lot`, buttons `Create pack WO`, `Save yield`, `Create release (Pending)`, `Approve`, `Receive into FG stock`, `Create Surat Jalan`, `Close / ship`). Assert toasts: `Pack WO ... created`, `Yield saved`, `Release ... created`, `Release Approved`, `FG receipt ... created`, `Surat Jalan closed`. Assert the SO row flips to `Closed` and `/logistics` Kartu Stock shows `+1000` and `-1000`.

- [ ] **Step 2: Full gate** — `npx vitest --run`, `npx tsc -b`, `npx oxlint src`, `npx playwright test`, `npm run build`.

- [ ] **Step 3: Append to the foundation plan Completed section:**

```
- Plan 4 (Production + QA/QC + Logistics) complete on 2026-12-07: BMR phases and BTIP, clearance-gated bulk/pack execution with rendemen, IPC limit validation, release disposition, FEFO backflush on FG receipt, Kartu Stock Barang Jadi and Surat Jalan, ten synced tables.
```

- [ ] **Step 4: Commit** `feat(web): production, QA and logistics - finish Plan 4`.
