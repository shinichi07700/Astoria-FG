# Parity, Print Diffs, Cutover and Legacy Removal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the rewrite by porting the Dashboard, pinning the role matrix and print output against the legacy app, then cutting the site root over to the rewrite and retiring the legacy bundle.

**Architecture:** The rewrite (`web/`) already ships every module except the Dashboard. Plan 6 adds the Dashboard with its editorial "live briefing" styling, then verifies parity two ways: a mocked role-matrix e2e and a print harness that drives the legacy app (served statically from the repo root) and the rewrite against the same demo pipeline and diffs normalised `#print-area` text. Cutover flips the GitHub Pages assembly from "legacy root + web at /next/" to "web root + legacy at /legacy/", and legacy removal deletes `index.html` and `assets/` once the root has soaked.

**Tech Stack:** Vite 8, React 19, TypeScript strict, TanStack Router, Vitest + Testing Library, Playwright (mocked REST + a tiny no-dependency static server), GitHub Actions Pages, Deno Edge Function.

**Spec:** `docs/superpowers/specs/2026-12-07-mes-rewrite-stack.md` (stack decision) and the roadmap in `docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md` ("Plan 6 — Parity e2e, print diffs, cutover and legacy removal").

## Global Constraints

- No new npm dependencies; the legacy static server is a plain `node:http` script.
- No secrets in code or git. The legacy OCR token `1234567890` stays untouched; deployment only sets Supabase Edge Function secrets.
- Production writes only with explicit authorization. Plan 6 tasks 5–7 (cutover push, Edge Function deploy, legacy deletion) are checkpoints: prepare the change, then stop for the user's go-ahead.
- Push/deploy is separately scoped from commits. Never push without explicit confirmation.
- Warnings, toasts and header copy stay byte-identical to the legacy app.
- All UI e2e work stays against mocked REST; the live parity sweep is opt-in via env vars and must not write.
- `tsc -b` clean, oxlint 0 errors (baseline warnings allowed), unit + e2e green before every commit.

---

### Task 1: Dashboard stats helpers

**Files:**
- Create: `web/src/features/dashboard/stats.ts`
- Test: `web/tests/unit/dashboardStats.test.ts`

**Interfaces:**
- Produces:
  - `statusCounts(fgs: Fg[]): DashCounts` where `DashCounts = { Aktif: number; "Pending BPOM": number; "Non Aktif": number }`
  - `uniqueCodeCount(fgs: Fg[], key: "ffs" | "fps"): number`
  - `expiryWatch(fgs: Fg[], todayISO: string, limit?: number): WatchRow[]` with `WatchRow = { fg: Fg; days: number }`
  - `readiness(boms: Bom[], fgById: (id: string) => Fg | null, matMap: Record<string, Material>): ReadinessRow[]` with `ReadinessRow = { fg: Fg; units: number; constraint: Material | null }`
  - `zeroStock(materials: Material[]): Material[]`
  - `feedEntries(audit: AuditEntry[], canSee: (entity: string) => boolean, limit?: number): AuditEntry[]`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { emptyFormula } from "../../src/features/formulas/helpers";
import { expiryWatch, feedEntries, readiness, statusCounts, uniqueCodeCount, zeroStock } from "../../src/features/dashboard/stats";
import type { AuditEntry, Bom, Fg, Material } from "../../src/lib/store/types";

function fg(code: string, status: string, ffs: string, fps: string, exp: string): Fg {
  return {
    id: code, ffs, fps, deskripsi: code, brandId: "B", formulaId: ffs, packagingId: fps,
    app: "SK", form: "LQ", seq: 1, sizeLetter: "A", nettoMl: 100, rev: 1,
    legacyCode: "", kodeNA: "NA1", tglExpire: exp, discontinue: false,
    diubahOleh: "", waktuUpdate: "", kodeFG: code, status,
  };
}
function mat(code: string, stockQty: number, unit = "gr"): Material {
  return { code, name: code, category: "RM-INT", unit, stockQty, stocked: true, supplier: "", supplierId: "", moq: 0, leadDays: 0, supplierLinks: [] };
}
function bom(id: string, fgId: string, items: Bom["items"]): Bom {
  return {
    id, noBom: id, fgId, revision: 0, mulaiBerlaku: "", customer: "", noCustomer: "",
    bulkCode: "", batchSize: "", batchYield: 0, status: "Aktif", formulaId: "", packagingId: "",
    customerId: "", items,
  };
}

const FGS = [
  fg("A", "Aktif", "F1", "P1", "2026-12-20"),
  fg("B", "Aktif", "F1", "P2", ""),
  fg("C", "Pending BPOM", "F2", "P1", "2027-01-10"),
  fg("D", "Non Aktif", "F3", "P2", "2026-12-01"),
];

describe("dashboard stats", () => {
  it("counts each status and unique formula/kemas codes", () => {
    expect(statusCounts(FGS)).toEqual({ Aktif: 2, "Pending BPOM": 1, "Non Aktif": 1 });
    expect(uniqueCodeCount(FGS, "ffs")).toBe(3);
    expect(uniqueCodeCount(FGS, "fps")).toBe(2);
  });

  it("orders expiry watch by urgency and skips empty dates", () => {
    const rows = expiryWatch(FGS, "2026-12-08");
    expect(rows.map((r) => r.fg.kodeFG)).toEqual(["D", "A", "C"]);
    expect(rows[0].days).toBe(-7);
    expect(rows[1].days).toBe(12);
  });

  it("bounds readiness by the binding material and ignores missing ones", () => {
    const mats = { "RM-1": mat("RM-1", 1000), "RM-2": mat("RM-2", 500) };
    const rows = readiness(
      [bom("B1", "A", [
        { section: "FORMULA", materialCode: "RM-1", qtyPerUnit: 2, qtyPerBatch: 0, unit: "gr", supportedBy: "", lossPct: 0, pct: 0, note: "" },
        { section: "FORMULA", materialCode: "RM-2", qtyPerUnit: 3, qtyPerBatch: 0, unit: "gr", supportedBy: "", lossPct: 10, pct: 0, note: "" },
        { section: "KEMAS", materialCode: "MISSING", qtyPerUnit: 1, qtyPerBatch: 0, unit: "pcs", supportedBy: "", lossPct: 0, pct: 0, note: "" },
      ])],
      (id) => FGS.find((f) => f.kodeFG === id) ?? null,
      mats,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].units).toBe(151);
    expect(rows[0].constraint?.code).toBe("RM-2");
  });

  it("lists zero-stock materials and filters the feed by visibility", () => {
    expect(zeroStock([mat("X", 0), mat("Y", 4)]).map((m) => m.code)).toEqual(["X"]);
    const audit: AuditEntry[] = [
      { ts: "2026-12-08 09:00:00", user: "u", role: "Admin", action: "UPDATE", entity: "Sales Order", detail: "SO" },
      { ts: "2026-12-08 08:00:00", user: "u", role: "Admin", action: "CREATE", entity: "Master F/G", detail: "FG" },
    ];
    expect(feedEntries(audit, (e) => e === "Master F/G").map((a) => a.detail)).toEqual(["FG"]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd web && npx vitest --run tests/unit/dashboardStats.test.ts`
Expected: FAIL — module `stats.ts` does not exist.

- [ ] **Step 3: Implement `stats.ts`** (verbatim legacy math)

```ts
import { Engine } from "../../lib/engine";
import type { AuditEntry, Bom, Fg, Material } from "../../lib/store/types";

export interface DashCounts { Aktif: number; "Pending BPOM": number; "Non Aktif": number }
export interface WatchRow { fg: Fg; days: number }
export interface ReadinessRow { fg: Fg; units: number; constraint: Material | null }

export function statusCounts(fgs: Fg[]): DashCounts {
  const counts: DashCounts = { Aktif: 0, "Pending BPOM": 0, "Non Aktif": 0 };
  fgs.forEach((f) => { counts[f.status as keyof DashCounts] = (counts[f.status as keyof DashCounts] || 0) + 1; });
  return counts;
}
export function uniqueCodeCount(fgs: Fg[], key: "ffs" | "fps"): number {
  const seen: Record<string, 1> = {};
  fgs.forEach((f) => { if (f[key]) seen[f[key]] = 1; });
  return Object.keys(seen).length;
}
export function expiryWatch(fgs: Fg[], todayISO: string, limit = 6): WatchRow[] {
  const today = Engine.parseDate(todayISO)?.getTime() ?? 0;
  return fgs
    .filter((f) => f.tglExpire && Engine.parseDate(f.tglExpire))
    .map((f) => ({ fg: f, days: Math.floor(((Engine.parseDate(f.tglExpire)?.getTime() ?? 0) - today) / 86400000) }))
    .sort((a, b) => a.days - b.days)
    .slice(0, limit);
}
export function readiness(boms: Bom[], fgById: (id: string) => Fg | null, matMap: Record<string, Material>): ReadinessRow[] {
  const rows: ReadinessRow[] = [];
  boms.forEach((b) => {
    const fg = fgById(b.fgId);
    if (!fg) return;
    let cap = Infinity;
    let constraint: Material | null = null;
    b.items.forEach((it) => {
      const m = matMap[it.materialCode];
      if (!m) return;
      const per = (Number(it.qtyPerUnit) || 0) * (1 + (Number(it.lossPct) || 0) / 100);
      if (per <= 0) return;
      const units = Math.floor((Number(m.stockQty) || 0) / per);
      if (units < cap) { cap = units; constraint = m; }
    });
    rows.push({ fg, units: cap === Infinity ? 0 : cap, constraint });
  });
  return rows;
}
export function zeroStock(materials: Material[]): Material[] {
  return materials.filter((m) => (Number(m.stockQty) || 0) <= 0);
}
export function feedEntries(audit: AuditEntry[], canSee: (entity: string) => boolean, limit = 6): AuditEntry[] {
  return audit.filter((a) => canSee(a.entity)).slice(0, limit);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd web && npx vitest --run tests/unit/dashboardStats.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add web/src/features/dashboard/stats.ts web/tests/unit/dashboardStats.test.ts
git commit -m "feat(web): dashboard stats helpers"
```

---

### Task 2: Dashboard page, styles and route

**Files:**
- Create: `web/src/features/dashboard/DashboardPage.tsx`
- Create: `web/src/features/dashboard/dashboard.css`
- Modify: `web/src/routes/router.tsx` (import + `dashboard: DashboardPage` in `PAGES`)
- Test: covered by Task 3 e2e (`.dash-hero`, tile navigation)

**Interfaces:**
- Consumes: `useDb`, `useSession`, `useNavigate`, `createRbac(role)`, `Engine`, helpers from Task 1.
- Produces: `DashboardPage` (no props) rendering the five legacy sections in order: hero, quick tiles, watchlist + readiness, warehouse alerts + activity feed.

- [ ] **Step 1: Port the markup verbatim in React**

Hero: kicker `Master List Finish Good · live briefing`, big total, sub `finish-good SKUs built from <b>{formulas}</b> formula codes and <b>{kemas}</b> kemas codes, with <b>{boms}</b> BOM on file`, date line `Intl.DateTimeFormat("en-GB", { weekday:"long", day:"numeric", month:"long", year:"numeric", timeZone:"Asia/Jakarta" })` + `{Engine.nowWIB().slice(11,16)} WIB · {role} on desk`; SVG donut with the same segment math (`r=46`, dasharray fractions per status, `rotate(-90deg)`), centre `{pctAktif}%` / `aktif`; legend rows and the three `hstat` meters with `STATUS_COLORS = { Aktif:"#9fe8c7", "Pending BPOM":"#ffd98a", "Non Aktif":"#ffc2c6" }`.

Tiles (Admin/editors use `rbac.canEditFG()`; the legacy page has exactly three):
- `+` / `New F/G SKU` / `formula + kemas + regulatory fields` → `/fg` (read-only role: `≡` / `Browse Master F/G` / `view the SKU list & copy codes`)
- `≡` / `Build a BOM` / `complete formula & kemas material list` → `/bom`
- `→` / `Simulate an order` / `explode BOM into MR / PR` → `/sim`

Panels:
- `BPOM & expiry watchlist` — sub `Every NA registration ordered by urgency - red ≤ 30 days, amber inside the {warn}-day window, green beyond`; chip text `EXP` when negative else `{days}d`; classes `crit` ≤ 30, `warn` ≤ warn, else `ok`; empty `No NA registration carries an expiry date yet.`
- `PPIC readiness` — sub `How many pieces each BOM can build from stock on hand right now`; `≈ {units.toLocaleString("en-US")} pcs`; meter width `min(100, round(units / max(1000, units) * 100))`; constraint text `from current warehouse stock · binding constraint: <b>{name}</b> (on hand {fmtNum(stockQty)} {unit})`; empty `No BOM yet - readiness cannot be projected.`
- `Warehouse alerts` — sub `Zero-stock items block the next production run`; chips `{code} · {name}`; empty `Warehouse covers every stocked material - no zero-stock line.`
- `Activity feed` — sub `Latest changes captured across all modules` (Admin) / `Latest activity relevant to {role}`; six `feedEntries` filtered with `rbac.canSeeActivity`; empty `No activity recorded yet for your role.`

- [ ] **Step 2: Port the CSS** into `dashboard.css` from `assets/css/app.css` lines 505–694 (hero, donut, legend, hstat, meter, tiles, grid, panel, watch, days-chip, read-row, alert-chip, ok-note, feed) plus the `.empty` rule (lines 470–475) and the two responsive blocks (696–701, 738). Scope nothing; class names match the legacy HTML.

- [ ] **Step 3: Register the page**

```ts
import { DashboardPage } from "../features/dashboard/DashboardPage";
// PAGES
  dashboard: DashboardPage,
```

- [ ] **Step 4: Verify**

```bash
cd web && npx tsc -b && npx oxlint src && npx vitest --run
```

- [ ] **Step 5: Commit**

```bash
git add web/src/features/dashboard/DashboardPage.tsx web/src/features/dashboard/dashboard.css web/src/routes/router.tsx
git commit -m "feat(web): dashboard parity page"
```

---

### Task 3: Role matrix and dashboard e2e

**Files:**
- Create: `web/tests/e2e/roleMatrix.mock.spec.ts`
- Modify: `web/tests/e2e/settings.mock.spec.ts` only if the shared helper is extracted (optional; duplicate the small `mockCloud` helper to keep specs independent)

- [ ] **Step 1: Write the spec**

Cases (all against the mocked cloud):
1. **Admin dashboard** — `/dashboard`: `.hero-total` shows `16`; three `.dash-tile`; the watchlist's first row (earliest expiry) is `SKDLPLS002A01`; clicking `+ New F/G SKU` lands on `/fg`.
2. **PPIC** — nav has no `Settings & Data`, `Master User`, `SKU Recode`; direct `/settings` shows `This page is restricted to Admin.`; dashboard still renders; `/fg` has no `New F/G` button (read-only).
3. **Marketing** — same nav absence; `/formulas` has no `New formula` button; dashboard feed shows the seed `CREATE Master F/G` entry.
4. **QA** — `/users` guard message.
5. **Warehouse** — dashboard renders with the three tiles.

Pattern per role: `state.role = role; await page.goto(path)` (full reload re-reads the profile), as in the existing users test.

- [ ] **Step 2: Run it**

Run: `cd web && npx playwright test tests/e2e/roleMatrix.mock.spec.ts --reporter=line`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add web/tests/e2e/roleMatrix.mock.spec.ts
git commit -m "test(web): role matrix and dashboard e2e"
```

---

### Task 4: Legacy-vs-rewrite print diffs

**Files:**
- Create: `web/tests/e2e/serve-static.mjs` (no-dependency static server for the legacy app)
- Create: `web/tests/e2e/printNormalize.ts` (pure normaliser shared by spec + unit test)
- Create: `web/tests/e2e/printParity.mock.spec.ts`
- Create: `web/tests/unit/printNormalize.test.ts`
- Modify: `web/playwright.config.ts` (second `webServer` entry)
- Modify: `web/tests/e2e/settings.mock.spec.ts` if needed to reuse its mock helper (keep duplication)

**Interfaces:**
- Produces: `normalizePrint(text: string): string` — collapses whitespace, drops ISO/WIB timestamps, and drops the `generated … by …` document foot segment so the two apps' differing acting users never cause a false diff.

- [ ] **Step 1: Normaliser test**

```ts
import { describe, expect, it } from "vitest";
import { normalizePrint } from "../e2e/printNormalize";

describe("normalizePrint", () => {
  it("collapses whitespace and strips timestamps and the generated foot", () => {
    const a = "No BOM\t01/020/BoM/VII/2026\n\nMulai 2026-12-08\nPT ASTORIA PRIMA - generated 2026-12-08 09:00 WIB by PPIC Demo";
    const b = "No BOM 01/020/BoM/VII/2026 Mulai 2026-12-08 PT ASTORIA PRIMA - generated 2026-12-08 09:15 WIB by test.admin@astoriaprima.com";
    expect(normalizePrint(a)).toBe(normalizePrint(b));
  });
  it("keeps meaningful numbers apart", () => {
    expect(normalizePrint("Qty 103 kg")).not.toBe(normalizePrint("Qty 130 kg"));
  });
});
```

Run: `cd web && npx vitest --run tests/unit/printNormalize.test.ts` → FAIL (module missing).

- [ ] **Step 2: Implement `normalizePrint`**

```ts
export function normalizePrint(text: string): string {
  return String(text ?? "")
    .replace(/PT ASTORIA PRIMA\s*-\s*generated[\s\S]*$/i, "PT ASTORIA PRIMA")
    .replace(/\b\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?\b/g, "TIMESTAMP")
    .replace(/\s+/g, " ")
    .trim();
}
```

Run again → PASS.

- [ ] **Step 3: Static server** (`tests/e2e/serve-static.mjs`)

```js
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const root = process.argv[2];
const port = Number(process.argv[3] || 4174);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };

createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  let file = normalize(join(root, url)).replace(/\\/g, "/");
  if (!file.startsWith(root.replace(/\\/g, "/"))) { res.writeHead(403).end(); return; }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) { res.writeHead(404).end("not found"); return; }
  res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log("static " + root + " on " + port));
```

- [ ] **Step 4: Playwright config** — add the legacy server

```ts
webServer: [
  { command: "npm run dev -- --port 4173", url: "http://localhost:4173", reuseExistingServer: !process.env.CI,
    env: { VITE_SUPABASE_URL: "http://127.0.0.1:54321", VITE_SUPABASE_ANON_KEY: "test-anon-key" } },
  { command: "node tests/e2e/serve-static.mjs .. 4174", url: "http://localhost:4174/index.html", reuseExistingServer: !process.env.CI },
],
```

- [ ] **Step 5: Parity spec** — BOM, PO, pick list, tag

Legacy page (`http://localhost:4174/index.html`): abort `**/supabase.co/**`, stub `window.print`, set `Store.get().meta.user.role = "Admin"; Store.save();`, run `DemoSeed.build()`, then for each doc call the exposed printer and read `#print-area`:

```ts
const docs = {
  bom: `ViewsBom.printBOM(Store.get().boms[0])`,
  po: `ViewsPurchasing.printPO(Store.get().purchaseOrders[0].noPo)`,
  pick: `ViewsWarehouse.printStaging(Store.get().stagings[0].stagingNo)`,
  tag: `ViewsWarehouse.printTag(Store.get().stagings[0])`,
};
```

Web page: `mockCloud`, `/settings` → Load demo pipeline, then click through `/bom` → first `Print`; `/purchasing` → first `Print PO`; `/warehouse` → first `Pick list`, first `Tag (FR-PP-10)`; read `#print-area` innerText after each click.

Assert `normalizePrint(webText)` equals `normalizePrint(legacyText)` per doc. If a benign string diverges (e.g. legacy user role embedded in a body line), extend `normalizePrint` with the narrowest rule and add a unit case — never loosen the whole comparison.

- [ ] **Step 6: Run it**

Run: `cd web && npx playwright test tests/e2e/printParity.mock.spec.ts --reporter=line`
Expected: PASS for all four documents.

- [ ] **Step 7: Commit**

```bash
git add web/tests/e2e/serve-static.mjs web/tests/e2e/printNormalize.ts web/tests/e2e/printParity.mock.spec.ts web/tests/unit/printNormalize.test.ts web/playwright.config.ts
git commit -m "test(web): legacy-vs-rewrite print parity harness"
```

---

### Task 5: Cutover (CHECKPOINT — needs explicit go-ahead before push)

**Files:**
- Modify: `.github/workflows/web.yml`
- Create: `web/public/404.html` (SPA deep-link fallback) or an assembly step that copies `dist/index.html` to `_site/404.html`

- [x] **Step 1: Flip the build base and assembly** (shipped as `0c82da8`)

```yaml
      - name: Build cutover root
        env:
          VITE_SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          VITE_SUPABASE_ANON_KEY: ${{ secrets.SUPABASE_ANON_KEY }}
        run: npm run build -- --base="/${{ github.event.repository.name }}/"
      - name: Assemble site (rewrite root + legacy at /legacy/)
        working-directory: .
        run: |
          mkdir -p _site/legacy
          cp -r web/dist/* _site/
          cp web/dist/index.html _site/404.html
          cp index.html _site/legacy/
          cp -r assets _site/legacy/
```

- [x] **Step 2: Verify locally** with `npm run build -- --base=/FG/` + `npx vite preview --base /FG/`, and load `/FG/legacy/index.html` from the assembled `_site`.

- [x] **Step 3: STOP.** Present the workflow diff and the assembled-site check to the user. Push only after explicit approval; watch the Pages run and smoke-test the root sign-in, a deep link (e.g. `/FG/settings`), and `/FG/legacy/`.

- [x] **Step 4: Commit after approval**

```bash
git add .github/workflows/web.yml
git commit -m "ci: serve the rewrite at the site root (legacy at /legacy/)"
```

---

### Task 6: Edge Function deployment (CHECKPOINT — production change)

- [x] **Step 1:** Set the secrets on project `txruugumfhnnqimvrmsp`: `N8N_OCR_URL`, `N8N_OCR_LAB_URL`, `N8N_OCR_STAB_URL`, `N8N_OCR_MACHINE_URL`, `N8N_OCR_TOKEN`, `APP_ORIGIN`.
- [x] **Step 2:** `supabase functions deploy formula-ocr` (code already hosts the `x-ocr-kind` routing and CORS header).
- [x] **Step 3:** Smoke-test each kind from the browser import button; confirm no token or webhook URL appears in client code or responses. (2026-12-08: function endpoint tested with a real user JWT - formula 200 end-to-end; lab/stab/machine route to their upstreams but n8n returns 404 "not registered" until those workflows exist; 401 without auth; CORS pinned to the Pages origin; web bundle carries no token/URL.)
- [x] **Step 4:** STOP after deploy; report the smoke results. Rotation of the legacy `1234567890` token is a separate user decision.

---

### Task 7: Legacy removal (CHECKPOINT — destructive, after soak)

**Files:** Delete `index.html`, `assets/` (js, css, seed), `integrations/` only if fully migrated, and the Task 4 parity harness (server, spec, normaliser) plus the second `webServer` entry.

- [ ] **Step 1:** Only after the cutover root has run in production for an agreed soak (at least one full working day with no rollback request).
- [ ] **Step 2:** Remove the parity harness first (it depends on the legacy tree), run the full gate, commit.
- [ ] **Step 3:** Delete the legacy tree in a dedicated commit; grep the repo for `assets/js/` references (README, docs, workflows) and update them.
- [ ] **Step 4:** Final gate and report.

---

### Task 8: Completion note and final gate

- [ ] **Step 1:** Append to `docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md`:

```markdown
- Plan 6 (Parity e2e, print diffs, cutover, legacy removal) complete on 2026-12-08: dashboard port with legacy briefing layout, role-matrix e2e, legacy-vs-rewrite print diff harness (BOM / PO / pick list / tag), Pages cutover prepared for the rewrite root with the legacy app at /legacy/, Edge Function deploy checklist, legacy removal staged behind a production soak.
```

- [ ] **Step 2: Full gate**

```bash
cd web
npx vitest --run
npx tsc -b
npx oxlint src
npx playwright test
npm run build
```

- [ ] **Step 3: Commit** (only tasks actually executed; tasks 5–7 commit separately when approved)

```bash
git add docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md
git commit -m "docs: mark Plan 6 parity work complete"
```

---

## Self-Review Notes

- Spec coverage: dashboard (Tasks 1–2), role matrix against mocked data (Task 3), print diffs (Task 4), cutover (Task 5), Edge Function deploy deferred from Plan 5 (Task 6), legacy removal (Task 7). Live-data role sweep stays opt-in and is deliberately not automated here.
- Type consistency: stats helpers consume the existing `Fg`, `Bom`, `Material`, `AuditEntry` shapes; `canSeeActivity` is the RBAC function used by the feed (not `DASH_ENTITIES` directly).
- No placeholders: every step carries the code or the exact command; the only open decisions are the explicit production checkpoints.
