# Purchasing & Warehouse Implementation Plan (Plan 3B)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the inbound half of the MES: turn PPIC purchase requisitions into Purchase Orders (FR-PP-14), receive goods into Quarantine lots, gate them with QA release, and run the Kartu Stock ledger plus FEFO staging pick lists (FR-PP-01 / FR-PP-04 / FR-PP-10).

**Architecture:** Four new entities (`purchaseOrders`, `inventoryLots`, `inventoryTxns`, `stagings`) join `Db` and the sync registry (`t_purchase_order`, `t_inventory_lot`, `t_inventory_txn`, `t_staging`, migration 004 + 007 `supplier_id`). The store gains the legacy ledger math verbatim (SOH = materials.stock_qty cache, opening derived, allocated = Reserved staging, FEFO allocation). Two React pages (`/purchasing`, `/warehouse`) reuse existing primitives and print into `#print-area` through `docShell`. Netting picks up real `allocatedOf` instead of the Plan 3A constant 0.

**Tech Stack:** Vite 8, React 19, TypeScript strict, TanStack Router/Query, supabase-js v2, Vitest + Testing Library (jsdom), Playwright (mocked Supabase). No new dependencies.

**Spec:** [2026-12-07-mes-rewrite-foundation.md](file:///G:/My%20Drive/Qoder/Astoria/FG/docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md) (roadmap item "Plan 3 — Purchasing, Warehouse"), legacy sources `assets/js/views-purchasing.js`, `assets/js/views-warehouse.js`, `assets/js/store.js` (Phase 3 sections), `supabase/migrations/004_purchasing_warehouse_lots.sql`, `supabase/migrations/007_master_supplier.sql`.

## Global Constraints

- Work in the local clone `C:/Qoder/Astoria-FG` on branch `mes-rewrite`; every shell block starts with `cd /c/Qoder/Astoria-FG/web`.
- TypeScript strict; no `any` in public signatures; no new npm dependencies.
- Ledger math is ported **verbatim** from `assets/js/store.js` Phase 3: signed qty (RECEIPT/ADJUST-up positive, ISSUE negative), `materials.stockQty` is the running cache, opening = cache − Σledger, available = max(0, SOH − allocated).
- `t_purchase_order.supplier_id` exists (007) and is always emitted; `eta` / `expiry` are `null` when empty.
- Store mutations re-validate QA dispositions through `createRbac(role).canTransition("lot", from, to)`; UI only renders allowed hops. PO status is derived from receipts (`Open → Partial → Closed`), never hand-set.
- FEFO order: earliest expiry first, nulls last, tie-break receivedAt then id.
- Print output goes to `#print-area` via `docShell`; all interpolated values pass `Engine.esc`.
- UI copy in English; keep the rose/cream tokens exactly.
- Out of scope for 3B: production/QA execution, FG lots and Surat Jalan (Plan 4), stock adjustment UI, PO cancellation UI beyond the machine config.

---

### Task 1: Entities, ledger core, normalizeDb

**Files:**
- Modify: `src/lib/store/types.ts`
- Modify: `src/lib/store/createStore.ts`
- Test: `tests/unit/warehouseLedger.test.ts`

**Interfaces:**
- Produces: `PurchaseOrder`, `InventoryLot`, `InventoryTxn`, `Staging` types; `Db.purchaseOrders`, `Db.inventoryLots`, `Db.inventoryTxns`, `Db.stagings`.
- Produces (store): `postTxn(t): InventoryTxn`, `sohOf(code)`, `openingOf(code)`, `allocatedOf(code)`, `availableOf(code)`, `ledgerFor(code): { txn; balance }[]`, `txnById(id)`.

- [ ] **Step 1: Write the failing ledger test**

```ts
import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";

function mem() {
  const m: Record<string, string> = {};
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } };
}

describe("stock ledger", () => {
  it("keeps the materials cache in step and derives opening", () => {
    const store = createStore({ storage: mem() });
    const before = store.sohOf("RM-1001");
    store.postTxn({ txnType: "RECEIPT", materialCode: "RM-1001", qty: 100, refType: "PO", refId: "po1" });
    expect(store.sohOf("RM-1001")).toBe(before + 100);
    expect(store.openingOf("RM-1001")).toBe(before);
    const rows = store.ledgerFor("RM-1001");
    expect(rows.at(-1)?.balance).toBe(before + 100);
  });
});
```

- [ ] **Step 2: Run it to verify it fails** — `npx vitest --run tests/unit/warehouseLedger.test.ts` → FAIL (`sohOf` not a function).

- [ ] **Step 3: Add types** (after `WorkOrderBulk` in `types.ts`)

```ts
export interface PurchaseOrder {
  id: string; poNo: string; prId: string; supplier: string; supplierId: string;
  materialCode: string; materialName: string; qty: number; receivedQty: number;
  unitPrice: number; unit: string; leadDays: number; eta: string; status: string; note: string;
}
export interface InventoryLot {
  id: string; lotNo: string; materialCode: string; materialName: string; poId: string;
  qty: number; qtyReceived: number; uom: string; receivedAt: string;
  coaRef: string; halalRef: string; msdsRef: string; expiry: string; status: string; note: string;
}
export interface InventoryTxn {
  id: string; txnType: "RECEIPT" | "ISSUE" | "TRANSFER" | "ADJUST";
  materialCode: string; materialName: string; lotId: string; woId: string;
  qty: number; uom: string; refType: string; refId: string; note: string; txnAt: string;
}
export interface Staging {
  id: string; stagingNo: string; docType: "FR-PP-01" | "FR-PP-04";
  woId: string; campaignNo: string; fgId: string;
  materialCode: string; materialName: string; lotId: string; lotNo: string;
  qty: number; uom: string; status: string; weighedBy: string; weighedAt: string; note: string;
}
```

Add to `Db` after `workOrdersBulk`: `purchaseOrders: PurchaseOrder[]; inventoryLots: InventoryLot[]; inventoryTxns: InventoryTxn[]; stagings: Staging[];` and the same four in `normalizeDb` defaults.

- [ ] **Step 4: Implement the ledger core** (in `createStore.ts`, before the Sales Order section)

```ts
function txnById(id: string): InventoryTxn | null {
  return db.inventoryTxns.find((x) => String(x.id) === String(id)) ?? null;
}
function netLedger(code: string): number {
  return db.inventoryTxns.reduce((a, t) => (t.materialCode === code ? a + (Number(t.qty) || 0) : a), 0);
}
function sohOf(code: string): number { return Number(matMap()[code]?.stockQty) || 0; }
function openingOf(code: string): number { return Engine.round4(sohOf(code) - netLedger(code)); }
function allocatedOf(code: string): number {
  return db.stagings.reduce(
    (a, s) => (s.status === "Reserved" && s.materialCode === code ? a + (Number(s.qty) || 0) : a), 0);
}
function availableOf(code: string): number { return Math.max(0, Engine.round4(sohOf(code) - allocatedOf(code))); }
function ledgerFor(code: string) {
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
```

Export all of them from the returned StoreApi object.

- [ ] **Step 5: Run tests + `npx tsc -b`** → PASS; commit `feat(web): stock ledger core and warehouse entities`.

---

### Task 2: Purchasing store (PO from PR, receipt)

**Files:** Modify `src/lib/store/createStore.ts`; Test `tests/unit/purchasingStore.test.ts`.

**Interfaces:**
- Produces: `poById(id)`, `createPoFromPr(prIds: string[], opts: PoCreateOpts): { poNo: string; count: number }`, `savePurchaseOrder(rec, isNew, oldId?)`, `receivePoLine(poId, data): InventoryLot | null`.
- `PoCreateOpts = { supplier?: string; supplierId?: string; eta?: string; leadDays?: number; prices?: Record<string, number>; note?: string; date?: string }`
- `receiveData = { qty: number; lotNo?: string; receivedAt?: string; expiry?: string; coaRef?: string; halalRef?: string; msdsRef?: string; note?: string }`

- [ ] **Step 1: Failing tests** — seed a store, push one `purchaseReqs` record with `status: "Open"`, call `createPoFromPr`; assert PO row (`Open`, `unitPrice` from `prices`, PR flipped to `Ordered`); then `receivePoLine` partial → `Partial` + lot Quarantine + RECEIPT txn + `stockQty` up; full receipt → `Closed`.
- [ ] **Step 2: Implement verbatim** from `assets/js/store.js` lines 628–691 (createPoFromPr, savePurchaseOrder, receivePoLine) with `sync?.mark(...)` equivalents. Audit strings identical to legacy.
- [ ] **Step 3: Run tests**, `npx tsc -b`; commit `feat(web): purchasing store - PO from requisitions and goods receipt`.

---

### Task 3: Lot gate and FEFO staging store

**Files:** Modify `src/lib/store/createStore.ts`; Test `tests/unit/warehouseStaging.test.ts`.

**Interfaces:**
- Produces: `lotById`, `saveLot`, `setLotStatus(id, status): boolean`, `reservedOnLot(lotId)`, `releasedLots(code)`, `fefoPick(code, qty): { picks; short }`, `stagingById`, `createStaging(inp): { stagingNo; count }`, `dispenseStaging(id, weighedBy?): boolean`, `cancelStaging(id): boolean`.

- [ ] **Step 1: Failing tests** — two Released lots (expiry 2027‑01 vs 2026‑12) → `fefoPick` consumes the earlier first and splits across lots; `setLotStatus` reject posts negative ADJUST and zeroes the lot; `createStaging` numbers `STG/.../001`; `dispenseStaging` posts ISSUE and decrements the lot; `cancelStaging` releases allocation.
- [ ] **Step 2: Implement verbatim** from `assets/js/store.js` lines 695–800.
- [ ] **Step 3: Tests + tsc**; commit `feat(web): QA lot gate, FEFO picking and staging`.

---

### Task 4: Sync mappers and tables

**Files:** Modify `src/lib/sync/tables.ts`; Test `tests/unit/warehouseSync.test.ts`, update `tests/unit/syncTables.test.ts`.

**Interfaces:** Four entries after the demand tables in push order (parents before children):
`t_purchase_order` (store `purchaseOrders`), `t_inventory_lot` (`inventoryLots`), `t_inventory_txn` (`inventoryTxns`), `t_staging` (`stagings`). Mappers mirror `assets/js/sync.js` lines 499–570; `supplier_id` always emitted; `eta`/`expiry` as `null` when empty.

- [ ] **Step 1: Failing round-trip tests** (PO row snake_case + supplier_id; lot null dates; txn signed qty; staging doc_type).
- [ ] **Step 2: Implement mappers and registrations; extend the registry-name test.**
- [ ] **Step 3: Tests + tsc**; commit `feat(web): sync purchasing and warehouse tables`.

---

### Task 5: Print documents

**Files:** Create `src/features/purchasing/print.ts`, `src/features/warehouse/print.ts`; Test `tests/unit/warehousePrint.test.ts`.

- [ ] **Step 1: Failing print tests** — PO title `PURCHASE ORDER (FR-PP-14)`, amount total, escaped note; pick list title per docType and sign-off labels; FR-PP-10 tag contains lot + qty + material and the affix note.
- [ ] **Step 2: Implement** mirroring `assets/js/views-purchasing.js` `printPO` (lines 252–278) and `assets/js/views-warehouse.js` `printStaging`/`printTag` (lines 300–345) through `docShell`.
- [ ] **Step 3: Tests + tsc**; commit `feat(web): purchasing and warehouse print documents`.

---

### Task 6: Netting uses real allocations

**Files:** Modify `src/features/ppic/buildPlanInput.ts`, `src/features/ppic/NettingPage.tsx`; update `tests/unit/ppicBuildPlanInput.test.ts`.

- [ ] **Step 1:** Add optional `allocated?: (code: string) => number` to `PlanInputArgs`; replace the two `allocated: 0` with `allocated: inp.allocated?.(it.materialCode) ?? 0`.
- [ ] **Step 2:** `NettingPage` passes `allocated: (code) => store.allocatedOf(code)`; unit test proves a Reserved staging line reduces `available`.
- [ ] **Step 3: Tests + tsc**; commit `feat(web): net against reserved staging stock`.

---

### Task 7: Purchasing and Warehouse pages

**Files:** Create `src/features/purchasing/PurchasingPage.tsx`, `src/features/warehouse/WarehousePage.tsx`; Modify `src/routes/router.tsx`.

- Purchasing: requisition card (search + status filter, row checkboxes for Open, selection count, "Create PO from selected" → PO editor modal with supplier combo, ETA, lead time, per-line unit price, note; validation "Select at least one open requisition line"), PO card (list, Receive action for Open/Partial when `rbac.canReceive()`, Print PO), read-only hint.
- Warehouse: lots card (search + status filter, View/Release/Reject gated by `rbac.canReleaseLot()`, confirm copy from legacy), Kartu Stock card (material combo, SOH/opening/allocated/available kv, running-balance ledger), staging card (WO combo from Planned/Released bulk WOs, doc type, material+qty builder, Create pick list via `fefoPick` with shortage warning, Dispense/Cancel, Pick list + Tag prints).
- Router `PAGES` gains `purchasing: PurchasingPage, warehouse: WarehousePage`.
- Verify by running the mocked app; commit `feat(web): purchasing and warehouse pages`.

---

### Task 8: E2E, full gate, completion note

**Files:** Create `tests/e2e/warehouse.mock.spec.ts`; update `docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md`.

- [ ] **Step 1:** E2E: PPIC manual netting at qty 20,000 yields Astoria PR lines (`979 kg` RM‑1001 shortfall) and saves the plan → Purchasing creates a PO from selected lines (supplier combo), receives 1,000 gr into a lot (`Quarantine`) → QA releases it → Warehouse stages 100 gr and dispenses (Kartu Stock shows `+1000` and `-100`) → print PO/pick list/tag render into `#print-area`. Role switching per the demand spec's mutable profiles mock. Warehouse read-only check for Marketing.
- [ ] **Step 2:** Full gate `npx vitest --run`, `npx tsc -b`, `npx oxlint src`, `npx playwright test`, `npm run build`.
- [ ] **Step 3:** Append to the foundation plan Completed section:

```
- Plan 3B (Purchasing + Warehouse) complete on 2026-12-07: PO from requisitions, quarantine receipt, QA lot gate, Kartu Stock ledger, FEFO staging with dispense, PO/pick-list/tag prints, four synced inbound tables, netting against reserved stock.
```

- [ ] **Step 4:** Commit `feat(web): purchasing and warehouse - finish Plan 3B`.
