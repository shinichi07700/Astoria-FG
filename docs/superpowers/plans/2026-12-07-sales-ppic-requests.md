# Sales Order, PPIC Netting & MR/PR Implementation Plan (Plan 3A)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the demand side of the MES: Sales Order (FR-MK-03), PPIC netting (FR-PP-11 → PR + call-off + bulk campaign WO), and the order simulation that emits Material Request / Purchase Request documents, all online through the existing store and Supabase sync.

**Architecture:** The pure legacy netting engine becomes `web/src/lib/netting.ts` (golden-vector tested). Six demand entities join `Db` and the sync table registry (`t_sales_order`, `t_purchase_req`, `t_calloff`, `t_work_order_bulk`, `sims`, `requests`). Store mutations reproduce the legacy supersede/audit/sequence semantics. Four React pages (`/so`, `/ppic`, `/sim`, `/requests`) reuse the existing primitives and print into `#print-area` through a shared document shell.

**Tech Stack:** Vite 8, React 19, TypeScript strict, TanStack Router/Query, supabase-js v2, Vitest + Testing Library (jsdom), Playwright (mocked Supabase). No new dependencies.

**Spec:** [2026-12-07-mes-rewrite-foundation.md](file:///G:/My%20Drive/Qoder/Astoria/FG/docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md), section "Plan 3"; legacy sources `assets/js/netting.js`, `assets/js/views-so.js`, `assets/js/views-ppic.js`, `assets/js/views-sim.js`, `assets/js/store.js` (SO/PR/sim sections), `supabase/migrations/003_sales_order_netting.sql`, `supabase/new-project-bootstrap.sql` (sims/requests).

## Global Constraints

- Work in the local clone `C:/Qoder/Astoria-FG` on branch `mes-rewrite`. Every shell block starts with `cd /c/Qoder/Astoria-FG/web` unless stated otherwise.
- TypeScript strict; no `any` in public signatures; no new npm dependencies.
- Target the current production schema (migrations through `020`). `t_purchase_req.supplier_id` exists (007) and is always emitted. `sims`/`requests` store their record in the `payload` jsonb column.
- Netting math and edge cases are ported **verbatim** from `assets/js/netting.js`; the legacy golden vectors must pass unchanged.
- Sales order numbering is `Engine.noRequest("SO", nextSeq("so"), todayISO())`; PR/call-off/campaign/WO numbers mirror `savePpicRun` in `assets/js/store.js`.
- Status transitions are re-validated store-side with `createRbac(role).canTransition("salesOrder", from, to)`; UI only renders allowed hops.
- Commercial SO fields (customer, F/G, F/G code, qty, delivery) are editable only while `Draft`; after `Confirmed` the editor is not offered at all.
- No staging/reservation entity exists yet: netting passes `allocated: 0` so available = on-hand. Reserved-stock allocation lands in Plan 3B with `t_staging`.
- Print output goes to the existing `#print-area` and reuses `web/src/ui/legacy.css` `.doc` rules. All interpolated values pass `Engine.esc`.
- Out of scope for 3A: Purchasing POs, warehouse lots/ledger/staging, delivery orders, production execution, dashboard.

## File Structure

```
web/src/lib/netting.ts                     # pure engine (ported)
web/src/lib/store/types.ts                 # + six demand entities on Db
web/src/lib/store/seed.ts                  # + empty demand arrays
web/src/lib/store/createStore.ts           # + SO / PPIC / sim / request mutations
web/src/lib/sync/tables.ts                 # + six row mappers (payload for sims/requests)
web/src/ui/doc.ts                          # shared document shell + printHTML
web/src/features/so/SalesOrderPage.tsx     # list, editor, view, transitions
web/src/features/so/print.ts               # FR-MK-03 builder
web/src/features/ppic/buildPlanInput.ts    # BOM + material master -> netting input
web/src/features/ppic/print.ts             # PR / call-off / lot-plan builders
web/src/features/ppic/NettingPage.tsx      # netting UI + save
web/src/features/sim/SimulationPage.tsx    # what-if + MR/PR generation + history
web/src/features/sim/RequestsPage.tsx      # MR / PR documents list + view
web/src/features/sim/print.ts              # request + simulation builders
web/src/routes/router.tsx                  # wire so / ppic / sim / requests
web/tests/unit/netting.test.ts
web/tests/unit/demandStore.test.ts
web/tests/unit/demandSync.test.ts
web/tests/unit/demandPrint.test.ts
web/tests/e2e/demand.mock.spec.ts
```

---

### Task 1: Port the pure netting engine

**Files:**
- Create: `web/src/lib/netting.ts`
- Test: `web/tests/unit/netting.test.ts`

**Interfaces:**
- Produces: `Netting` with `num, round4, parseISO, fmtISO, addDays, roundUpToMoq, isCustomer, grossBulkKg, explodeFormula, explodePackaging, routeShortfall, sizeMixers, plan`, plus types `NetFormulaLineIn`, `NetPackagingLineIn`, `NetLineOut`, `NetPrLine`, `NetCalloffLine`, `NetBatch`, `NetPlan`, `NetInput`.

- [ ] **Step 1: Write the failing test**

Port every legacy vector from `tests/netting.test.js` (gross bulk, formula/packaging explosion, customer supply, MOQ, UTC date math, mixer sizing including inactive mixers, and the end-to-end plan that asserts RM1 net 387.1 / order 400 / requiredBy 2026-09-24 and the call-off at 2026-09-21).

```ts
import { describe, expect, it } from "vitest";
import { Netting } from "../../src/lib/netting";

const mix = [
  { id: "MX-HIMIX1000", name: "Himix 1,000 kg", vessel: "Himix", capacityKg: 1000, active: true },
  { id: "MX-DJK500", name: "DJK 500 kg", vessel: "Double jacket kettle", capacityKg: 500, active: true },
  { id: "MX-DJK200", name: "DJK 200 kg", vessel: "Double jacket kettle", capacityKg: 200, active: true },
];

describe("Netting", () => {
  it("computes bulk kg", () => {
    expect(Netting.grossBulkKg(10000, 0.1, 0.95, 0.03)).toBe(978.5);
    expect(Netting.grossBulkKg(1000, 0.25, 1, 0)).toBe(250);
    expect(Netting.grossBulkKg(1000, 0.25, 0, 0)).toBe(250);
    expect(Netting.grossBulkKg(0, 0.25, 1, 0.5)).toBe(0);
  });

  it("rounds up to MOQ with an epsilon", () => {
    expect(Netting.roundUpToMoq(30, 25)).toBe(50);
    expect(Netting.roundUpToMoq(50, 25)).toBe(50);
    expect(Netting.roundUpToMoq(120, 50)).toBe(150);
    expect(Netting.roundUpToMoq(12.34, 0)).toBe(12.34);
    expect(Netting.roundUpToMoq(0, 25)).toBe(0);
  });

  it("adds days on the UTC-noon anchor", () => {
    expect(Netting.addDays("2026-10-01", -7)).toBe("2026-09-24");
    expect(Netting.addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(Netting.addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(Netting.addDays("", -5)).toBe("");
    expect(Netting.addDays("2026-09-19", 0)).toBe("2026-09-19");
  });

  it("explodes formula and packaging, zeroing customer stock", () => {
    const f = Netting.explodeFormula(1000, [
      { materialCode: "RM1", pct: 60, lossPct: 0, supportedBy: "Astoria", soh: 250, allocated: 50, moq: 25, leadDays: 7 },
      { materialCode: "RM2", pct: 40, lossPct: 5, supportedBy: "Astoria", soh: 0, allocated: 0, moq: 0, leadDays: 0 },
    ]);
    expect(f[0].gross).toBe(600);
    expect(f[1].gross).toBe(420);
    expect(f[0].available).toBe(200);
    expect(f[0].net).toBe(400);
    const fc = Netting.explodeFormula(500, [
      { materialCode: "CUST1", pct: 100, lossPct: 0, supportedBy: "Customer", soh: 9999, allocated: 0 },
    ]);
    expect(fc[0].available).toBe(0);
    expect(fc[0].net).toBe(500);
    expect(fc[0].customer).toBe(true);
    const p = Netting.explodePackaging(10000, [
      { materialCode: "PM1", qtyPerUnit: 1, scrapPct: 2, supportedBy: "Astoria", soh: 4000, allocated: 0, moq: 500 },
      { materialCode: "PM2", qtyPerUnit: 2, lossPct: 0, supportedBy: "Customer", soh: 0, allocated: 0, leadDays: 10 },
    ]);
    expect(p[0].gross).toBe(10200);
    expect(p[0].net).toBe(6200);
    expect(p[1].gross).toBe(20000);
    expect(p[1].net).toBe(20000);
  });

  it("sizes mixers with the fewest batches and a right-sized remainder", () => {
    const s1 = Netting.sizeMixers(2500, mix);
    expect(s1.batchCount).toBe(3);
    expect(s1.batches[0].mixerId).toBe("MX-HIMIX1000");
    expect(s1.batches[0].plannedKg).toBe(1000);
    expect(s1.batches[2].mixerId).toBe("MX-DJK500");
    expect(s1.batches[2].plannedKg).toBe(500);
    expect(Netting.sizeMixers(150, mix).batches[0].mixerId).toBe("MX-DJK200");
    expect(Netting.sizeMixers(300, mix).batches[0].mixerId).toBe("MX-DJK500");
    expect(Netting.sizeMixers(1000, mix).batchCount).toBe(1);
    const inactive = [
      { id: "MX-HIMIX1000", capacityKg: 1000, active: true },
      { id: "MX-DJK500", capacityKg: 500, active: false },
      { id: "MX-DJK200", capacityKg: 200, active: true },
    ];
    expect(Netting.sizeMixers(2500, inactive).batches[2].mixerId).toBe("MX-HIMIX1000");
    expect(Netting.sizeMixers(0, mix).batchCount).toBe(0);
    expect(Netting.sizeMixers(500, []).batchCount).toBe(0);
  });

  it("plans end to end", () => {
    const plan = Netting.plan({
      orderQty: 10000, nettoPerUnit: 0.1, bj: 0.95, lossFactor: 0.03, deliveryDate: "2026-10-01",
      formulaLines: [
        { materialCode: "RM1", name: "Water", unit: "kg", pct: 60, lossPct: 0, supportedBy: "Astoria", soh: 250, allocated: 50, moq: 25, leadDays: 7 },
        { materialCode: "RM2", name: "Oil", unit: "kg", pct: 40, lossPct: 5, supportedBy: "Astoria", soh: 0, allocated: 0, moq: 50, leadDays: 14 },
      ],
      packagingLines: [
        { materialCode: "PM1", name: "Bottle", unit: "pcs", qtyPerUnit: 1, scrapPct: 2, supportedBy: "Customer", soh: 0, allocated: 0, moq: 0, leadDays: 10 },
      ],
      mixers: mix,
    });
    expect(plan.grossBulkKg).toBe(978.5);
    const pr1 = plan.prLines.find((l) => l.materialCode === "RM1")!;
    expect(pr1.net).toBe(387.1);
    expect(pr1.orderQty).toBe(400);
    expect(pr1.requiredBy).toBe("2026-09-24");
    expect(plan.calloffLines).toHaveLength(1);
    expect(plan.calloffLines[0].requiredBy).toBe("2026-09-21");
    expect(plan.calloffLines[0].qty).toBe(10200);
    expect(plan.prLines.some((l) => l.materialCode === "PM1")).toBe(false);
    expect(plan.prLines.find((l) => l.materialCode === "RM2")!.orderQty).toBe(450);
    expect(plan.campaign.batchCount).toBe(1);
    expect(plan.campaign.batches[0].mixerId).toBe("MX-HIMIX1000");
    expect(plan.campaign.batches[0].plannedKg).toBe(978.5);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest --run tests/unit/netting.test.ts`
Expected: FAIL — cannot resolve `../../src/lib/netting`.

- [ ] **Step 3: Implement the engine**

```ts
export interface NetFormulaLineIn {
  materialCode: string; name?: string; unit?: string; pct: number; lossPct?: number;
  supportedBy?: string; soh?: number; allocated?: number; moq?: number; leadDays?: number;
}
export interface NetPackagingLineIn {
  materialCode: string; name?: string; unit?: string; qtyPerUnit: number; scrapPct?: number; lossPct?: number;
  supportedBy?: string; soh?: number; allocated?: number; moq?: number; leadDays?: number;
}
export interface NetLineOut {
  section: "FORMULA" | "KEMAS"; materialCode: string; name: string; unit: string;
  pct?: number; qtyPerUnit?: number; scrapPct?: number;
  gross: number; soh: number; allocated: number; available: number; net: number;
  supportedBy: string; customer: boolean; moq: number; leadDays: number;
}
export interface NetPrLine { materialCode: string; name: string; unit: string; net: number; moq: number; orderQty: number; requiredBy: string }
export interface NetCalloffLine { materialCode: string; name: string; unit: string; qty: number; requiredBy: string }
export interface NetBatch { mixerId: string; mixerName: string; vessel: string; capacityKg: number; plannedKg: number }
export interface NetPlan {
  grossBulkKg: number; formula: NetLineOut[]; packaging: NetLineOut[];
  prLines: NetPrLine[]; calloffLines: NetCalloffLine[];
  campaign: { totalKg: number; batches: NetBatch[]; batchCount: number };
}
export interface NetInput {
  orderQty: number; nettoPerUnit: number; bj?: number; lossFactor?: number; deliveryDate: string;
  formulaLines?: NetFormulaLineIn[]; packagingLines?: NetPackagingLineIn[];
  mixers?: { id: string; name?: string; vessel?: string; capacityKg: number; active?: boolean }[];
}
```

Implementation body is a one-to-one port of `assets/js/netting.js`: `num`, `round4`, UTC-noon `parseISO`/`fmtISO`, `addDays`, `roundUpToMoq` (`Math.ceil(net / moq - 1e-9) * moq`), `isCustomer`, `grossBulkKg` (BJ ≤ 0 → 1), `explodeFormula`, `explodePackaging`, `routeShortfall`, `sizeMixers`, `plan`. Export as `export const Netting = { ... }`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest --run tests/unit/netting.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
cd /c/Qoder/Astoria-FG
git add web/src/lib/netting.ts web/tests/unit/netting.test.ts
git commit -m "feat(web): port the pure PPIC netting engine"
```

---

### Task 2: Add demand entities to the store

**Files:**
- Modify: `web/src/lib/store/types.ts`
- Modify: `web/src/lib/store/seed.ts`
- Modify: `web/src/lib/store/createStore.ts`
- Test: `web/tests/unit/demandStore.test.ts`

**Interfaces:**
- Produces on `Db`: `salesOrders: SalesOrder[]`, `purchaseReqs: PurchaseReq[]`, `calloffs: Calloff[]`, `workOrdersBulk: WorkOrderBulk[]`, `sims: SimRecord[]`, `requests: RequestDoc[]`.
- Produces on `StoreApi`: `soById(id)`, `saveSalesOrder(rec, isNew, oldId?)`, `transitionSO(id, to)`, `deleteSalesOrder(id)`, `savePpicRun(input)`, `saveSim(rec)`, `saveRequest(rec)`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/demandStore.test.ts` uses a memory storage and the seed:

```ts
import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import type { SalesOrder } from "../../src/lib/store/types";

function memory() {
  const map: Record<string, string> = {};
  return { getItem: (k: string) => map[k] ?? null, setItem: (k: string, v: string) => { map[k] = v; } };
}
function order(store: ReturnType<typeof createStore>, patch: Partial<SalesOrder> = {}): SalesOrder {
  const rec: SalesOrder = {
    id: "SO-T1", noSo: "SO/VII/2026/001", customerId: "CUST-MSL", fgId: "MSLSKLQ001A01",
    kodeBarang: "MSLSKLQ001A01", nettoPerUnit: 0, orderQty: 1000, deliveryDate: "2026-10-01",
    status: "Draft", note: "", createdBy: "mkt@astoriaprima.co.id", ...patch,
  };
  store.saveSalesOrder(rec, true, null);
  return rec;
}

describe("demand store", () => {
  it("creates, transitions and deletes a sales order with audit", () => {
    const store = createStore({ storage: memory() });
    const rec = order(store);
    expect(store.get().salesOrders).toHaveLength(1);
    expect(store.get().audit[0].entity).toBe("Sales Order");
    expect(store.transitionSO(rec.id, "Confirmed")).toBe(true);
    expect(store.soById(rec.id)!.status).toBe("Confirmed");
    expect(store.transitionSO(rec.id, "Draft")).toBe(false);
    store.deleteSalesOrder(rec.id);
    expect(store.get().salesOrders).toHaveLength(0);
  });

  it("refuses a transition the role may not sign", () => {
    const store = createStore({ storage: memory() });
    store.setUser({ name: "PPIC", email: "ppic@astoriaprima.co.id", role: "PPIC" });
    const rec = order(store);
    expect(store.transitionSO(rec.id, "Confirmed")).toBe(false);
    expect(store.get().audit[0].action).toBe("DENY");
  });

  it("saves a PPIC run and supersedes only open rows for the same SO", () => {
    const store = createStore({ storage: memory() });
    const input = {
      soId: "SO-T1", noSo: "SO/VII/2026/001", fgId: "MSLSKLQ001A01", customerId: "CUST-MSL",
      bulkCode: "TO01MR03TWB", deliveryDate: "2026-10-01", date: "2026-07-15",
      prLines: [{ materialCode: "RM-1003", name: "Niacinamide PC", unit: "gr", net: 30, moq: 25, orderQty: 50, requiredBy: "2026-09-24", supplierId: "SUP-1", supplier: "Vendor" }],
      calloffLines: [{ materialCode: "30200004", name: "Sticker front", unit: "pcs", qty: 1030, requiredBy: "2026-09-21" }],
      batches: [{ mixerId: "MX-HIMIX1000", plannedKg: 103 }],
    };
    const first = store.savePpicRun(input);
    expect(first.reqNo).toBe("PR/VII/2026/001");
    expect(first.callOffNo).toBe("CO/VII/2026/001");
    expect(first.campaignNo).toBe("CAMP/VII/2026/001");
    const second = store.savePpicRun(input);
    expect(second.purged).toBe(3);
    expect(store.get().purchaseReqs).toHaveLength(1);
    expect(store.get().purchaseReqs[0].moq).toBe(25);
    expect(store.get().purchaseReqs[0].supplierId).toBe("SUP-1");
    expect(store.get().calloffs[0].customerId).toBe("CUST-MSL");
    expect(store.get().workOrdersBulk[0].batchSeq).toBe(1);
  });

  it("keeps progressed rows when a plan is re-run", () => {
    const store = createStore({ storage: memory() });
    const input = {
      soId: "SO-T1", noSo: "", fgId: "MSLSKLQ001A01", customerId: "", bulkCode: "", deliveryDate: "2026-10-01",
      date: "2026-07-15", calloffLines: [], batches: [],
      prLines: [{ materialCode: "RM-1001", name: "Aqua", unit: "gr", net: 10, moq: 0, orderQty: 10, requiredBy: "2026-09-24" }],
    };
    store.savePpicRun(input);
    const kept = store.get().purchaseReqs[0];
    kept.status = "Ordered";
    store.savePpicRun({ ...input, prLines: [] });
    expect(store.get().purchaseReqs).toHaveLength(1);
    expect(store.get().purchaseReqs[0].status).toBe("Ordered");
  });

  it("saves simulations and request documents", () => {
    const store = createStore({ storage: memory() });
    store.saveSim({ id: "SIM-1", noSim: "SIM-0001", date: "2026-07-15", fgId: "MSLSKLQ001A01", fgKode: "MSLSKLQ001A01", fgName: "Toner", bomId: "BOM-0001", noBom: "01/020/BoM/VII/2026", orderQty: 1000, lines: [], mrDocNo: "MR/VII/2026/001", prDocNo: "" });
    store.saveRequest({ id: "MR-1", type: "MR", noDoc: "MR/VII/2026/001", date: "2026-07-15", fgId: "MSLSKLQ001A01", fgKode: "MSLSKLQ001A01", fgName: "Toner", noBom: "01/020/BoM/VII/2026", orderQty: 1000, lines: [{ code: "RM-1001", name: "Aqua", unit: "gr", qty: 90, onHand: 850, remark: "Issue from warehouse (Astoria)" }] });
    expect(store.get().sims[0].noSim).toBe("SIM-0001");
    expect(store.get().requests[0].lines).toHaveLength(1);
    expect(store.get().audit[0].entity).toBe("Material Request");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest --run tests/unit/demandStore.test.ts`
Expected: FAIL — `saveSalesOrder` is not a function.

- [ ] **Step 3: Add types, seed defaults and normalize**

In `types.ts` add the six interfaces exactly as used by the test:

```ts
export interface SalesOrder {
  id: string; noSo: string; customerId: string; fgId: string; kodeBarang: string;
  nettoPerUnit: number; orderQty: number; deliveryDate: string;
  status: string; note: string; createdBy: string;
}
export interface PurchaseReq {
  id: string; reqNo: string; soId: string; fgId: string;
  materialCode: string; materialName: string; qty: number; netQty: number;
  unit: string; moq: number; supplier: string; supplierId: string;
  requiredBy: string; status: string;
}
export interface Calloff {
  id: string; callOffNo: string; soId: string; fgId: string; customerId: string;
  materialCode: string; materialName: string; qty: number; unit: string;
  requiredBy: string; status: string;
}
export interface WorkOrderBulk {
  id: string; woNo: string; campaignNo: string; soId: string; fgId: string;
  bulkCode: string; mixerId: string; batchSeq: number; plannedKg: number; status: string;
}
export interface SimLine {
  section: string; materialCode: string; name: string; unit: string; supportedBy: string;
  lossPct: number; perUnit: number; gross: number; onHand: number; stocked: boolean;
  mrQty: number; prQty: number;
}
export interface SimRecord {
  id: string; noSim: string; date: string; fgId: string; fgKode: string; fgName: string;
  bomId: string; noBom: string; orderQty: number; lines: SimLine[];
  mrDocNo: string; prDocNo: string;
}
export interface RequestLine { code: string; name: string; unit: string; qty: number; onHand: number; remark: string }
export interface RequestDoc {
  id: string; type: "MR" | "PR"; noDoc: string; date: string; fgId: string;
  fgKode: string; fgName: string; noBom: string; orderQty: number; lines: RequestLine[];
}
```

Add to `Db`:

```ts
salesOrders: SalesOrder[]; purchaseReqs: PurchaseReq[]; calloffs: Calloff[];
workOrdersBulk: WorkOrderBulk[]; sims: SimRecord[]; requests: RequestDoc[];
```

In `seed()`, add `salesOrders: [], purchaseReqs: [], calloffs: [], workOrdersBulk: [], sims: [], requests: []`.
In `normalizeDb`, default each with `base.<field> ?? []`.

- [ ] **Step 4: Add the store mutations**

```ts
import { createRbac } from "../rbac";
import type { Calloff, PurchaseReq, RequestDoc, SalesOrder, SimRecord, WorkOrderBulk } from "./types";

export interface PpicRunInput {
  soId: string; noSo: string; fgId: string; customerId: string; bulkCode: string;
  deliveryDate: string; date: string;
  prLines: { materialCode: string; name: string; unit: string; net: number; moq: number; orderQty: number; requiredBy: string; supplier?: string; supplierId?: string }[];
  calloffLines: { materialCode: string; name: string; unit: string; qty: number; requiredBy: string }[];
  batches: { mixerId: string; plannedKg: number }[];
}
export interface PpicRunResult {
  reqNo: string; callOffNo: string; campaignNo: string;
  prCount: number; calloffCount: number; woCount: number; purged: number;
}
```

Inside `createStore`:

```ts
function soById(id: string): SalesOrder | null {
  return db.salesOrders.find((x) => String(x.id) === String(id)) ?? null;
}
function saveSalesOrder(rec: SalesOrder, isNew: boolean, oldId?: string | null): SalesOrder {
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
```

`savePpicRun` follows the legacy body: purge `Open` PR/call-offs and `Planned` bulk WOs for `soId` (marking deletes), create one `reqNo`/`callOffNo`/`campaignNo` per run using `nextSeq("pr"|"calloff"|"campaign")`, `uid("PR"|"CO"|"WO")`, `Engine.noRequest` / `ROMAN`-based call-off and campaign numbers, then audit and `save()`. `RequestDoc` ids use `uid("MR")`/`uid("PR")` from the caller.

`saveSim` / `saveRequest` unshift, audit (`"Order Simulation"`, `"Material Request"` or `"Purchase Request"`), mark `sims`/`requests`, `save()`.

- [ ] **Step 5: Run the test, typecheck**

Run: `npx vitest --run tests/unit/demandStore.test.ts && npx tsc -b`
Expected: PASS; no type errors.

- [ ] **Step 6: Commit**

```bash
cd /c/Qoder/Astoria-FG
git add web/src/lib/store web/tests/unit/demandStore.test.ts
git commit -m "feat(web): add sales order, PPIC run, simulation and request entities"
```

---

### Task 3: Sync the six demand tables

**Files:**
- Modify: `web/src/lib/sync/tables.ts`
- Test: `web/tests/unit/demandSync.test.ts`

**Interfaces:**
- Produces: `TABLES` entries `sims`, `requests`, `t_sales_order`, `t_purchase_req`, `t_calloff`, `t_work_order_bulk` appended after `boms`, with `toRow`/`fromRow` mappers. `sims`/`requests` round-trip their whole record through `payload`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { TABLES } from "../../src/lib/sync/tables";

const row = (name: string, rec: Record<string, unknown>) => {
  const table = TABLES.find((t) => t.name === name)!;
  const to = table.toRow(rec);
  return { table, to, back: table.fromRow(to) as Record<string, unknown> };
};

describe("demand sync tables", () => {
  it("maps a sales order round trip", () => {
    const { to, back } = row("t_sales_order", {
      id: "SO-1", noSo: "SO/VII/2026/001", customerId: "CUST-MSL", fgId: "MSLSKLQ001A01",
      kodeBarang: "MSLSKLQ001A01", nettoPerUnit: 0.1, orderQty: 1000, deliveryDate: "2026-10-01",
      status: "Draft", note: "rush", createdBy: "mkt@astoriaprima.co.id",
    });
    expect(to.no_so).toBe("SO/VII/2026/001");
    expect(to.delivery_date).toBe("2026-10-01");
    expect(back).toMatchObject({ id: "SO-1", noSo: "SO/VII/2026/001", orderQty: 1000, createdBy: "mkt@astoriaprima.co.id" });
  });

  it("carries supplier_id on PR lines", () => {
    const { to, back } = row("t_purchase_req", {
      id: "PR-1", reqNo: "PR/VII/2026/001", soId: "SO-1", fgId: "MSLSKLQ001A01",
      materialCode: "RM-1003", materialName: "Niacinamide", qty: 50, netQty: 30, unit: "gr",
      moq: 25, supplier: "Vendor", supplierId: "SUP-1", requiredBy: "2026-09-24", status: "Open",
    });
    expect(to.supplier_id).toBe("SUP-1");
    expect(back).toMatchObject({ supplierId: "SUP-1", netQty: 30, requiredBy: "2026-09-24" });
  });

  it("maps call-off and bulk WO rows", () => {
    const co = row("t_calloff", {
      id: "CO-1", callOffNo: "CO/VII/2026/001", soId: "SO-1", fgId: "F", customerId: "CUST-MSL",
      materialCode: "30200004", materialName: "Sticker", qty: 1030, unit: "pcs", requiredBy: "2026-09-21", status: "Open",
    });
    expect(co.to.call_off_no).toBe("CO/VII/2026/001");
    expect(co.back).toMatchObject({ callOffNo: "CO/VII/2026/001", customerId: "CUST-MSL", qty: 1030 });
    const wo = row("t_work_order_bulk", {
      id: "WO-1", woNo: "WO/VII/2026/001", campaignNo: "CAMP/VII/2026/001", soId: "SO-1",
      fgId: "F", bulkCode: "TO01MR03TWB", mixerId: "MX-HIMIX1000", batchSeq: 1, plannedKg: 103, status: "Planned",
    });
    expect(wo.to.campaign_no).toBe("CAMP/VII/2026/001");
    expect(wo.back).toMatchObject({ campaignNo: "CAMP/VII/2026/001", batchSeq: 1, plannedKg: 103 });
  });

  it("round-trips sims and requests through payload", () => {
    const sim = { id: "SIM-1", noSim: "SIM-0001", date: "2026-07-15", fgId: "F", fgKode: "K", fgName: "P", bomId: "B", noBom: "N", orderQty: 1000, lines: [], mrDocNo: "", prDocNo: "" };
    const s = row("sims", sim);
    expect(s.to.no_sim).toBe("SIM-0001");
    expect(s.back).toMatchObject({ id: "SIM-1", noSim: "SIM-0001", orderQty: 1000 });
    const req = { id: "MR-1", type: "MR", noDoc: "MR/VII/2026/001", date: "2026-07-15", fgId: "F", fgKode: "K", fgName: "P", noBom: "N", orderQty: 1000, lines: [] };
    const r = row("requests", req);
    expect(r.to).toMatchObject({ type: "MR", no_doc: "MR/VII/2026/001" });
    expect(r.back).toMatchObject({ id: "MR-1", type: "MR", noDoc: "MR/VII/2026/001" });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest --run tests/unit/demandSync.test.ts`
Expected: FAIL — table not found.

- [ ] **Step 3: Add the mappers**

Append to `TABLES` (after `boms`), using the legacy `sync.js` mappers verbatim:

```ts
{ name: "sims", pk: "id", key: "id", store: "sims",
  toRow: (r) => ({ id: r.id, no_sim: str(r.noSim), payload: r }),
  fromRow: (r) => ({ ...(r.payload as Record<string, unknown>), id: str((r.payload as { id?: string })?.id) || str(r.id) }) },
{ name: "requests", pk: "id", key: "id", store: "requests",
  toRow: (r) => ({ id: r.id, type: str(r.type), no_doc: str(r.noDoc), payload: r }),
  fromRow: (r) => ({ ...(r.payload as Record<string, unknown>), id: str((r.payload as { id?: string })?.id) || str(r.id) }) },
{ name: "t_sales_order", pk: "id", key: "id", store: "salesOrders",
  toRow: (r) => ({ id: r.id, no_so: str(r.noSo), customer_id: nullable(r.customerId), fg_id: nullable(r.fgId),
    kode_barang: str(r.kodeBarang), netto_per_unit: num(r.nettoPerUnit), order_qty: num(r.orderQty),
    delivery_date: nullable(r.deliveryDate), status: str(r.status) || "Draft", note: str(r.note), created_by: str(r.createdBy) }),
  fromRow: (r) => ({ id: r.id, noSo: str(r.no_so), customerId: str(r.customer_id), fgId: str(r.fg_id),
    kodeBarang: str(r.kode_barang), nettoPerUnit: num(r.netto_per_unit), orderQty: num(r.order_qty),
    deliveryDate: str(r.delivery_date), status: str(r.status) || "Draft", note: str(r.note), createdBy: str(r.created_by) }) },
{ name: "t_purchase_req", pk: "id", key: "id", store: "purchaseReqs",
  toRow: (r) => ({ id: r.id, req_no: str(r.reqNo), so_id: nullable(r.soId), fg_id: nullable(r.fgId),
    material_code: str(r.materialCode), material_name: str(r.materialName), qty: num(r.qty), net_qty: num(r.netQty),
    unit: str(r.unit), moq: num(r.moq), supplier: str(r.supplier), supplier_id: nullable(r.supplierId),
    required_by: nullable(r.requiredBy), status: str(r.status) || "Open" }),
  fromRow: (r) => ({ id: r.id, reqNo: str(r.req_no), soId: str(r.so_id), fgId: str(r.fg_id),
    materialCode: str(r.material_code), materialName: str(r.material_name), qty: num(r.qty), netQty: num(r.net_qty),
    unit: str(r.unit), moq: num(r.moq), supplier: str(r.supplier), supplierId: str(r.supplier_id),
    requiredBy: str(r.required_by), status: str(r.status) || "Open" }) },
{ name: "t_calloff", pk: "id", key: "id", store: "calloffs",
  toRow: (r) => ({ id: r.id, call_off_no: str(r.callOffNo), so_id: nullable(r.soId), fg_id: nullable(r.fgId),
    customer_id: nullable(r.customerId), material_code: str(r.materialCode), material_name: str(r.materialName),
    qty: num(r.qty), unit: str(r.unit), required_by: nullable(r.requiredBy), status: str(r.status) || "Open" }),
  fromRow: (r) => ({ id: r.id, callOffNo: str(r.call_off_no), soId: str(r.so_id), fgId: str(r.fg_id),
    customerId: str(r.customer_id), materialCode: str(r.material_code), materialName: str(r.material_name),
    qty: num(r.qty), unit: str(r.unit), requiredBy: str(r.required_by), status: str(r.status) || "Open" }) },
{ name: "t_work_order_bulk", pk: "id", key: "id", store: "workOrdersBulk",
  toRow: (r) => ({ id: r.id, wo_no: str(r.woNo), campaign_no: str(r.campaignNo), so_id: nullable(r.soId),
    fg_id: nullable(r.fgId), bulk_code: str(r.bulkCode), mixer_id: nullable(r.mixerId), batch_seq: num(r.batchSeq) || 1,
    planned_kg: num(r.plannedKg), status: str(r.status) || "Planned" }),
  fromRow: (r) => ({ id: r.id, woNo: str(r.wo_no), campaignNo: str(r.campaign_no), soId: str(r.so_id),
    fgId: str(r.fg_id), bulkCode: str(r.bulk_code), mixerId: str(r.mixer_id), batchSeq: num(r.batch_seq) || 1,
    plannedKg: num(r.planned_kg), status: str(r.status) || "Planned" }) },
```

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest --run tests/unit/demandSync.test.ts && npx tsc -b`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /c/Qoder/Astoria-FG
git add web/src/lib/sync/tables.ts web/tests/unit/demandSync.test.ts
git commit -m "feat(web): sync sales orders, netting output, simulations and requests"
```

---

### Task 4: Shared document shell + Sales Order print

**Files:**
- Create: `web/src/ui/doc.ts`
- Create: `web/src/features/so/print.ts`
- Test: `web/tests/unit/demandPrint.test.ts`

**Interfaces:**
- Produces: `docShell(meta, title, info, bodyHTML, signs, note?)`, `printHTML(html)`, `salesOrderHTML(order, db)`, `printSalesOrder(order, db)`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { salesOrderHTML } from "../../src/features/so/print";

describe("sales order print", () => {
  it("renders the FR-MK-03 document with escaped values", () => {
    const db = seed();
    const html = salesOrderHTML({
      id: "SO-1", noSo: "SO/VII/2026/001", customerId: "CUST-MSL", fgId: "MSLSKLQ001A01",
      kodeBarang: "MSLSKLQ001A01", nettoPerUnit: 0, orderQty: 1000, deliveryDate: "2026-10-01",
      status: "Draft", note: "<script>alert(1)</script>", createdBy: "mkt@astoriaprima.co.id",
    }, db);
    expect(html).toContain("SALES ORDER (FR-MK-03)");
    expect(html).toContain("SO/VII/2026/001");
    expect(html).toContain("MSLSKLQ001A01");
    expect(html).toContain("1,000".replace(",", "") + "</b>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest --run tests/unit/demandPrint.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `doc.ts` and the SO print**

`docShell` mirrors `assets/js/ui.js` exactly: logo `${import.meta.env.BASE_URL}logo.png`, doc header (No Dokumen / Revisi / Mulai Berlaku / Halaman), two-column info table, body, three signatories, note, footer with `Engine.nowWIB()` and `db.meta.user.name`. All values go through `Engine.esc`.

`salesOrderHTML` builds one line row (F/G code, description, qty) and calls `docShell(db.meta, "SALES ORDER (FR-MK-03)", info, table, ["Dibuat oleh (Marketing)", "Diperiksa oleh (PPIC)", "Disetujui oleh (Manager)"], order.note)`. `printSalesOrder` writes it into `#print-area` and calls `window.print()` after 60 ms.

- [ ] **Step 4: Run tests**

Run: `npx vitest --run tests/unit/demandPrint.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /c/Qoder/Astoria-FG
git add web/src/ui/doc.ts web/src/features/so/print.ts web/tests/unit/demandPrint.test.ts
git commit -m "feat(web): shared document shell and sales order print"
```

---

### Task 5: Sales Order page

**Files:**
- Create: `web/src/features/so/SalesOrderPage.tsx`

**Interfaces:**
- Consumes: `useDb`, `useStore`, `useRbac`, `useToast`, `useConfirm`, `Modal`, `DataTable`, `ComboBox`, `Field`, `TextInput`, `TextArea`, `Btn`, `PageHead`, `Card`.
- Produces: `SalesOrderPage` default-named export used by the router.

- [ ] **Step 1: Implement the page**

Behavior (verbatim from `views-so.js`):

- List columns: No SO (bold mono), Customer, Finish Good (code + description), F/G Code, Order Qty (bold), Delivery, Status pill (`info` for Confirmed, `aktif` for Closed, `pending` for Draft), actions.
- Search over `noSo + customer + fgLabel + kodeBarang`; status filter `All/Draft/Confirmed/Closed`.
- `+ New Sales Order` only when `rbac.canEditSO()`; read-only hint otherwise: `Read-only for <role> - sales orders are raised by Marketing.`
- Row actions: `View` always; `Edit`/`Delete` only for Draft + editor role; transition buttons from `rbac.transitionsFrom("salesOrder", status)` labelled `Confirm`/`Close`.
- Confirm dialog copy exactly: "Confirm <noSo>? The commercial fields lock and PPIC can start netting." / "Close <noSo>? This marks the demand fulfilled."; toast `Sales order confirmed/closed`; failure toast `Transition not allowed for your role`.
- Editor modal (wide): customer `ComboBox` over `db.customers` (value = id, fallback `(not in master)`), F/G `ComboBox` restricted to `status === "Aktif"` sorted `sortFgDescCompare` with label `deskripsi || kodeFG`, non-Aktif current value appended with `  (not Aktif)`; F/G Code `TextInput disabled` mirroring `fg.kodeFG`; qty (number, min 1); delivery date; note textarea.
- Save validation messages, in order: `Select a Finish Good`; `Finish Good <kode> is <status> - only Active SKUs may be ordered`; `Order quantity must be positive`; `Delivery date is required`.
- New: `id = store.uid("SO")`, `noSo = Engine.noRequest("SO", store.nextSeq("so"), Engine.todayISO())`, `status = "Draft"`, `createdBy = db.meta.user.email || db.meta.user.name`; then `store.saveSalesOrder(rec, isNew, oldId)`; toast `Sales order <noSo> saved`.
- View modal: `kv` of status/customer/FG/FG code/qty/delivery/createdBy/note plus three linked tables — PR lines (Req No, Material, Name, Qty+unit, Required by, Status), call-offs (Call-off No, Material, Name, Qty+unit, Required by, Status), bulk batches (Campaign, WO No, Batch, Mixer name, Planned kg, Status). Each empty block renders `None yet - run PPIC netting for this order.` Action `Print (FR-MK-03)`.

- [ ] **Step 2: Typecheck**

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
cd /c/Qoder/Astoria-FG
git add web/src/features/so/SalesOrderPage.tsx
git commit -m "feat(web): sales order list, editor, transitions and linked PPIC view"
```

---

### Task 6: PPIC netting input builder, page and prints

**Files:**
- Create: `web/src/features/ppic/buildPlanInput.ts`
- Create: `web/src/features/ppic/print.ts`
- Create: `web/src/features/ppic/NettingPage.tsx`
- Test: `web/tests/unit/ppicBuildPlanInput.test.ts` (append print assertions here)

**Interfaces:**
- Produces: `buildPlanInput(inp: { bom: Bom; orderQty: number; nettoPerUnit: number; bj: number; lossFactor: number; deliveryDate: string; materials: Material[]; mixers: Mixer[] }): NetInput` — uses stored `pct` when the sum is within 0.5 of 100, else `qtyPerBatch / batchSum * 100`; packaging uses `lossPct` as scrap; each line carries `stockQty` as `soh`, `allocated: 0`, and the material's primary `moq`/`leadDays`.
- Produces: `nettingPrHTML`, `nettingCalloffHTML`, `nettingCampaignHTML` and `printNettingDoc(kind, run, db)`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { buildPlanInput } from "../../src/features/ppic/buildPlanInput";
import { Netting } from "../../src/lib/netting";

describe("buildPlanInput", () => {
  const db = seed();
  const inp = buildPlanInput({
    bom: db.boms[0], orderQty: 1000, nettoPerUnit: 0.1, bj: 1, lossFactor: 0.03,
    deliveryDate: "2026-10-01", materials: db.materials, mixers: db.mixers,
  });

  it("falls back to batch-weight ratios when pct is absent", () => {
    const water = inp.formulaLines!.find((l) => l.materialCode === "RM-1001")!;
    expect(water.pct).toBeCloseTo(90 / 101.37 * 100, 4);
    expect(water.soh).toBe(850);
    expect(water.allocated).toBe(0);
  });

  it("maps customer packaging and produces a plan", () => {
    const bottle = inp.packagingLines!.find((l) => l.materialCode === "30200001")!;
    expect(bottle.supportedBy).toBe("Customer");
    expect(bottle.qtyPerUnit).toBe(1);
    expect(bottle.scrapPct).toBe(0);
    const plan = Netting.plan(inp);
    expect(plan.grossBulkKg).toBe(103);
    expect(plan.campaign.batchCount).toBe(1);
    expect(plan.campaign.batches[0].mixerId).toBe("MX-DJK200");
    expect(plan.calloffLines.some((l) => l.materialCode === "30200001")).toBe(true);
  });
});
```

Note: with 103 kg and active mixers 1000/500/200, the remainder 103 fits the smallest vessel ≥ 103 → DJK 200.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest --run tests/unit/ppicBuildPlanInput.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the builder**

```ts
export function buildPlanInput(inp: {...}): NetInput {
  const matMap: Record<string, Material> = {};
  inp.materials.forEach((m) => { matMap[m.code] = m; });
  const info = (code: string, unit?: string): { name: string; unit: string; soh: number; moq: number; leadDays: number } => {
    const m = matMap[code];
    return { name: m?.name ?? `(unknown ${code})`, unit: unit || m?.unit || "", soh: m?.stockQty ?? 0, moq: m?.moq ?? 0, leadDays: m?.leadDays ?? 0 };
  };
  const fItems = inp.bom.items.filter((it) => it.section === "FORMULA");
  const kItems = inp.bom.items.filter((it) => it.section === "KEMAS");
  const pctSum = fItems.reduce((a, it) => a + (Number(it.pct) || 0), 0);
  const batchSum = fItems.reduce((a, it) => a + (Number(it.qtyPerBatch) || 0), 0);
  const useStored = Math.abs(pctSum - 100) < 0.5;
  return {
    orderQty: inp.orderQty, nettoPerUnit: inp.nettoPerUnit, bj: inp.bj, lossFactor: inp.lossFactor,
    deliveryDate: inp.deliveryDate, mixers: inp.mixers,
    formulaLines: fItems.map((it) => {
      const m = info(it.materialCode, it.unit);
      return {
        materialCode: it.materialCode, ...m,
        pct: useStored ? Number(it.pct) || 0 : (batchSum > 0 ? (Number(it.qtyPerBatch) || 0) / batchSum * 100 : 0),
        lossPct: Number(it.lossPct) || 0, supportedBy: it.supportedBy || "Astoria", allocated: 0,
      };
    }),
    packagingLines: kItems.map((it) => {
      const m = info(it.materialCode, it.unit);
      return {
        materialCode: it.materialCode, ...m, qtyPerUnit: Number(it.qtyPerUnit) || 0,
        scrapPct: Number(it.lossPct) || 0, supportedBy: it.supportedBy || "Astoria", allocated: 0,
      };
    }),
  };
}
```

- [ ] **Step 4: Implement the prints**

- PR: `PURCHASE REQUEST (FR-PP-11)`, info Source/FG/Delivery/Bulk kg/PR lines/BOM, columns No, Item Code, Description, Net, MOQ, Order Qty, Unit, Required by; signs `Diminta oleh (PPIC)`, `Diperiksa oleh (Purchasing)`, `Disetujui oleh (Manager)`; legacy note.
- Call-off: `CUSTOMER CALL-OFF INSTRUCTION`, info includes customer, columns No/Item Code/Description/Qty/Unit/Required by; signs `Dibuat oleh (PPIC)`, `Diketahui oleh (Marketing)`, `Disetujui oleh (Manager)`.
- Lot plan: `BULK CAMPAIGN WORK ORDER (lot plan)`, info Source/FG/Bulk code/Bulk kg/Batches/Delivery, columns Batch #/Mixer/Vessel/Capacity kg/Planned kg; signs `Direncanakan oleh (PPIC)`, `Diperiksa oleh (Production)`, `Disetujui oleh (Manager)`.

All cells through `Engine.esc`/`Engine.fmtNum`.

- [ ] **Step 5: Implement the page**

State: `mode` (`so` | `manual`), `soId`, `fgId`, `qty` (default 1000), `netto` (read-only, derived `batchSize / batchYield`), `deliv` (today), `bj`, `loss` (3), `lastRun`, `saved`, `supplierSel`.

- SO mode options: all orders sorted by `deliveryDate` desc, label `<noSo> - <customer> - <fg code> [status]`; pick fills `bj` from formula master (`bj > 0` else 1), shows summary `kv` (FG, Customer, Order Qty, Netto/unit from BOM, Delivery, Status).
- Manual mode options: Aktif FGs with a BOM, sorted `sortFgDescCompare`; pick fills BJ + netto.
- Run validations/messages: `Select a sales order`; `Select a Finish Good`; `Order quantity must be positive`; `Netto per unit must be greater than zero (check BOM batch size and yield)`; `Delivery date is required`; `No production BOM for <kode> - netting needs a BOM`; warn `Warning: <kode> is <status>`; netting needs a BOM.
- Result card `<kode>`: kv (Source, FG x qty, BOM + revision + status, Bulk requirement with BJ/loss, Shortfall counts, Lot plan batches), saved banner `Saved: <reqNo> · <callOffNo> · <campaignNo>`, and five tables: formula explosion (Material, Name, Ratio %, Gross kg, SOH, Avail, Net kg, Supply), packaging explosion (+ Qty/unit, Scrap %), PR preview (Material, Name, Supplier select, Net, MOQ, Order Qty, Unit, Required by), call-off preview (Material, Name, Qty, Unit, Required by), lot plan (Batch #, Mixer, Vessel, Capacity kg, Planned kg). Net > 0 renders bold red (`className` or inline style `color: var(--red)`); otherwise `-`.
- Supplier select per PR line: options from `material.supplierLinks` (`<name> (MOQ <moq>, <leadDays>d)`), default index 0; saved choice lands in the PR line.
- Actions: Save (only `rbac.canPlan()`), Print PR (when PR lines), Print call-off (when call-off lines), Print lot plan (when batches).
- Save flow: if SO mode and status !== Confirmed → confirm `Sales order <noSo> is <status>, not Confirmed. Save a production plan anyway?`; else if any `Open` PR or `Planned` bulk WO exists for the SO → confirm `This order already has an open plan. Re-running supersedes the previous Open PR / call-off / Planned batches. Continue?`; then `store.savePpicRun({...})` with `bulkCode: bom.bulkCode`, `customerId: so?.customerId || bom.customerId || ""`; set `saved`; toast `Plan saved: <n> PR, <n> call-off, <n> batch(es)`. If role is not PPIC, show `Read-only for <role> - only PPIC may save a production plan.`
- No mixers: hint `No mixers in the catalogue yet - the lot plan needs migration 002 (m_mixer) or locally seeded mixers.`

- [ ] **Step 6: Run tests and typecheck**

Run: `npx vitest --run tests/unit/ppicBuildPlanInput.test.ts && npx tsc -b`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
cd /c/Qoder/Astoria-FG
git add web/src/features/ppic web/tests/unit/ppicBuildPlanInput.test.ts
git commit -m "feat(web): PPIC netting page, plan input and PR/call-off/lot-plan prints"
```

---

### Task 7: Order simulation and MR/PR documents

**Files:**
- Create: `web/src/features/sim/print.ts`
- Create: `web/src/features/sim/SimulationPage.tsx`
- Create: `web/src/features/sim/RequestsPage.tsx`

**Interfaces:**
- Produces: `requestHTML(doc, db)`, `printRequest(doc, db)`, `simulationHTML(rec, db)`, `printSimulation(rec, db)`.
- `SimulationPage` uses `Engine.explode`, `store.saveRequest`, `store.saveSim`, `store.nextSeq`, and `useNavigate()` to go to `/requests` after generating.

- [ ] **Step 1: Implement the print builders**

- Request: title `MATERIAL REQUEST` or `PURCHASE REQUEST`, info No <type>/Date/FG code/Product Description/No BOM/Order Qty, columns No/Item Code/Description/Unit/On Hand/Qty Requested/Remark, signs `Diminta oleh (PPIC)`, `Diperiksa oleh (WH/Purchasing)`, `Disetujui oleh (Manager)`; note for MR: `Material Request: quantities to be issued from warehouse stock for the production order above.`; PR: `Purchase Request: quantities to be purchased (stock shortage or non-stock item). Codes are the Accurate item codes.`
- Simulation plan: title `ORDER SIMULATION - MATERIAL REQUIREMENT PLAN`, info including MR/PR doc numbers, columns No/Sec/Item Code/Description/Unit/Qty/Unit/Gross Req/On Hand/MR Qty/PR Qty; signs `Disimulasikan oleh (PPIC)`, `Diperiksa oleh (Purchasing)`, `Disetujui oleh (Manager)`.

- [ ] **Step 2: Implement `SimulationPage`**

- Inputs: FG select over FGs with a BOM (`kodeFG - deskripsi`), qty (default 1000), date (today). Button `Run simulation`; validations `Select a Finish Good`, `Order quantity must be positive`, `No BOM for this F/G`, warn on non-Aktif.
- Result card `Requirement plan - <kode> x <qty> pcs`: kv (BOM used, Batch reference `<batchSize> = <batchYield> pcs, bulk code <bulkCode>`, MR line count, PR line count) and table columns Sec (tag `A`/`B`), Item Code, Description, Qty/Unit, Loss %, Gross Req + unit, On Hand, MR (issue) green bold, PR (buy) red bold, Supported. Hint: `gross requirement = qty/unit x order qty x (1 + loss%)`.
- Actions: `Generate MR & PR` and `Print plan`.
- Generate: build MR doc from `mrLines` (`remark: Issue from warehouse (<supportedBy>)`) and PR doc from `prLines` (`remark: Shortage vs stock` when `stocked`, else `Non-stock / direct buy`); numbers `Engine.noRequest("MR"|"PR", store.nextSeq("mr"|"pr"), date)`; `id = store.uid("MR"|"PR")`; then `noSim = SIM-<pad(nextSeq("sim"),4)>`, `id = store.uid("SIM")`, `store.saveSim(rec)`; toast `Saved <noSim>[ + <mrDocNo>][ + <prDocNo>]`; navigate to `/requests`.
- History card: No Sim, Date, Finish Good, Order Qty, BOM, Material Request, Purchase Request, `Print plan` per row; empty text `No simulation saved yet.`

- [ ] **Step 3: Implement `RequestsPage`**

- Title `Material & Purchase Requests`, subtitle from legacy.
- Table: No Dokumen (bold), Type pill (`info` MR / `pending` PR), Date, Finish Good (code + name), Order Qty, Lines, actions View/Print.
- View modal: kv FG / No BOM + order qty / date, lines table (Item Code, Description, Unit, On Hand, Qty Requested bold, Remark), action Print.
- Empty text: `No request generated yet - run an order simulation first.`

- [ ] **Step 4: Typecheck**

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
cd /c/Qoder/Astoria-FG
git add web/src/features/sim
git commit -m "feat(web): order simulation and MR/PR document pages"
```

---

### Task 8: Wire routes and prove the flow end to end

**Files:**
- Modify: `web/src/routes/router.tsx`
- Create: `web/tests/e2e/demand.mock.spec.ts`

- [ ] **Step 1: Wire the pages**

```tsx
import { SalesOrderPage } from "../features/so/SalesOrderPage";
import { NettingPage } from "../features/ppic/NettingPage";
import { SimulationPage } from "../features/sim/SimulationPage";
import { RequestsPage } from "../features/sim/RequestsPage";

const PAGES: Partial<Record<NavId, () => ReactElement>> = {
  /* existing entries */
  so: SalesOrderPage,
  ppic: NettingPage,
  sim: SimulationPage,
  requests: RequestsPage,
};
```

- [ ] **Step 2: Write the mocked-Supabase e2e**

Reuse the `mockCloud(page, role)` helper from `masterData.mock.spec.ts` (session in `sb-127-auth-token`, `/rest/v1/profiles` returning the role, all other GETs `[]`, writes 201, `window.print` stubbed). Tests:

1. **Marketing confirms an order.** Sign in as Marketing → `/so` shows `Sales Order`, `+ New Sales Order`, read-only hint absent → create: F/G `Marieskinlian Glowing Skin Toner 100 ml`, qty `1000`, delivery `2026-10-01` → toast `Sales order` → row status `Draft` → click `Confirm` → confirm modal → status `Confirmed`. Assert F/G Code mirror is `MSLSKLQ001A01`.
2. **PPIC nets and saves.** Sign in as PPIC → `/ppic` → mode SO, pick the confirmed order → `Run netting` → result card shows `103` kg bulk, `1 batch(es)` and a call-off row for `30200001`; `Save plan (PR + call-off + campaign)` → toast `Plan saved:`; then open `/so` and View the order → linked PR/call-off/campaign blocks show at least one row each.
3. **Simulation emits MR/PR documents.** Sign in as PPIC → `/sim` → run for the seeded toner × 1000 → `Generate MR & PR` → lands on `/requests` → two documents (`MR/...` and `PR/...`) listed; Print MR puts `MATERIAL REQUEST` in `#print-area`.
4. **Read-only guard.** Sign in as Warehouse → `/so` has no `+ New Sales Order`; `/ppic` shows `Read only` and no save button.

- [ ] **Step 3: Run the full gate**

```bash
cd /c/Qoder/Astoria-FG/web
npx vitest --run
npx tsc -b
npx oxlint src
npx playwright test tests/e2e/demand.mock.spec.ts --reporter=line
npm run build
```

Expected: all unit suites pass; typecheck clean; oxlint 0 errors; the four e2e scenarios pass; production build succeeds.

- [ ] **Step 4: Append the completion note and commit**

Append to `docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md`:

```md
- Plan 3A (Sales Order + PPIC netting + MR/PR) complete on 2026-12-07: SO lifecycle with locked commercial fields, pure netting engine with legacy golden vectors, PR/call-off/campaign WO generation with supersede, order simulation and MR/PR documents, six synced demand tables.
```

```bash
cd /c/Qoder/Astoria-FG
git add web/src/routes/router.tsx web/tests/e2e/demand.mock.spec.ts docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md
git commit -m "feat(web): wire sales, netting and request routes; finish Plan 3A"
```

---

## Self-review

- **Scope coverage:** SO (FR-MK-03), PPIC netting (FR-PP-11, call-offs, campaign lot plan), MR/PR generator and documents, sync, prints, RBAC and tests — each maps to a task.
- **Placeholder scan:** no TBD/TODO; every task carries exact signatures, messages and assertions.
- **Type consistency:** `SalesOrder`, `PurchaseReq`, `Calloff`, `WorkOrderBulk`, `SimRecord`, `RequestDoc` names match across types, store, sync and pages; `Netting.plan` input matches `buildPlanInput` output.
- **Documented deviation:** `allocated` is 0 until Plan 3B introduces staging reservations; availability therefore equals on-hand, which is exact for the current dataset.
