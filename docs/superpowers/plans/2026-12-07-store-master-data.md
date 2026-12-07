# Store Port + Master Data Implementation Plan (Plan 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the offline-first local store, its Supabase sync, and every master-data page (F/G, brand, customer, supplier, material, formula FFS + sub-parts, packaging FPS, and BOM with print) to parity inside `web/`.

**Architecture:** A pure TypeScript port of the legacy `Engine` and `Store` domain logic sits under `web/src/lib`. The store is a closure created once per session; it owns the localStorage working copy, mutations, audit trail, document sequences and the daily BPOM expiry auditor. Sync is the already-ported engine (`web/src/lib/sync/engine.ts`, extended here with `markAll`, `pendingMarks`, `metaKv`) plus new row mappers, a supabase-js transport, a pure cloud→local merge, and a bootstrap that hydrates on sign-in. React pages read the store through `useSyncExternalStore` and reuse the legacy visual language by importing a trimmed copy of `assets/css/app.css`.

**Tech Stack:** Vite 8, React 19, TypeScript strict, TanStack Router, supabase-js v2, Vitest + Testing Library (jsdom). No new dependencies.

**Spec:** [2026-12-07-mes-rewrite-foundation.md](file:///G:/My%20Drive/Qoder/Astoria/FG/docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md) and [2026-12-07-astoria-mes-rewrite-stack-refresh-design.md](file:///G:/My%20Drive/Qoder/Astoria/FG/docs/superpowers/specs/2026-12-07-astoria-mes-rewrite-stack-refresh-design.md)

## Global Constraints

- Work in the local clone `C:/Qoder/Astoria-FG` on branch `mes-rewrite` (npm cannot run on the Google Drive path). Every shell block starts with `cd /c/Qoder/Astoria-FG/web` unless stated otherwise.
- TypeScript strict; no `any` in public signatures; no new npm dependencies.
- Target the **current production schema only** (migrations through `020`). Do **not** port the legacy column-drift shims (`has002/has007/…`, `supUpsert`, `packUpsert`, `isMissingColumn`). Mappers always emit the full 020 column set.
- The localStorage key stays `astoria_fg_suite_v1` and the pending key stays `astoria_sync_pending`, so an existing browser copy of the legacy app hydrates the new app.
- Every mutation writes an audit entry and marks the exact cloud table/key(s) via the injected sync port. No component writes localStorage or Supabase directly.
- SKU rules, status evaluation, sequences and numbering are copied **verbatim** from `assets/js/engine.js`; `Engine` output must be byte-identical for the same inputs.
- UI copy stays in the legacy language (English labels as shipped; no new Bahasa strings in this plan).
- Deliberately out of scope (later plans): OCR/PDF import UI (Plan 5), SKU Recode UI (Plan 5), Settings/users/audit screens (Plan 5), dashboard cards (Plan 3), all transactional tables (Plans 3–4). The Formula editor therefore ships without the "Import PDF" button.
- Print documents target the existing `#print-area` root and reuse the legacy print CSS from `web/src/ui/legacy.css` (no popup window).

## File Structure

```
web/src/lib/engine.ts                      # Engine port (SKU math, status, dates, CSV)
web/src/lib/store/types.ts                 # Db, Fg, Material, masters, Bom, Meta
web/src/lib/store/seed.ts                  # port of assets/js/seed.js
web/src/lib/store/createStore.ts           # store factory: lifecycle + all mutations
web/src/lib/store/csv.ts                   # pure CSV row builders
web/src/lib/sync/types.ts                  # sync contracts (+ allRows/metaKv options)
web/src/lib/sync/engine.ts                 # + markAll/pendingMarks/pendingAuditCount/metaKv/replaceAll
web/src/lib/sync/tables.ts                 # row/from mappers + TABLES registry
web/src/lib/sync/transport.ts              # supabase-js SyncTransport + selectAll
web/src/lib/sync/pull.ts                   # pullAllRows + mergeCloud (pure)
web/src/lib/sync/bootstrap.ts              # session → engine + hydrate + expiry audit
web/src/store/StoreProvider.tsx            # React context, useDb/useStore/useRbac/useSyncStatus + SyncChip
web/src/ui/primitives.tsx                  # Btn, Field, Select, ComboBox, Modal, toast, confirm, table
web/src/ui/legacy.css                      # trimmed copy of assets/css/app.css
web/src/ui/shell/AppShell.tsx              # + sync chip
web/src/features/parties/PartyPages.tsx    # Customers / Brands / Suppliers pages
web/src/features/materials/MaterialsPage.tsx
web/src/features/fg/FgPage.tsx             # list, editor, revision dialogs + SKU derivation
web/src/features/formulas/FormulasPage.tsx # list + four-tab editor
web/src/features/formulas/panes/*.tsx      # lab / stability / machine panes
web/src/features/packagings/PackagingsPage.tsx
web/src/features/bom/BomPage.tsx           # list + editor
web/src/features/bom/print.ts              # BOM document HTML + printBom
web/src/routes/router.tsx                  # master-data route wiring
web/src/main.tsx                           # import tokens + legacy CSS before router
```

---

### Task 1: Port the Engine

**Files:**
- Create: `web/src/lib/engine.ts`
- Test: `web/tests/unit/engine.test.ts`

**Interfaces:**
- Produces: `Engine` object with `nowWIB, todayISO, parseDate, toISO, romanMonth, yearOf, kodeFG, evaluateStatus, statusClass, APP_MAP, DOSAGE_FORMS, appOf, skuCode, validSkuCode, seqFor, sizeFor, fmtNum, pad, noBom, noRequest, explode, round4, parseCSV, toCSV, download, esc` — same names and behavior as `assets/js/engine.js`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/engine.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { Engine } from "../../src/lib/engine";
import type { Fg } from "../../src/lib/store/types";

function fgRow(patch: Partial<Fg>): Fg {
  return {
    id: "X", ffs: "", fps: "", deskripsi: "", brandId: "", formulaId: "", packagingId: "",
    app: "", form: "", seq: 0, sizeLetter: "", nettoMl: 0, rev: 0, legacyCode: "",
    kodeNA: "", tglExpire: "", discontinue: false, diubahOleh: "", waktuUpdate: "",
    kodeFG: "", status: "", ...patch,
  };
}

describe("Engine", () => {
  it("builds the 13-char SKU code", () => {
    expect(Engine.skuCode({ brand: "MSL", app: "SK", form: "LQ", seq: 1, size: "A", rev: 1 }))
      .toBe("MSLSKLQ001A01");
    expect(Engine.validSkuCode("MSLSKLQ001A01")).toBe(true);
    expect(Engine.validSkuCode("MSLXX")).toBe(false);
  });

  it("evaluates the F/G status ladder", () => {
    expect(Engine.evaluateStatus("", "", "", "", false)).toBe("");
    expect(Engine.evaluateStatus("FFS", "", "", "", false)).toBe("Non Aktif");
    expect(Engine.evaluateStatus("FFS", "FPS", "", "", false)).toBe("Pending BPOM");
    expect(Engine.evaluateStatus("FFS", "FPS", "NA1", "2099-01-01", false)).toBe("Aktif");
    expect(Engine.evaluateStatus("FFS", "FPS", "NA1", "2000-01-01", false)).toBe("Non Aktif");
    expect(Engine.evaluateStatus("FFS", "FPS", "NA1", "2099-01-01", true)).toBe("Non Aktif");
  });

  it("reuses seq per (brand,app,form,formula) and allocates size letters", () => {
    const rows = [
      fgRow({ brandId: "MSL", app: "SK", form: "LQ", formulaId: "F1", seq: 1, sizeLetter: "A", nettoMl: 100 }),
      fgRow({ brandId: "MSL", app: "SK", form: "LQ", formulaId: "F2", seq: 1, sizeLetter: "A", nettoMl: 100 }),
    ];
    expect(Engine.seqFor(rows, "MSL", "SK", "LQ", "F1")).toBe(1);
    expect(Engine.seqFor(rows, "MSL", "SK", "LQ", "F9")).toBe(2);
    expect(Engine.sizeFor(rows, "MSL", "SK", "LQ", 1, 100)).toBe("A");
    expect(Engine.sizeFor(rows, "MSL", "SK", "LQ", 1, 50)).toBe("B");
  });

  it("numbers BOM documents with roman months", () => {
    expect(Engine.noBom(1, "020", "2026-07-15")).toBe("01/020/BoM/VII/2026");
    expect(Engine.fmtNum(0.00005)).toBe("0.0001");
    expect(Engine.pad(3, 3)).toBe("003");
  });

  it("round-trips CSV", () => {
    const rows = [["a", "b,c"], ["1", "\"q\""]];
    expect(Engine.parseCSV(Engine.toCSV(rows))).toEqual(rows);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/engine.test.ts`
Expected: FAIL — `Cannot find module '../../src/lib/engine'`.

- [ ] **Step 3: Write the implementation**

`web/src/lib/engine.ts` (port of `assets/js/engine.js`, logic unchanged):

```ts
import type { Fg } from "./store/types";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

function wibParts(d?: Date) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
  const out: Record<string, string> = {};
  fmt.formatToParts(d ?? new Date()).forEach((p) => { out[p.type] = p.value; });
  return out;
}

function nowWIB(): string {
  const p = wibParts();
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
function todayISO(): string {
  const p = wibParts();
  return `${p.year}-${p.month}-${p.day}`;
}
function parseDate(v: unknown): Date | null {
  if (!v && v !== 0) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const s = String(v).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t);
}
function toISO(v: unknown): string {
  const d = parseDate(v);
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function romanMonth(dateStr?: string): string {
  const d = parseDate(dateStr || todayISO()) ?? new Date();
  return ROMAN[d.getMonth()];
}
function yearOf(dateStr?: string): number {
  return (parseDate(dateStr || todayISO()) ?? new Date()).getFullYear();
}

function kodeFG(ffs?: string, fps?: string): string {
  const a = String(ffs ?? "").trim();
  const b = String(fps ?? "").trim();
  if (a && b) return `${a}-${b}`;
  return a || b || "";
}

const APP_MAP: Record<string, string> = {
  "Eye Makeup": "EY", "Face Makeup": "FC", "Lip Makeup": "LP", "Skincare": "SK",
  "Cleansers & Makeup Removers": "CL", "Sun Care": "SN", "Body Care": "BD", "Hair Care": "HC",
};
const DOSAGE_FORMS: [string, string][] = [
  ["LQ", "Liquid"], ["CR", "Cream"], ["SS", "Semi-Solid"], ["LP", "Loose Powder"],
  ["CP", "Compact Powder"], ["LS", "Lipstick"], ["ST", "Stick"],
];
const SKU_RE = /^[A-Z]{3}(EY|FC|LP|SK|CL|SN|BD|HC)(LQ|CR|SS|LP|CP|LS|ST)\d{3}[A-Z]\d{2}$/;

function appOf(kategori: string | undefined): string { return APP_MAP[kategori ?? ""] ?? ""; }
function pad(n: number | string, w: number): string { return String(n).padStart(w, "0"); }
function skuCode(s: { brand?: string; app?: string; form?: string; seq?: number; size?: string; rev?: number }): string {
  return `${s.brand ?? ""}${s.app ?? ""}${s.form ?? ""}${pad(s.seq ?? 0, 3)}${s.size ?? ""}${pad(s.rev ?? 0, 2)}`;
}
function validSkuCode(code: string): boolean { return SKU_RE.test(String(code ?? "")); }
function seqFor(rows: Fg[], brand: string, app: string, form: string, formulaId: string): number {
  const group = rows.filter((f) => f.brandId === brand && f.app === app && f.form === form && f.formulaId === formulaId && f.seq);
  if (group.length) return group[0].seq;
  let max = 0;
  rows.forEach((f) => {
    if (f.brandId === brand && f.app === app && f.form === form && f.seq > max) max = f.seq;
  });
  return max >= 999 ? 0 : max + 1;
}
function sizeFor(rows: Fg[], brand: string, app: string, form: string, seq: number, netto: number): string {
  let own = "";
  let max = 0;
  rows.forEach((f) => {
    if (f.brandId === brand && f.app === app && f.form === form && f.seq === seq && f.sizeLetter) {
      const c = f.sizeLetter.charCodeAt(0) - 64;
      if (c > max) max = c;
      if (Number(f.nettoMl) === Number(netto)) own = f.sizeLetter;
    }
  });
  if (own) return own;
  return max >= 26 ? "" : String.fromCharCode(65 + max);
}

function evaluateStatus(ffs?: string, fps?: string, kodeNA?: string, expireVal?: unknown, isDiscontinued?: boolean): string {
  const f = String(ffs ?? "").trim();
  const p = String(fps ?? "").trim();
  const na = String(kodeNA ?? "").trim();
  if (isDiscontinued === true) return "Non Aktif";
  if (!f && !p && !na && !expireVal) return "";
  if (!f || !p) return "Non Aktif";
  if (!na) return "Pending BPOM";
  const d = parseDate(expireVal);
  const today = parseDate(todayISO());
  return d && today && d < today ? "Non Aktif" : "Aktif";
}
function statusClass(status: string): string {
  if (status === "Aktif") return "aktif";
  if (status === "Non Aktif") return "nonaktif";
  if (status === "Pending BPOM") return "pending";
  return "none";
}

function fmtNum(n: number | null | undefined, dec = 4): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "";
  const r = Math.round(n * 10 ** dec) / 10 ** dec;
  return String(r);
}
function noBom(seq: number, noCustomer?: string, dateStr?: string): string {
  return `${pad(seq, 2)}/${noCustomer || "000"}/BoM/${romanMonth(dateStr)}/${yearOf(dateStr)}`;
}
function noRequest(type: string, seq: number, dateStr?: string): string {
  return `${type}/${romanMonth(dateStr)}/${yearOf(dateStr)}/${pad(seq, 3)}`;
}

export interface ExplodedLine {
  section: string; materialCode: string; name: string; unit: string; supportedBy: string;
  lossPct: number; perUnit: number; gross: number; onHand: number; stocked: boolean;
  mrQty: number; prQty: number;
}
function round4(n: number): number { return Math.round(n * 10000) / 10000; }
function explode(
  bom: { items?: { section: string; materialCode: string; qtyPerUnit: number; lossPct?: number; supportedBy?: string; unit?: string }[] },
  orderQty: number,
  matMap: Record<string, { code?: string; name?: string; unit?: string; stockQty?: number; stocked?: boolean }>,
): { lines: ExplodedLine[]; mrLines: ExplodedLine[]; prLines: ExplodedLine[] } {
  const lines: ExplodedLine[] = (bom.items ?? []).map((it) => {
    const m = matMap[it.materialCode] ?? { code: it.materialCode, name: `(unknown material ${it.materialCode})`, unit: it.unit, stockQty: 0, stocked: true };
    const loss = 1 + (Number(it.lossPct) || 0) / 100;
    const perUnit = Number(it.qtyPerUnit) || 0;
    const gross = perUnit * orderQty * loss;
    const onHand = Number(m.stockQty) || 0;
    const stocked = m.stocked !== false;
    const mrQty = stocked ? Math.min(gross, onHand) : 0;
    const prQty = stocked ? Math.max(0, gross - onHand) : gross;
    return {
      section: it.section, materialCode: it.materialCode, name: m.name ?? "", unit: it.unit || m.unit || "",
      supportedBy: it.supportedBy ?? "", lossPct: Number(it.lossPct) || 0, perUnit, gross, onHand, stocked,
      mrQty: round4(mrQty), prQty: round4(prQty),
    };
  });
  return { lines, mrLines: lines.filter((l) => l.mrQty > 0), prLines: lines.filter((l) => l.prQty > 0) };
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  const s = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) {
      if (c === "\"") {
        if (s[i + 1] === "\"") { cur += "\""; i++; } else inQ = false;
      } else cur += c;
    } else if (c === "\"") inQ = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
}
function toCSV(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((c) => {
    const s = c === null || c === undefined ? "" : String(c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, "\"\"")}"` : s;
  }).join(",")).join("\r\n");
}
function download(filename: string, text: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
}
function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export const Engine = {
  nowWIB, todayISO, parseDate, toISO, romanMonth, yearOf,
  kodeFG, evaluateStatus, statusClass, APP_MAP, DOSAGE_FORMS, appOf, skuCode,
  validSkuCode, seqFor, sizeFor, fmtNum, pad, noBom, noRequest, explode, round4,
  parseCSV, toCSV, download, esc,
};
```

- [ ] **Step 4: Run tests**

Run: `npx vitest --run tests/unit/engine.test.ts` then `npx tsc -b`
Expected: PASS; no type errors. (`engine.ts` imports `Fg` from a file that does not exist yet — Task 2 creates it. If running Task 1 standalone, create `web/src/lib/store/types.ts` from Task 2 Step 3 first.)

- [ ] **Step 5: Commit**

```bash
git add web/src/lib/engine.ts web/tests/unit/engine.test.ts
git commit -m "feat(web): port Engine SKU/status/CSV rules"
```

---

### Task 2: Store types, seed and lifecycle

**Files:**
- Create: `web/src/lib/store/types.ts`, `web/src/lib/store/seed.ts`, `web/src/lib/store/createStore.ts`
- Test: `web/tests/unit/store.test.ts`

**Interfaces:**
- Produces: domain types `Db, Meta, Fg, Material, SupplierLink, Customer, Brand, Supplier, Formula, FormulaLine, FormulaLab, SpecRow, FormulaStab, ObsRow, FormulaMachine, MachinePhase, MixerParam, Packaging, PackagingLine, PackStep, Mixer, Bom, BomItem, AuditEntry`.
- Produces: `createStore(opts?: { storage?: StorageLike; seed?: () => Db }): StoreApi`; `normalizeDb(raw): Db`; `refreshDerived(db): void`; `sortFgCompare/sortFgRecentCompare/sortFgDescCompare`.
- Produces `StoreApi`: `get, subscribe, version, bindSync, setUser, save, hydrate, audit, nextSeq, uid, runExpiryAudit, matMap, fgById, bomByFg` plus the mutation surface added in Task 3.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/store.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { createStore, normalizeDb } from "../../src/lib/store/createStore";
import { Engine } from "../../src/lib/engine";

function memoryStorage(seedValue: string | null = null) {
  let value = seedValue;
  return {
    getItem: () => value,
    setItem: (_k: string, v: string) => { value = v; },
    read: () => value,
  };
}

describe("store lifecycle", () => {
  it("boots from the seed when storage is empty", () => {
    const store = createStore({ storage: memoryStorage() });
    const db = store.get();
    expect(db.fgs.length).toBe(16);
    expect(db.materials.length).toBeGreaterThan(10);
    expect(db.fgs[0].kodeFG).toMatch(/^[A-Z]{3}(EY|FC|LP|SK|CL|SN|BD|HC)(LQ|CR|SS|LP|CP|LS|ST)\d{3}[A-Z]\d{2}$/);
  });

  it("rehydrates a persisted working copy and normalizes arrays", () => {
    const persisted = JSON.stringify({ meta: { user: { name: "A", email: "a@x", role: "PPIC" } }, fgs: [], materials: [] });
    const store = createStore({ storage: memoryStorage(persisted) });
    expect(store.get().customers).toEqual([]);
    expect(store.get().meta.seq.bom).toBe(0);
  });

  it("recomputes status and kodeFG on normalize", () => {
    const db = normalizeDb({
      meta: {} as never, audit: [],
      fgs: [{ id: "A|B", ffs: "A", fps: "B", deskripsi: "x", brandId: "", formulaId: "", packagingId: "", app: "", form: "", seq: 0, sizeLetter: "", nettoMl: 0, rev: 0, legacyCode: "", kodeNA: "", tglExpire: "", discontinue: false, diubahOleh: "", waktuUpdate: "", kodeFG: "", status: "" }],
      materials: [], customers: [], brands: [], suppliers: [], formulas: [],
      formulaLab: [], formulaStab: [], formulaMachine: [], packagings: [], mixers: [], boms: [],
    });
    expect(db.fgs[0].kodeFG).toBe("A-B");
    expect(db.fgs[0].status).toBe("Pending BPOM");
  });

  it("notifies subscribers with a new version", () => {
    const store = createStore({ storage: memoryStorage() });
    const fn = vi.fn();
    store.subscribe(fn);
    const v = store.version();
    store.audit("UPDATE", "Test", "x");
    expect(store.version()).toBe(v + 1);
    expect(fn).toHaveBeenCalled();
  });

  it("runs the daily expiry audit once and writes one EXPIRE row", () => {
    const store = createStore({ storage: memoryStorage() });
    const fg = store.get().fgs[0];
    fg.tglExpire = "2020-01-01";
    fg.kodeNA = "NA1";
    store.get().meta.lastExpiryAudit = "";
    store.get().meta.fgStatus[fg.id] = "Aktif";
    const flips = store.runExpiryAudit();
    expect(flips).toBe(1);
    expect(store.get().audit[0].action).toBe("EXPIRE");
    expect(store.get().meta.lastExpiryAudit).toBe(Engine.todayISO());
    expect(store.runExpiryAudit()).toBe(0);
  });

  it("allocates sequences and ids", () => {
    const store = createStore({ storage: memoryStorage() });
    expect(store.nextSeq("bom")).toBe(2);
    expect(store.uid("BOM")).toMatch(/^BOM-[0-9A-Z]+$/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/store.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/lib/store/types.ts`**

```ts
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
  audit: AuditEntry[];
}
```

- [ ] **Step 4: Write `web/src/lib/store/seed.ts`**

Port `assets/js/seed.js` with the same sample rows and derivations (`build()`), typed and filling every field. Key content (all rows from the legacy file, unchanged):

```ts
import { Engine } from "../engine";
import type { Bom, BomItem, Brand, Customer, Db, Fg, Formula, Material, Mixer, Packaging } from "./types";

function mat(code: string, name: string, category: string, unit: string, stockQty: number, supplier = "", stocked = true): Material {
  return { code, name, category, unit, stockQty, stocked, supplier, supplierId: "", moq: 0, leadDays: 0, supplierLinks: [] };
}

function fg(brand: string, app: string, form: string, seq: number, size: string, rev: number, netto: number, oldFfs: string, oldFps: string, desc: string, na: string, exp: string, disc: boolean, user: string, time: string): Fg {
  const code = brand + app + form + String(seq).padStart(3, "0") + size + String(rev).padStart(2, "0");
  return {
    id: code, ffs: oldFfs, fps: oldFps, deskripsi: desc,
    brandId: brand, formulaId: oldFfs, packagingId: oldFps,
    app, form, seq, sizeLetter: size, nettoMl: netto, rev,
    legacyCode: `${oldFfs}-${oldFps}`,
    kodeNA: na, tglExpire: exp, discontinue: disc,
    diubahOleh: user, waktuUpdate: time, kodeFG: code, status: "",
  };
}

const materials: Material[] = [
  /* Raw materials (formula / bulk) - sample composition. */
  mat("RM-1001", "Aqua (Demineralized Water)", "RM-INT", "gr", 850, "Local supplier"),
  mat("RM-1002", "Glycerin USP", "RM-INT", "gr", 120, "Local supplier"),
  mat("RM-1003", "Niacinamide PC", "RM-EXT", "gr", 25, "Imported"),
  mat("RM-1004", "Propylene Glycol", "RM-INT", "gr", 60, "Local supplier"),
  mat("RM-1005", "Phenoxyethanol & Ethylhexylglycerin", "RM-EXT", "gr", 18, "Imported"),
  mat("RM-1006", "Allantoin", "RM-EXT", "gr", 6, "Imported"),
  mat("RM-1007", "Disodium EDTA", "RM-EXT", "gr", 4, "Imported"),
  mat("RM-1008", "Citric Acid Anhydrous", "RM-INT", "gr", 3, "Local supplier"),
  mat("RM-1009", "Parfum / Fragrance", "RM-EXT", "gr", 2.5, "Imported"),
  /* Packaging (kemas) - from BOM Request 01/020/BoM/VII/2026. */
  mat("30200001", "Botol Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 1200, "Customer"),
  mat("30200002", "Cap Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 1200, "Customer"),
  mat("30200003", "Inner plug Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 1150, "Customer"),
  mat("30200004", "Sticker front Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 0, "Customer"),
  mat("30200005", "Sticker back Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 980, "Customer"),
  mat("30200006", "Satuan Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 1000, "Customer"),
  mat("20200001", "Shrink Marieskinlian Glowing Skin Toner 100 ml", "PKG-INT", "pcs", 5000, "Astoria"),
  mat("20010004", "Mbox medium", "PKG-INT", "pcs", 420, "Astoria"),
  mat("20010002", "Lakban 45 cm Clear", "PKG-INT", "pcs", 36, "Astoria"),
];

const fgs: Fg[] = [
  fg("MSL", "SK", "LQ", 1, "A", 1, 100, "TO01MR03", "100200100", "Marieskinlian Glowing Skin Toner 100 ml", "NA18261201001", "2029-06-30", false, "regulatory@astoriaprima.co.id", "2026-07-15 09:12:00"),
  fg("LVR", "CL", "LQ", 1, "A", 1, 100, "FWS01BN01FWB", "10020100", "LOVRA Brightening Facial Wash 100ml", "NA18261203166", "2029-05-18", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:02"),
  fg("LVR", "SK", "CR", 1, "A", 1, 30, "DE01RN02DC", "10020200", "LOVRA Brightening Day Cream 30 g", "NA18260105977", "2029-05-19", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:05"),
  fg("LBS", "CL", "LQ", 1, "A", 1, 1.5, "TO01LB23RM", "10040100", "LASHBOSS Quick Mascara Remover NOT FOR SALE 1.5ml", "NA101LB23RM", "", true, "regulatory@astoriaprima.co.id", "2026-09-02 15:06:40"),
  fg("LBS", "CL", "LQ", 1, "A", 2, 1.5, "TO01LB23RM", "10040200", "LASHBOSS Quick Mascara Remover 1.5ml", "NA18261201057", "2029-02-18", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:09"),
  fg("LBS", "SK", "LQ", 1, "A", 1, 4.5, "SO01LB04", "10040300", "LASHBOSS Rapunzel Serum For Lash And Brow 4.5ml", "NA18251204946", "2028-06-10", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:16"),
  fg("LBS", "SK", "LQ", 2, "A", 1, 5, "SH01LS11LES2", "10040400", "LASHBOSS Lash & Brow Essence Serum 5ml", "NA18261205266", "2029-08-02", false, "regulatory@astoriaprima.co.id", "2026-09-02 15:10:00"),
  fg("SKL", "BD", "CR", 1, "A", 1, 60, "DE01SKL02BC", "10050100", "SKINLYFE Skin Bright Body Cream 60ml", "NA18260104990", "2029-04-25", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:32"),
  fg("MTR", "SK", "CR", 1, "A", 1, 1000, "DC01MT01W.NT", "10060100", "MUTIARA SKIN Day Cream Brightening 1000g", "NA18260106290", "2029-05-28", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:36"),
  fg("DRB", "SN", "CR", 1, "A", 1, 10, "DC01ABC02AG", "10080100", "DR. RIFKANA BEAUTYCARE Suncare For Acne 10g", "NA18250104010", "2028-03-16", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:40"),
  fg("BRL", "LP", "LS", 1, "A", 1, 4, "LC01BLO5S", "10110100", "B ERL La Belle Colorstay Lip Velvet Salsa 4g", "NA18261300890", "2029-03-16", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:36:47"),
  fg("SKD", "LP", "LS", 1, "A", 1, 4, "LS03SZ01MAC.A", "10130500", "SKINDOZE Plumpfull! Hydrating Tinted Lip Balm Milkshake 4g", "NA18261300418", "2029-02-08", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:37:31"),
  fg("SKD", "LP", "LS", 2, "A", 1, 4, "STCH-02", "10130800", "SKINDOZE Plumpfull! Hydrating Tinted Lip Balm Rose 4g", "NA18241302403", "2027-10-14", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:37:59"),
  fg("SVS", "LP", "SS", 1, "A", 1, 4, "LT01SS07T02.3", "10160100", "SEVEN SHEPHERD Everlasting Jelly Tint Rosse 4g", "NA18261300341", "2029-01-31", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:38:34"),
  fg("BBY", "FC", "CP", 1, "A", 1, 12, "FB01NS02T", "10170500", "BBYU BELOVED BY YOU Pearl Filter Satin Cushion N01 Oat 12g", "NA18260300561", "2029-05-27", false, "regulatory@astoriaprima.co.id", "2026-09-02 14:39:16"),
  fg("AST", "SK", "LQ", 1, "A", 1, 20, "GC01VP01", "10190100", "ASTORIA Glow Vitamin C Serum 20 ml", "", "", false, "rnd.formula@astoriaprima.co.id", "2026-09-10 08:20:11"),
];

function bomItem(section: "FORMULA" | "KEMAS", code: string, qtyPerUnit: number, qtyPerBatch: number, unit: string, supportedBy: string, lossPct = 0, note = ""): BomItem {
  return { section, materialCode: code, qtyPerUnit, qtyPerBatch, unit, supportedBy, lossPct, pct: 0, note };
}

const boms: Bom[] = [{
  id: "BOM-0001", noBom: "01/020/BoM/VII/2026", fgId: "MSLSKLQ001A01", revision: 0,
  mulaiBerlaku: "2026-07-15", customer: "Marieskinlian", noCustomer: "020",
  bulkCode: "TO01MR03TWB", batchSize: "100 L", batchYield: 1000, status: "Approved",
  formulaId: "TO01MR03", packagingId: "100200100", customerId: "CUST-MSL",
  items: [
    /* A. Formula (bulk) raw materials - per batch of 1000 pcs */
    bomItem("FORMULA", "RM-1001", 0.09, 90, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1002", 0.005, 5, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1003", 0.002, 2, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1004", 0.003, 3, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1005", 0.0008, 0.8, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1006", 0.0002, 0.2, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1007", 0.00005, 0.05, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1008", 0.00002, 0.02, "gr", "Astoria"),
    bomItem("FORMULA", "RM-1009", 0.0003, 0.3, "gr", "Astoria", 5),
    /* B. Kemas (packaging) components - per piece */
    bomItem("KEMAS", "30200001", 1, 1000, "pcs", "Customer"),
    bomItem("KEMAS", "30200002", 1, 1000, "pcs", "Customer"),
    bomItem("KEMAS", "30200003", 1, 1000, "pcs", "Customer"),
    bomItem("KEMAS", "30200004", 1, 1000, "pcs", "Customer", 3),
    bomItem("KEMAS", "30200005", 1, 1000, "pcs", "Customer", 3),
    bomItem("KEMAS", "30200006", 1, 1000, "pcs", "Customer"),
    bomItem("KEMAS", "20200001", 1, 1000, "pcs", "Astoria"),
    bomItem("KEMAS", "20010004", 1 / 60, 1000 / 60, "pcs", "Astoria", 0, "1 mbox per 60 pcs"),
    bomItem("KEMAS", "20010002", 0.002, 2, "pcs", "Astoria", 0, "1 roll per 500 pcs"),
  ],
}];

const mixers: Mixer[] = [
  { id: "MX-HIMIX1000", name: "Himix 1,000 kg", vessel: "Himix", capacityKg: 1000, active: true },
  { id: "MX-DJK500", name: "Double jacket kettle 500 kg", vessel: "Double jacket kettle", capacityKg: 500, active: true },
  { id: "MX-DJK200", name: "Double jacket kettle 200 kg", vessel: "Double jacket kettle", capacityKg: 200, active: true },
];

const BRAND_NAME: Record<string, string> = {
  MSL: "Marieskinlian", LVR: "LOVRA", LBS: "LASHBOSS", SKL: "SKINLYFE", MTR: "MUTIARA",
  DRB: "DR. RIFKANA", BRL: "B ERL", SKD: "SKINDOZE", SVS: "SEVEN SHEPHERD", BBY: "BBYU", AST: "ASTORIA",
};
const APP_NAME: Record<string, string> = {
  EY: "Eye Makeup", FC: "Face Makeup", LP: "Lip Makeup", SK: "Skincare",
  CL: "Cleansers & Makeup Removers", SN: "Sun Care", BD: "Body Care", HC: "Hair Care",
};

export function seed(): Db {
  const customers: Customer[] = [];
  const brands: Brand[] = [];
  const formulas: Formula[] = [];
  const packagings: Packaging[] = [];
  const seenBrand: Record<string, boolean> = {};
  const seenFormula: Record<string, boolean> = {};
  const seenPack: Record<string, boolean> = {};
  fgs.forEach((f) => {
    const cid = `CUST-${f.brandId}`;
    if (!seenBrand[f.brandId]) {
      seenBrand[f.brandId] = true;
      const nm = BRAND_NAME[f.brandId] ?? f.brandId;
      customers.push({ id: cid, name: nm, address: "", pic: "", contact: "", terms: "Net 30" });
      brands.push({ id: f.brandId, name: nm, customerId: cid });
    }
    if (!seenFormula[f.ffs]) {
      seenFormula[f.ffs] = true;
      formulas.push({
        id: f.ffs, kategori: APP_NAME[f.app] ?? "", dosageForm: f.form, customerId: cid, bj: 1,
        productName: f.deskripsi, lines: [], urutan: 0, phMin: "", phMax: "", viscosity: "",
        stabTk: "-", stabTkul: "-", stabT50: "-", stabTm: "-", variant: "", pdrNo: "",
        specialHandling: [], note: "",
      });
    }
    if (!seenPack[f.fps]) {
      seenPack[f.fps] = true;
      packagings.push({
        id: f.fps, volumeMl: f.nettoMl, revisi: f.rev, customerId: cid, productName: f.deskripsi,
        fillTolPct: 0, urutanVarian: 0, inkjetSyntax: "", note: "", variants: [], container: [],
        machines: [], steps: [], storageTemp: "", mboxQty: 0, fillMinMl: null, fillMaxMl: null, lines: [],
      });
    }
  });
  return {
    meta: {
      app: "Astoria F/G Master & BOM Suite", version: 1, company: "PT ASTORIA PRIMA",
      user: { name: "PPIC Demo", email: "ppic@astoriaprima.co.id", role: "PPIC" },
      seq: { bom: 1, mr: 0, pr: 0, sim: 0 },
      expWarnDays: 90, lastExpiryAudit: "", fgStatus: {},
    },
    materials, customers, brands, formulas, packagings, fgs, boms, mixers,
    suppliers: [], formulaLab: [], formulaStab: [], formulaMachine: [],
    audit: [{
      ts: "2026-07-15 09:12:00", user: "regulatory@astoriaprima.co.id", role: "Regulatory",
      action: "CREATE", entity: "Master F/G",
      detail: "MSLSKLQ001A01 (Marieskinlian Glowing Skin Toner 100 ml)",
    }],
  };
}
```

- [ ] **Step 5: Write `web/src/lib/store/createStore.ts` (lifecycle only; mutations arrive in Task 3)**

```ts
import { Engine } from "../engine";
import { seed } from "./seed";
import { SEQ_KEYS, type AuditEntry, type Db, type Fg, type Material, type Meta, type Bom } from "./types";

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
  const db: Db = {
    meta,
    fgs: (base.fgs ?? []) as Fg[],
    materials: (base.materials ?? []) as Material[],
    customers: base.customers ?? [],
    brands: base.brands ?? [],
    suppliers: base.suppliers ?? [],
    formulas: base.formulas ?? [],
    formulaLab: base.formulaLab ?? [],
    formulaStab: base.formulaStab ?? [],
    formulaMachine: base.formulaMachine ?? [],
    packagings: base.packagings ?? [],
    mixers: base.mixers ?? [],
    boms: (base.boms ?? []) as Bom[],
    audit: (base.audit ?? []) as AuditEntry[],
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

export function createStore(opts: {
  storage?: StorageLike;
  seed?: () => Db;
} = {}) {
  const storage = opts.storage ?? window.localStorage;
  const seedFn = opts.seed ?? seed;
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

  return {
    get: () => db,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    version: () => version,
    bindSync(next: StoreSync | null) { sync = next; },
    setUser, save, hydrate, audit, nextSeq, uid, runExpiryAudit,
    matMap, fgById, bomByFg,
  };
}

export type StoreApi = ReturnType<typeof createStore>;
```

- [ ] **Step 6: Run tests**

Run: `npx vitest --run tests/unit/store.test.ts tests/unit/engine.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add web/src/lib/store web/tests/unit/store.test.ts
git commit -m "feat(web): port store types, seed and lifecycle with expiry audit"
```

---

### Task 3: Store mutations, revisions and CSV

**Files:**
- Modify: `web/src/lib/store/createStore.ts`
- Create: `web/src/lib/store/csv.ts`
- Test: `web/tests/unit/storeMutations.test.ts`

**Interfaces:**
- Consumes: `Engine`, `createStore` lifecycle (Task 2), `Db/Fg/Material/Bom` types.
- Produces on `StoreApi`: `saveFG(rec, isNew, oldId?)`, `deleteFG(id)`, `reviseFG(oldId, newFfs, newFps)`, `reviseFormulaFG(oldId, newFormulaId)`, `revisePackagingFG(oldId, newPackagingId)`, `recodeFG(id, seg)`, `saveMaterial(rec, isNew, oldCode?)`, `deleteMaterial(code)`, `saveMaster(which, rec, isNew, oldId?)`, `deleteMaster(which, id)`, `masterById(which, id)`, `saveBOM(rec, isNew)`, `deleteBOM(id)`, `exportMasterCSV()`, `exportCrosswalkCSV()`, plus named master accessors used by pages: `customerById/brandById/supplierById/formulaById/formulaLabById/formulaStabById/formulaMachineById/packagingById/mixerById` (thin wrappers over `masterById`).
- Produces in `csv.ts`: `masterCsvRows(db)`, `crosswalkRows(db)`, `exportMasterCSV(db)`, `exportCrosswalkCSV(db)`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/storeMutations.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { crosswalkRows, masterCsvRows } from "../../src/lib/store/csv";
import type { Fg } from "../../src/lib/store/types";

function memoryStorage() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_k: string, next: string) => { value = next; } };
}
function fakeSync() {
  const marks: string[] = [];
  return {
    marks,
    mark: (t: string, k: string, op = "upsert") => { marks.push(`${t}:${k}:${op}`); },
    markAudit: () => { marks.push("audit"); },
    markAll: () => { marks.push("all"); },
    flushSoon: () => {},
  };
}
function freshStore() {
  const s = seed();
  s.fgs = [];
  s.boms = [];
  s.audit = [];
  const store = createStore({ storage: memoryStorage(), seed: () => s });
  const sync = fakeSync();
  store.bindSync(sync);
  return { store, sync };
}
function blankFg(patch: Partial<Fg>): Fg {
  return {
    id: "", ffs: "", fps: "", deskripsi: "", brandId: "", formulaId: "", packagingId: "",
    app: "", form: "", seq: 0, sizeLetter: "", nettoMl: 0, rev: 0, legacyCode: "",
    kodeNA: "", tglExpire: "", discontinue: false, diubahOleh: "", waktuUpdate: "",
    kodeFG: "", status: "", ...patch,
  };
}

describe("F/G mutations", () => {
  it("derives and stores the 13-char code for a new SKU", () => {
    const { store, sync } = freshStore();
    const saved = store.saveFG(blankFg({
      deskripsi: "Test Toner", brandId: "MSL", formulaId: "TO01MR03", packagingId: "100200100",
    }), true);
    expect(saved.id).toBe("MSLSKLQ001A01");
    expect(saved).toMatchObject({ app: "SK", form: "LQ", seq: 1, sizeLetter: "A", nettoMl: 100, rev: 1 });
    expect(saved.status).toBe("Pending BPOM");
    expect(store.get().audit[0].action).toBe("CREATE");
    expect(sync.marks).toContain("fg_master:MSLSKLQ001A01:upsert");
  });

  it("falls back to the legacy FFS|FPS id when masters are absent", () => {
    const { store } = freshStore();
    const saved = store.saveFG(blankFg({ ffs: "FFS1", fps: "FPS1", deskripsi: "Legacy" }), true);
    expect(saved.id).toBe("FFS1|FPS1");
    expect(saved.kodeFG).toBe("FFS1-FPS1");
  });

  it("rejects a formula revision with a different category/form", () => {
    const store = createStore({ storage: memoryStorage() });
    const msl = store.get().fgs.find((f) => f.id === "MSLSKLQ001A01")!;
    store.saveMaster("formula", {
      id: "LIP-01", kategori: "Lip Makeup", dosageForm: "LS", customerId: "", urutan: 0, bj: 1,
      phMin: "", phMax: "", viscosity: "", stabTk: "-", stabTkul: "-", stabT50: "-", stabTm: "-",
      productName: "", variant: "", pdrNo: "", specialHandling: [], note: "", lines: [],
    }, true);
    expect(store.reviseFormulaFG(msl.id, "LIP-01")).toEqual({ error: "category" });
  });

  it("keeps the code on a formula revision and clears NA", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("formula", {
      id: "TO01MR03B", kategori: "Skincare", dosageForm: "LQ", customerId: "", urutan: 0, bj: 1,
      phMin: "", phMax: "", viscosity: "", stabTk: "-", stabTkul: "-", stabT50: "-", stabTm: "-",
      productName: "", variant: "", pdrNo: "", specialHandling: [], note: "", lines: [],
    }, true);
    const r = store.reviseFormulaFG("MSLSKLQ001A01", "TO01MR03B");
    expect(r && !("error" in r) && r.kodeFG).toBe("MSLSKLQ001A01");
    expect(store.fgById("MSLSKLQ001A01")).toMatchObject({ formulaId: "TO01MR03B", kodeNA: "", status: "Pending BPOM" });
  });

  it("discontinues the old row and issues the next packaging revision", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("packaging", {
      id: "100200101", customerId: "", urutanVarian: 0, productName: "", volumeMl: 100,
      fillTolPct: 0, revisi: 2, inkjetSyntax: "", note: "", variants: [], container: [],
      machines: [], steps: [], storageTemp: "", mboxQty: 0, fillMinMl: null, fillMaxMl: null, lines: [],
    }, true);
    const r = store.revisePackagingFG("MSLSKLQ001A01", "100200101");
    expect(r && !("error" in r) && r.kodeFG).toBe("MSLSKLQ001A02");
    expect(store.fgById("MSLSKLQ001A01")).toMatchObject({ discontinue: true, status: "Non Aktif" });
  });

  it("rejects a packaging revision with a different netto", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("packaging", {
      id: "100200102", customerId: "", urutanVarian: 0, productName: "", volumeMl: 50,
      fillTolPct: 0, revisi: 2, inkjetSyntax: "", note: "", variants: [], container: [],
      machines: [], steps: [], storageTemp: "", mboxQty: 0, fillMinMl: null, fillMaxMl: null, lines: [],
    }, true);
    expect(store.revisePackagingFG("MSLSKLQ001A01", "100200102")).toEqual({ error: "netto" });
  });

  it("recodes a legacy row in place and keeps the alias", () => {
    const { store, sync } = freshStore();
    const legacy = store.saveFG(blankFg({ ffs: "FFS1", fps: "FPS1", deskripsi: "Legacy" }), true);
    const r = store.recodeFG(legacy.id, {
      brand: "LVR", app: "SK", form: "LQ", seq: 3, size: "A", rev: 1,
      formulaId: "F1", packagingId: "P1", netto: 50,
    });
    expect(r).toMatchObject({ id: "FFS1|FPS1", kodeFG: "LVRSKLQ003A01", legacyCode: "FFS1-FPS1" });
    expect(sync.marks).toContain("fg_master:FFS1|FPS1:upsert");
    expect(crosswalkRows(store.get())).toContainEqual(["FFS1-FPS1", "LVRSKLQ003A01", "Legacy"]);
  });
});

describe("material / master / BOM mutations", () => {
  it("blocks deleting a material used by a BOM", () => {
    const store = createStore({ storage: memoryStorage() });
    expect(store.deleteMaterial("RM-1001")).toBe(false);
    store.saveMaterial({
      code: "RM-9999", name: "Spare", category: "RM-INT", unit: "gr", stockQty: 1,
      stocked: true, supplier: "", supplierId: "", moq: 0, leadDays: 0, supplierLinks: [],
    }, true);
    expect(store.deleteMaterial("RM-9999")).toBe(true);
  });

  it("writes and deletes a master row", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("supplier", {
      id: "SUP-1", name: "Vendor", address: "", pic: "", contact: "", terms: "", category: "RM-INT",
    }, true);
    expect(store.supplierById("SUP-1")?.name).toBe("Vendor");
    store.deleteMaster("supplier", "SUP-1");
    expect(store.supplierById("SUP-1")).toBeNull();
  });

  it("saves a BOM revision and audits the line count", () => {
    const store = createStore({ storage: memoryStorage() });
    const bom = { ...store.get().boms[0], revision: 1, status: "Draft" };
    store.saveBOM(bom, false);
    expect(store.get().audit[0]).toMatchObject({ action: "UPDATE", entity: "Bill of Material" });
    expect(store.get().audit[0].detail).toContain("18 lines");
  });

  it("builds the 18-column master CSV", () => {
    const store = createStore({ storage: memoryStorage() });
    const rows = masterCsvRows(store.get());
    expect(rows[0]).toHaveLength(18);
    expect(rows[0][0]).toBe("F/G Product Code");
    expect(rows[1][0]).toBe(store.get().fgs.slice().sort((a, b) => a.kodeFG.localeCompare(b.kodeFG))[0].kodeFG);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/storeMutations.test.ts`
Expected: FAIL — `deleteMaterial` / `crosswalkRows` not defined.

- [ ] **Step 3: Write `web/src/lib/store/csv.ts`**

```ts
import { Engine } from "../engine";
import type { Db } from "./types";

export function crosswalkRows(db: Db): string[][] {
  const rows: string[][] = [["Legacy Code", "New SKU Code", "Product Description"]];
  db.fgs.slice().sort((a, b) => a.kodeFG.localeCompare(b.kodeFG) || a.deskripsi.localeCompare(b.deskripsi))
    .forEach((f) => { if (f.legacyCode) rows.push([f.legacyCode, f.kodeFG, f.deskripsi]); });
  return rows;
}

export function masterCsvRows(db: Db): (string | number)[][] {
  const rows: (string | number)[][] = [["F/G Product Code", "Legacy Code", "Product Description", "F/G Status", "Brand",
    "App", "Form", "Seq", "Size", "Netto mL", "Rev", "Formula Code", "FPS Packaging",
    "NA Code", "NA Expiry Date", "Discontinue / Revision Flag", "Modified By", "Updated At"]];
  db.fgs.slice().sort((a, b) => a.kodeFG.localeCompare(b.kodeFG) || a.deskripsi.localeCompare(b.deskripsi))
    .forEach((f) => {
      rows.push([f.kodeFG, f.legacyCode || "", f.deskripsi, f.status, f.brandId || "",
        f.app || "", f.form || "", f.seq || "", f.sizeLetter || "", f.nettoMl || "", f.rev || "",
        f.formulaId || f.ffs, f.packagingId || f.fps, f.kodeNA, f.tglExpire,
        f.discontinue ? "TRUE" : "FALSE", f.diubahOleh, f.waktuUpdate]);
    });
  return rows;
}

export function exportMasterCSV(db: Db): void {
  Engine.download(`master-fg-list-${Engine.todayISO()}.csv`, Engine.toCSV(masterCsvRows(db)), "text/csv;charset=utf-8");
}
export function exportCrosswalkCSV(db: Db): void {
  Engine.download(`fg-sku-crosswalk-${Engine.todayISO()}.csv`, Engine.toCSV(crosswalkRows(db)), "text/csv;charset=utf-8");
}
```

- [ ] **Step 4: Add the mutation block to `createStore.ts`**

Insert these module-level definitions after the sort helpers:

```ts
interface MasterMap {
  customer: Customer;
  brand: Brand;
  supplier: Supplier;
  formula: Formula;
  formulaLab: FormulaLab;
  formulaStab: FormulaStab;
  formulaMachine: FormulaMachine;
  packaging: Packaging;
  mixer: Mixer;
}
type MasterStore = "customers" | "brands" | "suppliers" | "formulas"
  | "formulaLab" | "formulaStab" | "formulaMachine" | "packagings" | "mixers";

const MASTER_CFG = {
  customer: { table: "m_customer", store: "customers", label: "Master Customer", describe: (c: Customer) => `${c.id} ${c.name || ""}` },
  brand: { table: "m_brand", store: "brands", label: "Master Brand", describe: (b: Brand) => `${b.id} ${b.name || ""}` },
  supplier: { table: "m_supplier", store: "suppliers", label: "Master Supplier", describe: (s: Supplier) => `${s.id} ${s.name || ""}` },
  formula: { table: "m_formula", store: "formulas", label: "Master Formula (FFS)", describe: (f: Formula) => `${f.id} kategori ${f.kategori || "-"} BJ ${f.bj || 1}` },
  formulaLab: { table: "m_formula_lab", store: "formulaLab", label: "Formula Product Specification", describe: (r: FormulaLab) => `${r.id} ${r.specs.length} spec params (${r.status || "Draft"})` },
  formulaStab: { table: "m_formula_stab", store: "formulaStab", label: "Formula Test Result", describe: (r: FormulaStab) => `${r.id} week ${r.weeksObserved || 0}/${r.weeksTotal || 0} (${r.status || "Draft"})` },
  formulaMachine: { table: "m_formula_machine", store: "formulaMachine", label: "Formula Machine Setup", describe: (r: FormulaMachine) => `${r.id} ${r.mixerId || "-"} ${r.phases.length} phases (${r.status || "Draft"})` },
  packaging: { table: "m_packaging", store: "packagings", label: "Master Packaging (FPS)", describe: (p: Packaging) => `${p.id} ${Engine.fmtNum(p.volumeMl || 0)} mL${p.fillTolPct ? ` ±${Engine.fmtNum(p.fillTolPct)}%` : ""}` },
  mixer: { table: "m_mixer", store: "mixers", label: "Mixer catalogue", describe: (m: Mixer) => `${m.id} ${m.name || ""} ${m.capacityKg || 0} kg` },
} satisfies Record<keyof MasterMap, { table: string; store: MasterStore; label: string; describe: (rec: never) => string }>;

export type MasterKind = keyof MasterMap;
```

Extend the type import on line 2 of `createStore.ts`:

```ts
import {
  SEQ_KEYS,
  type AuditEntry, type Bom, type Brand, type Customer, type Db, type Fg,
  type Formula, type FormulaLab, type FormulaMachine, type FormulaStab, type Material,
  type Mixer, type Packaging, type Supplier,
} from "./types";
```

Add the following inside `createStore`, directly above `return {`:

```ts
  function replaceRow<T>(arr: T[], keyField: keyof T, oldKey: string, rec: T, atEnd: boolean): void {
    const i = arr.findIndex((row) => String(row[keyField]) === String(oldKey));
    if (i >= 0) { arr[i] = rec; return; }
    if (atEnd) arr.push(rec); else arr.unshift(rec);
  }
  /* ---------- Master F/G ---------- */
  function saveFG(rec: Fg, isNew: boolean, oldId?: string | null): Fg {
    if (rec.brandId && rec.formulaId && rec.packagingId) {
      rec.kodeFG = Engine.skuCode({ brand: rec.brandId, app: rec.app, form: rec.form, seq: rec.seq, size: rec.sizeLetter, rev: rec.rev });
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
  const brandById = (id: string) => masterById("brand", id);
  const supplierById = (id: string) => masterById("supplier", id);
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
```

Import the CSV helpers at the top of `createStore.ts`:

```ts
import { exportCrosswalkCSV, exportMasterCSV } from "./csv";
```

- [ ] **Step 5: Extend the returned object**

Append to the object returned by `createStore`:

```ts
    saveFG, deleteFG, reviseFG, reviseFormulaFG, revisePackagingFG, recodeFG,
    saveMaterial, deleteMaterial, saveMaster, deleteMaster, masterById,
    customerById, brandById, supplierById, formulaById, formulaLabById,
    formulaStabById, formulaMachineById, packagingById, mixerById,
    saveBOM, deleteBOM,
    exportMasterCSV: exportMasterCsv, exportCrosswalkCSV: exportCrosswalkCsv,
```

- [ ] **Step 6: Run tests**

Run: `npx vitest --run tests/unit/storeMutations.test.ts tests/unit/store.test.ts tests/unit/engine.test.ts`
Expected: PASS. Then `npx tsc -b` — no errors.

- [ ] **Step 7: Commit**

```bash
git add web/src/lib/store web/tests/unit/storeMutations.test.ts
git commit -m "feat(web): port store mutations, revisions and CSV exports"
```

---

### Task 4: Sync row mappers and table registry

**Files:**
- Create: `web/src/lib/sync/tables.ts`
- Test: `web/tests/unit/syncTables.test.ts`

**Interfaces:**
- Consumes: `SyncTable/SyncChild` from `./types`; `Db` types.
- Produces: `TABLES` (12 `StoreTable`s in legacy order), `rowsForStore(db, store, keys)`, `allTableRows(db)`, `auditInsertRows(db, count)`, `metaValue(db)`.
- `StoreTable extends SyncTable` with `key: string`, `store: keyof Db`, `fromRow(row): Record<string, unknown>`, `nest?(db, rows)`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/syncTables.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { TABLES, allTableRows, auditInsertRows, metaValue, rowsForStore } from "../../src/lib/sync/tables";
import { seed } from "../../src/lib/store/seed";
import { normalizeDb } from "../../src/lib/store/createStore";

describe("sync tables", () => {
  it("registers the Plan 2 tables in push order", () => {
    expect(TABLES.map((t) => t.name)).toEqual([
      "m_supplier", "m_brand", "fg_master", "materials", "m_customer", "m_formula",
      "m_formula_lab", "m_formula_stab", "m_formula_machine", "m_packaging", "m_mixer", "boms",
    ]);
  });

  it("round-trips an F/G row through snake_case", () => {
    const db = normalizeDb(seed());
    const fg = db.fgs[0];
    const t = TABLES.find((x) => x.name === "fg_master")!;
    const row = t.toRow(fg as unknown as Record<string, unknown>);
    expect(row).toMatchObject({ id: fg.id, kode_fg: fg.kodeFG, brand_id: fg.brandId, size_letter: fg.sizeLetter });
    expect(t.fromRow(row)).toMatchObject({ id: fg.id, kodeFG: fg.kodeFG, app: fg.app });
  });

  it("flattens BOM lines with their sort index", () => {
    const db = normalizeDb(seed());
    const bom = db.boms[0];
    const t = TABLES.find((x) => x.name === "boms")!;
    const lines = t.children![0].flatten(bom as unknown as Record<string, unknown>);
    expect(lines).toHaveLength(bom.items.length);
    expect(lines[0]).toMatchObject({ bom_id: bom.id, sort: 0, material_code: bom.items[0].materialCode });
  });

  it("rebuilds nested BOM items from child rows", () => {
    const db = normalizeDb(seed());
    const bom = db.boms[0];
    const rows = {
      bom_lines: [
        { bom_id: bom.id, sort: 1, section: "KEMAS", material_code: "30200002", qty_per_unit: 1, qty_per_batch: 1000, unit: "pcs", supported_by: "Customer", loss_pct: 0, pct: 0, note: "" },
        { bom_id: bom.id, sort: 0, section: "FORMULA", material_code: "RM-1001", qty_per_unit: 0.09, qty_per_batch: 90, unit: "gr", supported_by: "Astoria", loss_pct: 0, pct: 0, note: "" },
      ],
    };
    const target = { boms: [{ id: bom.id }] } as never;
    TABLES.find((x) => x.name === "boms")!.nest!(target, rows as never);
    const items = (target as { boms: { items: { materialCode: string }[] }[] }).boms[0].items;
    expect(items.map((i) => i.materialCode)).toEqual(["RM-1001", "30200002"]);
  });

  it("selects rows by key and maps every table for a full push", () => {
    const db = normalizeDb(seed());
    const picked = rowsForStore(db, "materials", ["RM-1001"]);
    expect(picked).toHaveLength(1);
    expect(picked[0]).toMatchObject({ code: "RM-1001", stock_qty: 850 });
    const all = allTableRows(db);
    expect(all.find((t) => t.table.name === "fg_master")!.rows).toHaveLength(db.fgs.length);
  });

  it("maps audit rows and the meta_kv payload", () => {
    const db = normalizeDb(seed());
    db.audit.unshift({ ts: "2026-12-07 10:00:00", user: "u@x", role: "QA", action: "X", entity: "E", detail: "d" });
    expect(auditInsertRows(db, 1)).toEqual([{ ts: "2026-12-07 10:00:00", user_name: "u@x", role: "QA", action: "X", entity: "E", detail: "d" }]);
    expect(metaValue(db)).toEqual({ key: "app", value: { seq: db.meta.seq, expWarnDays: db.meta.expWarnDays, company: db.meta.company } });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/syncTables.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/lib/sync/tables.ts`**

Port the mappers from `assets/js/sync.js` with the drift shims removed (always emit every migration-020 column):

```ts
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
      const byBom: Record<string, Row[]> = {};
      (rows.bom_lines ?? []).forEach((l) => {
        (byBom[String(l.bom_id)] = byBom[String(l.bom_id)] ?? []).push({
          section: l.section, materialCode: l.material_code, qtyPerUnit: num(l.qty_per_unit),
          qtyPerBatch: num(l.qty_per_batch), unit: l.unit, supportedBy: l.supported_by,
          lossPct: num(l.loss_pct), pct: num(l.pct), note: l.note,
        });
      });
      db.boms.forEach((b) => {
        b.items = (byBom[b.id] ?? []).slice().sort((a, b2) => num(a.sort) - num(b2.sort)) as never;
      });
    } },
];

export function rowsForStore(db: Db, store: string, keys: string[]): Row[] {
  const table = TABLES.find((t) => t.store === store);
  if (!table) return [];
  const list = (db as unknown as Record<string, Row[]>)[store] ?? [];
  return list.filter((r) => keys.includes(String(r[table.key]))).map(table.toRow);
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
```

- [ ] **Step 4: Run tests**

Run: `npx vitest --run tests/unit/syncTables.test.ts`
Expected: PASS. Fix the `nest` sort only if the test exposes ordering; `sort` is stripped from the mapped item (legacy behavior), so the sort must be applied before mapping — implementation above sorts mapped rows using `a.sort` which no longer exists. Replace the sort with a pre-sort of raw rows:

```ts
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
    },
```

- [ ] **Step 5: Commit**

```bash
git add web/src/lib/sync/tables.ts web/tests/unit/syncTables.test.ts
git commit -m "feat(web): add sync row mappers and Plan 2 table registry"
```

---

### Task 5: Extend the sync engine (markAll, pending reads, meta_kv)

**Files:**
- Modify: `web/src/lib/sync/types.ts`
- Modify: `web/src/lib/sync/engine.ts`
- Test: `web/tests/unit/syncEngine.test.ts` (append cases)

**Interfaces:**
- Consumes: existing engine/tests.
- Produces: `markAll()`, `setCloudEmpty(v)`, `pendingMarks()`, `pendingAuditCount()`; options `allRows?()`, `metaKv?()`; pending JSON gains `replaceAll`.

- [ ] **Step 1: Append failing tests**

Add to `web/tests/unit/syncEngine.test.ts`:

```ts
  it("persists marks across engine instances", () => {
    const storage = memoryStorage();
    const { transport } = fakeTransport();
    const a = createSyncEngine({ storage, transport, tables: [notes], rowsFor: () => [], auditRows: () => [] });
    a.mark("notes", "N1");
    const b = createSyncEngine({ storage, transport, tables: [notes], rowsFor: () => [], auditRows: () => [] });
    expect(b.pendingMarks()).toEqual([{ table: "notes", key: "N1", op: "upsert" }]);
    expect(b.pendingCount()).toBe(1);
  });

  it("pushes every table after markAll without wiping an empty cloud", async () => {
    const { transport, calls } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [], auditRows: () => [],
      allRows: () => [{ table: notes, rows: [{ id: "N9", text: "all", lines: [{ id: "L9", text: "z" }] }] }],
    });
    engine.setCloudEmpty(true);
    engine.markAll();
    await engine.flush();
    expect(calls).toEqual(["upsert:notes:1", "insert:note_lines:1"]);
    expect(engine.pendingCount()).toBe(0);
  });

  it("wipes the cloud before a full replace when it holds rows", async () => {
    const { transport, calls } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [], auditRows: () => [],
      allRows: () => [{ table: notes, rows: [{ id: "N9", text: "all", lines: [] }] }],
    });
    engine.setCloudEmpty(false);
    engine.markAll();
    await engine.flush();
    expect(calls).toEqual([
      "remove:note_lines:note_id=not.is.null",
      "remove:notes:id=not.is.null",
      "remove:meta_kv:key=not.is.null",
      "upsert:notes:1",
    ]);
  });

  it("upserts the meta_kv snapshot after a flush", async () => {
    const { transport } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [{ id: "N1", text: "a", lines: [] }],
      auditRows: () => [],
      metaKv: () => ({ key: "app", value: { seq: { bom: 1 }, expWarnDays: 90, company: "PT ASTORIA PRIMA" } }),
    });
    engine.mark("notes", "N1");
    await engine.flush();
    expect(transport.upsert).toHaveBeenCalledWith("meta_kv", [
      { key: "app", value: { seq: { bom: 1 }, expWarnDays: 90, company: "PT ASTORIA PRIMA" } },
    ]);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest --run tests/unit/syncEngine.test.ts`
Expected: FAIL — `markAll`/`setCloudEmpty`/`pendingMarks` missing.

- [ ] **Step 3: Extend `types.ts`**

```ts
export interface SyncEngineOptions {
  storage: Pick<Storage, "getItem" | "setItem">;
  transport: SyncTransport;
  tables: SyncTable[];
  rowsFor(store: string, keys: string[]): Record<string, unknown>[];
  auditRows(count: number): AuditRow[];
  allRows?(): { table: SyncTable; rows: Record<string, unknown>[] }[];
  metaKv?(): { key: string; value: Record<string, unknown> } | null;
  debounceMs?: number;
}
```

- [ ] **Step 4: Replace `engine.ts` pending/flush internals**

Full replacement (existing public methods preserved, new ones added):

```ts
import type { AuditRow, SyncEngineOptions, SyncOp, SyncStatus } from "./types";

export type {
  AuditRow, SyncEngineOptions, SyncOp, SyncStatus, SyncTable, SyncTransport, SyncChild,
} from "./types";

const PENDING_KEY = "astoria_sync_pending";

export type Mark = { table: string; key: string; op: SyncOp };

function quote(value: string) {
  return `"${String(value).replace(/"/g, '""')}"`;
}
function inList(ids: string[]) {
  return `in.(${ids.map(quote).join(",")})`;
}

export function createSyncEngine(opts: SyncEngineOptions) {
  const debounceMs = opts.debounceMs ?? 1200;
  let status: SyncStatus = "local";
  let pending: Record<string, Mark> = {};
  let auditQueue = 0;
  let replaceAll = false;
  let cloudEmpty = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners: ((s: SyncStatus) => void)[] = [];

  loadPending();

  function loadPending() {
    try {
      const raw = opts.storage.getItem(PENDING_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { marks?: Record<string, Mark>; audit?: number; replaceAll?: boolean };
      pending = parsed.marks ?? {};
      auditQueue = parsed.audit ?? 0;
      replaceAll = !!parsed.replaceAll;
    } catch {
      pending = {};
      auditQueue = 0;
      replaceAll = false;
    }
  }
  function savePending() {
    opts.storage.setItem(PENDING_KEY, JSON.stringify({ marks: pending, audit: auditQueue, replaceAll }));
  }
  function setStatus(next: SyncStatus) {
    if (next === status) return;
    status = next;
    listeners.forEach((fn) => fn(next));
  }
  function pendingCount() {
    return Object.keys(pending).length + auditQueue + (replaceAll ? 1 : 0);
  }
  function mark(table: string, key: string, op: SyncOp = "upsert") {
    pending[`${table}:${key}`] = { table, key, op };
    savePending();
    flushSoon();
  }
  function markAudit() {
    auditQueue += 1;
    savePending();
    flushSoon();
  }
  function markAll() {
    replaceAll = true;
    savePending();
    flushSoon();
  }
  function flushSoon() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void flush(); }, debounceMs);
  }

  async function pushEverything() {
    for (const { table, rows } of opts.allRows?.() ?? []) {
      if (rows.length) await opts.transport.upsert(table.name, rows);
      for (const child of table.children ?? []) {
        const flat = rows.flatMap((r) => child.flatten(r));
        if (flat.length) await opts.transport.insert(child.name, flat);
      }
    }
  }

  async function flush() {
    if (status === "syncing") return;
    if (!opts.transport.signedIn()) return;
    if (!opts.transport.online()) { setStatus("offline"); return; }
    if (!pendingCount()) { setStatus("cloud"); return; }
    setStatus("syncing");

    const marks = Object.values(pending);
    const auditCount = auditQueue;
    const doReplace = replaceAll;
    try {
      if (doReplace) {
        if (!cloudEmpty) {
          for (const table of [...opts.tables].reverse()) {
            for (const child of [...(table.children ?? [])].reverse()) {
              await opts.transport.remove(child.name, `${child.fk}=not.is.null`);
            }
            await opts.transport.remove(table.name, `${table.pk}=not.is.null`);
          }
          await opts.transport.remove("meta_kv", "key=not.is.null");
        }
        await pushEverything();
      } else {
        for (const table of [...opts.tables].reverse()) {
          const ids = marks.filter((m) => m.table === table.name && m.op === "delete").map((m) => m.key);
          if (!ids.length) continue;
          for (const child of [...(table.children ?? [])].reverse()) {
            await opts.transport.remove(child.name, `${child.fk}=${inList(ids)}`);
          }
          await opts.transport.remove(table.name, `${table.pk}=${inList(ids)}`);
        }
        for (const table of opts.tables) {
          const ids = marks.filter((m) => m.table === table.name && m.op === "upsert").map((m) => m.key);
          if (!ids.length) continue;
          const recs = opts.rowsFor(table.store, ids);
          await opts.transport.upsert(table.name, recs);
          for (const child of table.children ?? []) {
            await opts.transport.remove(child.name, `${child.fk}=${inList(ids)}`);
            const rows = recs.flatMap(child.flatten);
            await opts.transport.insert(child.name, rows);
          }
        }
      }
      if (auditCount > 0) {
        const rows: AuditRow[] = opts.auditRows(auditCount);
        await opts.transport.insert("audit_log", rows.reverse().map((a) => ({
          ts: a.ts, user_name: a.user, role: a.role,
          action: a.action, entity: a.entity, detail: a.detail,
        })));
      }
      const meta = opts.metaKv?.();
      if (meta) await opts.transport.upsert("meta_kv", [meta]);
      pending = {};
      auditQueue = 0;
      replaceAll = false;
      savePending();
      setStatus("cloud");
    } catch {
      setStatus("offline");
    }
  }

  return {
    status: () => status,
    onChange(fn: (s: SyncStatus) => void) {
      listeners.push(fn);
      return () => {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    pendingCount,
    pendingMarks: () => Object.values(pending),
    pendingAuditCount: () => auditQueue,
    isReplaceAll: () => replaceAll,
    setCloudEmpty(v: boolean) { cloudEmpty = v; },
    mark,
    markAudit,
    markAll,
    flushSoon,
    flush,
  };
}
```

- [ ] **Step 5: Run the whole unit suite**

Run: `npx vitest --run` then `npx tsc -b`
Expected: all PASS, including the pre-existing engine tests (options are optional).

- [ ] **Step 6: Commit**

```bash
git add web/src/lib/sync/types.ts web/src/lib/sync/engine.ts web/tests/unit/syncEngine.test.ts
git commit -m "feat(web): extend sync engine with markAll, pending reads and meta_kv"
```

---

### Task 6: Supabase transport, pull and cloud merge

**Files:**
- Create: `web/src/lib/sync/transport.ts`
- Create: `web/src/lib/sync/pull.ts`
- Create: `web/src/lib/sync/bootstrap.ts`
- Test: `web/tests/unit/syncPull.test.ts`

**Interfaces:**
- Consumes: `TABLES`, `rowsForStore`, `allTableRows`, `auditInsertRows`, `metaValue` (Task 4); engine (Task 5); `StoreApi` (Task 2).
- Produces: `parseFilter`, `createSupabaseTransport(client)`, `pullAllRows(read)`, `cloudIsEmpty(rows)`, `mergeCloud({local, rows, pending, auditQueue})`, `startCloudSync({store, user, client, alive?})`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/syncPull.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { normalizeDb } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import type { Db } from "../../src/lib/store/types";
import { cloudIsEmpty, mergeCloud, pullAllRows, type Rows } from "../../src/lib/sync/pull";
import { TABLES } from "../../src/lib/sync/tables";
import { parseFilter } from "../../src/lib/sync/transport";

function cloudRows(db: Db): Rows {
  const rows: Rows = {};
  for (const t of TABLES) {
    rows[t.name] = ((db as unknown as Record<string, Record<string, unknown>[]>)[t.store] ?? []).map(t.toRow);
  }
  const boms = TABLES.find((t) => t.name === "boms")!;
  rows.bom_lines = db.boms.flatMap((b) => boms.children![0].flatten(b as unknown as Record<string, unknown>));
  rows.audit_log = [];
  rows.meta_kv = [];
  return rows;
}

describe("parseFilter", () => {
  it("parses in-lists with escaped quotes", () => {
    expect(parseFilter('id=in.("A1","B""2")')).toEqual({ col: "id", op: "in", values: ["A1", 'B"2'] });
  });
  it("parses not.is.null and equality", () => {
    expect(parseFilter("bom_id=not.is.null")).toEqual({ col: "bom_id", op: "notnull" });
    expect(parseFilter("key=eq.app")).toEqual({ col: "key", op: "eq", values: ["app"] });
  });
});

describe("pullAllRows", () => {
  it("reads every table, orders BOM lines and caps the audit page", async () => {
    const calls: string[] = [];
    const read = {
      async selectAll(table: string, opts?: { order?: string; limit?: number }) {
        calls.push(`${table}|${opts?.order ?? ""}|${opts?.limit ?? ""}`);
        return [];
      },
    };
    const rows = await pullAllRows(read);
    expect(calls).toContain("bom_lines|bom_id,sort|");
    expect(calls).toContain("audit_log|id.desc|1000");
    expect(Object.keys(rows)).toContain("meta_kv");
    expect(cloudIsEmpty(rows)).toBe(true);
  });
});

describe("mergeCloud", () => {
  it("treats the cloud as authoritative", () => {
    const local = normalizeDb(seed());
    const rows = cloudRows(local);
    rows.fg_master = rows.fg_master.map((r) =>
      r.id === local.fgs[0].id ? { ...r, deskripsi: "FROM CLOUD" } : r);
    const merged = mergeCloud({ local, rows, auditQueue: 0, pending: [] });
    expect(merged.fgs.find((f) => f.id === local.fgs[0].id)!.deskripsi).toBe("FROM CLOUD");
  });

  it("keeps an unsynced local row ahead of the cloud copy", () => {
    const local = normalizeDb(seed());
    const rows = cloudRows(local);
    const extra = { ...local.fgs[0], id: "NEW|ROW", kodeFG: "NEW-ROW", deskripsi: "LOCAL ONLY" };
    local.fgs.unshift(extra);
    const merged = mergeCloud({
      local, rows, auditQueue: 0,
      pending: [{ table: "fg_master", key: "NEW|ROW", op: "upsert" }],
    });
    expect(merged.fgs[0].deskripsi).toBe("LOCAL ONLY");
    expect(merged.fgs).toHaveLength(local.fgs.length);
  });

  it("drops cloud rows that are pending delete", () => {
    const local = normalizeDb(seed());
    const rows = cloudRows(local);
    const gone = local.fgs[0].id;
    const merged = mergeCloud({ local, rows, auditQueue: 0, pending: [{ table: "fg_master", key: gone, op: "delete" }] });
    expect(merged.fgs.some((f) => f.id === gone)).toBe(false);
  });

  it("prepends queued local audit entries and applies meta_kv", () => {
    const local = normalizeDb(seed());
    local.audit.unshift({ ts: "2026-12-07 08:00:00", user: "local@x", role: "PPIC", action: "QUEUED", entity: "E", detail: "d" });
    const rows = cloudRows(local);
    rows.meta_kv = [{ key: "app", value: { seq: { bom: 4 }, expWarnDays: 60, company: "PT ASTORIA PRIMA" } }];
    const merged = mergeCloud({ local, rows, auditQueue: 1, pending: [] });
    expect(merged.audit[0]).toMatchObject({ action: "QUEUED", ts: "2026-12-07 08:00:00" });
    expect(merged.meta.seq.bom).toBe(4);
    expect(merged.meta.expWarnDays).toBe(60);
  });

  it("rebuilds nested BOM items from bom_lines", () => {
    const local = normalizeDb(seed());
    const rows = cloudRows(local);
    const bom = local.boms[0];
    rows.bom_lines = rows.bom_lines.slice().reverse();
    const merged = mergeCloud({ local, rows, auditQueue: 0, pending: [] });
    const items = merged.boms.find((b) => b.id === bom.id)!.items;
    expect(items.map((i) => i.materialCode)).toEqual(bom.items.map((i) => i.materialCode));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/syncPull.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/lib/sync/transport.ts`**

```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SyncTransport } from "./types";

type Row = Record<string, unknown>;
export interface SyncReader {
  selectAll(table: string, opts?: { order?: string; limit?: number }): Promise<Row[]>;
}

export type ParsedFilter =
  | { col: string; op: "in"; values: string[] }
  | { col: string; op: "notnull" }
  | { col: string; op: "eq"; values: string[] };

export function parseFilter(filter: string): ParsedFilter {
  const eq = filter.indexOf("=");
  const col = filter.slice(0, eq);
  const expr = filter.slice(eq + 1);
  if (expr.startsWith("in.(")) {
    const body = expr.slice(4, -1);
    const values = (body.match(/"(?:[^"]|"")*"/g) ?? []).map((v) => v.slice(1, -1).replace(/""/g, '"'));
    return { col, op: "in", values };
  }
  if (expr === "not.is.null") return { col, op: "notnull" };
  return { col, op: "eq", values: [expr.replace(/^eq\./, "")] };
}

interface QueryResult { data: Row[] | null; error: { message: string } | null }
interface Query extends PromiseLike<QueryResult> {
  order(column: string, opts: { ascending: boolean }): Query;
  limit(n: number): Query;
  in(column: string, values: string[]): Query;
  not(column: string, operator: string, value: null): Query;
  eq(column: string, value: string): Query;
}
interface QueryBuilder {
  select(columns: string): Query;
  upsert(rows: Row[]): PromiseLike<{ error: { message: string } | null }>;
  insert(rows: Row[]): PromiseLike<{ error: { message: string } | null }>;
  delete(): Query;
}

export function createSupabaseTransport(client: SupabaseClient): SyncTransport & SyncReader {
  const from = (table: string) => (client as unknown as { from(name: string): QueryBuilder }).from(table);

  async function selectAll(table: string, opts: { order?: string; limit?: number } = {}): Promise<Row[]> {
    let q = from(table).select("*");
    if (opts.order) {
      const [col, dir] = opts.order.split(".");
      q = q.order(col, { ascending: dir !== "desc" });
    }
    if (opts.limit) q = q.limit(opts.limit);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    return data ?? [];
  }
  async function upsert(table: string, rows: Row[]): Promise<void> {
    const { error } = await from(table).upsert(rows);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  async function insert(table: string, rows: Row[]): Promise<void> {
    const { error } = await from(table).insert(rows);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  async function remove(table: string, filter: string): Promise<void> {
    const parsed = parseFilter(filter);
    let q = from(table).delete();
    if (parsed.op === "in") q = q.in(parsed.col, parsed.values);
    else if (parsed.op === "notnull") q = q.not(parsed.col, "is", null);
    else q = q.eq(parsed.col, parsed.values[0]);
    const { error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
  }

  return {
    online: () => (typeof navigator === "undefined" ? true : navigator.onLine),
    /* The engine is only mounted while a session exists; sign-out tears it down. */
    signedIn: () => true,
    selectAll, upsert, insert, remove,
  };
}
```

- [ ] **Step 4: Write `web/src/lib/sync/pull.ts`**

```ts
import { normalizeDb } from "../store/createStore";
import type { Db } from "../store/types";
import type { Mark } from "./engine";
import { TABLES } from "./tables";
import type { SyncReader } from "./transport";

type Row = Record<string, unknown>;
export type Rows = Record<string, Row[]>;

export async function pullAllRows(read: SyncReader): Promise<Rows> {
  const rows: Rows = {};
  for (const table of TABLES) rows[table.name] = await read.selectAll(table.name);
  for (const table of TABLES) {
    for (const child of table.children ?? []) {
      rows[child.name] = await read.selectAll(child.name, { order: child.order });
    }
  }
  rows.audit_log = await read.selectAll("audit_log", { order: "id.desc", limit: 1000 });
  rows.meta_kv = await read.selectAll("meta_kv");
  return rows;
}

export function cloudIsEmpty(rows: Rows): boolean {
  return !(rows.fg_master?.length || rows.materials?.length || rows.boms?.length);
}

function overlay<T extends Row>(
  cloud: T[], local: T[], key: string, marks: Mark[],
): T[] {
  const out = cloud.slice();
  for (const m of marks) {
    const i = out.findIndex((r) => String(r[key]) === String(m.key));
    if (m.op === "delete") { if (i >= 0) out.splice(i, 1); continue; }
    const own = local.find((r) => String(r[key]) === String(m.key));
    if (!own) continue;
    if (i >= 0) out.splice(i, 1);
    out.unshift(own);
  }
  return out;
}

export function mergeCloud(input: {
  local: Db; rows: Rows; pending: Mark[]; auditQueue: number;
}): Db {
  const { local, rows, pending } = input;
  const raw = JSON.parse(JSON.stringify(local)) as Record<string, unknown>;
  for (const table of TABLES) {
    raw[table.store] = (rows[table.name] ?? []).map(table.fromRow);
  }
  const db = normalizeDb(raw as never);

  const bomTable = TABLES.find((t) => t.name === "boms");
  bomTable?.nest?.(db, rows);

  for (const table of TABLES) {
    const marks = pending.filter((m) => m.table === table.name);
    if (!marks.length) continue;
    const current = (db as unknown as Record<string, Row[]>)[table.store] ?? [];
    const localList = (local as unknown as Record<string, Row[]>)[table.store] ?? [];
    (db as unknown as Record<string, Row[]>)[table.store] = overlay(current, localList, table.key, marks);
  }

  const cloudAudit = (rows.audit_log ?? []).map((a) => ({
    ts: String(a.ts ?? ""), user: String(a.user_name ?? ""), role: String(a.role ?? ""),
    action: String(a.action ?? ""), entity: String(a.entity ?? ""), detail: String(a.detail ?? ""),
  }));
  db.audit = local.audit.slice(0, input.auditQueue).concat(cloudAudit).slice(0, 1000);

  const kv = (rows.meta_kv ?? []).find((r) => r.key === "app");
  if (kv && kv.value && typeof kv.value === "object") {
    const v = kv.value as { seq?: Record<string, number>; expWarnDays?: number; company?: string };
    if (v.seq) db.meta.seq = { ...db.meta.seq, ...v.seq };
    if (typeof v.expWarnDays === "number") db.meta.expWarnDays = v.expWarnDays;
    if (typeof v.company === "string" && v.company) db.meta.company = v.company;
  }
  db.meta.user = local.meta.user;
  return db;
}
```

- [ ] **Step 5: Write `web/src/lib/sync/bootstrap.ts`**

```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StoreApi } from "../store/createStore";
import { createSyncEngine } from "./engine";
import { cloudIsEmpty, mergeCloud, pullAllRows, type Rows } from "./pull";
import { TABLES, allTableRows, auditInsertRows, metaValue, rowsForStore } from "./tables";
import { createSupabaseTransport } from "./transport";

export interface CloudUser { name: string; email: string; role: string }
export interface CloudSyncResult {
  engine: ReturnType<typeof createSyncEngine>;
  cloudEmpty: boolean;
  pullFailed: boolean;
}

export async function startCloudSync(opts: {
  store: StoreApi;
  user: CloudUser;
  client: SupabaseClient;
  alive?: () => boolean;
}): Promise<CloudSyncResult> {
  const { store, user, client } = opts;
  const alive = opts.alive ?? (() => true);
  const engine = createSyncEngine({
    storage: window.localStorage,
    transport: createSupabaseTransport(client),
    tables: TABLES,
    debounceMs: 1200,
    rowsFor: (s, keys) => rowsForStore(store.get(), s, keys),
    auditRows: (count) => store.get().audit.slice(0, count),
    allRows: () => allTableRows(store.get()),
    metaKv: () => metaValue(store.get()),
  });
  engine.setCloudEmpty(false);
  store.bindSync({
    mark: engine.mark, markAudit: engine.markAudit,
    markAll: engine.markAll, flushSoon: engine.flushSoon,
  });
  store.setUser({ name: user.name, email: user.email, role: user.role });

  let rows: Rows | null = null;
  try {
    rows = await pullAllRows(createSupabaseTransport(client));
  } catch {
    engine.flushSoon();
    return { engine, cloudEmpty: false, pullFailed: true };
  }
  if (!alive()) return { engine, cloudEmpty: cloudIsEmpty(rows), pullFailed: false };

  const empty = cloudIsEmpty(rows);
  engine.setCloudEmpty(empty);
  const local = store.get();
  if (empty && (local.fgs.length || local.materials.length || local.boms.length)) {
    engine.markAll();
  } else {
    store.hydrate(mergeCloud({
      local, rows, pending: engine.pendingMarks(), auditQueue: engine.pendingAuditCount(),
    }));
  }
  store.runExpiryAudit();
  engine.flushSoon();
  return { engine, cloudEmpty: empty, pullFailed: false };
}
```

- [ ] **Step 6: Run tests**

Run: `npx vitest --run tests/unit/syncPull.test.ts` and `npx tsc -b`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add web/src/lib/sync/transport.ts web/src/lib/sync/pull.ts web/src/lib/sync/bootstrap.ts web/tests/unit/syncPull.test.ts
git commit -m "feat(web): add Supabase transport, cloud pull and merge"
```

---

### Task 7: Store provider, hooks and sync chip

**Files:**
- Create: `web/src/store/StoreProvider.tsx`
- Modify: `web/src/routes/router.tsx`
- Modify: `web/src/ui/shell/AppShell.tsx`
- Modify: `web/src/ui/shell/shell.css`
- Test: `web/tests/unit/storeProvider.test.tsx`

**Interfaces:**
- Consumes: `createStore`/`StoreApi` (Task 2), `startCloudSync` (Task 6), `createRbac` (existing), `useSession` (existing), `getSupabase` (existing).
- Produces: `CloudStoreProvider`, `useStore()`, `useDb()`, `useRbac()`, `useSyncStatus()`, `SyncChip`, `SYNC_LABEL`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/storeProvider.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SyncChip, SYNC_LABEL } from "../../src/store/StoreProvider";

describe("SyncChip", () => {
  it("renders the label for each sync state", () => {
    const { rerender } = render(<SyncChip status="offline" />);
    expect(screen.getByText("Offline — queued")).toBeDefined();
    rerender(<SyncChip status="cloud" />);
    expect(screen.getByText("Cloud synced")).toBeDefined();
    rerender(<SyncChip status="syncing" />);
    expect(screen.getByText("Syncing…")).toBeDefined();
  });

  it("exposes a label for every status", () => {
    expect(Object.keys(SYNC_LABEL).sort()).toEqual(["cloud", "local", "login", "offline", "syncing"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/storeProvider.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/store/StoreProvider.tsx`**

```tsx
import {
  createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore,
  type ReactNode,
} from "react";
import { createStore, type StoreApi } from "../lib/store/createStore";
import type { Db } from "../lib/store/types";
import type { SyncStatus } from "../lib/sync/engine";
import { startCloudSync, type CloudUser } from "../lib/sync/bootstrap";
import { getSupabase } from "../lib/supabase";
import { createRbac } from "../lib/rbac";
import { useSession } from "../features/auth/SessionProvider";

export const SYNC_LABEL: Record<SyncStatus, string> = {
  local: "Local only",
  login: "Sign in",
  syncing: "Syncing…",
  cloud: "Cloud synced",
  offline: "Offline — queued",
};

const StoreContext = createContext<StoreApi | null>(null);
const StatusContext = createContext<SyncStatus>("local");

export function CloudStoreProvider({ user, children }: { user: CloudUser; children: ReactNode }) {
  const [store] = useState(() => createStore());
  const [status, setStatus] = useState<SyncStatus>("local");

  useEffect(() => {
    let cancelled = false;
    let detach = () => {};
    startCloudSync({ store, user, client: getSupabase(), alive: () => !cancelled })
      .then((result) => {
        if (cancelled) return;
        setStatus(result.pullFailed ? "offline" : result.engine.status());
        detach = result.engine.onChange(setStatus);
      })
      .catch(() => { if (!cancelled) setStatus("offline"); });
    return () => { cancelled = true; detach(); };
  }, [store, user.name, user.email, user.role]);

  return (
    <StoreContext.Provider value={store}>
      <StatusContext.Provider value={status}>{children}</StatusContext.Provider>
    </StoreContext.Provider>
  );
}

export function useStore(): StoreApi {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside CloudStoreProvider");
  return store;
}

export function useDb(): Db {
  const store = useStore();
  /* Re-render on every version bump, then read the mutable db snapshot. */
  useSyncExternalStore(store.subscribe, store.version, store.version);
  return store.get();
}

export function useRbac(): ReturnType<typeof createRbac> {
  const session = useSession();
  const role = session.state === "signedIn" ? session.role : "PPIC";
  return useMemo(() => createRbac(role), [role]);
}

export function useSyncStatus(): SyncStatus {
  return useContext(StatusContext);
}

export function SyncChip(props: { status?: SyncStatus }) {
  const ctx = useSyncStatus();
  const status = props.status ?? ctx;
  return <div className={`sync-chip ${status}`}>{SYNC_LABEL[status]}</div>;
}
```

- [ ] **Step 4: Wrap the shell in the provider and render the chip**

In `web/src/routes/router.tsx`, import the provider and change `ShellRoute`'s return:

```tsx
import { CloudStoreProvider } from "../store/StoreProvider";
```

```tsx
  return (
    <CloudStoreProvider user={{ name: session.user.email, email: session.user.email, role: session.role }}>
      <AppShell
        role={session.role}
        current={current}
        onNavigate={(id) => navigate({ to: `/${id}` })}
      >
        <Outlet />
      </AppShell>
    </CloudStoreProvider>
  );
```

In `web/src/ui/shell/AppShell.tsx`, import and place the chip after the view:

```tsx
import { SyncChip } from "../../store/StoreProvider";
```

```tsx
      <div className="shell__view">{props.children}</div>
      <SyncChip />
```

Append to `web/src/ui/shell/shell.css`:

```css
.sync-chip {
  position: fixed; right: 14px; bottom: 12px; z-index: 30;
  font-size: 11px; padding: 3px 9px; border-radius: 999px;
  background: #fff; border: 1px solid var(--line, #e5ddd6);
  color: var(--ink-3, #6b625c); box-shadow: 0 1px 4px rgba(0, 0, 0, .08);
}
.sync-chip.cloud { color: #1a7f4b; }
.sync-chip.offline { color: #b3261e; }
.sync-chip.syncing { color: #9a6b00; }
@media print { .sync-chip { display: none !important; } }
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest --run tests/unit/storeProvider.test.tsx` then `npx tsc -b`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src/store/StoreProvider.tsx web/src/routes/router.tsx web/src/ui/shell/AppShell.tsx web/src/ui/shell/shell.css web/tests/unit/storeProvider.test.tsx
git commit -m "feat(web): add cloud store provider, data hooks and sync chip"
```

---

### Task 8: UI primitives, legacy component CSS and document roots

**Files:**
- Create: `web/src/ui/primitives.tsx`
- Create: `web/src/ui/legacy.css`
- Create: `web/public/logo.png` (copied asset)
- Modify: `web/index.html`
- Modify: `web/src/main.tsx`
- Test: `web/tests/unit/primitives.test.tsx`

**Interfaces:**
- Consumes: `Engine` (Task 1).
- Produces: `PageHead`, `Card`, `DataTable`, `Col`, `StatusPill`, `Tag`, `Chip`, `Btn`, `Field`, `TextInput`, `TextArea`, `Select`, `CheckRow`, `ComboBox`, `Modal`, `FeedbackProvider`, `useToast()`, `useConfirm()`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/primitives.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ComboBox, DataTable, StatusPill } from "../../src/ui/primitives";

describe("primitives", () => {
  it("renders rows and the empty state", () => {
    const cols = [{ label: "Code", render: (r: { code: string }) => r.code }];
    const { rerender } = render(<DataTable cols={cols} rows={[{ code: "A1" }]} />);
    expect(screen.getByText("A1")).toBeDefined();
    rerender(<DataTable cols={cols} rows={[]} emptyText="Nothing here" />);
    expect(screen.getByText("Nothing here")).toBeDefined();
  });

  it("maps a status to the legacy pill classes", () => {
    render(<StatusPill status="Pending BPOM" />);
    expect(screen.getByText("Pending BPOM").className).toContain("pill");
  });

  it("filters a combo and picks by mouse", () => {
    const onChange = vi.fn();
    render(<ComboBox options={[["RM-1003", "Niacinamide PC"], ["RM-1001", "Aqua"]]} value="" onChange={onChange} />);
    const box = screen.getByPlaceholderText("Type to search...");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "nia" } });
    expect(screen.queryByText("Aqua")).toBeNull();
    fireEvent.mouseDown(screen.getByText("Niacinamide PC"));
    expect(onChange).toHaveBeenCalledWith("RM-1003");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/primitives.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/ui/primitives.tsx`**

```tsx
import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
  type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Engine } from "../lib/engine";

/* ---------- layout ---------- */
export function PageHead({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      <div className="page-actions">{actions}</div>
    </div>
  );
}
export function Card(props: { title: string; hint?: string; actions?: ReactNode; tight?: boolean; children: ReactNode }) {
  return (
    <section className="card">
      <div className="card-head">
        <h3>{props.title}</h3>
        {props.hint && <span className="hint">{props.hint}</span>}
        <div className="btn-row">{props.actions}</div>
      </div>
      <div className={"card-body" + (props.tight ? " tight" : "")}>{props.children}</div>
    </section>
  );
}

/* ---------- table ---------- */
export interface Col<T> { label: string; cls?: string; render(row: T): ReactNode }
export function DataTable<T>(props: {
  cols: Col<T>[]; rows: T[]; emptyText?: string;
  onRowClick?(row: T): void; getKey?(row: T): string | number;
}) {
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>{props.cols.map((c, i) => <th key={i} className={c.cls}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {props.rows.length === 0 ? (
            <tr><td className="empty" colSpan={props.cols.length}>{props.emptyText ?? "No data yet."}</td></tr>
          ) : props.rows.map((r, ri) => (
            <tr
              key={props.getKey ? props.getKey(r) : ri}
              className={props.onRowClick ? "clickable" : undefined}
              onClick={props.onRowClick ? () => props.onRowClick!(r) : undefined}
            >
              {props.cols.map((c, ci) => <td key={ci} className={c.cls}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- badges ---------- */
export function StatusPill({ status }: { status: string }) {
  return <span className={"pill " + Engine.statusClass(status)}>{status || "(empty)"}</span>;
}
export function Tag({ children }: { children: ReactNode }) {
  return <span className="tag">{children}</span>;
}
export function Chip({ active, onClick, children }: { active?: boolean; onClick?(): void; children: ReactNode }) {
  return (
    <button type="button" className={"chip" + (active ? " active" : "")} onClick={onClick}>
      {children}
    </button>
  );
}

/* ---------- controls ---------- */
export function Btn(props: {
  children: ReactNode; onClick?(): void; variant?: "danger" | "primary" | "";
  disabled?: boolean; title?: string;
}) {
  return (
    <button type="button" className={"btn " + (props.variant ?? "")} disabled={props.disabled}
      title={props.title} onClick={props.onClick}>
      {props.children}
    </button>
  );
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <span className="hint">{hint}</span>}</label>;
}
export function TextInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={"input " + (className ?? "")} />;
}
export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={"input " + (className ?? "")} />;
}
export function Select({ options, value, onChange, ...rest }: {
  options: [string, string][]; value: string; onChange(value: string): void;
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange">) {
  return (
    <select {...rest} className={"input " + (rest.className ?? "")} value={value}
      onChange={(e) => onChange(e.target.value)}>
      {options.map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}
    </select>
  );
}
export function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className="check-row">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function ComboBox({ options, value, onChange, placeholder }: {
  options: [string, string][]; value: string; onChange(value: string): void; placeholder?: string;
}) {
  const labelOf = useCallback(
    (v: string) => options.find(([val]) => String(val) === String(v))?.[1] ?? "",
    [options],
  );
  const [text, setText] = useState(value ? labelOf(value) : "");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  useEffect(() => { setText(value ? labelOf(value) : ""); }, [value, labelOf]);

  const q = text.trim().toLowerCase();
  const visible = useMemo(
    () => options.filter(([val, lab]) =>
      !q || lab.toLowerCase().includes(q) || String(val).toLowerCase().includes(q)).slice(0, 200),
    [options, q],
  );
  const pick = (val: string) => { onChange(val); setOpen(false); setText(labelOf(val)); };

  return (
    <div className={"combo" + (open ? " open" : "")}>
      <input
        className="input combo-box" type="text" autoComplete="off"
        placeholder={placeholder ?? "Type to search..."} value={text}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onBlur={() => { setTimeout(() => { setOpen(false); setText(value ? labelOf(value) : ""); }, 120); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) setOpen(true);
            const n = visible.length;
            if (n) setHi((h) => (h + (e.key === "ArrowDown" ? 1 : -1) + n) % n);
          } else if (e.key === "Enter" && open) {
            e.preventDefault();
            const row = visible[hi >= 0 ? hi : 0];
            if (row) pick(row[0]);
          } else if (e.key === "Escape") {
            setOpen(false);
            setText(value ? labelOf(value) : "");
          }
        }}
      />
      <div className="combo-list">
        {visible.length === 0
          ? <div className="combo-opt empty">No match</div>
          : visible.map(([val, lab], i) => (
            <div key={val} className={"combo-opt" + (String(val) === value ? " sel" : "") + (i === hi ? " hi" : "")}
              onMouseDown={(e) => { e.preventDefault(); pick(val); }}>
              {lab}
            </div>
          ))}
      </div>
    </div>
  );
}

/* ---------- overlays ---------- */
export function Modal(props: {
  title: string; wide?: boolean; onClose(): void; children: ReactNode;
  actions?: { label: string; cls?: string; onClick(): void }[];
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") props.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.onClose]);

  const root = typeof document === "undefined" ? null : document.getElementById("modal-root");
  if (!root) return null;
  return createPortal(
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div className={"modal" + (props.wide ? " wide" : "")}>
        <div className="modal-head">
          <h3>{props.title}</h3>
          <button type="button" className="modal-x" onClick={props.onClose}>&times;</button>
        </div>
        <div className="modal-body">{props.children}</div>
        <div className="modal-foot">
          {(props.actions ?? []).map((a) => (
            <Btn key={a.label} variant={a.cls as "danger" | "primary" | ""} onClick={a.onClick}>{a.label}</Btn>
          ))}
          <Btn onClick={props.onClose}>Close</Btn>
        </div>
      </div>
    </div>,
    root,
  );
}

interface ToastItem { id: number; msg: string; type?: string }
interface ConfirmItem { message: string; onYes(): void; yesLabel?: string }
const FeedbackCtx = createContext<{
  toast(msg: string, type?: string): void;
  confirm(message: string, onYes: () => void, yesLabel?: string): void;
} | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [ask, setAsk] = useState<ConfirmItem | null>(null);
  const toast = useCallback((msg: string, type?: string) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list, { id, msg, type }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200);
  }, []);
  const confirm = useCallback((message: string, onYes: () => void, yesLabel?: string) => {
    setAsk({ message, onYes, yesLabel });
  }, []);
  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);
  const toastRoot = typeof document === "undefined" ? null : document.getElementById("toast-root");
  return (
    <FeedbackCtx.Provider value={value}>
      {children}
      {toastRoot && createPortal(
        <>{toasts.map((t) => <div key={t.id} className={"toast " + (t.type ?? "")}>{t.msg}</div>)}</>,
        toastRoot,
      )}
      {ask && (
        <Modal title="Please confirm" onClose={() => setAsk(null)}
          actions={[{
            label: ask.yesLabel ?? "Yes, continue", cls: "danger",
            onClick: () => { const go = ask.onYes; setAsk(null); go(); },
          }]}>
          <p style={{ margin: 0, fontSize: 13.5 }}>{ask.message}</p>
        </Modal>
      )}
    </FeedbackCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error("useToast must be used inside FeedbackProvider");
  return ctx.toast;
}
export function useConfirm() {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error("useConfirm must be used inside FeedbackProvider");
  return ctx.confirm;
}
```

- [ ] **Step 4: Copy and trim the legacy stylesheet**

```bash
cp "/g/My Drive/Qoder/Astoria/FG/assets/css/app.css" "/c/Qoder/Astoria-FG/web/src/ui/legacy.css"
mkdir -p /c/Qoder/Astoria-FG/web/public
cp "/g/My Drive/Qoder/Astoria/FG/assets/img/logo.png" "/c/Qoder/Astoria-FG/web/public/logo.png"
```

Open `web/src/ui/legacy.css` and delete every rule for `body`, `.topbar`, `.sidenav`, `.shell`, `.view`, the mobile/media-query layout blocks for those selectors, and any `@import`. Keep the component blocks (`.tbl`, `.pill`, `.tag`, `.btn`, `.field`, `.combo`, `.modal`, `.toast`, `.check-row`, `.chip`, `.ffs-*`, `.wm-*`, `.doc*`, `.sign-*`, `.print-*`) and the `@media print` block. Then append at the end:

```css
#print-area { display: none; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-items: start; }
.linkish { border: 0; background: none; padding: 0 2px; color: #a0674b; cursor: pointer; font: inherit; text-decoration: underline; }
.hint.warn { color: #b3261e; }
@media (max-width: 720px) { .form-grid { grid-template-columns: 1fr; } }
@media print {
  .shell { display: none !important; }
  #print-area { display: block; }
}
```

If a component rule references a token that does not exist in `web/src/ui/tokens.css`, add the missing variable to `tokens.css` rather than duplicating `:root` blocks.

- [ ] **Step 5: Add the document roots and import the stylesheet**

`web/index.html` — replace the body block:

```html
  <body>
    <div id="root"></div>
    <div id="modal-root"></div>
    <div id="toast-root"></div>
    <div id="print-area"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
```

`web/src/main.tsx` — after the tokens import:

```ts
import "./ui/legacy.css";
```

`web/src/routes/router.tsx` — wrap the shell children in the feedback provider:

```tsx
import { FeedbackProvider } from "../ui/primitives";
```

```tsx
      <AppShell role={session.role} current={current} onNavigate={(id) => navigate({ to: `/${id}` })}>
        <FeedbackProvider><Outlet /></FeedbackProvider>
      </AppShell>
```

- [ ] **Step 6: Run tests, typecheck and build**

Run: `npx vitest --run tests/unit/primitives.test.tsx` then `npx tsc -b && npx vite build`
Expected: PASS and a clean build.

- [ ] **Step 7: Commit**

```bash
git add web/src/ui/primitives.tsx web/src/ui/legacy.css web/src/ui/tokens.css web/public/logo.png web/index.html web/src/main.tsx web/src/routes/router.tsx web/tests/unit/primitives.test.tsx
git commit -m "feat(web): add UI primitives, legacy component styles and document roots"
```

---

### Task 9: Customer, brand and supplier pages

**Files:**
- Create: `web/src/features/parties/validate.ts`
- Create: `web/src/features/parties/PartyPages.tsx`
- Test: `web/tests/unit/partyValidate.test.ts`

**Interfaces:**
- Consumes: `useDb/useStore/useRbac` (Task 7), primitives (Task 8), `saveMaster/deleteMaster` (Task 3).
- Produces: `partyError(rec, existing, isNew)`, `CustomersPage`, `BrandsPage`, `SuppliersPage`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/partyValidate.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { partyError } from "../../src/features/parties/validate";

describe("partyError", () => {
  it("requires a code and a name", () => {
    expect(partyError({ id: "", name: "X" }, [], true)).toBe("Code and name are required");
    expect(partyError({ id: "C1", name: " " }, [], true)).toBe("Code and name are required");
  });
  it("rejects duplicate codes on create only", () => {
    expect(partyError({ id: "C1", name: "X" }, [{ id: "C1" }], true)).toBe("Code already exists");
    expect(partyError({ id: "C1", name: "X" }, [{ id: "C1" }], false)).toBeNull();
  });
  it("accepts a valid new record", () => {
    expect(partyError({ id: "C2", name: "Y" }, [{ id: "C1" }], true)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/partyValidate.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/features/parties/validate.ts`**

```ts
export function partyError(
  rec: { id: string; name: string },
  existing: { id: string }[],
  isNew: boolean,
): string | null {
  if (!rec.id.trim() || !rec.name.trim()) return "Code and name are required";
  if (isNew && existing.some((x) => String(x.id) === rec.id.trim())) return "Code already exists";
  return null;
}
```

- [ ] **Step 4: Write `web/src/features/parties/PartyPages.tsx`**

```tsx
import { useMemo, useState } from "react";
import type { Brand, Customer, Supplier } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, DataTable, Field, Modal, PageHead, Select, TextInput, Tag,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { partyError } from "./validate";

const SUP_CATS: [string, string][] = [
  ["RM-INT", "Raw material (local)"],
  ["RM-EXT", "Raw material (import)"],
  ["PKG-INT", "Packaging (local)"],
  ["PKG-EXT", "Packaging (import)"],
  ["AUX", "Auxiliary"],
  ["JASA", "Service"],
];

function actionButtons(can: boolean, onEdit: () => void, onDelete: () => void) {
  return can ? (
    <div className="btn-row">
      <Btn onClick={onEdit}>Edit</Btn>
      <Btn variant="danger" onClick={onDelete}>Delete</Btn>
    </div>
  ) : <span className="hint">Read only</span>;
}

/* ---------- customers ---------- */
const emptyCustomer = (): Customer => ({ id: "", name: "", address: "", pic: "", contact: "", terms: "Net 30" });

export function CustomersPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("customers");
  const [draft, setDraft] = useState<Customer | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = useMemo(() => db.customers.slice().sort((a, b) => a.id.localeCompare(b.id)), [db.customers]);

  const cols: Col<Customer>[] = [
    { label: "Code", render: (c) => c.id },
    { label: "Customer", render: (c) => c.name },
    { label: "PIC", render: (c) => c.pic },
    { label: "Contact", render: (c) => c.contact },
    { label: "Terms", render: (c) => c.terms },
    {
      label: "Actions",
      render: (c) => actionButtons(can, () => { setDraft({ ...c }); setOriginalId(c.id); }, () =>
        confirm(`Delete customer ${c.id}? BOMs keep their text reference.`, () => {
          store.deleteMaster("customer", c.id); toast("Customer deleted", "ok");
        }, "Yes, delete")),
    },
  ];

  function save() {
    if (!draft) return;
    const err = partyError(draft, db.customers, originalId === null);
    if (err) return toast(err, "err");
    store.saveMaster("customer", {
      ...draft, id: draft.id.trim(), name: draft.name.trim(),
    }, originalId === null, originalId);
    setDraft(null); setOriginalId(null); toast("Customer saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Customer" sub={`${db.customers.length} customers`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyCustomer()); setOriginalId(null); }}>New customer</Btn> : undefined} />
      <Card title="Customers" tight>
        <DataTable cols={cols} rows={sorted} getKey={(c) => c.id} />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : "New customer"} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Customer code"><TextInput value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} /></Field>
            <Field label="Name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Address"><TextInput value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} /></Field>
            <Field label="PIC"><TextInput value={draft.pic} onChange={(e) => setDraft({ ...draft, pic: e.target.value })} /></Field>
            <Field label="Contact"><TextInput value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></Field>
            <Field label="Terms"><TextInput value={draft.terms} onChange={(e) => setDraft({ ...draft, terms: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- brands ---------- */
const emptyBrand = (): Brand => ({ id: "", name: "", customerId: "" });

export function BrandsPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("brands");
  const [draft, setDraft] = useState<Brand | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = useMemo(() => db.brands.slice().sort((a, b) => a.id.localeCompare(b.id)), [db.brands]);
  const custName = (id: string) => db.customers.find((c) => c.id === id)?.name ?? id;

  const cols: Col<Brand>[] = [
    { label: "Code", render: (b) => b.id },
    { label: "Brand", render: (b) => b.name },
    { label: "Customer", render: (b) => custName(b.customerId) },
    {
      label: "Actions",
      render: (b) => actionButtons(can, () => { setDraft({ ...b }); setOriginalId(b.id); }, () =>
        confirm(`Delete brand ${b.id}?`, () => { store.deleteMaster("brand", b.id); toast("Brand deleted", "ok"); }, "Yes, delete")),
    },
  ];

  function save() {
    if (!draft) return;
    const err = partyError(draft, db.brands, originalId === null);
    if (err) return toast(err, "err");
    if (!draft.customerId) return toast("Customer is required", "err");
    store.saveMaster("brand", { ...draft, id: draft.id.trim(), name: draft.name.trim() }, originalId === null, originalId);
    setDraft(null); setOriginalId(null); toast("Brand saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Brand" sub={`${db.brands.length} brands`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyBrand()); setOriginalId(null); }}>New brand</Btn> : undefined} />
      <Card title="Brands" tight>
        <DataTable cols={cols} rows={sorted} getKey={(b) => b.id} />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : "New brand"} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Brand code"><TextInput value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} /></Field>
            <Field label="Brand name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Customer">
              <Select value={draft.customerId} onChange={(v) => setDraft({ ...draft, customerId: v })}
                options={[["", "— select customer —"], ...db.customers.map((c) => [c.id, `${c.id} — ${c.name}`] as [string, string])]} />
            </Field>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- suppliers ---------- */
const emptySupplier = (): Supplier => ({
  id: "", name: "", address: "", pic: "", contact: "", terms: "Net 30", category: "RM-INT",
});

export function SuppliersPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("suppliers");
  const [draft, setDraft] = useState<Supplier | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);
  const sorted = useMemo(() => db.suppliers.slice().sort((a, b) => a.id.localeCompare(b.id)), [db.suppliers]);
  const matCount = (id: string) =>
    db.materials.filter((m) => m.supplierId === id || m.supplierLinks.some((l) => l.supplierId === id)).length;

  const cols: Col<Supplier>[] = [
    { label: "Code", render: (s) => s.id },
    { label: "Supplier", render: (s) => s.name },
    { label: "Category", render: (s) => <Tag>{s.category || "—"}</Tag> },
    { label: "PIC", render: (s) => s.pic },
    { label: "Contact", render: (s) => s.contact },
    { label: "Materials", render: (s) => String(matCount(s.id)) },
    {
      label: "Actions",
      render: (s) => actionButtons(can, () => { setDraft({ ...s }); setOriginalId(s.id); }, () =>
        confirm(`Delete supplier ${s.id}? Materials keep their text reference.`, () => {
          store.deleteMaster("supplier", s.id); toast("Supplier deleted", "ok");
        }, "Yes, delete")),
    },
  ];

  function save() {
    if (!draft) return;
    const err = partyError(draft, db.suppliers, originalId === null);
    if (err) return toast(err, "err");
    store.saveMaster("supplier", { ...draft, id: draft.id.trim(), name: draft.name.trim() }, originalId === null, originalId);
    setDraft(null); setOriginalId(null); toast("Supplier saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Supplier" sub={`${db.suppliers.length} suppliers`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptySupplier()); setOriginalId(null); }}>New supplier</Btn> : undefined} />
      <Card title="Suppliers" tight>
        <DataTable cols={cols} rows={sorted} getKey={(s) => s.id} />
      </Card>
      {draft && (
        <Modal title={originalId ? `Edit ${originalId}` : "New supplier"} onClose={() => setDraft(null)} actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Supplier code"><TextInput value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} /></Field>
            <Field label="Name"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Category"><Select value={draft.category} onChange={(v) => setDraft({ ...draft, category: v })} options={SUP_CATS} /></Field>
            <Field label="Address"><TextInput value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} /></Field>
            <Field label="PIC"><TextInput value={draft.pic} onChange={(e) => setDraft({ ...draft, pic: e.target.value })} /></Field>
            <Field label="Contact"><TextInput value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></Field>
            <Field label="Terms"><TextInput value={draft.terms} onChange={(e) => setDraft({ ...draft, terms: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
```

- [ ] **Step 5: Run test and typecheck**

Run: `npx vitest --run tests/unit/partyValidate.test.ts` then `npx tsc -b`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src/features/parties web/tests/unit/partyValidate.test.ts
git commit -m "feat(web): add customer, brand and supplier master pages"
```

---

### Task 10: Material page and supplier links

**Files:**
- Create: `web/src/features/materials/units.ts`
- Create: `web/src/features/materials/MaterialsPage.tsx`
- Test: `web/tests/unit/materialUnits.test.ts`

**Interfaces:**
- Consumes: primitives, store hooks, `saveMaterial/deleteMaterial`, `Material/SupplierLink`.
- Produces: `unitForCategory(category)`, `MaterialsPage`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/materialUnits.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { unitForCategory } from "../../src/features/materials/units";

describe("unitForCategory", () => {
  it("keeps bulk materials in grams", () => {
    expect(unitForCategory("RM-INT")).toBe("gr");
    expect(unitForCategory("RM-EXT")).toBe("gr");
    expect(unitForCategory("PREMIX")).toBe("gr");
  });
  it("counts packaging and auxiliary items in pcs", () => {
    expect(unitForCategory("PKG-INT")).toBe("pcs");
    expect(unitForCategory("PKG-EXT")).toBe("pcs");
    expect(unitForCategory("AUX-QA")).toBe("pcs");
    expect(unitForCategory("PM")).toBe("pcs");
    expect(unitForCategory("AX")).toBe("pcs");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/materialUnits.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/features/materials/units.ts`**

```ts
export function unitForCategory(category: string): string {
  return /^(PKG|AUX|PM$|AX$)/.test(category) ? "pcs" : "gr";
}
```

- [ ] **Step 4: Write `web/src/features/materials/MaterialsPage.tsx`**

```tsx
import { useMemo, useState } from "react";
import type { Material, SupplierLink } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, CheckRow, ComboBox, DataTable, Field, Modal, PageHead, Select, Tag, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { unitForCategory } from "./units";

const MAT_CATS: [string, string][] = [
  ["RM-INT", "Raw material — local"],
  ["RM-EXT", "Raw material — import"],
  ["PREMIX", "Premix"],
  ["RM", "Raw material — other"],
  ["PKG-INT", "Packaging — local"],
  ["PKG-EXT", "Packaging — import"],
  ["AUX-QA", "QA/QC auxiliary"],
  ["AUX", "Auxiliary"],
  ["PM", "Packing material"],
  ["AX", "Packing consumable"],
];

const CAT_LABEL: Record<string, string> = Object.fromEntries(MAT_CATS);

const emptyMaterial = (): Material => ({
  code: "", name: "", category: "RM-INT", unit: "gr", stockQty: 0, stocked: true,
  supplier: "", supplierId: "", moq: 0, leadDays: 0, supplierLinks: [],
});

export function MaterialsPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("suppliers");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Material | null>(null);
  const [originalCode, setOriginalCode] = useState<string | null>(null);
  const supplierOpts: [string, string][] = db.suppliers.map((s) => [s.id, `${s.id} — ${s.name}`]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.materials.filter((m) =>
      !needle || m.code.toLowerCase().includes(needle) || m.name.toLowerCase().includes(needle),
    ).slice().sort((a, b) => a.code.localeCompare(b.code));
  }, [db.materials, q]);

  const cols: Col<Material>[] = [
    { label: "Code", render: (m) => m.code },
    { label: "Description", render: (m) => m.name },
    { label: "Category", render: (m) => <Tag>{CAT_LABEL[m.category] ?? m.category}</Tag> },
    { label: "Unit", render: (m) => m.unit },
    { label: "On hand", cls: "num", render: (m) => <span style={{ color: m.stockQty <= 0 ? "#b3261e" : undefined }}>{m.stockQty}</span> },
    { label: "Stocked", render: (m) => m.stocked ? <Tag>Stocked</Tag> : <span className="hint">No</span> },
    {
      label: "Supplier",
      render: (m) => m.supplierLinks.length > 1
        ? `${m.supplier || m.supplierLinks[0].supplierId} +${m.supplierLinks.length - 1}`
        : (m.supplier || m.supplierLinks[0]?.supplierId || "—"),
    },
    {
      label: "Actions",
      render: (m) => can ? (
        <div className="btn-row">
          <Btn onClick={() => { setDraft({ ...m, supplierLinks: m.supplierLinks.map((l) => ({ ...l })) }); setOriginalCode(m.code); }}>Edit</Btn>
          <Btn variant="danger" onClick={() => confirm(`Delete material ${m.code}?`, () => {
            if (!store.deleteMaterial(m.code)) toast("Material is used in a BOM - cannot delete", "err");
            else toast("Material deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  function updateLink(i: number, patch: Partial<SupplierLink>) {
    if (!draft) return;
    const links = draft.supplierLinks.map((l, j) => j === i ? { ...l, ...patch } : l);
    setDraft({ ...draft, supplierLinks: links });
  }
  function addLink() {
    if (!draft) return;
    setDraft({ ...draft, supplierLinks: [...draft.supplierLinks, { supplierId: "", moq: 0, leadDays: 0 }] });
  }
  function removeLink(i: number) {
    if (!draft) return;
    setDraft({ ...draft, supplierLinks: draft.supplierLinks.filter((_, j) => j !== i) });
  }

  function save() {
    if (!draft) return;
    if (!draft.code.trim() || !draft.name.trim()) return toast("Item code and description are required", "err");
    if (originalCode === null && db.materials.some((m) => m.code === draft.code.trim())) return toast("Item code already exists", "err");
    const primary = draft.supplierLinks[0];
    const supplier = primary ? db.suppliers.find((s) => s.id === primary.supplierId)?.name ?? "" : draft.supplier;
    store.saveMaterial({
      ...draft,
      code: draft.code.trim(), name: draft.name.trim(),
      unit: unitForCategory(draft.category),
      supplier,
      supplierId: primary?.supplierId ?? "",
      moq: primary?.moq ?? 0,
      leadDays: primary?.leadDays ?? 0,
    }, originalCode === null, originalCode);
    setDraft(null); setOriginalCode(null); toast("Material saved", "ok");
  }

  return (
    <>
      <PageHead title="Master Material" sub={`${db.materials.length} items`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyMaterial()); setOriginalCode(null); }}>New material</Btn> : undefined} />
      <Card title="Materials" actions={<TextInput placeholder="Search code or description…" value={q} onChange={(e) => setQ(e.target.value)} />} tight>
        <DataTable cols={cols} rows={rows} getKey={(m) => m.code} emptyText="No materials match." />
      </Card>
      {draft && (
        <Modal wide title={originalCode ? `Edit ${originalCode}` : "New material"} onClose={() => setDraft(null)}
          actions={[{ label: "Save", cls: "primary", onClick: save }]}>
          <div className="form-grid">
            <Field label="Item code"><TextInput value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} /></Field>
            <Field label="Description"><TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Category" hint={`Unit is derived: ${unitForCategory(draft.category)}`}>
              <Select value={draft.category} onChange={(v) => setDraft({ ...draft, category: v })} options={MAT_CATS} />
            </Field>
            <Field label="On-hand quantity">
              <TextInput type="number" value={draft.stockQty} onChange={(e) => setDraft({ ...draft, stockQty: Number(e.target.value) })} />
            </Field>
            <Field label="Stocked at warehouse">
              <CheckRow label="Track this item in stock" checked={draft.stocked} onChange={(v) => setDraft({ ...draft, stocked: v })} />
            </Field>
          </div>
          <h4 style={{ margin: "14px 0 6px" }}>Supplier links <span className="hint">first row = primary supplier</span></h4>
          {draft.supplierLinks.map((l, i) => (
            <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
              <div style={{ flex: 2 }}>
                <ComboBox options={supplierOpts} value={l.supplierId} onChange={(v) => updateLink(i, { supplierId: v })} />
              </div>
              <TextInput style={{ flex: 1 }} type="number" placeholder="MOQ" value={l.moq}
                onChange={(e) => updateLink(i, { moq: Number(e.target.value) })} />
              <TextInput style={{ flex: 1 }} type="number" placeholder="Lead days" value={l.leadDays}
                onChange={(e) => updateLink(i, { leadDays: Number(e.target.value) })} />
              <Btn onClick={() => removeLink(i)}>×</Btn>
            </div>
          ))}
          <Btn onClick={addLink}>+ Add supplier link</Btn>
        </Modal>
      )}
    </>
  );
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest --run tests/unit/materialUnits.test.ts` then `npx tsc -b`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src/features/materials web/tests/unit/materialUnits.test.ts
git commit -m "feat(web): add material master page with supplier links"
```

---

### Task 11: F/G list, 13-char editor and revision dialogs

**Files:**
- Create: `web/src/features/fg/derive.ts`
- Create: `web/src/features/fg/FgPage.tsx`
- Test: `web/tests/unit/fgDerive.test.ts`

**Interfaces:**
- Consumes: `Engine.seqFor/sizeFor/skuCode/appOf/evaluateStatus`, store mutations, primitives.
- Produces: `deriveSku(db, draft)`, `FgPage`, `FgEditor`, `RevFormulaDialog`, `RevPackagingDialog`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/fgDerive.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { normalizeDb, sortFgRecentCompare } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { deriveSku } from "../../src/features/fg/derive";

describe("deriveSku", () => {
  it("re-derives every segment of an existing SKU", () => {
    const db = normalizeDb(seed());
    expect(deriveSku(db, { brandId: "MSL", formulaId: "TO01MR03", packagingId: "100200100" }))
      .toEqual({ app: "SK", form: "LQ", seq: 1, sizeLetter: "A", nettoMl: 100, rev: 1, kode: "MSLSKLQ001A01" });
  });

  it("allocates the next size letter for a new netto at the same sequence", () => {
    const db = normalizeDb(seed());
    const d = deriveSku(db, { brandId: "MSL", formulaId: "TO01MR03", packagingId: "NEW-50" });
    expect(d.sizeLetter).toBe("B");
    expect(d.nettoMl).toBe(0);
  });

  it("keeps the recent-first sort stable for equal timestamps", () => {
    const a = { ...normalizeDb(seed()).fgs[0] };
    const b = { ...a, id: "OTHER", kodeFG: "OTHER", waktuUpdate: a.waktuUpdate };
    expect([b, a].sort(sortFgRecentCompare).map((f) => f.id)).toContain("OTHER");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/fgDerive.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/features/fg/derive.ts`**

```ts
import { Engine } from "../../lib/engine";
import type { Db } from "../../lib/store/types";

export interface DerivedSku {
  app: string; form: string; seq: number; sizeLetter: string;
  nettoMl: number; rev: number; kode: string;
}

export function deriveSku(db: Db, draft: { brandId: string; formulaId: string; packagingId: string }): DerivedSku {
  const formula = db.formulas.find((f) => f.id === draft.formulaId);
  const pack = db.packagings.find((p) => p.id === draft.packagingId);
  const app = formula ? Engine.appOf(formula.kategori) : "";
  const form = formula?.dosageForm ?? "";
  const nettoMl = pack?.volumeMl ?? 0;
  const rev = pack?.revisi ?? 1;
  const seq = formula ? Engine.seqFor(db.fgs, draft.brandId, app, form, formula.id) : 0;
  const sizeLetter = Engine.sizeFor(db.fgs, draft.brandId, app, form, seq, nettoMl);
  return {
    app, form, seq, sizeLetter, nettoMl, rev,
    kode: Engine.skuCode({ brand: draft.brandId, app, form, seq, size: sizeLetter, rev }),
  };
}
```

- [ ] **Step 4: Write `web/src/features/fg/FgPage.tsx`**

```tsx
import { useMemo, useState } from "react";
import { Engine } from "../../lib/engine";
import type { Db, Fg } from "../../lib/store/types";
import { sortFgRecentCompare } from "../../lib/store/createStore";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, CheckRow, Chip, ComboBox, DataTable, Field, Modal, PageHead, StatusPill, Tag, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { deriveSku } from "./derive";

const CHIPS = ["ALL", "Aktif", "Pending BPOM", "Non Aktif", "DISCONTINUE"] as const;
type ChipFilter = typeof CHIPS[number];

export function blankFg(): Fg {
  return {
    id: "", ffs: "", fps: "", deskripsi: "", brandId: "", formulaId: "", packagingId: "",
    app: "", form: "", seq: 0, sizeLetter: "", nettoMl: 0, rev: 0, legacyCode: "",
    kodeNA: "", tglExpire: "", discontinue: false, diubahOleh: "", waktuUpdate: "",
    kodeFG: "", status: "",
  };
}

function isIssued(f: Fg): boolean {
  return !!(f.brandId && f.formulaId && f.packagingId);
}

export function FgPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditFG();
  const [filter, setFilter] = useState<ChipFilter>("ALL");
  const [editor, setEditor] = useState<{ row: Fg; isNew: boolean } | null>(null);
  const [revF, setRevF] = useState<Fg | null>(null);
  const [revP, setRevP] = useState<Fg | null>(null);

  const legacyCount = db.fgs.filter((f) => f.id.includes("|") && !(f.brandId && f.seq)).length;
  const rows = useMemo(() => {
    const list = db.fgs.slice().sort(sortFgRecentCompare);
    if (filter === "ALL") return list;
    if (filter === "DISCONTINUE") return list.filter((f) => f.discontinue);
    return list.filter((f) => f.status === filter && (filter !== "Aktif" || !f.discontinue));
  }, [db.fgs, filter]);

  const cols: Col<Fg>[] = [
    {
      label: "F/G Product Code",
      render: (f) => (
        <span>
          <b>{f.kodeFG || f.id}</b>{" "}
          <button type="button" className="linkish" title="Copy code"
            onClick={() => { void navigator.clipboard?.writeText(f.kodeFG || f.id); toast("Copied: " + (f.kodeFG || f.id), "ok"); }}>
            copy
          </button>
        </span>
      ),
    },
    { label: "Description", render: (f) => f.deskripsi },
    { label: "Status", render: (f) => <StatusPill status={f.status} /> },
    { label: "Brand", render: (f) => f.brandId || "—" },
    { label: "Formula", render: (f) => f.formulaId || f.ffs || "—" },
    { label: "FPS", render: (f) => f.packagingId || f.fps || "—" },
    { label: "NA", render: (f) => f.kodeNA || <span className="hint">Pending</span> },
    { label: "NA expiry", render: (f) => f.tglExpire || "—" },
    { label: "Disc.", render: (f) => f.discontinue ? <Tag>Yes</Tag> : "" },
    { label: "Modified", render: (f) => `${f.diubahOleh} · ${f.waktuUpdate}` },
    {
      label: "Actions",
      render: (f) => can ? (
        <div className="btn-row">
          <Btn onClick={() => setEditor({ row: { ...f }, isNew: false })}>Edit</Btn>
          {isIssued(f) && <Btn title="Revise formula" onClick={() => setRevF(f)}>Rev F</Btn>}
          {isIssued(f) && <Btn title="Revise packaging" onClick={() => setRevP(f)}>Rev P</Btn>}
          <Btn variant="danger" onClick={() => confirm(`Delete ${f.kodeFG || f.id}? This cannot be undone.`, () => {
            store.deleteFG(f.id); toast("F/G deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  return (
    <>
      <PageHead title="Master F/G" sub={`${db.fgs.length} SKUs · code = brand + application + form + seq + size + revision`}
        actions={<>
          <Btn onClick={() => store.exportMasterCSV()}>Export CSV</Btn>
          {can && <Btn variant="primary" onClick={() => setEditor({ row: blankFg(), isNew: true })}>New F/G</Btn>}
        </>} />
      {legacyCount > 0 && (
        <Card title="Legacy rows detected" hint={`${legacyCount} rows use the old FFS|FPS ids`} tight>
          <p style={{ margin: 0, fontSize: 13 }}>
            These rows can still be edited. Use <b>Control → SKU Recode</b> (Admin) to assign the 13-character code;
            the legacy code is kept as an alias.
          </p>
        </Card>
      )}
      <Card title="F/G list" actions={
        <div className="btn-row">
          {CHIPS.map((c) => <Chip key={c} active={filter === c} onClick={() => setFilter(c)}>{c}</Chip>)}
        </div>
      } tight>
        <DataTable cols={cols} rows={rows} getKey={(f) => f.id} emptyText="No SKUs match this filter." />
      </Card>
      {editor && <FgEditor row={editor.row} isNew={editor.isNew} onClose={() => setEditor(null)} />}
      {revF && <RevFormulaDialog row={revF} onClose={() => setRevF(null)} />}
      {revP && <RevPackagingDialog row={revP} onClose={() => setRevP(null)} />}
    </>
  );
}

export function FgEditor({ row, isNew, onClose }: { row: Fg; isNew: boolean; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const [draft, setDraft] = useState<Fg>(row);
  const issued = !isNew && isIssued(row);
  const legacy = !issued && !!(draft.ffs || draft.fps);
  const rights = rbac.fgRights();

  const brand = db.brands.find((b) => b.id === draft.brandId);
  const formula = db.formulas.find((f) => f.id === draft.formulaId);
  const pack = db.packagings.find((p) => p.id === draft.packagingId);
  const formulaOpts: [string, string][] = db.formulas
    .filter((f) => !brand || !f.customerId || f.customerId === brand.customerId)
    .map((f) => [f.id, `${f.id} — ${f.productName || f.kategori}${f.dosageForm ? ` (${f.dosageForm})` : ""}`]);
  const packOpts: [string, string][] = db.packagings
    .filter((p) => !brand || !p.customerId || p.customerId === brand.customerId)
    .map((p) => [p.id, `${p.id} — ${p.productName || "packaging"} · ${p.volumeMl} mL rev ${p.revisi}`]);
  const derived = draft.brandId && draft.formulaId && draft.packagingId
    ? deriveSku(db, draft)
    : null;
  const previewStatus = Engine.evaluateStatus(
    draft.formulaId || draft.ffs, draft.packagingId || draft.fps, draft.kodeNA, draft.tglExpire, draft.discontinue,
  );

  function save() {
    if (issued) {
      const next: Fg = { ...draft, ffs: draft.formulaId, fps: draft.packagingId };
      store.saveFG({ ...next, app: row.app, form: row.form, seq: row.seq, sizeLetter: row.sizeLetter, nettoMl: row.nettoMl, rev: row.rev, kodeFG: row.kodeFG }, false, row.id);
      toast("F/G updated", "ok"); onClose(); return;
    }
    if (legacy) {
      if (!draft.ffs.trim() || !draft.fps.trim()) return toast("FFS and FPS are required", "err");
      store.saveFG({ ...draft, formulaId: draft.ffs, packagingId: draft.fps }, isNew, isNew ? null : row.id);
      toast("F/G updated", "ok"); onClose(); return;
    }
    if (!draft.brandId) return toast("Brand is required", "err");
    if (!draft.formulaId) return toast("Formula is required", "err");
    if (!formula) return toast("Formula not found", "err");
    if (!Engine.appOf(formula.kategori)) return toast("Formula has no category", "err");
    if (!formula.dosageForm) return toast("Formula has no dosage form", "err");
    if (!draft.packagingId || !pack) return toast("FPS packaging is required", "err");
    const d = deriveSku(db, draft);
    if (!Engine.validSkuCode(d.kode)) return toast("Invalid SKU code", "err");
    if (isNew && db.fgs.some((f) => f.kodeFG === d.kode)) return toast("SKU already exists", "err");
    const next: Fg = {
      ...draft, ffs: draft.formulaId, fps: draft.packagingId,
      app: d.app, form: d.form, seq: d.seq, sizeLetter: d.sizeLetter,
      nettoMl: d.nettoMl, rev: d.rev, kodeFG: d.kode, id: isNew ? d.kode : draft.id,
    };
    store.saveFG(next, isNew, isNew ? null : row.id);
    toast("F/G saved", "ok"); onClose();
  }

  const lockSegments = issued;
  return (
    <Modal wide title={isNew ? "New F/G" : `Edit ${row.kodeFG || row.id}`} onClose={onClose}
      actions={[{ label: "Save", cls: "primary", onClick: save }]}>
      <div className="form-grid">
        {legacy ? (
          <>
            <Field label="FFS (formula code)"><TextInput value={draft.ffs} onChange={(e) => setDraft({ ...draft, ffs: e.target.value })} /></Field>
            <Field label="FPS (packaging code)"><TextInput value={draft.fps} onChange={(e) => setDraft({ ...draft, fps: e.target.value })} /></Field>
          </>
        ) : issued ? (
          <Field label="Code segments" hint="Frozen for issued SKUs — use Rev F / Rev P to change formula or packaging">
            <TextInput value={`${row.brandId} · ${row.app}/${row.form} · seq ${row.seq} · size ${row.sizeLetter} · ${row.nettoMl} mL · rev ${row.rev}`} disabled />
          </Field>
        ) : (
          <>
            <Field label="Brand">
              <ComboBox options={[["", "— select brand —"], ...db.brands.map((b) => [b.id, `${b.id} — ${b.name}`] as [string, string])]}
                value={draft.brandId} onChange={(v) => setDraft({ ...draft, brandId: v, formulaId: "", packagingId: "" })} />
            </Field>
            <Field label="Formula (FFS)">
              {formulaOpts.length
                ? <ComboBox options={[["", "— select formula —"], ...formulaOpts]} value={draft.formulaId}
                    onChange={(v) => setDraft({ ...draft, formulaId: v })} />
                : <span className="hint">No formulas for this brand's customer.</span>}
            </Field>
            <Field label="Packaging (FPS)">
              {packOpts.length
                ? <ComboBox options={[["", "— select packaging —"], ...packOpts]} value={draft.packagingId}
                    onChange={(v) => setDraft({ ...draft, packagingId: v })} />
                : <span className="hint">No packaging for this brand's customer.</span>}
            </Field>
          </>
        )}
        <Field label="Product description">
          <TextInput value={draft.deskripsi} disabled={!rights?.desc}
            onChange={(e) => setDraft({ ...draft, deskripsi: e.target.value })} />
        </Field>
        <Field label="NA code">
          <TextInput value={draft.kodeNA} disabled={!rights?.na}
            onChange={(e) => setDraft({ ...draft, kodeNA: e.target.value })} />
        </Field>
        <Field label="NA expiry date">
          <TextInput type="date" value={draft.tglExpire} disabled={!rights?.exp}
            onChange={(e) => setDraft({ ...draft, tglExpire: e.target.value })} />
        </Field>
        <Field label="Discontinue / revision flag">
          <CheckRow label="Discontinued" checked={draft.discontinue} onChange={(v) => setDraft({ ...draft, discontinue: v })} />
        </Field>
      </div>
      {!legacy && (
        <div className="card" style={{ marginTop: 12, background: "#fbf7f2" }}>
          <div className="card-body">
            <div><b>SKU preview</b> {lockSegments && <span className="hint">(segments frozen — use Rev F / Rev P)</span>}</div>
            <div style={{ fontSize: 20, letterSpacing: 1, margin: "6px 0" }}>{derived?.kode || draft.kodeFG || "—"}</div>
            <div className="hint">
              Brand {draft.brandId || "—"} · App {derived?.app || "—"} · Form {derived?.form || "—"} ·
              Seq {derived?.seq ?? "—"} · Size {derived?.sizeLetter || "—"} · Netto {derived?.nettoMl ?? "—"} mL · Rev {derived?.rev ?? "—"}
            </div>
            <div style={{ marginTop: 6 }}>Status preview: <StatusPill status={previewStatus} /></div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function availableFormulas(db: Db, row: Fg): [string, string][] {
  return db.formulas
    .filter((f) => f.id !== row.formulaId && Engine.appOf(f.kategori) === row.app && (!row.form || f.dosageForm === row.form))
    .map((f) => [f.id, `${f.id} — ${f.productName || f.kategori} (${f.dosageForm})`]);
}

export function RevFormulaDialog({ row, onClose }: { row: Fg; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [fid, setFid] = useState("");
  const opts = availableFormulas(db, row);

  function apply() {
    if (!fid) return toast("Select the new formula", "err");
    confirm(`Revise formula for ${row.kodeFG}? NA code and expiry will be cleared.`, () => {
      const result = store.reviseFormulaFG(row.id, fid);
      if (!result) return toast("F/G or formula not found", "err");
      if ("error" in result) {
        return toast(result.error === "form"
          ? "Selected formula has no dosage form"
          : "Formula category/dosage form does not match this F/G", "err");
      }
      toast("Formula revised — NA cleared for BPOM recertification", "ok");
      onClose();
    }, "Yes, revise");
  }

  return (
    <Modal title={`Revise formula · ${row.kodeFG}`} onClose={onClose}
      actions={[{ label: "Revise formula", cls: "primary", onClick: apply }]}>
      <p style={{ marginTop: 0, fontSize: 13 }}>
        Current formula <b>{row.formulaId || row.ffs}</b> ({row.app}/{row.form}). The code stays the same.
      </p>
      {opts.length
        ? <ComboBox options={[["", "— select replacement —"], ...opts]} value={fid} onChange={setFid} />
        : <p className="hint">No other matching formula revision is available.</p>}
    </Modal>
  );
}

export function RevPackagingDialog({ row, onClose }: { row: Fg; onClose: () => void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [pid, setPid] = useState("");
  const opts: [string, string][] = db.packagings
    .filter((p) => p.id !== row.packagingId && Number(p.volumeMl) === Number(row.nettoMl) && Number(p.revisi) > row.rev)
    .map((p) => [p.id, `${p.id} — rev ${p.revisi} · ${p.volumeMl} mL`]);

  function apply() {
    if (!pid) return toast("Select the new packaging revision", "err");
    confirm(`Revise packaging for ${row.kodeFG}? A new revision code is issued and NA is cleared.`, () => {
      const result = store.revisePackagingFG(row.id, pid);
      if (!result) return toast("F/G or packaging not found", "err");
      if ("error" in result) {
        return toast(result.error === "netto"
          ? "Packaging netto must match the current netto"
          : "Packaging revision must be higher than the current revision", "err");
      }
      toast(`Packaging revised — new code ${result.kodeFG}`, "ok");
      onClose();
    }, "Yes, revise");
  }

  return (
    <Modal title={`Revise packaging · ${row.kodeFG}`} onClose={onClose}
      actions={[{ label: "Revise packaging", cls: "primary", onClick: apply }]}>
      <p style={{ marginTop: 0, fontSize: 13 }}>
        Current packaging <b>{row.packagingId || row.fps}</b> at revision {row.rev}, netto {row.nettoMl} mL.
      </p>
      {opts.length
        ? <ComboBox options={[["", "— select newer revision —"], ...opts]} value={pid} onChange={setPid} />
        : <p className="hint">No newer packaging revision with the same netto is available.</p>}
    </Modal>
  );
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest --run tests/unit/fgDerive.test.ts` then `npx tsc -b`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src/features/fg web/tests/unit/fgDerive.test.ts
git commit -m "feat(web): add F/G list, SKU editor and revision dialogs"
```

---

### Task 12: Formula list and four-tab editor

**Files:**
- Create: `web/src/features/formulas/helpers.ts`
- Create: `web/src/features/formulas/FormulasPage.tsx`
- Create: `web/src/features/formulas/FormulaEditor.tsx`
- Create: `web/src/features/formulas/panes/LabPane.tsx`
- Create: `web/src/features/formulas/panes/StabPane.tsx`
- Create: `web/src/features/formulas/panes/MachinePane.tsx`
- Test: `web/tests/unit/formulaHelpers.test.ts`

**Interfaces:**
- Consumes: primitives, store hooks, `saveMaster`, `Engine.APP_MAP/DOSAGE_FORMS/appOf/round4/todayISO`, types `Formula/FormulaLab/FormulaStab/FormulaMachine/MachinePhase/MachineStep/Mixer`.
- Produces: `sumPct(lines)`, `stabLamps(formula)`, `emptyFormula()`, `emptyLab(id)`, `emptyStab(id)`, `emptyMachine(id)`, `FormulasPage`, `FormulaEditor`, `LabPane`, `StabPane`, `MachinePane`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/formulaHelpers.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { stabLamps, sumPct } from "../../src/features/formulas/helpers";

describe("formula helpers", () => {
  it("sums composition percentages to four decimals", () => {
    expect(sumPct([{ pct: 60 }, { pct: 40 }])).toBe(100);
    expect(sumPct([{ pct: 10 }, { pct: 20.00005 }])).toBe(30.0001);
  });
  it("exposes the four stability lamps", () => {
    expect(stabLamps({ stabTk: "OK", stabTkul: "-", stabT50: "Obs", stabTm: "FAIL" }))
      .toEqual([["TK", "OK"], ["TKUL", "-"], ["T50", "Obs"], ["TM", "FAIL"]]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/formulaHelpers.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/features/formulas/helpers.ts`**

```ts
import { Engine } from "../../lib/engine";
import type { Formula, FormulaLab, FormulaMachine, FormulaStab } from "../../lib/store/types";

export function sumPct(lines: { pct: number }[]): number {
  return Engine.round4(lines.reduce((s, l) => s + (Number(l.pct) || 0), 0));
}
export function stabLamps(f: Pick<Formula, "stabTk" | "stabTkul" | "stabT50" | "stabTm">): [string, string][] {
  return [["TK", f.stabTk || "-"], ["TKUL", f.stabTkul || "-"], ["T50", f.stabT50 || "-"], ["TM", f.stabTm || "-"]];
}
export function emptyFormula(): Formula {
  return {
    id: "", kategori: "Skincare", customerId: "", urutan: 0, bj: 1, phMin: "", phMax: "",
    viscosity: "", stabTk: "-", stabTkul: "-", stabT50: "-", stabTm: "-",
    productName: "", variant: "", pdrNo: "", specialHandling: [], dosageForm: "LQ", note: "", lines: [],
  };
}
export function emptyLab(id: string): FormulaLab {
  return {
    id, specs: [], expiry: "", sprRef: "", storageTemp: "", note: "", status: "Draft",
    updated: "", by: "", phResult: null, viscosity: "", bj: null, appearance: "", odor: "",
    tpc: "", ym: "", testDate: "", labRef: "", analyst: "",
  };
}
export function emptyStab(id: string): FormulaStab {
  return {
    id, startDate: "", protocol: "", weeksTotal: 0, weeksObserved: 0, obs: [],
    panelRef: "", microRef: "", compatRef: "", stabRef: "", note: "", status: "Draft", updated: "", by: "",
  };
}
export function emptyMachine(id: string): FormulaMachine {
  return {
    id, mixerId: "", mixerName: "", vessel: "", equipment: [], phases: [],
    vacuum: "", note: "", status: "Draft", updated: "", by: "",
  };
}
```

- [ ] **Step 4: Write `web/src/features/formulas/FormulasPage.tsx`**

```tsx
import { useMemo, useState } from "react";
import { Engine } from "../../lib/engine";
import type { Formula } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, DataTable, PageHead, Select, Tag, TextInput, useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { FormulaEditor } from "./FormulaEditor";
import { emptyFormula, stabLamps, sumPct } from "./helpers";

const CATS = ["ALL", ...Object.keys(Engine.APP_MAP)];

export function FormulasPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("formulas");
  const [q, setQ] = useState("");
  const [kat, setKat] = useState("ALL");
  const [editor, setEditor] = useState<{ row: Formula; isNew: boolean } | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.formulas.filter((f) => {
      if (kat !== "ALL" && f.kategori !== kat) return false;
      return !needle || f.id.toLowerCase().includes(needle)
        || f.productName.toLowerCase().includes(needle) || f.variant.toLowerCase().includes(needle);
    }).slice().sort((a, b) => a.id.localeCompare(b.id));
  }, [db.formulas, q, kat]);

  const cols: Col<Formula>[] = [
    { label: "Formula code", render: (f) => <b>{f.id}</b> },
    { label: "Product", render: (f) => f.productName || "—" },
    { label: "Variant", render: (f) => f.variant || "—" },
    { label: "Category", render: (f) => <Tag>{f.kategori || "—"}</Tag> },
    { label: "Dosage form", render: (f) => f.dosageForm || "—" },
    { label: "Composition", render: (f) => `${f.lines.length} lines · Σ ${sumPct(f.lines)}%` },
    {
      label: "Stability",
      render: (f) => (
        <span className="btn-row">
          {stabLamps(f).map(([k, v]) => <Tag key={k}>{k} {v}</Tag>)}
        </span>
      ),
    },
    {
      label: "Actions",
      render: (f) => can ? (
        <div className="btn-row">
          <Btn onClick={() => setEditor({ row: f, isNew: false })}>Edit</Btn>
          <Btn variant="danger" onClick={() => confirm(`Delete formula ${f.id}? Existing F/G rows keep their code.`, () => {
            store.deleteMaster("formula", f.id); toast("Formula deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  return (
    <>
      <PageHead title="Master Formula (FFS)" sub={`${db.formulas.length} formulas`}
        actions={can ? <Btn variant="primary" onClick={() => setEditor({ row: emptyFormula(), isNew: true })}>New formula</Btn> : undefined} />
      <Card title="Formulas" tight actions={
        <div className="btn-row">
          <TextInput placeholder="Search code, product, variant…" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={kat} onChange={setKat} options={CATS.map((c) => [c, c === "ALL" ? "All categories" : c] as [string, string])} />
        </div>
      }>
        <DataTable cols={cols} rows={rows} getKey={(f) => f.id} emptyText="No formulas match." />
      </Card>
      {editor && <FormulaEditor row={editor.row} isNew={editor.isNew} onClose={() => setEditor(null)} />}
    </>
  );
}
```

(Import `emptyFormula` from `./helpers` instead of the local helper if preferred; either satisfies the interface.)

- [ ] **Step 5: Write `web/src/features/formulas/FormulaEditor.tsx`**

```tsx
import { useState } from "react";
import { Engine } from "../../lib/engine";
import type { Formula, FormulaLab, FormulaMachine, FormulaStab, FormulaLine } from "../../lib/store/types";
import { useDb, useStore } from "../../store/StoreProvider";
import {
  Btn, ComboBox, Field, Modal, Select, TextArea, TextInput, useToast,
} from "../../ui/primitives";
import { emptyLab, emptyMachine, emptyStab, sumPct } from "./helpers";
import { LabPane } from "./panes/LabPane";
import { StabPane } from "./panes/StabPane";
import { MachinePane } from "./panes/MachinePane";

type Tab = "comp" | "lab" | "stab" | "machine";

const RM_CATS = /^(RM|PREMIX)/;

export function FormulaEditor({ row, isNew, onClose }: { row: Formula; isNew: boolean; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("comp");
  const [formula, setFormula] = useState<Formula>(() => ({
    ...row,
    lines: row.lines.map((l) => ({ ...l })),
    specialHandling: row.specialHandling.map((s) => ({ ...s })),
  }));
  const [lab, setLab] = useState<FormulaLab>(() => db.formulaLab.find((r) => r.id === row.id) ?? emptyLab(row.id));
  const [stab, setStab] = useState<FormulaStab>(() => db.formulaStab.find((r) => r.id === row.id) ?? emptyStab(row.id));
  const [machine, setMachine] = useState<FormulaMachine>(() => db.formulaMachine.find((r) => r.id === row.id) ?? emptyMachine(row.id));

  const materialOpts: [string, string][] = db.materials
    .filter((m) => RM_CATS.test(m.category) && m.category !== "RM-EXT-SAMPLE")
    .map((m) => [m.code, `${m.code} — ${m.name}`]);
  const total = sumPct(formula.lines);
  const balanced = Math.abs(total - 100) < 0.01;
  const hasLab = lab.specs.length > 0 || !!lab.expiry;
  const hasStab = stab.obs.length > 0 || !!stab.protocol;
  const hasMachine = machine.phases.length > 0;

  function patchLine(i: number, patch: Partial<FormulaLine>) {
    setFormula({ ...formula, lines: formula.lines.map((l, j) => j === i ? { ...l, ...patch } : l) });
  }
  function addLine() {
    setFormula({ ...formula, lines: [...formula.lines, { materialCode: "", pct: 0, note: "" }] });
  }
  function removeLine(i: number) {
    setFormula({ ...formula, lines: formula.lines.filter((_, j) => j !== i) });
  }

  function save() {
    const id = formula.id.trim();
    if (!id) return toast("Formula code is required", "err");
    if (!(Number(formula.bj) > 0)) return toast("BJ must be greater than 0", "err");
    if (isNew && db.formulas.some((f) => f.id === id)) return toast("Formula code already exists", "err");
    if (formula.lines.some((l) => !l.materialCode)) return toast("Every composition line needs a material", "err");
    const stamp = { status: "Draft", updated: Engine.todayISO(), by: db.meta.user.name };
    const clean: Formula = {
      ...formula, id,
      lines: formula.lines.map((l) => ({ ...l, pct: Number(l.pct) || 0 })),
      bj: Number(formula.bj) || 1,
    };
    store.saveMaster("formula", clean, isNew, isNew ? null : row.id);
    if (!isNew || hasLab) store.saveMaster("formulaLab", { ...lab, id, ...stamp }, !db.formulaLab.some((r) => r.id === id), id);
    if (!isNew || hasStab) store.saveMaster("formulaStab", { ...stab, id, ...stamp }, !db.formulaStab.some((r) => r.id === id), id);
    if (!isNew || hasMachine) store.saveMaster("formulaMachine", { ...machine, id, ...stamp }, !db.formulaMachine.some((r) => r.id === id), id);
    toast("Formula saved as Draft", "ok");
    onClose();
  }

  return (
    <Modal wide title={isNew ? "New formula (FFS)" : `Edit formula ${row.id}`} onClose={onClose}
      actions={[{ label: "Save all", cls: "primary", onClick: save }]}>
      <div className="btn-row" style={{ marginBottom: 10 }}>
        <Btn onClick={() => setTab("comp")}>{tab === "comp" ? "▸ " : ""}Composition</Btn>
        <Btn onClick={() => setTab("lab")}>{hasLab ? "✓ " : "— "}Lab specification</Btn>
        <Btn onClick={() => setTab("stab")}>{hasStab ? "✓ " : "— "}Stability</Btn>
        <Btn onClick={() => setTab("machine")}>{hasMachine ? "✓ " : "— "}Machine setup</Btn>
      </div>

      {tab === "comp" && (
        <>
          <div className="form-grid">
            <Field label="Formula code (FFS)"
              hint={isNew ? "Becomes the FFS mirror on new F/G rows" : "Changing the code breaks existing F/G links — use a revision formula instead"}>
              <TextInput value={formula.id} disabled={!isNew} onChange={(e) => setFormula({ ...formula, id: e.target.value })} />
            </Field>
            <Field label="Customer">
              <Select value={formula.customerId} onChange={(v) => setFormula({ ...formula, customerId: v })}
                options={[["", "— all customers —"], ...db.customers.map((c) => [c.id, c.name] as [string, string])]} />
            </Field>
            <Field label="PDR number"><TextInput value={formula.pdrNo} onChange={(e) => setFormula({ ...formula, pdrNo: e.target.value })} /></Field>
            <Field label="Product name"><TextInput value={formula.productName} onChange={(e) => setFormula({ ...formula, productName: e.target.value })} /></Field>
            <Field label="Variant"><TextInput value={formula.variant} onChange={(e) => setFormula({ ...formula, variant: e.target.value })} /></Field>
            <Field label="Category">
              <Select value={formula.kategori} onChange={(v) => setFormula({ ...formula, kategori: v })}
                options={Object.keys(Engine.APP_MAP).map((k) => [k, `${k} (${Engine.APP_MAP[k]})`] as [string, string])} />
            </Field>
            <Field label="Dosage form">
              <Select value={formula.dosageForm} onChange={(v) => setFormula({ ...formula, dosageForm: v })} options={Engine.DOSAGE_FORMS} />
            </Field>
            <Field label="BJ (specific gravity)">
              <TextInput type="number" step="0.01" value={formula.bj} onChange={(e) => setFormula({ ...formula, bj: Number(e.target.value) })} />
            </Field>
          </div>

          <h4 style={{ margin: "14px 0 6px" }}>Composition</h4>
          {formula.lines.map((l, i) => (
            <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
              <div style={{ flex: 3 }}>
                <ComboBox options={materialOpts} value={l.materialCode} onChange={(v) => patchLine(i, { materialCode: v })} />
              </div>
              <TextInput style={{ flex: 1 }} type="number" step="0.0001" placeholder="%" value={l.pct}
                onChange={(e) => patchLine(i, { pct: Number(e.target.value) })} />
              <TextInput style={{ flex: 2 }} placeholder="Note" value={l.note}
                onChange={(e) => patchLine(i, { note: e.target.value })} />
              <Btn onClick={() => removeLine(i)}>×</Btn>
            </div>
          ))}
          <div className="btn-row">
            <Btn onClick={addLine}>+ Add material</Btn>
            <span className={"hint" + (balanced ? "" : " warn")}>
              Σ {total}% {balanced ? "(balanced)" : "(should total 100%)"}
            </span>
          </div>

          <h4 style={{ margin: "14px 0 6px" }}>Special handling</h4>
          {formula.specialHandling.map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <TextInput style={{ flex: 1 }} placeholder="Material" value={s.material}
                onChange={(e) => setFormula({ ...formula, specialHandling: formula.specialHandling.map((x, j) => j === i ? { ...x, material: e.target.value } : x) })} />
              <TextInput style={{ flex: 2 }} placeholder="Handling" value={s.handling}
                onChange={(e) => setFormula({ ...formula, specialHandling: formula.specialHandling.map((x, j) => j === i ? { ...x, handling: e.target.value } : x) })} />
              <Btn onClick={() => setFormula({ ...formula, specialHandling: formula.specialHandling.filter((_, j) => j !== i) })}>×</Btn>
            </div>
          ))}
          <Btn onClick={() => setFormula({ ...formula, specialHandling: [...formula.specialHandling, { material: "", handling: "" }] })}>+ Add handling note</Btn>

          <Field label="Notes"><TextArea rows={2} value={formula.note} onChange={(e) => setFormula({ ...formula, note: e.target.value })} /></Field>
        </>
      )}

      {tab === "lab" && <LabPane value={lab} onChange={setLab} />}
      {tab === "stab" && <StabPane value={stab} onChange={setStab} />}
      {tab === "machine" && <MachinePane value={machine} onChange={setMachine} mixers={db.mixers} />}
    </Modal>
  );
}
```

- [ ] **Step 6: Write the three panes**

`web/src/features/formulas/panes/LabPane.tsx`:

```tsx
import type { FormulaLab, SpecRow } from "../../../lib/store/types";
import { Btn, Field, TextArea, TextInput } from "../../../ui/primitives";

export function LabPane({ value, onChange }: { value: FormulaLab; onChange(next: FormulaLab): void }) {
  function patchSpec(i: number, patch: Partial<SpecRow>) {
    onChange({ ...value, specs: value.specs.map((s, j) => j === i ? { ...s, ...patch } : s) });
  }
  const num = (v: string) => (v === "" ? null : Number(v));
  return (
    <>
      <h4 style={{ marginTop: 0 }}>Specification</h4>
      {value.specs.map((s, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <TextInput style={{ flex: 2 }} placeholder="Parameter" value={s.parameter} onChange={(e) => patchSpec(i, { parameter: e.target.value })} />
          <TextInput style={{ flex: 2 }} placeholder="Standard" value={s.std} onChange={(e) => patchSpec(i, { std: e.target.value })} />
          <TextInput style={{ flex: 2 }} placeholder="Method" value={s.method} onChange={(e) => patchSpec(i, { method: e.target.value })} />
          <Btn onClick={() => onChange({ ...value, specs: value.specs.filter((_, j) => j !== i) })}>×</Btn>
        </div>
      ))}
      <Btn onClick={() => onChange({ ...value, specs: [...value.specs, { parameter: "", std: "", method: "" }] })}>+ Add parameter</Btn>

      <div className="form-grid" style={{ marginTop: 12 }}>
        <Field label="Expiry / retest"><TextInput value={value.expiry} onChange={(e) => onChange({ ...value, expiry: e.target.value })} /></Field>
        <Field label="SPR reference"><TextInput value={value.sprRef} onChange={(e) => onChange({ ...value, sprRef: e.target.value })} /></Field>
        <Field label="Storage temperature"><TextInput value={value.storageTemp} onChange={(e) => onChange({ ...value, storageTemp: e.target.value })} /></Field>
        <Field label="pH result"><TextInput type="number" step="0.01" value={value.phResult ?? ""} onChange={(e) => onChange({ ...value, phResult: num(e.target.value) })} /></Field>
        <Field label="Viscosity"><TextInput value={value.viscosity} onChange={(e) => onChange({ ...value, viscosity: e.target.value })} /></Field>
        <Field label="BJ result"><TextInput type="number" step="0.01" value={value.bj ?? ""} onChange={(e) => onChange({ ...value, bj: num(e.target.value) })} /></Field>
        <Field label="Appearance"><TextInput value={value.appearance} onChange={(e) => onChange({ ...value, appearance: e.target.value })} /></Field>
        <Field label="Odor"><TextInput value={value.odor} onChange={(e) => onChange({ ...value, odor: e.target.value })} /></Field>
        <Field label="TPC"><TextInput value={value.tpc} onChange={(e) => onChange({ ...value, tpc: e.target.value })} /></Field>
        <Field label="Yeast & mould"><TextInput value={value.ym} onChange={(e) => onChange({ ...value, ym: e.target.value })} /></Field>
        <Field label="Test date"><TextInput type="date" value={value.testDate} onChange={(e) => onChange({ ...value, testDate: e.target.value })} /></Field>
        <Field label="Lab reference"><TextInput value={value.labRef} onChange={(e) => onChange({ ...value, labRef: e.target.value })} /></Field>
        <Field label="Analyst"><TextInput value={value.analyst} onChange={(e) => onChange({ ...value, analyst: e.target.value })} /></Field>
      </div>
      <Field label="Notes"><TextArea rows={2} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
    </>
  );
}
```

`web/src/features/formulas/panes/StabPane.tsx`:

```tsx
import type { FormulaStab, ObsRow } from "../../../lib/store/types";
import { Btn, Field, Select, TextArea, TextInput } from "../../../ui/primitives";

const COND: [string, string][] = [["TK", "TK"], ["TKUL", "TKUL"], ["T50", "T50"], ["TM", "TM"]];
const OPT: [string, string][] = [["-", "-"], ["OK", "OK"], ["Obs", "Observed"], ["FAIL", "FAIL"]];

export function StabPane({ value, onChange }: { value: FormulaStab; onChange(next: FormulaStab): void }) {
  function patchObs(i: number, patch: Partial<ObsRow>) {
    onChange({ ...value, obs: value.obs.map((o, j) => j === i ? { ...o, ...patch } : o) });
  }
  function update(obs: ObsRow[]) {
    onChange({ ...value, obs, weeksObserved: obs.reduce((m, o) => Math.max(m, Number(o.week) || 0), 0) });
  }
  return (
    <>
      <div className="form-grid">
        <Field label="Start date"><TextInput type="date" value={value.startDate} onChange={(e) => onChange({ ...value, startDate: e.target.value })} /></Field>
        <Field label="Protocol"><TextInput value={value.protocol} placeholder="e.g. 3 months accelerated" onChange={(e) => onChange({ ...value, protocol: e.target.value })} /></Field>
        <Field label="Total weeks"><TextInput type="number" value={value.weeksTotal} onChange={(e) => onChange({ ...value, weeksTotal: Number(e.target.value) })} /></Field>
        <Field label="Weeks observed" hint="Derived from the observation rows"><TextInput value={value.weeksObserved} disabled /></Field>
      </div>
      <h4 style={{ margin: "12px 0 6px" }}>Observations</h4>
      {value.obs.map((o, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <Select style={{ flex: 1 }} value={o.cond} onChange={(v) => patchObs(i, { cond: v })} options={COND} />
          <TextInput style={{ flex: 1 }} type="number" placeholder="Week" value={o.week} onChange={(e) => patchObs(i, { week: Number(e.target.value) })} />
          <Select style={{ flex: 1 }} value={o.status} onChange={(v) => patchObs(i, { status: v })} options={OPT} />
          <TextInput style={{ flex: 2 }} placeholder="Note" value={o.note} onChange={(e) => patchObs(i, { note: e.target.value })} />
          <Btn onClick={() => update(value.obs.filter((_, j) => j !== i))}>×</Btn>
        </div>
      ))}
      <Btn onClick={() => update([...value.obs, { cond: "TK", status: "-", week: value.weeksObserved, note: "" }])}>+ Add observation</Btn>
      <div className="form-grid" style={{ marginTop: 12 }}>
        <Field label="Panel report ref"><TextInput value={value.panelRef} onChange={(e) => onChange({ ...value, panelRef: e.target.value })} /></Field>
        <Field label="Micro report ref"><TextInput value={value.microRef} onChange={(e) => onChange({ ...value, microRef: e.target.value })} /></Field>
        <Field label="Compatibility ref"><TextInput value={value.compatRef} onChange={(e) => onChange({ ...value, compatRef: e.target.value })} /></Field>
        <Field label="Stability report ref"><TextInput value={value.stabRef} onChange={(e) => onChange({ ...value, stabRef: e.target.value })} /></Field>
      </div>
      <Field label="Notes"><TextArea rows={2} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
    </>
  );
}
```

`web/src/features/formulas/panes/MachinePane.tsx`:

```tsx
import type { FormulaMachine, MachineStep, Mixer } from "../../../lib/store/types";
import { Btn, CheckRow, Field, Select, TextInput } from "../../../ui/primitives";

function emptyStep(mixerId: string): MachineStep {
  return {
    materials: [], instruction: "", vessel: "", outputLabel: "", ccp: false, ccpNote: "",
    params: [{ mixerId, batchLabel: "", suhu: "", homogenizer: "", disperser: "", mixer: "", scraper: "", time: "", timeType: "min" }],
  };
}

export function MachinePane({ value, onChange, mixers }: {
  value: FormulaMachine; onChange(next: FormulaMachine): void; mixers: Mixer[];
}) {
  function patchStep(pi: number, si: number, patch: Partial<MachineStep>) {
    onChange({
      ...value,
      phases: value.phases.map((ph, i) => i !== pi ? ph : {
        ...ph, steps: ph.steps.map((st, j) => j !== si ? st : { ...st, ...patch }),
      }),
    });
  }
  function patchParam(pi: number, si: number, patch: { suhu?: string; mixer?: string; time?: string }) {
    const st = value.phases[pi]?.steps[si];
    if (!st) return;
    const base = st.params[0] ?? emptyStep(value.mixerId).params[0];
    patchStep(pi, si, { params: [{ ...base, ...patch }] });
  }
  function removeStep(pi: number, si: number) {
    onChange({
      ...value,
      phases: value.phases.map((ph, i) => i !== pi ? ph : { ...ph, steps: ph.steps.filter((_, j) => j !== si) }),
    });
  }

  return (
    <>
      <div className="form-grid">
        <Field label="Mixer">
          <Select value={value.mixerId} onChange={(v) => {
            const m = mixers.find((x) => x.id === v);
            onChange({ ...value, mixerId: v, mixerName: m?.name ?? "", vessel: m?.vessel ?? "" });
          }} options={[["", "— select mixer —"], ...mixers.filter((m) => m.active).map((m) => [m.id, `${m.name} · ${m.capacityKg} kg`] as [string, string])]} />
        </Field>
        <Field label="Vacuum"><TextInput value={value.vacuum} onChange={(e) => onChange({ ...value, vacuum: e.target.value })} /></Field>
        <Field label="Note"><TextInput value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
      </div>

      {value.phases.map((ph, pi) => (
        <div key={pi} style={{ border: "1px solid #eadfd5", borderRadius: 8, padding: 10, marginTop: 10 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <TextInput style={{ flex: 1 }} value={ph.name} placeholder="Phase name"
              onChange={(e) => onChange({ ...value, phases: value.phases.map((p, i) => i === pi ? { ...p, name: e.target.value } : p) })} />
            <Btn variant="danger" onClick={() => onChange({ ...value, phases: value.phases.filter((_, i) => i !== pi) })}>Remove phase</Btn>
          </div>
          {ph.steps.map((st, si) => (
            <div key={si} style={{ borderTop: "1px solid #f0e7df", marginTop: 8, paddingTop: 8 }}>
              <Field label="Instruction">
                <TextInput value={st.instruction} onChange={(e) => patchStep(pi, si, { instruction: e.target.value })} />
              </Field>
              <div className="form-grid">
                <Field label="Materials (comma separated)">
                  <TextInput value={st.materials.join(", ")}
                    onChange={(e) => patchStep(pi, si, { materials: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
                </Field>
                <Field label="Vessel"><TextInput value={st.vessel} onChange={(e) => patchStep(pi, si, { vessel: e.target.value })} /></Field>
                <Field label="Suhu (°C)"><TextInput value={st.params[0]?.suhu ?? ""} onChange={(e) => patchParam(pi, si, { suhu: e.target.value })} /></Field>
                <Field label="Mixer (Hz)"><TextInput value={st.params[0]?.mixer ?? ""} onChange={(e) => patchParam(pi, si, { mixer: e.target.value })} /></Field>
                <Field label="Time (min)"><TextInput value={st.params[0]?.time ?? ""} onChange={(e) => patchParam(pi, si, { time: e.target.value })} /></Field>
                <Field label="Critical control point">
                  <CheckRow label="CCP" checked={st.ccp} onChange={(v) => patchStep(pi, si, { ccp: v })} />
                </Field>
              </div>
              <Btn onClick={() => removeStep(pi, si)}>Remove step</Btn>
            </div>
          ))}
          <div style={{ marginTop: 8 }}>
            <Btn onClick={() => onChange({
              ...value,
              phases: value.phases.map((p, i) => i === pi ? { ...p, steps: [...p.steps, emptyStep(value.mixerId)] } : p),
            })}>+ Add step</Btn>
          </div>
        </div>
      ))}
      <div style={{ marginTop: 10 }}>
        <Btn onClick={() => onChange({ ...value, phases: [...value.phases, { name: `Phase ${value.phases.length + 1}`, steps: [] }] })}>+ Add phase</Btn>
      </div>
      <p className="hint">Plan 2 captures the phase/step skeleton (instruction, materials, vessel, CCP, temperature/mixer/time). Full
        multi-parameter BMR blocks and lot-size explosion arrive with the Production plan.</p>
    </>
  );
}
```

- [ ] **Step 7: Run tests and typecheck**

Run: `npx vitest --run tests/unit/formulaHelpers.test.ts` then `npx tsc -b`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add web/src/features/formulas web/tests/unit/formulaHelpers.test.ts
git commit -m "feat(web): add formula list and four-tab FFS editor"
```

---

### Task 13: Packaging list and FPS editor

**Files:**
- Create: `web/src/features/packagings/validate.ts`
- Create: `web/src/features/packagings/PackagingsPage.tsx`
- Test: `web/tests/unit/packagingValidate.test.ts`

**Interfaces:**
- Consumes: primitives, store hooks, `saveMaster`, `Engine.fmtNum`.
- Produces: `packagingError(p)`, `PackagingsPage`, `PackagingEditor`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/packagingValidate.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { packagingError } from "../../src/features/packagings/validate";

const base = {
  id: "100200100", volumeMl: 100, revisi: 1, fillTolPct: 2,
  fillMinMl: 98, fillMaxMl: 102,
};

describe("packagingError", () => {
  it("accepts a valid record", () => {
    expect(packagingError(base)).toBeNull();
  });
  it("requires a code and positive volume", () => {
    expect(packagingError({ ...base, id: " " })).toBe("FPS code is required");
    expect(packagingError({ ...base, volumeMl: 0 })).toBe("Volume must be greater than 0");
  });
  it("bounds the revision and the fill band", () => {
    expect(packagingError({ ...base, revisi: 0 })).toBe("Revision must be between 1 and 99");
    expect(packagingError({ ...base, fillMinMl: 110 })).toBe("Fill max must be ≥ fill min");
    expect(packagingError({ ...base, fillTolPct: 101 })).toBe("Tolerance must be between 0 and 100%");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/packagingValidate.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/features/packagings/validate.ts`**

```ts
export function packagingError(p: {
  id: string; volumeMl: number; revisi: number; fillTolPct: number;
  fillMinMl: number | null; fillMaxMl: number | null;
}): string | null {
  if (!p.id.trim()) return "FPS code is required";
  if (!(Number(p.volumeMl) > 0)) return "Volume must be greater than 0";
  const rev = Number(p.revisi);
  if (!Number.isFinite(rev) || rev < 1 || rev > 99) return "Revision must be between 1 and 99";
  if (p.fillMinMl != null && p.fillMaxMl != null && p.fillMinMl > p.fillMaxMl) return "Fill max must be ≥ fill min";
  if (p.fillTolPct < 0 || p.fillTolPct > 100) return "Tolerance must be between 0 and 100%";
  return null;
}
```

- [ ] **Step 4: Write `web/src/features/packagings/PackagingsPage.tsx`**

```tsx
import { useMemo, useState } from "react";
import { Engine } from "../../lib/engine";
import type { Packaging, PackagingLine } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, ComboBox, DataTable, Field, Modal, PageHead, Select, TextArea, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { packagingError } from "./validate";

const KEMAS_CATS = /^(PKG|AUX|PM$|AX$)/;

const emptyPackaging = (): Packaging => ({
  id: "", customerId: "", urutanVarian: 0, productName: "", volumeMl: 0, fillTolPct: 0, revisi: 1,
  inkjetSyntax: "", note: "", variants: [], container: [], machines: [], steps: [],
  storageTemp: "", mboxQty: 0, fillMinMl: null, fillMaxMl: null, lines: [],
});

function splitList(text: string): string[] {
  return text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
}

export function PackagingsPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.canEditMaster("packagings");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Packaging | null>(null);
  const [originalId, setOriginalId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.packagings.filter((p) =>
      !needle || p.id.toLowerCase().includes(needle) || p.productName.toLowerCase().includes(needle),
    ).slice().sort((a, b) => a.id.localeCompare(b.id));
  }, [db.packagings, q]);

  const cols: Col<Packaging>[] = [
    { label: "FPS code", render: (p) => <b>{p.id}</b> },
    { label: "Customer", render: (p) => (db.customers.find((c) => c.id === p.customerId)?.name ?? p.customerId) || "—" },
    { label: "Product", render: (p) => p.productName || "—" },
    { label: "Netto", cls: "num", render: (p) => `${Engine.fmtNum(p.volumeMl)} mL` },
    { label: "Rev", render: (p) => `r${p.revisi}` },
    {
      label: "Fill band",
      render: (p) => `${p.fillMinMl ?? "—"}–${p.fillMaxMl ?? "—"} mL ±${Engine.fmtNum(p.fillTolPct)}%`,
    },
    { label: "Components", render: (p) => `${p.lines.length} lines` },
    {
      label: "Actions",
      render: (p) => can ? (
        <div className="btn-row">
          <Btn onClick={() => { setDraft({ ...p, lines: p.lines.map((l) => ({ ...l })) }); setOriginalId(p.id); }}>Edit</Btn>
          <Btn variant="danger" onClick={() => confirm(`Delete packaging ${p.id}? F/G rows keep their code.`, () => {
            store.deleteMaster("packaging", p.id); toast("Packaging deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>
        </div>
      ) : <span className="hint">Read only</span>,
    },
  ];

  return (
    <>
      <PageHead title="Master Packaging (FPS)" sub={`${db.packagings.length} packaging codes`}
        actions={can ? <Btn variant="primary" onClick={() => { setDraft(emptyPackaging()); setOriginalId(null); }}>New packaging</Btn> : undefined} />
      <Card title="Packaging" tight actions={<TextInput placeholder="Search code or product…" value={q} onChange={(e) => setQ(e.target.value)} />}>
        <DataTable cols={cols} rows={rows} getKey={(p) => p.id} emptyText="No packaging codes match." />
      </Card>
      {draft && <PackagingEditor row={draft} isNew={originalId === null} onClose={() => setDraft(null)} />}
    </>
  );
}

export function PackagingEditor({ row, isNew, onClose }: { row: Packaging; isNew: boolean; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState<Packaging>(row);
  const materialOpts: [string, string][] = db.materials
    .filter((m) => KEMAS_CATS.test(m.category))
    .map((m) => [m.code, `${m.code} — ${m.name}`]);
  const unitOf = (code: string) => db.materials.find((m) => m.code === code)?.unit ?? "pcs";

  function patchLine(i: number, patch: Partial<PackagingLine>) {
    setDraft({ ...draft, lines: draft.lines.map((l, j) => j === i ? { ...l, ...patch } : l) });
  }
  function save() {
    const err = packagingError(draft);
    if (err) return toast(err, "err");
    if (isNew && db.packagings.some((p) => p.id === draft.id.trim())) return toast("FPS code already exists", "err");
    if (draft.lines.some((l) => !l.materialCode)) return toast("Every component line needs a material", "err");
    store.saveMaster("packaging", {
      ...draft, id: draft.id.trim(), revisi: Number(draft.revisi) || 1,
      volumeMl: Number(draft.volumeMl) || 0, fillTolPct: Number(draft.fillTolPct) || 0,
    }, isNew, isNew ? null : row.id);
    toast("Packaging saved", "ok");
    onClose();
  }

  return (
    <Modal wide title={isNew ? "New packaging (FPS)" : `Edit packaging ${row.id}`} onClose={onClose}
      actions={[{ label: "Save", cls: "primary", onClick: save }]}>
      <div className="form-grid">
        <Field label="FPS code"><TextInput value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} /></Field>
        <Field label="Customer">
          <Select value={draft.customerId} onChange={(v) => setDraft({ ...draft, customerId: v })}
            options={[["", "— all customers —"], ...db.customers.map((c) => [c.id, c.name] as [string, string])]} />
        </Field>
        <Field label="Product name"><TextInput value={draft.productName} onChange={(e) => setDraft({ ...draft, productName: e.target.value })} /></Field>
        <Field label="Netto (mL)"><TextInput type="number" step="0.1" value={draft.volumeMl} onChange={(e) => setDraft({ ...draft, volumeMl: Number(e.target.value) })} /></Field>
        <Field label="Revision" hint="1–99"><TextInput type="number" value={draft.revisi} onChange={(e) => setDraft({ ...draft, revisi: Number(e.target.value) })} /></Field>
        <Field label="Fill tolerance (±%)"><TextInput type="number" step="0.1" value={draft.fillTolPct} onChange={(e) => setDraft({ ...draft, fillTolPct: Number(e.target.value) })} /></Field>
        <Field label="Fill min (mL)">
          <TextInput type="number" step="0.1" value={draft.fillMinMl ?? ""} onChange={(e) => setDraft({ ...draft, fillMinMl: e.target.value === "" ? null : Number(e.target.value) })} />
        </Field>
        <Field label="Fill max (mL)">
          <TextInput type="number" step="0.1" value={draft.fillMaxMl ?? ""} onChange={(e) => setDraft({ ...draft, fillMaxMl: e.target.value === "" ? null : Number(e.target.value) })} />
        </Field>
        <Field label="Storage temperature"><TextInput value={draft.storageTemp} onChange={(e) => setDraft({ ...draft, storageTemp: e.target.value })} /></Field>
        <Field label="Mbox quantity"><TextInput type="number" value={draft.mboxQty} onChange={(e) => setDraft({ ...draft, mboxQty: Number(e.target.value) })} /></Field>
        <Field label="Inkjet syntax"><TextInput value={draft.inkjetSyntax} onChange={(e) => setDraft({ ...draft, inkjetSyntax: e.target.value })} /></Field>
      </div>

      <div className="form-grid">
        <Field label="Variants (comma separated)">
          <TextArea rows={2} value={draft.variants.join(", ")} onChange={(e) => setDraft({ ...draft, variants: splitList(e.target.value) })} />
        </Field>
        <Field label="Container components (comma separated)">
          <TextArea rows={2} value={draft.container.join(", ")} onChange={(e) => setDraft({ ...draft, container: splitList(e.target.value) })} />
        </Field>
        <Field label="Machines (comma separated)">
          <TextArea rows={2} value={draft.machines.join(", ")} onChange={(e) => setDraft({ ...draft, machines: splitList(e.target.value) })} />
        </Field>
        <Field label="Packing steps" hint="one per line: step | parameter">
          <TextArea rows={3} value={draft.steps.map((s) => `${s.step} | ${s.param}`).join("\n")}
            onChange={(e) => setDraft({
              ...draft,
              steps: e.target.value.split("\n").map((line) => {
                const [step, ...rest] = line.split("|");
                return { step: step.trim(), param: rest.join("|").trim() };
              }).filter((s) => s.step),
            })} />
        </Field>
      </div>

      <h4 style={{ margin: "14px 0 6px" }}>Composition (kemas)</h4>
      {draft.lines.map((l, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
          <div style={{ flex: 3 }}>
            <ComboBox options={materialOpts} value={l.materialCode} onChange={(v) => patchLine(i, { materialCode: v })} />
          </div>
          <TextInput style={{ flex: 1 }} type="number" step="0.0001" value={l.qty}
            onChange={(e) => patchLine(i, { qty: Number(e.target.value) })} />
          <span className="hint" style={{ width: 34 }}>{unitOf(l.materialCode)}</span>
          <Select style={{ flex: 1 }} value={l.supportedBy}
            onChange={(v) => patchLine(i, { supportedBy: v as PackagingLine["supportedBy"] })}
            options={[["Astoria", "Astoria"], ["Customer", "Customer"]]} />
          <TextInput style={{ flex: 2 }} placeholder="Note" value={l.note} onChange={(e) => patchLine(i, { note: e.target.value })} />
          <Btn onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })}>×</Btn>
        </div>
      ))}
      <Btn onClick={() => setDraft({ ...draft, lines: [...draft.lines, { materialCode: "", qty: 1, supportedBy: "Customer", note: "" }] })}>+ Add component</Btn>

      <Field label="Notes"><TextArea rows={2} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></Field>
    </Modal>
  );
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest --run tests/unit/packagingValidate.test.ts` then `npx tsc -b`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src/features/packagings web/tests/unit/packagingValidate.test.ts
git commit -m "feat(web): add packaging master list and FPS editor"
```

---

### Task 14: BOM list, editor and printable document

**Files:**
- Create: `web/src/features/bom/print.ts`
- Create: `web/src/features/bom/BomPage.tsx`
- Test: `web/tests/unit/bomPrint.test.ts`

**Interfaces:**
- Consumes: `Engine.esc/noBom/pad/todayISO/nowWIB`, store hooks, `saveBOM/deleteBOM/nextSeq`.
- Produces: `bomPrintRows(bom, db)`, `bomPrintHTML(bom, db)`, `printBom(bom, db)`, `BomPage`, `BomEditor`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/bomPrint.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { normalizeDb } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { bomPrintHTML, bomPrintRows } from "../../src/features/bom/print";

describe("BOM print", () => {
  it("orders formula lines before packaging lines", () => {
    const db = normalizeDb(seed());
    const rows = bomPrintRows(db.boms[0], db);
    expect(rows[0].item.section).toBe("FORMULA");
    expect(rows[rows.length - 1].item.section).toBe("KEMAS");
    expect(rows).toHaveLength(db.boms[0].items.length);
  });

  it("renders the controlled document header and material names", () => {
    const db = normalizeDb(seed());
    const html = bomPrintHTML(db.boms[0], db);
    expect(html).toContain("BILL OF MATERIAL");
    expect(html).toContain("01/020/BoM/VII/2026");
    expect(html).toContain("Aqua (Demineralized Water)");
    expect(html).toContain("Marieskinlian Glowing Skin Toner 100 ml");
    expect(html).toContain("sign-block");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest --run tests/unit/bomPrint.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `web/src/features/bom/print.ts`**

```ts
import { Engine } from "../../lib/engine";
import type { Bom, BomItem, Db } from "../../lib/store/types";

export interface PrintRow { item: BomItem; name: string }

export function bomPrintRows(bom: Bom, db: Db): PrintRow[] {
  const nameOf = (code: string) => db.materials.find((m) => m.code === code)?.name ?? code;
  return bom.items
    .map((item, index) => ({ item, index, name: nameOf(item.materialCode) }))
    .sort((a, b) => {
      const sa = a.item.section === "FORMULA" ? 0 : 1;
      const sb = b.item.section === "FORMULA" ? 0 : 1;
      return sa - sb || a.index - b.index;
    })
    .map(({ item, name }) => ({ item, name }));
}

export function bomPrintHTML(bom: Bom, db: Db): string {
  const esc = Engine.esc;
  const fg = db.fgs.find((f) => f.id === bom.fgId);
  const rows = bomPrintRows(bom, db).map(({ item, name }) => (
    `<tr><td>${esc(item.section)}</td><td>${esc(item.materialCode)}</td><td>${esc(name)}</td>` +
    `<td class='num'>${Engine.fmtNum(item.qtyPerUnit)}</td><td class='num'>${Engine.fmtNum(item.qtyPerBatch)}</td>` +
    `<td>${esc(item.unit)}</td><td>${esc(item.supportedBy)}</td><td class='num'>${Engine.fmtNum(item.lossPct)}</td>` +
    `<td>${esc(item.note)}</td></tr>`
  )).join("");
  const signs = ["Dibuat oleh", "Diperiksa oleh", "Disetujui oleh"].map((s) =>
    `<div class='sign-cell'><div>${esc(s)}</div><div class='sign-space'></div>` +
    `<div class='sign-line'>( &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; )</div></div>`,
  ).join("");
  return "<div class='doc'>" +
    "<table class='doc-head'><tr>" +
    `<td class='logo-cell' rowspan='2'><img src='${import.meta.env.BASE_URL}logo.png' alt='PT Astoria Prima' style='height:44px;width:auto'></td>` +
    `<td class='doc-co'>${esc(db.meta.company)}</td>` +
    "<td style='width:12%'><b>No Dokumen</b></td><td style='width:10%'><b>Revisi</b></td>" +
    "<td style='width:14%'><b>Mulai Berlaku</b></td><td style='width:12%'><b>Halaman</b></td>" +
    "</tr><tr>" +
    "<td class='doc-title'>BILL OF MATERIAL</td>" +
    `<td style='text-align:center'>${esc(bom.noBom)}</td><td style='text-align:center'>${bom.revision}</td>` +
    `<td style='text-align:center'>${esc(bom.mulaiBerlaku)}</td><td style='text-align:center'>1 dari 1</td>` +
    "</tr></table>" +
    "<table class='info' style='margin-top:8px'>" +
    `<tr><td class='lbl'>F/G Product Code</td><td>: ${esc(fg?.kodeFG || bom.fgId)}</td><td class='lbl' style='width:80px'>Customer</td><td>: ${esc(bom.customer)}</td></tr>` +
    `<tr><td class='lbl'>Product Description</td><td>: ${esc(fg?.deskripsi ?? "")}</td><td class='lbl'>No. Customer</td><td>: ${esc(bom.noCustomer)}</td></tr>` +
    `<tr><td class='lbl'>Bulk Code</td><td>: ${esc(bom.bulkCode)}</td><td class='lbl'>Batch Size</td><td>: ${esc(bom.batchSize)}</td></tr>` +
    `<tr><td class='lbl'>Batch Yield</td><td>: ${Engine.fmtNum(bom.batchYield)} pcs</td><td class='lbl'>Status</td><td>: ${esc(bom.status)}</td></tr>` +
    "</table>" +
    "<table class='tbl' style='margin-top:8px'><thead><tr>" +
    "<th>Section</th><th>Material Code</th><th>Description</th><th>Qty/unit</th><th>Qty/batch</th>" +
    "<th>Unit</th><th>Supported by</th><th>Loss %</th><th>Note</th></tr></thead>" +
    `<tbody>${rows}</tbody></table>` +
    `<div class='sign-block'>${signs}</div>` +
    `<div class='doc-foot'><span>${esc(db.meta.company)} - generated ${Engine.nowWIB()} WIB by ${esc(db.meta.user.name)}</span><span>Controlled document</span></div>` +
    "</div>";
}

export function printBom(bom: Bom, db: Db): void {
  const area = document.getElementById("print-area");
  if (!area) return;
  area.innerHTML = bomPrintHTML(bom, db);
  setTimeout(() => window.print(), 60);
}
```

- [ ] **Step 4: Write `web/src/features/bom/BomPage.tsx`**

```tsx
import { useMemo, useState } from "react";
import { Engine } from "../../lib/engine";
import type { Bom, BomItem, Fg } from "../../lib/store/types";
import { useDb, useRbac, useStore } from "../../store/StoreProvider";
import {
  Btn, Card, ComboBox, DataTable, Field, Modal, PageHead, Select, StatusPill, Tag, TextInput,
  useConfirm, useToast, type Col,
} from "../../ui/primitives";
import { printBom } from "./print";

function emptyItem(): BomItem {
  return {
    section: "FORMULA", materialCode: "", qtyPerUnit: 0, qtyPerBatch: 0, unit: "gr",
    supportedBy: "Astoria", lossPct: 0, pct: 0, note: "",
  };
}

function emptyBom(): Bom {
  return {
    id: "", noBom: "", fgId: "", revision: 0, mulaiBerlaku: Engine.todayISO(),
    customer: "", noCustomer: "", bulkCode: "", batchSize: "100 L", batchYield: 1000,
    status: "Draft", formulaId: "", packagingId: "", customerId: "", items: [],
  };
}

export function BomPage() {
  const db = useDb();
  const store = useStore();
  const rbac = useRbac();
  const toast = useToast();
  const confirm = useConfirm();
  const can = rbac.isAdmin() || rbac.canPlan() || rbac.canEditMaster("formulas");
  const [editor, setEditor] = useState<{ row: Bom; isNew: boolean } | null>(null);
  const rows = useMemo(() => db.boms.slice().sort((a, b) => b.noBom.localeCompare(a.noBom)), [db.boms]);
  const fgOf = (bom: Bom) => db.fgs.find((f) => f.id === bom.fgId);

  const cols: Col<Bom>[] = [
    { label: "BOM number", render: (b) => <b>{b.noBom}</b> },
    { label: "F/G", render: (b) => fgOf(b)?.kodeFG ?? b.fgId },
    { label: "Product", render: (b) => fgOf(b)?.deskripsi ?? "—" },
    { label: "Rev", render: (b) => String(b.revision) },
    { label: "Status", render: (b) => <StatusPill status={b.status} /> },
    { label: "Effective", render: (b) => b.mulaiBerlaku || "—" },
    { label: "Batch", render: (b) => `${b.batchSize || "—"} → ${b.batchYield} pcs` },
    { label: "Lines", render: (b) => <Tag>{b.items.length}</Tag> },
    {
      label: "Actions",
      render: (b) => (
        <div className="btn-row">
          <Btn onClick={() => printBom(b, db)}>Print</Btn>
          {can && <Btn onClick={() => setEditor({ row: { ...b, items: b.items.map((i) => ({ ...i })) }, isNew: false })}>Edit</Btn>}
          {can && <Btn variant="danger" onClick={() => confirm(`Delete BOM ${b.noBom}?`, () => {
            store.deleteBOM(b.id); toast("BOM deleted", "ok");
          }, "Yes, delete")}>Delete</Btn>}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHead title="Bill of Material" sub={`${db.boms.length} BOM documents`}
        actions={can ? <Btn variant="primary" onClick={() => setEditor({ row: emptyBom(), isNew: true })}>New BOM</Btn> : undefined} />
      <Card title="BOM documents" tight>
        <DataTable cols={cols} rows={rows} getKey={(b) => b.id} emptyText="No BOM documents yet." />
      </Card>
      {editor && <BomEditor row={editor.row} isNew={editor.isNew} onClose={() => setEditor(null)} />}
    </>
  );
}

export function BomEditor({ row, isNew, onClose }: { row: Bom; isNew: boolean; onClose(): void }) {
  const db = useDb();
  const store = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState<Bom>(row);
  const fgOpts: [string, string][] = db.fgs.map((f) => [f.id, `${f.kodeFG || f.id} — ${f.deskripsi}`]);
  const matOpts: [string, string][] = db.materials.map((m) => [m.code, `${m.code} — ${m.name}`]);
  const material = (code: string) => db.materials.find((m) => m.code === code);

  function pickFg(fgId: string) {
    const fg: Fg | undefined = db.fgs.find((f) => f.id === fgId);
    const brand = db.brands.find((b) => b.id === fg?.brandId);
    const customer = db.customers.find((c) => c.id === brand?.customerId);
    setDraft({
      ...draft, fgId,
      customer: customer?.name ?? draft.customer,
      formulaId: fg?.formulaId || fg?.ffs || "",
      packagingId: fg?.packagingId || fg?.fps || "",
      customerId: customer?.id ?? draft.customerId,
      noBom: draft.noBom || Engine.noBom(store.nextSeq("bom"), draft.noCustomer || "000", Engine.todayISO()),
    });
  }
  function patchItem(i: number, patch: Partial<BomItem>) {
    setDraft({ ...draft, items: draft.items.map((it, j) => j === i ? { ...it, ...patch } : it) });
  }
  function pickMaterial(i: number, code: string) {
    const m = material(code);
    patchItem(i, {
      materialCode: code,
      unit: m?.unit ?? "pcs",
      supportedBy: draft.items[i].section === "KEMAS" && m?.supplier === "Customer" ? "Customer" : "Astoria",
    });
  }

  function save() {
    if (!draft.fgId) return toast("F/G is required", "err");
    if (!draft.noBom.trim()) return toast("BOM number is required", "err");
    if (!draft.items.length) return toast("Add at least one BOM line", "err");
    if (draft.items.some((i) => !i.materialCode)) return toast("Every BOM line needs a material", "err");
    const id = isNew ? `BOM-${Engine.pad(store.nextSeq("bom"), 4)}` : draft.id;
    store.saveBOM({
      ...draft, id, noBom: draft.noBom.trim(),
      revision: Number(draft.revision) || 0, batchYield: Number(draft.batchYield) || 0,
      items: draft.items.map((it) => ({
        ...it, qtyPerUnit: Number(it.qtyPerUnit) || 0,
        qtyPerBatch: Number(it.qtyPerBatch) || 0, lossPct: Number(it.lossPct) || 0,
      })),
    }, isNew);
    toast("BOM saved", "ok");
    onClose();
  }

  return (
    <Modal wide title={isNew ? "New BOM" : `Edit BOM ${row.noBom}`} onClose={onClose}
      actions={[{ label: "Save", cls: "primary", onClick: save }]}>
      <div className="form-grid">
        <Field label="BOM number" hint="format 01/020/BoM/VII/2026"><TextInput value={draft.noBom} onChange={(e) => setDraft({ ...draft, noBom: e.target.value })} /></Field>
        <Field label="F/G">
          <ComboBox options={[["", "— select F/G —"], ...fgOpts]} value={draft.fgId} onChange={pickFg} />
        </Field>
        <Field label="Customer"><TextInput value={draft.customer} onChange={(e) => setDraft({ ...draft, customer: e.target.value })} /></Field>
        <Field label="No. customer"><TextInput value={draft.noCustomer} onChange={(e) => setDraft({ ...draft, noCustomer: e.target.value })} /></Field>
        <Field label="Bulk code"><TextInput value={draft.bulkCode} onChange={(e) => setDraft({ ...draft, bulkCode: e.target.value })} /></Field>
        <Field label="Batch size"><TextInput value={draft.batchSize} onChange={(e) => setDraft({ ...draft, batchSize: e.target.value })} /></Field>
        <Field label="Batch yield (pcs)"><TextInput type="number" value={draft.batchYield} onChange={(e) => setDraft({ ...draft, batchYield: Number(e.target.value) })} /></Field>
        <Field label="Revision"><TextInput type="number" value={draft.revision} onChange={(e) => setDraft({ ...draft, revision: Number(e.target.value) })} /></Field>
        <Field label="Effective date"><TextInput type="date" value={draft.mulaiBerlaku} onChange={(e) => setDraft({ ...draft, mulaiBerlaku: e.target.value })} /></Field>
        <Field label="Status">
          <Select value={draft.status} onChange={(v) => setDraft({ ...draft, status: v })}
            options={[["Draft", "Draft"], ["Approved", "Approved"], ["Obsolete", "Obsolete"]]} />
        </Field>
      </div>

      <h4 style={{ margin: "14px 0 6px" }}>BOM lines <span className="hint">per-unit and per-batch quantities</span></h4>
      {draft.items.map((it, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
          <Select style={{ width: 96 }} value={it.section}
            onChange={(v) => patchItem(i, { section: v as BomItem["section"] })}
            options={[["FORMULA", "Formula"], ["KEMAS", "Kemas"]]} />
          <div style={{ flex: 3 }}>
            <ComboBox options={matOpts} value={it.materialCode} onChange={(v) => pickMaterial(i, v)} />
          </div>
          <TextInput style={{ flex: 1 }} type="number" step="0.0001" title="Qty per unit" value={it.qtyPerUnit}
            onChange={(e) => patchItem(i, { qtyPerUnit: Number(e.target.value) })} />
          <TextInput style={{ flex: 1 }} type="number" step="0.0001" title="Qty per batch" value={it.qtyPerBatch}
            onChange={(e) => patchItem(i, { qtyPerBatch: Number(e.target.value) })} />
          <span className="hint" style={{ width: 30 }}>{it.unit}</span>
          <Select style={{ width: 96 }} value={it.supportedBy}
            onChange={(v) => patchItem(i, { supportedBy: v })}
            options={[["Astoria", "Astoria"], ["Customer", "Customer"]]} />
          <TextInput style={{ flex: 1 }} type="number" title="Loss %" value={it.lossPct}
            onChange={(e) => patchItem(i, { lossPct: Number(e.target.value) })} />
          <TextInput style={{ flex: 2 }} placeholder="Note" value={it.note}
            onChange={(e) => patchItem(i, { note: e.target.value })} />
          <Btn onClick={() => setDraft({ ...draft, items: draft.items.filter((_, j) => j !== i) })}>×</Btn>
        </div>
      ))}
      <div className="btn-row">
        <Btn onClick={() => setDraft({ ...draft, items: [...draft.items, emptyItem()] })}>+ Add line</Btn>
        <Btn onClick={() => setDraft({ ...draft, items: [...draft.items, { ...emptyItem(), section: "KEMAS", unit: "pcs" }] })}>+ Add kemas line</Btn>
      </div>
      <p className="hint">Automatic formula explosion (BJ, batch scaling) is part of the PPIC netting plan; Plan 2 edits BOM quantities directly.</p>
    </Modal>
  );
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest --run tests/unit/bomPrint.test.ts` then `npx tsc -b`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src/features/bom web/tests/unit/bomPrint.test.ts
git commit -m "feat(web): add BOM list, editor and printable document"
```

---

### Task 15: Route wiring and end-to-end verification

**Files:**
- Modify: `web/src/routes/router.tsx`
- Test: full suite + manual browser pass

**Interfaces:**
- Consumes: every page from Tasks 9–14.
- Produces: real routes for `fg`, `materials`, `customers`, `brands`, `suppliers`, `formulas`, `packagings`, `bom`; all other nav ids keep the placeholder.

- [ ] **Step 1: Wire the page components**

In `web/src/routes/router.tsx`, add imports:

```tsx
import { BomPage } from "../features/bom/BomPage";
import { FgPage } from "../features/fg/FgPage";
import { CustomersPage, BrandsPage, SuppliersPage } from "../features/parties/PartyPages";
import { MaterialsPage } from "../features/materials/MaterialsPage";
import { FormulasPage } from "../features/formulas/FormulasPage";
import { PackagingsPage } from "../features/packagings/PackagingsPage";
```

Replace the `Page` component with:

```tsx
const PAGES: Partial<Record<NavId, () => ReactElement>> = {
  fg: FgPage,
  materials: MaterialsPage,
  customers: CustomersPage,
  brands: BrandsPage,
  suppliers: SuppliersPage,
  formulas: FormulasPage,
  packagings: PackagingsPage,
  bom: BomPage,
};

function Page() {
  const session = useSession();
  const current = useCurrentPage();
  const item = NAV.find((n) => n.id === current);
  if (session.state === "signedIn" && !canOpenRoute(current, session.role)) {
    return <p role="alert">This page is restricted to Admin.</p>;
  }
  const Comp = PAGES[current];
  if (Comp) return <Comp />;
  return (
    <>
      <h1>{item?.label ?? "Dashboard"}</h1>
      <p>Module port pending — see the next implementation plan.</p>
    </>
  );
}
```

Import the type at the top:

```tsx
import type { ReactElement } from "react";
```

- [ ] **Step 2: Run the full automated verification**

```bash
cd /c/Qoder/Astoria-FG/web
npx vitest --run
npx tsc -b
npx oxlint src
npm run build
```

Expected: all tests pass, no type errors, no lint errors, production build succeeds.

- [ ] **Step 3: Browser structural verification**

Run `npm run dev` and open the printed URL. Sign in with a `test.*@astoriaprima.com` account (`Test1234!`). Verify by DOM inspection (not screenshots):

1. `/fg` renders a `.tbl` with 16 rows, chips `ALL/Aktif/Pending BPOM/Non Aktif/DISCONTINUE`, and the legacy banner absent when no pipe ids exist.
2. Open **New F/G**, pick brand `MSL`, formula `TO01MR03`, packaging `100200100` → preview shows `MSLSKLQ001A01`; save is blocked by the `SKU already exists` toast.
3. `/materials` search `niacin` returns `RM-1003`; deleting `RM-1001` shows `Material is used in a BOM - cannot delete`.
4. `/formulas` edit `TO01MR03`; all four tabs render; the composition tab shows `Σ` footer; saving with an empty code shows `Formula code is required`.
5. `/packagings` edit `100200100`; setting fill min above max shows `Fill max must be ≥ fill min` on save.
6. `/customers`, `/brands`, `/suppliers` each render 11 rows and show read-only notices for a role outside Marketing/Purchasing (sign in as `test.ppic@…` to confirm).
7. `/bom` shows `01/020/BoM/VII/2026`; **Print** fills `#print-area` with the BILL OF MATERIAL document (inspect `#print-area .doc` in the console; do not actually print).
8. The sync chip bottom-right shows `Cloud synced` after the first flush; DevTools Network shows POST/PATCH to `txruugumfhnnqimvrmsp.supabase.co` for the seeded tables.
9. Reload the page: the cloud copy is pulled back, the local edit made in step 4 remains, and no duplicate rows appear.

Report any deviation to the user before committing; data written here lands in the production project (test data only).

- [ ] **Step 4: Update the plan/roadmap**

Append to `docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md` under its completion log (create a `## Completed` section at the end if none exists):

```markdown
- Plan 2 (Store + Master Data) complete on 2026-12-DD: store port, sync mappers/transport, sync engine replace-all, master pages for F/G, materials, parties, formulas, packaging and BOM.
```

- [ ] **Step 5: Commit**

```bash
git add web/src/routes/router.tsx docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md
git commit -m "feat(web): wire master data routes and finish Plan 2"
```

---

## Plan 2 self-review

**Spec coverage**

| Spec area | Task |
| --- | --- |
| Offline store, expiry audit, seed parity | 1–2 |
| Audit + sync marks on every mutation, CSV exports | 3 |
| Row mappers, child tables, legacy table order | 4 |
| Full-cloud replace on first sign-in, meta_kv | 5 |
| Pull, merge with pending overlay, fresh-cloud keep-local | 6 |
| Store provider, hooks, sync status UI | 7 |
| Legacy component CSS, print roots, logo | 8 |
| Customers/brands/suppliers | 9 |
| Materials with supplier links | 10 |
| Master F/G 13-char editor + revision flows | 11 |
| Formula FFS editor with four tabs | 12 |
| Packaging FPS editor | 13 |
| BOM list/editor/print | 14 |
| Route wiring, verification, docs | 15 |

**Deferred by design (and where they land)**

- SKU Recode UI (`/recode`, Admin) ships in Plan 5; this plan implements the store method it will call.
- Full formula stability rollup lamps on F/G and BMR multi-parameter machine blocks: Production/QA plans.
- Automatic BOM explosion (BJ/batch scaling) and PPIC netting: PPIC plan.
- Users/settings/audit screens remain placeholders.

**Known deviations from the legacy UI**

- Packaging name lists (variants/container/machines) and steps use comma/newline text areas instead of the legacy add-row widgets; the stored shape is identical.
- Formula list omits the legacy pagination and expandable composition row; composition is visible in the editor.
- The sync engine now clears pending marks after a successful flush on every table (the legacy kept marks for tables missing from the schema). The Plan 1 schema contains all 12 tables, so this is safe and prevents endless retries.

**Type/name consistency**

- `StoreTable.key`/`store`/`fromRow`/`nest` used consistently by `rowsForStore`, `allTableRows` and `mergeCloud`.
- `markAll`, `setCloudEmpty`, `pendingMarks`, `pendingAuditCount` are produced in Task 5 and consumed in Task 6.
- `StoreApi` mutation names in this plan match the Task 3 "Produces" block.
- `emptyFormula/emptyLab/emptyStab/emptyMachine` live in `features/formulas/helpers.ts` and are the only constructors used by the editor.
