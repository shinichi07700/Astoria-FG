# MES Rewrite — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the deployable `web/` Vite SPA skeleton with auth, role-filtered shell, ported RBAC/idle/sync cores, and the n8n OCR proxy — ready for feature-by-feature parity work.

> **Revision 2026-12-07 (user decision):** the staging project is dropped — there is no real business data in the database yet, so the rewrite targets production (`txruugumfhnnqimvrmsp`) directly. Migrations 015–019 were applied to production on 2026-12-07; 020 was already applied. The preview at `/next/` therefore points at production; that is accepted until cutover.

> **Revision 2026-12-07 (key rotation):** the project moved to asymmetric JWT signing keys and the legacy HS256 anon key was revoked, which briefly broke the live app. The publishable key (`sb_publishable_…`) now lives in `assets/js/supabase-config.js` and `web/.env.local`. GitHub secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable) and `SUPABASE_PROJECT_REF` are set; `SUPABASE_ACCESS_TOKEN` is deliberately **not** set — an account-wide PAT in a public repo's secrets is not worth it, so the type-drift check stays skipped until a fine-grained token exists. Pages was switched to `build_type: workflow`, and the first Actions deploy went green with the preview at `/next/`.

**Architecture:** New `web/` Vite + React 19 + TS app in this repo, served as a GitHub Pages preview at `<base>/next/` while the vanilla app stays at the root. Supabase access stays direct (PostgREST + RLS). The offline-first sync core is ported behind small injectable interfaces so it can be tested without a network. This plan covers foundation only; feature modules and print documents follow in Plan 2+.

**Tech Stack:** Vite, React 19, TypeScript 5 (strict), TanStack Router, TanStack Query, supabase-js v2, Vitest + Testing Library, Playwright, plain CSS tokens, Supabase Edge Functions (Deno), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-07-astoria-mes-rewrite-stack-refresh-design.md`

## Global Constraints

- Node ≥ 20 (repo runs Node 24); npm; Git Bash on Windows.
- No Next.js, no Tailwind, no realtime subscriptions, no Go/Rust.
- UI copy in English; keep the rose/cream brand tokens exactly: `--accent #b12024`, `--bg #f9f6f6`, `--card #ffffff`, `--radius 14px`.
- **Never modify `assets/js/rbac.js`** — `tools/gen-rls.js` reads it to generate migrations 008/013. The TS port mirrors it; a parity test enforces no drift.
- Schema work runs directly on production (`txruugumfhnnqimvrmsp`) per the 2026-12-07 revision above; take a full backup (`supabase db dump`) before any destructive migration.
- Supabase URL/anon key come from build-time env (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`); no secrets committed.
- The rewrite requires a signed-in cloud session. The legacy "local-only, no account" mode is **not** carried forward (flagged for the Settings parity task).
- Commit message prefix for this work: `Web: ...`.

### Plan 1 scope boundary

In scope: target database setup, `web/` scaffold, tokens + shell, Supabase client + generated types, RBAC port, idle-session port, sync-engine core, login/session/guards, OCR Edge Function, CI + preview deploy.

Out of scope (later plans): the local Store port with entity mutators, table row mappers, every feature page, print documents, Settings/users/audit/recode parity, E2E role matrix against real data, cutover.

---

### Task 1: Prepare the target Supabase project (production, no staging)

**Files:** none in repo (ops task). Values go to GitHub secrets and `web/.env.local` (gitignored).

**Interfaces:**
- Produces: project ref, URL, anon key, service-role key, 11 confirmed test accounts (`test.<role>@astoriaprima.com` / `Test1234!`).

- [x] **Step 1: Project** — production project `txruugumfhnnqimvrmsp` is the target (staging dropped 2026-12-07 by user decision; no real data yet). Keys in Project Settings → API.

- [x] **Step 2: Apply the pending migrations** — done 2026-12-07 through the session pooler (`aws-0-ap-northeast-1.pooler.supabase.com:5432`) with the Supabase Root 2021 CA pinned:

1. `supabase/migrations/015_audit_prune.sql` — applied
2. `supabase/migrations/016_formula_product_name_variant.sql` — applied
3. `supabase/migrations/017_formula_submodules.sql` — applied
4. `supabase/migrations/018_ffs_fps_spec_model.sql` — applied
5. `supabase/migrations/019_audit_retention_2y.sql` — applied
6. `supabase/migrations/020_sku_codification.sql` — already applied earlier; **do not re-run** (its trigger/policy statements are unguarded)

- [x] **Step 3: Verify the schema** (verified 2026-12-07 via PostgREST with the anon key)

```sql
select table_name from information_schema.tables
 where table_schema = 'public'
   and table_name in ('profiles','fg_master','bom_lines','m_brand','audit_log',
                      'm_formula_lab','m_formula_stab','m_formula_machine')
 order by 1;

select table_name, column_name from information_schema.columns
 where (table_name = 'fg_master'  and column_name in ('legacy_code','brand_id'))
    or (table_name = 'm_formula'  and column_name in ('product_name','variant','pdr_no','dosage_form'))
    or (table_name = 'm_packaging' and column_name in ('product_name','container','revisi'))
 order by 1, 2;
```

Expected: all 8 tables exist; 9 column rows return (`dosage_form` belongs to `m_formula`, not `fg_master` — the original query in this plan was wrong).

- [ ] **Step 4: Create the 11 test accounts**

In PowerShell from the repo root, with the production service_role key (the profiles table is currently empty of test accounts; existing staff accounts are untouched):

```powershell
$env:SUPABASE_URL = "https://txruugumfhnnqimvrmsp.supabase.co"
$env:SUPABASE_SERVICE_KEY = "<production service_role key>"
$users = @(
  @{ E = "test.admin@astoriaprima.com";      R = "Admin" },
  @{ E = "test.rnd.formula@astoriaprima.com"; R = "RND Formula" },
  @{ E = "test.rnd.kemas@astoriaprima.com";   R = "RND Kemas" },
  @{ E = "test.regulatory@astoriaprima.com";  R = "Regulatory" },
  @{ E = "test.marketing@astoriaprima.com";   R = "Marketing" },
  @{ E = "test.ppic@astoriaprima.com";        R = "PPIC" },
  @{ E = "test.purchasing@astoriaprima.com";  R = "Purchasing" },
  @{ E = "test.warehouse@astoriaprima.com";   R = "Warehouse" },
  @{ E = "test.production@astoriaprima.com";  R = "Production" },
  @{ E = "test.qa@astoriaprima.com";          R = "QA" },
  @{ E = "test.finance@astoriaprima.com";     R = "Finance" }
)
foreach ($u in $users) {
  & .\supabase\create-user.ps1 -Email $u.E -Name ("Test " + $u.R) -Role $u.R -Password "Test1234!"
}
```

- [ ] **Step 5: Verify accounts and roles**

```sql
select p.email, p.role from public.profiles p order by p.role;
```

Expected: 11 rows, one per role.

- [ ] **Step 6: Record secrets (used in Task 10)**

GitHub repo → Settings → Secrets and variables → Actions. Add:

- `SUPABASE_URL` — `https://txruugumfhnnqimvrmsp.supabase.co`
- `SUPABASE_ANON_KEY`
- `SUPABASE_PROJECT_REF` — `txruugumfhnnqimvrmsp`
- `SUPABASE_ACCESS_TOKEN` (Supabase Dashboard → Account → Access Tokens)

Write `web/.env.local` locally (created in Task 4):

```
VITE_SUPABASE_URL=https://txruugumfhnnqimvrmsp.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

No commit for this task.

---

### Task 2: Scaffold `web/` with Vite, React, TypeScript, and test harnesses

**Files:**
- Create: `web/` (whole Vite project)
- Modify: `web/vite.config.ts`, `web/package.json`, `web/tsconfig.app.json`
- Create: `web/tests/setup.ts`, `web/tests/unit/app.test.tsx`, `web/tests/e2e/smoke.spec.ts`, `web/playwright.config.ts`
- Create/modify: `web/.gitignore`

**Interfaces:**
- Produces: `npm run dev | build | preview | test | test:e2e | typecheck` scripts inside `web/`; `<App />` root component.

- [ ] **Step 1: Scaffold and install**

```bash
cd "G:/My Drive/Qoder/Astoria/FG"
npm create vite@latest web -- --template react-ts
cd web
npm install
npm install @tanstack/react-router @tanstack/react-query @supabase/supabase-js
npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom @playwright/test @types/node
npx playwright install chromium
```

- [ ] **Step 2: Write the failing render test**

`web/tests/unit/app.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "../../src/App";

describe("App", () => {
  it("renders the suite name", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Astoria MES" })).toBeTruthy();
  });
});
```

`web/tests/setup.ts`:

```ts
import "@testing-library/jest-dom/vitest";
```

- [ ] **Step 3: Run the test and verify it fails**

Run: `npm test -- --run`
Expected: FAIL — no heading "Astoria MES" (scaffold renders the Vite demo).

- [ ] **Step 4: Replace the scaffold App and add config**

`web/src/App.tsx`:

```tsx
export default function App() {
  return (
    <main>
      <h1>Astoria MES</h1>
      <p>Manufacturing execution suite</p>
    </main>
  );
}
```

`web/vite.config.ts`:

```ts
/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: "./tests/setup.ts",
    include: ["tests/unit/**/*.test.{ts,tsx}"],
  },
});
```

`web/package.json` scripts:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "test": "vitest",
    "test:e2e": "playwright test",
    "typecheck": "tsc -b",
    "gen:types": "bash scripts/gen-types.sh"
  }
}
```

`web/playwright.config.ts`:

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL: "http://localhost:4173" },
  webServer: {
    command: "npm run dev -- --port 4173",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    env: {
      VITE_SUPABASE_URL: "http://127.0.0.1:54321",
      VITE_SUPABASE_ANON_KEY: "test-anon-key",
    },
  },
});
```

`web/tests/e2e/smoke.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

test("boots the suite", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Astoria MES" })).toBeVisible();
});
```

`web/.gitignore` (append):

```
node_modules
dist
.env.local
test-results
playwright-report
```

- [ ] **Step 5: Verify tests and build**

Run: `npm test -- --run`
Expected: PASS (1 test).
Run: `npm run typecheck`
Expected: exit 0.
Run: `npm run test:e2e`
Expected: 1 passed (Chromium).
Run: `npm run build -- --base=/next/`
Expected: build succeeds; `dist/index.html` asset URLs start with `/next/`.

- [ ] **Step 6: Commit**

```bash
cd "G:/My Drive/Qoder/Astoria/FG"
git add web
git commit -m "Web: scaffold Vite React TS app with vitest and playwright"
```

---

### Task 3: Brand tokens, app shell, and role-filtered navigation

**Files:**
- Create: `web/src/ui/tokens.css`, `web/src/ui/shell/AppShell.tsx`, `web/src/ui/shell/Sidenav.tsx`, `web/src/ui/shell/nav.ts`
- Modify: `web/src/main.tsx`, `web/src/App.tsx`
- Test: `web/tests/unit/shell.test.tsx`

**Interfaces:**
- Produces:
  - `NAV: NavItem[]` where `NavItem = { id: NavId; label: string; group: string }`
  - `NavId` union of `"dashboard" | "fg" | "materials" | "customers" | "brands" | "suppliers" | "formulas" | "packagings" | "so" | "bom" | "ppic" | "sim" | "requests" | "purchasing" | "warehouse" | "logistics" | "production" | "qa" | "recode" | "audit" | "users" | "settings"`
  - `canOpenNav(id: NavId, role: string): boolean`
  - `<AppShell role={string} current={NavId} onNavigate={(id: NavId) => void}>{children}</AppShell>`

- [ ] **Step 1: Write the failing shell test**

`web/tests/unit/shell.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "../../src/ui/shell/AppShell";
import { canOpenNav } from "../../src/ui/shell/nav";

describe("role-filtered navigation", () => {
  it("shows control pages to Admin only", () => {
    expect(canOpenNav("settings", "Admin")).toBe(true);
    expect(canOpenNav("users", "Admin")).toBe(true);
    expect(canOpenNav("recode", "Admin")).toBe(true);
    expect(canOpenNav("settings", "PPIC")).toBe(false);
    expect(canOpenNav("users", "PPIC")).toBe(false);
    expect(canOpenNav("recode", "PPIC")).toBe(false);
  });

  it("renders Admin control entries and hides them for PPIC", () => {
    const { rerender } = render(
      <AppShell role="Admin" current="dashboard" onNavigate={vi.fn()}>view</AppShell>,
    );
    expect(screen.getByRole("button", { name: "Settings & Data" })).toBeTruthy();
    rerender(
      <AppShell role="PPIC" current="dashboard" onNavigate={vi.fn()}>view</AppShell>,
    );
    expect(screen.queryByRole("button", { name: "Settings & Data" })).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- --run tests/unit/shell.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement nav config and shell**

`web/src/ui/shell/nav.ts`:

```ts
export const NAV = [
  { id: "dashboard", label: "Dashboard", group: "Overview" },
  { id: "fg", label: "Master F/G", group: "Master Data" },
  { id: "materials", label: "Master Material", group: "Master Data" },
  { id: "customers", label: "Master Customer", group: "Master Data" },
  { id: "brands", label: "Master Brand", group: "Master Data" },
  { id: "suppliers", label: "Master Supplier", group: "Master Data" },
  { id: "formulas", label: "Master Formula", group: "Master Data" },
  { id: "packagings", label: "Master Packaging", group: "Master Data" },
  { id: "so", label: "Sales Order", group: "Sales" },
  { id: "bom", label: "Bill of Material", group: "PPIC" },
  { id: "ppic", label: "PPIC Netting", group: "PPIC" },
  { id: "sim", label: "Order Simulation", group: "PPIC" },
  { id: "requests", label: "MR / PR Documents", group: "PPIC" },
  { id: "purchasing", label: "Purchasing", group: "Supply Chain" },
  { id: "warehouse", label: "Warehouse / Stock", group: "Supply Chain" },
  { id: "logistics", label: "FG & Logistics", group: "Supply Chain" },
  { id: "production", label: "Production", group: "Production" },
  { id: "qa", label: "QA / QC", group: "Production" },
  { id: "recode", label: "SKU Recode", group: "Control" },
  { id: "audit", label: "Audit Log", group: "Control" },
  { id: "users", label: "Master User", group: "Control" },
  { id: "settings", label: "Settings & Data", group: "Control" },
] as const;

export type NavItem = (typeof NAV)[number];
export type NavId = NavItem["id"];

export function canOpenNav(id: NavId, role: string): boolean {
  if (id === "settings" || id === "users" || id === "recode") return role === "Admin";
  return true;
}
```

`web/src/ui/shell/AppShell.tsx`:

```tsx
import type { ReactNode } from "react";
import { canOpenNav, NAV, type NavId } from "./nav";
import "./shell.css";

export function AppShell(props: {
  role: string;
  current: NavId;
  onNavigate: (id: NavId) => void;
  children: ReactNode;
}) {
  const items = NAV.filter((n) => canOpenNav(n.id, props.role));
  let lastGroup = "";
  return (
    <div className="shell">
      <nav className="shell__nav" aria-label="Main">
        {items.map((n) => {
          const showGroup = n.group !== lastGroup;
          lastGroup = n.group;
          return (
            <div key={n.id}>
              {showGroup && <div className="nav-group-label">{n.group}</div>}
              <button
                type="button"
                className={"nav-btn" + (props.current === n.id ? " nav-btn--active" : "")}
                onClick={() => props.onNavigate(n.id)}
              >
                {n.label}
              </button>
            </div>
          );
        })}
      </nav>
      <div className="shell__view">{props.children}</div>
    </div>
  );
}
```

`web/src/ui/shell/shell.css`:

```css
.shell { display: grid; grid-template-columns: 232px 1fr; min-height: 100vh; background: var(--bg); }
.shell__nav { background: var(--card); border-right: 1px solid var(--line); padding: 16px 10px; }
.shell__view { padding: 24px; }
.nav-group-label { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--faint); margin: 16px 10px 6px; }
.nav-btn { display: block; width: 100%; text-align: left; border: 0; background: transparent; padding: 9px 10px; border-radius: 8px; color: var(--ink); font-size: 13px; cursor: pointer; }
.nav-btn:hover { background: var(--accent-soft); }
.nav-btn--active { background: var(--accent-soft); color: var(--accent-dark); font-weight: 600; }
```

- [ ] **Step 4: Add tokens and wire main**

`web/src/ui/tokens.css` (exact legacy values):

```css
:root {
  --ink: #404041;
  --muted: #6d6d6e;
  --faint: #919191;
  --line: #efe3e3;
  --line-strong: #e2cdce;
  --bg: #f9f6f6;
  --card: #ffffff;
  --accent: #b12024;
  --accent-dark: #8f1a1e;
  --accent-soft: #ffedee;
  --rose: #f2767c;
  --vivid: #fb2c36;
  --green: #017544;
  --green-soft: #e2f3e9;
  --red: #b12024;
  --red-soft: #ffedee;
  --amber: #a86a10;
  --amber-soft: #fdf3dd;
  --blue: #29567e;
  --blue-soft: #e6eef5;
  --radius: 14px;
  --shadow: 0 1px 2px rgba(64, 64, 65, .05), 0 6px 18px rgba(64, 64, 65, .07);
  --shadow-lg: 0 18px 44px rgba(64, 64, 65, .2);
  --font: "Public Sans", "Segoe UI", "Inter", Roboto, "Helvetica Neue", Arial, sans-serif;
  --serif: "Adegia Serif", Georgia, Cambria, "Times New Roman", serif;
  --mono: "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace;
}

* { box-sizing: border-box; }
html, body, #root { height: 100%; margin: 0; }
body { font-family: var(--font); font-size: 14px; color: var(--ink); background: var(--bg); }
```

`web/src/main.tsx`:

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./ui/tokens.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

`web/src/App.tsx`:

```tsx
import { useState } from "react";
import { AppShell } from "./ui/shell/AppShell";
import type { NavId } from "./ui/shell/nav";

export default function App() {
  const [page, setPage] = useState<NavId>("dashboard");
  return (
    <AppShell role="Admin" current={page} onNavigate={setPage}>
      <h1>Astoria MES</h1>
      <p>Manufacturing execution suite</p>
    </AppShell>
  );
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npm test -- --run`
Expected: PASS (shell + app tests).
Run: `npm run typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add web
git commit -m "Web: brand tokens, shell layout, role-filtered nav"
```

---

### Task 4: Supabase client, env handling, generated database types

**Files:**
- Create: `web/src/lib/supabase.ts`, `web/src/lib/database.types.ts` (generated), `web/scripts/gen-types.sh`, `web/.env.example`
- Modify: `web/src/vite-env.d.ts`
- Test: `web/tests/unit/supabase.test.ts`

**Interfaces:**
- Produces:
  - `readSupabaseConfig(env: Record<string, string | undefined>): { url: string; anonKey: string }` — throws `Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY")`.
  - `getSupabase(): SupabaseClient<Database>` — lazy singleton.
  - `Database` type from `database.types.ts`.

- [ ] **Step 1: Write the failing test**

`web/tests/unit/supabase.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { readSupabaseConfig } from "../../src/lib/supabase";

describe("supabase config", () => {
  it("accepts a url and anon key", () => {
    expect(readSupabaseConfig({ VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_ANON_KEY: "k" }))
      .toEqual({ url: "https://x.supabase.co", anonKey: "k" });
  });

  it("names the missing variables", () => {
    expect(() => readSupabaseConfig({ VITE_SUPABASE_URL: "https://x.supabase.co" }))
      .toThrow("VITE_SUPABASE_ANON_KEY");
    expect(() => readSupabaseConfig({}))
      .toThrow("VITE_SUPABASE_URL");
  });
});
```

- [ ] **Step 2: Run it and verify failure**

Run: `npm test -- --run tests/unit/supabase.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Generate the types**

`web/scripts/gen-types.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail
: "${SUPABASE_PROJECT_REF:?set SUPABASE_PROJECT_REF to the Supabase project ref}"
npx supabase gen types typescript --project-id "$SUPABASE_PROJECT_REF" --schema public \
  > src/lib/database.types.ts
```

Run, using the project ref and a personal access token:

```bash
cd web
SUPABASE_ACCESS_TOKEN="<token>" SUPABASE_PROJECT_REF="txruugumfhnnqimvrmsp" bash scripts/gen-types.sh
```

Expected: `src/lib/database.types.ts` exists, starts with `export type Json =` and contains `fg_master`.

- [ ] **Step 4: Implement the client**

`web/src/lib/supabase.ts`:

```ts
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export function readSupabaseConfig(env: Record<string, string | undefined>) {
  const url = env.VITE_SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY;
  if (!url) throw new Error("Missing VITE_SUPABASE_URL");
  if (!anonKey) throw new Error("Missing VITE_SUPABASE_ANON_KEY");
  return { url, anonKey };
}

let client: SupabaseClient<Database> | null = null;

export function getSupabase(): SupabaseClient<Database> {
  if (!client) {
    const { url, anonKey } = readSupabaseConfig(import.meta.env as Record<string, string | undefined>);
    client = createClient<Database>(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return client;
}
```

`web/src/vite-env.d.ts` (append):

```ts
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
```

`web/.env.example`:

```
VITE_SUPABASE_URL=https://txruugumfhnnqimvrmsp.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

- [ ] **Step 5: Test, typecheck, commit**

Run: `npm test -- --run tests/unit/supabase.test.ts`
Expected: PASS.
Run: `npm run typecheck`
Expected: exit 0.

```bash
git add web/src/lib web/src/vite-env.d.ts web/scripts web/.env.example web/tests/unit/supabase.test.ts
git commit -m "Web: supabase client with generated database types"
```

---

### Task 5: Port the RBAC map to TypeScript with a parity test

**Files:**
- Create: `web/src/lib/rbac.ts`
- Test: `web/tests/unit/rbac.test.ts`, `web/tests/unit/rbac.parity.test.ts`

**Interfaces:**
- Produces: `ROLES`, `FG_EDITOR_ROLES`, `FG_FIELD_RIGHTS`, `MASTER_EDITORS`, `SO_EDITORS`, `PPIC_PLANNERS`, `STATES`, `DASH_ENTITIES`, and `createRbac(role: string)` returning `{ isAdmin, canEditFG, fgRights, canEditMaster, canEditSO, canPlan, canPurchase, canReceive, canReleaseLot, canStage, canInspect, canProduce, canRelease, canReceiveFg, canDeliver, canTransition, transitionsFrom, lockedGroups, canSeeActivity }`.

- [ ] **Step 1: Write the failing behavior test**

`web/tests/unit/rbac.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createRbac, FG_FIELD_RIGHTS, ROLES } from "../../src/lib/rbac";

describe("rbac", () => {
  it("lists the eleven departmental roles", () => {
    expect(ROLES).toContain("RND Formula");
    expect(ROLES).toContain("RND Kemas");
    expect(ROLES).toHaveLength(11);
  });

  it("gives Admin every right", () => {
    const r = createRbac("Admin");
    expect(r.isAdmin()).toBe(true);
    expect(r.canEditFG()).toBe(true);
    expect(r.canEditMaster("suppliers")).toBe(true);
    expect(r.canTransition("salesOrder", "Draft", "Confirmed")).toBe(true);
  });

  it("scopes field rights to the owning role", () => {
    expect(FG_FIELD_RIGHTS["Marketing"].brand).toBe(true);
    expect(FG_FIELD_RIGHTS["Marketing"].ffs).toBe(false);
    expect(createRbac("PPIC").fgRights()).toBeNull();
  });

  it("enforces the state machine per role", () => {
    const marketing = createRbac("Marketing");
    expect(marketing.canTransition("salesOrder", "Draft", "Confirmed")).toBe(true);
    expect(marketing.canTransition("salesOrder", "Confirmed", "Closed")).toBe(false);
    expect(createRbac("PPIC").canTransition("salesOrder", "Confirmed", "Closed")).toBe(true);
    expect(marketing.transitionsFrom("salesOrder", "Confirmed")).toHaveLength(0);
    expect(createRbac("Admin").lockedGroups("salesOrder", "Confirmed")).toEqual(["commercial"]);
  });

  it("filters dashboard activity by role", () => {
    expect(createRbac("PPIC").canSeeActivity("Bill of Material")).toBe(true);
    expect(createRbac("PPIC").canSeeActivity("Master Customer")).toBe(false);
    expect(createRbac("Admin").canSeeActivity("Master Customer")).toBe(true);
  });
});
```

- [ ] **Step 2: Run it and verify failure**

Run: `npm test -- --run tests/unit/rbac.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement by copying the data from `assets/js/rbac.js`**

Create `web/src/lib/rbac.ts` with the same constants and logic, parameterizing the role instead of reading `Store`. Copy every array, field-right entry, transition, and dashboard entity list **verbatim** from [rbac.js](file:///G:/My%20Drive/Qoder/Astoria/FG/assets/js/rbac.js#L10-L220). Keep helper semantics identical:

```ts
const everyRole = (list: readonly string[], role: string) => list.includes(role);

export function createRbac(role: string) {
  const isAdmin = () => role === "Admin";
  const canEditMaster = (which: keyof typeof MASTER_EDITORS) =>
    isAdmin() || everyRole(MASTER_EDITORS[which] ?? [], role);
  const canTransition = (entity: keyof typeof STATES, from: string, to: string) => {
    const transition = (STATES[entity]?.transitions ?? []).find(
      (t) => t.from === from && t.to === to,
    );
    return !!transition && (isAdmin() || transition.roles.includes(role));
  };
  const transitionsFrom = (entity: keyof typeof STATES, from: string) =>
    (STATES[entity]?.transitions ?? []).filter(
      (t) => t.from === from && (isAdmin() || t.roles.includes(role)),
    );
  const lockedGroups = (entity: keyof typeof STATES, status: string) =>
    STATES[entity]?.lockAfter?.[status] ?? [];
  const canSeeActivity = (entity: string) =>
    isAdmin() || (DASH_ENTITIES[role] ?? []).includes(entity);
  return {
    isAdmin,
    canEditFG: () => everyRole(FG_EDITOR_ROLES, role),
    fgRights: () => FG_FIELD_RIGHTS[role] ?? null,
    canEditMaster,
    canEditSO: () => isAdmin() || everyRole(SO_EDITORS, role),
    canPlan: () => isAdmin() || everyRole(PPIC_PLANNERS, role),
    canPurchase: () => isAdmin() || everyRole(PURCHASERS, role),
    canReceive: () => isAdmin() || everyRole(RECEIVERS, role),
    canReleaseLot: () => isAdmin() || everyRole(QA_RELEASE, role),
    canStage: () => isAdmin() || everyRole(STAGERS, role),
    canInspect: () => isAdmin() || everyRole(QA_INSPECTORS, role),
    canProduce: () => isAdmin() || everyRole(PRODUCERS, role),
    canRelease: () => isAdmin() || everyRole(QA_INSPECTORS, role),
    canReceiveFg: () => isAdmin() || everyRole(FG_RECEIVERS, role),
    canDeliver: () => isAdmin() || everyRole(DELIVERY, role),
    canTransition,
    transitionsFrom,
    lockedGroups,
    canSeeActivity,
  };
}
```

Use `as const` for the constants and derive types with `typeof`. TypeScript may need `role` narrowed for `FG_FIELD_RIGHTS[role]`; use `Record<string, FgRights>` index signature.

- [ ] **Step 4: Add the parity test against the legacy file**

`web/tests/unit/rbac.parity.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  DASH_ENTITIES, FG_EDITOR_ROLES, FG_FIELD_RIGHTS, MASTER_EDITORS,
  PPIC_PLANNERS, ROLES, SO_EDITORS, STATES,
} from "../../src/lib/rbac";

function loadLegacy() {
  const file = fileURLToPath(new URL("../../../assets/js/rbac.js", import.meta.url));
  const sandbox: { window: Record<string, unknown> } = { window: {} };
  vm.runInNewContext(readFileSync(file, "utf8"), sandbox);
  return sandbox.window.RBAC as Record<string, unknown>;
}

describe("rbac parity with assets/js/rbac.js", () => {
  const legacy = loadLegacy();
  it.each(["ROLES", "FG_EDITOR_ROLES", "FG_FIELD_RIGHTS", "MASTER_EDITORS",
    "SO_EDITORS", "PPIC_PLANNERS", "STATES", "DASH_ENTITIES"])(
    "matches %s",
    (key) => {
      const ported: Record<string, unknown> = {
        ROLES, FG_EDITOR_ROLES, FG_FIELD_RIGHTS, MASTER_EDITORS,
        SO_EDITORS, PPIC_PLANNERS, STATES, DASH_ENTITIES,
      };
      expect(ported[key]).toEqual(legacy[key]);
    },
  );
});
```

- [ ] **Step 5: Run tests and commit**

Run: `npm test -- --run tests/unit/rbac.test.ts tests/unit/rbac.parity.test.ts`
Expected: PASS. If parity fails, fix the TS copy — never the legacy file.

```bash
git add web/src/lib/rbac.ts web/tests/unit/rbac.test.ts web/tests/unit/rbac.parity.test.ts
git commit -m "Web: port RBAC map to TypeScript with legacy parity test"
```

---

### Task 6: Port the idle-session decision core

**Files:**
- Create: `web/src/lib/idleSession.ts`, `web/src/lib/useIdleSession.ts`
- Test: `web/tests/unit/idleSession.test.ts`

**Interfaces:**
- Produces: `expired(now, stored, limit): boolean`, `shouldWrite(now, stored, gap): boolean`, `startIdleSession(onExpire, opts?): () => void`, `useIdleSession(onExpire): void`.
- Constants: `LIMIT_MS = 3600000`, `WRITE_GAP_MS = 20000`, `CHECK_MS = 30000`, key `astoria_last_active`.

- [ ] **Step 1: Write the failing test (ported golden vectors)**

`web/tests/unit/idleSession.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { expired, shouldWrite } from "../../src/lib/idleSession";

const HOUR = 60 * 60 * 1000;
const T0 = 1760000000000;

describe("expired", () => {
  it("keeps a session one second short of the hour", () => {
    expect(expired(T0 + HOUR - 1000, String(T0), HOUR)).toBe(false);
  });
  it("expires exactly at the hour and after", () => {
    expect(expired(T0 + HOUR, String(T0), HOUR)).toBe(true);
    expect(expired(T0 + HOUR + 45 * 60 * 1000, String(T0), HOUR)).toBe(true);
  });
  it("treats missing, empty, and garbage timestamps as live", () => {
    expect(expired(T0 + 3 * HOUR, null, HOUR)).toBe(false);
    expect(expired(T0 + 3 * HOUR, "", HOUR)).toBe(false);
    expect(expired(T0 + 3 * HOUR, "not-a-number", HOUR)).toBe(false);
  });
  it("accepts numbers as well as strings", () => {
    expect(expired(T0 + HOUR, T0, HOUR)).toBe(true);
  });
});

describe("shouldWrite", () => {
  it("writes when there is no timestamp", () => {
    expect(shouldWrite(T0, null, 20000)).toBe(true);
  });
  it("throttles inside the gap and writes once past it", () => {
    expect(shouldWrite(T0 + 19999, String(T0), 20000)).toBe(false);
    expect(shouldWrite(T0 + 20000, String(T0), 20000)).toBe(true);
  });
});
```

- [ ] **Step 2: Run it and verify failure**

Run: `npm test -- --run tests/unit/idleSession.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

`web/src/lib/idleSession.ts`:

```ts
export const LIMIT_MS = 60 * 60 * 1000;
export const WRITE_GAP_MS = 20 * 1000;
export const CHECK_MS = 30 * 1000;
export const ACTIVE_KEY = "astoria_last_active";

function ms(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function expired(now: number, stored: string | number | null | undefined, limit: number): boolean {
  const last = ms(stored);
  return last !== null && now - last >= limit;
}

export function shouldWrite(now: number, stored: string | number | null | undefined, gap: number): boolean {
  const last = ms(stored);
  return last === null || now - last >= gap;
}

export function startIdleSession(
  onExpire: () => void,
  opts: { limitMs?: number; checkMs?: number; gapMs?: number; storage?: Storage } = {},
): () => void {
  const limit = opts.limitMs ?? LIMIT_MS;
  const checkMs = opts.checkMs ?? CHECK_MS;
  const gap = opts.gapMs ?? WRITE_GAP_MS;
  const storage = opts.storage ?? localStorage;
  let lastWrite = 0;

  const read = () => {
    try { return storage.getItem(ACTIVE_KEY); } catch { return null; }
  };
  const write = (value: string) => {
    try { storage.setItem(ACTIVE_KEY, value); } catch { /* private mode */ }
  };
  const touch = () => {
    const now = Date.now();
    if (!shouldWrite(now, lastWrite || read(), gap)) return;
    lastWrite = now;
    write(String(now));
  };
  const events = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

  touch();
  events.forEach((ev) => window.addEventListener(ev, touch, { capture: true, passive: true }));
  document.addEventListener("visibilitychange", touch);
  const timer = window.setInterval(() => {
    if (expired(Date.now(), read(), limit)) {
      stop();
      onExpire();
    }
  }, checkMs);

  function stop() {
    window.clearInterval(timer);
    events.forEach((ev) => window.removeEventListener(ev, touch, { capture: true }));
    document.removeEventListener("visibilitychange", touch);
  }
  return stop;
}
```

`web/src/lib/useIdleSession.ts`:

```ts
import { useEffect } from "react";
import { startIdleSession } from "./idleSession";

export function useIdleSession(onExpire: () => void) {
  useEffect(() => startIdleSession(onExpire), [onExpire]);
}
```

- [ ] **Step 4: Run tests and commit**

Run: `npm test -- --run`
Expected: PASS.

```bash
git add web/src/lib/idleSession.ts web/src/lib/useIdleSession.ts web/tests/unit/idleSession.test.ts
git commit -m "Web: port idle-session core with golden-vector tests"
```

---

### Task 7: Port the sync-engine core (queue, debounce, flush order)

**Files:**
- Create: `web/src/lib/sync/types.ts`, `web/src/lib/sync/engine.ts`
- Test: `web/tests/unit/syncEngine.test.ts`

**Interfaces:**
- Produces:

```ts
export type SyncStatus = "local" | "login" | "syncing" | "cloud" | "offline";
export type SyncOp = "upsert" | "delete";

export interface SyncChild {
  name: string;
  fk: string;
  flatten(record: Record<string, unknown>): Record<string, unknown>[];
}
export interface SyncTable {
  name: string;
  store: string;
  pk: string;
  toRow(record: Record<string, unknown>): Record<string, unknown>;
  children?: SyncChild[];
}
export interface SyncTransport {
  online(): boolean;
  signedIn(): boolean;
  upsert(table: string, rows: Record<string, unknown>[]): Promise<void>;
  remove(table: string, filter: string): Promise<void>;
  insert(table: string, rows: Record<string, unknown>[]): Promise<void>;
}
export interface AuditRow { ts: string; user: string; role: string; action: string; entity: string; detail: string }

export interface SyncEngineOptions {
  storage: Pick<Storage, "getItem" | "setItem">;
  transport: SyncTransport;
  tables: SyncTable[];
  rowsFor(store: string, keys: string[]): Record<string, unknown>[];
  auditRows(count: number): AuditRow[];
  debounceMs?: number;
}

export function createSyncEngine(opts: SyncEngineOptions): {
  status(): SyncStatus;
  onChange(fn: (s: SyncStatus) => void): () => void;
  pendingCount(): number;
  mark(table: string, key: string, op?: SyncOp): void;
  markAudit(): void;
  flushSoon(): void;
  flush(): Promise<void>;
};
```

- [ ] **Step 1: Write the failing tests**

`web/tests/unit/syncEngine.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSyncEngine, type SyncTable, type SyncTransport } from "../../src/lib/sync/engine";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
  };
}

const notes: SyncTable = {
  name: "notes", store: "notes", pk: "id",
  toRow: (r) => ({ id: r.id, text: r.text }),
  children: [{
    name: "note_lines", fk: "note_id",
    flatten: (r) => ((r.lines ?? []) as { id: string; text: string }[]).map((l) => ({ id: l.id, note_id: r.id, text: l.text })),
  }],
};

function fakeTransport(overrides: Partial<SyncTransport> = {}) {
  const calls: string[] = [];
  const transport: SyncTransport = {
    online: () => true,
    signedIn: () => true,
    upsert: vi.fn(async (t, rows) => { calls.push(`upsert:${t}:${rows.length}`); }),
    remove: vi.fn(async (t, f) => { calls.push(`remove:${t}:${f}`); }),
    insert: vi.fn(async (t, rows) => { calls.push(`insert:${t}:${rows.length}`); }),
    ...overrides,
  };
  return { transport, calls };
}

describe("sync engine", () => {
  beforeEach(() => vi.useRealTimers());

  it("debounces marks into one flush", async () => {
    vi.useFakeTimers();
    const { transport } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [{ id: "N1", text: "a", lines: [{ id: "L1", text: "x" }] }],
      auditRows: () => [],
    });
    engine.mark("notes", "N1");
    engine.mark("notes", "N1");
    expect(engine.pendingCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1200);
    expect(transport.upsert).toHaveBeenCalledWith("notes", [{ id: "N1", text: "a" }]);
  });

  it("pushes children after the parent upsert", async () => {
    const { transport, calls } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [{ id: "N1", text: "a", lines: [{ id: "L1", text: "x" }] }],
      auditRows: () => [],
    });
    engine.mark("notes", "N1", "upsert");
    await engine.flush();
    expect(calls).toEqual(["upsert:notes:1", "remove:note_lines:note_id=in.(\"N1\")", "insert:note_lines:1"]);
  });

  it("deletes children before parents", async () => {
    const { calls, transport } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [], auditRows: () => [],
    });
    engine.mark("notes", "N1", "delete");
    await engine.flush();
    expect(calls).toEqual(["remove:note_lines:note_id=in.(\"N1\")", "remove:notes:id=in.(\"N1\")"]);
  });

  it("sends queued audit rows in chronological order", async () => {
    const { transport } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [],
      auditRows: () => [
        { ts: "2", user: "A", role: "Admin", action: "update", entity: "X", detail: "" },
        { ts: "1", user: "A", role: "Admin", action: "create", entity: "X", detail: "" },
      ],
    });
    engine.markAudit();
    engine.markAudit();
    await engine.flush();
    expect(transport.insert).toHaveBeenCalledWith("audit_log", [
      { ts: "1", user_name: "A", role: "Admin", action: "create", entity: "X", detail: "" },
      { ts: "2", user_name: "A", role: "Admin", action: "update", entity: "X", detail: "" },
    ]);
  });

  it("goes offline when the transport is offline and keeps the queue", async () => {
    const { transport } = fakeTransport({ online: () => false });
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [], auditRows: () => [],
    });
    engine.mark("notes", "N1");
    await engine.flush();
    expect(engine.status()).toBe("offline");
    expect(engine.pendingCount()).toBe(1);
  });

  it("keeps the queue when a push fails", async () => {
    const { transport } = fakeTransport({ upsert: vi.fn(async () => { throw new Error("boom"); }) });
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [{ id: "N1", text: "a" }], auditRows: () => [],
    });
    engine.mark("notes", "N1");
    await engine.flush();
    expect(engine.status()).toBe("offline");
    expect(engine.pendingCount()).toBe(1);
  });

  it("restores pending marks from storage", () => {
    const storage = memoryStorage();
    storage.setItem("astoria_sync_pending", JSON.stringify({
      marks: { "notes:N1": { table: "notes", key: "N1", op: "upsert" } }, audit: 0,
    }));
    const { transport } = fakeTransport();
    const engine = createSyncEngine({
      storage, transport, tables: [notes], rowsFor: () => [], auditRows: () => [],
    });
    expect(engine.pendingCount()).toBe(1);
  });
});
```

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- --run tests/unit/syncEngine.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the engine**

`web/src/lib/sync/types.ts`: paste the interfaces from this task's **Interfaces** block.

`web/src/lib/sync/engine.ts`:

```ts
import type { AuditRow, SyncEngineOptions, SyncOp, SyncStatus, SyncTable } from "./types";

const PENDING_KEY = "astoria_sync_pending";

type Mark = { table: string; key: string; op: SyncOp };

export function createSyncEngine(opts: SyncEngineOptions) {
  const debounceMs = opts.debounceMs ?? 1200;
  let status: SyncStatus = "local";
  let pending: Record<string, Mark> = {};
  let auditQueue = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners: ((s: SyncStatus) => void)[] = [];

  loadPending();

  function loadPending() {
    try {
      const raw = opts.storage.getItem(PENDING_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { marks?: Record<string, Mark>; audit?: number };
      pending = parsed.marks ?? {};
      auditQueue = parsed.audit ?? 0;
    } catch {
      pending = {};
      auditQueue = 0;
    }
  }

  function savePending() {
    opts.storage.setItem(PENDING_KEY, JSON.stringify({ marks: pending, audit: auditQueue }));
  }

  function setStatus(next: SyncStatus) {
    if (next === status) return;
    status = next;
    listeners.forEach((fn) => fn(next));
  }

  function pendingCount() {
    return Object.keys(pending).length + auditQueue;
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

  function flushSoon() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void flush(); }, debounceMs);
  }

  async function flush() {
    if (status === "syncing") return;
    if (!opts.transport.signedIn()) return;
    if (!opts.transport.online()) { setStatus("offline"); return; }
    if (!pendingCount()) { setStatus("cloud"); return; }
    setStatus("syncing");

    const marks = Object.values(pending);
    const auditCount = auditQueue;
    try {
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
        await opts.transport.upsert(table.name, recs.map(table.toRow));
        for (const child of table.children ?? []) {
          await opts.transport.remove(child.name, `${child.fk}=${inList(ids)}`);
          const rows = recs.flatMap(child.flatten);
          await opts.transport.insert(child.name, rows);
        }
      }
      if (auditCount > 0) {
        const rows = opts.auditRows(auditCount).map((a) => ({
          ts: a.ts, user_name: a.user, role: a.role,
          action: a.action, entity: a.entity, detail: a.detail,
        }));
        await opts.transport.insert("audit_log", rows.reverse());
      }
      pending = {};
      auditQueue = 0;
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
    mark,
    markAudit,
    flushSoon,
    flush,
  };
}

function quote(value: string) {
  return `"${String(value).replace(/"/g, '""')}"`;
}
function inList(ids: string[]) {
  return `in.(${ids.map(quote).join(",")})`;
}
```

Note: audit rows are newest-first in the legacy DB, so `auditRows(count)` returns the newest `count` entries and the engine reverses them before insert — matching [sync.js](file:///G:/My%20Drive/Qoder/Astoria/FG/assets/js/sync.js#L992-L1000).

- [ ] **Step 4: Run tests and commit**

Run: `npm test -- --run tests/unit/syncEngine.test.ts`
Expected: PASS (7 tests).

```bash
git add web/src/lib/sync web/tests/unit/syncEngine.test.ts
git commit -m "Web: port sync-engine core with queue and flush-order tests"
```

---

### Task 8: Login, session, role guards, and idle wiring

**Files:**
- Create: `web/src/lib/auth.ts`, `web/src/lib/basepath.ts`
- Create: `web/src/features/auth/SessionProvider.tsx`, `web/src/features/auth/LoginPage.tsx`
- Create: `web/src/routes/router.tsx`
- Modify: `web/src/App.tsx`, `web/src/main.tsx`
- Test: `web/tests/unit/auth.test.ts`, `web/tests/unit/guards.test.ts`

**Interfaces:**
- Produces:
  - `resolveRole(profile: { role?: string | null } | null): string` — falls back to `"PPIC"` (matches legacy profile adoption).
  - `signIn(email, password)`, `signOut()`, `loadProfile(userId): Promise<{ role: string; fullName: string; email: string } | null>`.
  - `<SessionProvider>` with `useSession(): { state: "loading" | "signedOut" | "signedIn"; user: { id: string; email: string } | null; role: string }`.
  - `routerBasepath(baseUrl: string): string` — `"/"` for `"/"`, `"/next"` for `"/next/"`.
  - `canOpenRoute(id, role): boolean` — delegates to `canOpenNav`.

- [ ] **Step 1: Write the failing tests**

`web/tests/unit/auth.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { resolveRole, routerBasepath } from "../../src/lib/auth";

describe("resolveRole", () => {
  it("uses the stored profile role", () => {
    expect(resolveRole({ role: "QA" })).toBe("QA");
  });
  it("falls back to PPIC like the legacy app", () => {
    expect(resolveRole(null)).toBe("PPIC");
    expect(resolveRole({})).toBe("PPIC");
  });
});

describe("routerBasepath", () => {
  it("normalizes the vite base", () => {
    expect(routerBasepath("/")).toBe("/");
    expect(routerBasepath("/next/")).toBe("/next");
  });
});
```

`web/tests/unit/guards.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { canOpenRoute } from "../../src/lib/auth";

describe("route guards", () => {
  it("restricts control pages to Admin", () => {
    expect(canOpenRoute("settings", "Admin")).toBe(true);
    expect(canOpenRoute("users", "Marketing")).toBe(false);
    expect(canOpenRoute("recode", "QA")).toBe(false);
  });
  it("leaves operational pages open to every role", () => {
    expect(canOpenRoute("dashboard", "Finance")).toBe(true);
    expect(canOpenRoute("qa", "Finance")).toBe(true);
  });
});
```

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- --run tests/unit/auth.test.ts tests/unit/guards.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement auth helpers**

`web/src/lib/auth.ts`:

```ts
import { getSupabase } from "./supabase";
import { canOpenNav, type NavId } from "../ui/shell/nav";

export function resolveRole(profile: { role?: string | null } | null): string {
  return profile?.role || "PPIC";
}

export function routerBasepath(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function canOpenRoute(id: NavId, role: string): boolean {
  return canOpenNav(id, role);
}

export async function signIn(email: string, password: string) {
  const { error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export function signOut() {
  return getSupabase().auth.signOut();
}

export async function loadProfile(userId: string) {
  const { data, error } = await getSupabase()
    .from("profiles")
    .select("role, full_name, email")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { role: resolveRole(data), fullName: data.full_name ?? "", email: data.email ?? "" };
}
```

- [ ] **Step 4: Implement the session provider and login page**

`web/src/features/auth/SessionProvider.tsx`:

```tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getSupabase } from "../../lib/supabase";
import { loadProfile, signOut } from "../../lib/auth";
import { useIdleSession } from "../../lib/useIdleSession";

type SessionState =
  | { state: "loading" }
  | { state: "signedOut" }
  | { state: "signedIn"; user: { id: string; email: string }; role: string };

const SessionContext = createContext<SessionState>({ state: "loading" });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ state: "loading" });

  useEffect(() => {
    let alive = true;
    getSupabase().auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      const user = data.session?.user;
      if (!user) return setSession({ state: "signedOut" });
      try {
        const profile = await loadProfile(user.id);
        if (!alive) return;
        setSession({
          state: "signedIn",
          user: { id: user.id, email: user.email ?? "" },
          role: profile?.role ?? "PPIC",
        });
      } catch {
        if (alive) setSession({ state: "signedOut" });
      }
    });
    const { data: sub } = getSupabase().auth.onAuthStateChange(async (_event, s) => {
      if (!s?.user) {
        setSession({ state: "signedOut" });
        return;
      }
      const profile = await loadProfile(s.user.id).catch(() => null);
      if (!alive) return;
      setSession({
        state: "signedIn",
        user: { id: s.user.id, email: s.user.email ?? "" },
        role: profile?.role ?? "PPIC",
      });
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useIdleSession(() => { void signOut(); setSession({ state: "signedOut" }); });

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
```

`web/src/features/auth/LoginPage.tsx`:

```tsx
import { useState, type FormEvent } from "react";
import { signIn } from "../../lib/auth";
import "./login.css";

export function LoginPage(props: { onSignedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await signIn(email, password);
      props.onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="login" onSubmit={submit}>
      <h1>Astoria MES</h1>
      <label>Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Password <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
      {error && <p role="alert" className="login__error">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
```

`web/src/features/auth/login.css`:

```css
.login { max-width: 360px; margin: 12vh auto; background: var(--card); padding: 28px; border-radius: var(--radius); box-shadow: var(--shadow); display: grid; gap: 14px; }
.login h1 { font-family: var(--serif); font-size: 24px; }
.login label { display: grid; gap: 6px; font-size: 12px; color: var(--muted); }
.login input { padding: 9px 10px; border: 1px solid var(--line-strong); border-radius: 8px; font: inherit; }
.login button { background: var(--accent); color: #fff; border: 0; border-radius: 8px; padding: 10px; font: inherit; font-weight: 600; cursor: pointer; }
.login__error { color: var(--red); font-size: 12px; margin: 0; }
```

- [ ] **Step 5: Wire routing**

`web/src/routes/router.tsx`:

```tsx
import {
  createRootRoute, createRoute, createRouter, Navigate, Outlet,
  useNavigate, useRouterState,
} from "@tanstack/react-router";
import { SessionProvider, useSession } from "../features/auth/SessionProvider";
import { LoginPage } from "../features/auth/LoginPage";
import { AppShell } from "../ui/shell/AppShell";
import { NAV, type NavId } from "../ui/shell/nav";
import { canOpenRoute, routerBasepath } from "../lib/auth";

function useCurrentPage(): NavId {
  const base = routerBasepath(import.meta.env.BASE_URL);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const path = pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  return (path.replace(/^\//, "") || "dashboard") as NavId;
}

function Root() {
  return (
    <SessionProvider>
      <Outlet />
    </SessionProvider>
  );
}

function ShellRoute() {
  const session = useSession();
  const navigate = useNavigate();
  const current = useCurrentPage();
  if (session.state === "loading") return <p>Loading…</p>;
  if (session.state === "signedOut") {
    return <LoginPage onSignedIn={() => navigate({ to: "/dashboard" })} />;
  }
  return (
    <AppShell
      role={session.role}
      current={current}
      onNavigate={(id) => navigate({ to: `/${id}` })}
    >
      <Outlet />
    </AppShell>
  );
}

function Page() {
  const session = useSession();
  const current = useCurrentPage();
  const item = NAV.find((n) => n.id === current);
  if (session.state === "signedIn" && !canOpenRoute(current, session.role)) {
    return <p role="alert">This page is restricted to Admin.</p>;
  }
  return (
    <>
      <h1>{item?.label ?? "Dashboard"}</h1>
      <p>Module port pending — see the next implementation plan.</p>
    </>
  );
}

const rootRoute = createRootRoute({ component: Root });
const shellRoute = createRoute({ getParentRoute: () => rootRoute, id: "shell", component: ShellRoute });
const indexRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/",
  component: () => <Navigate to="/dashboard" />,
});
const pageRoutes = NAV.map((n) =>
  createRoute({ getParentRoute: () => shellRoute, path: `/${n.id}`, component: Page }),
);
const router = createRouter({
  routeTree: rootRoute.addChildren([shellRoute.addChildren([indexRoute, ...pageRoutes])]),
  basepath: routerBasepath(import.meta.env.BASE_URL),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export { router };
```

`web/src/main.tsx`:

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router } from "./routes/router";
import "./ui/tokens.css";

const queryClient = new QueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
```

Delete `web/src/App.tsx`. Replace `web/tests/unit/app.test.tsx` with a route-table check (the full render smoke now lives in Playwright):

```tsx
import { describe, expect, it } from "vitest";
import { routerBasepath } from "../../src/lib/auth";
import { NAV } from "../../src/ui/shell/nav";

describe("route table", () => {
  it("covers every nav entry", () => {
    expect(NAV).toHaveLength(22);
    expect(routerBasepath("/next/")).toBe("/next");
  });
});
```

- [ ] **Step 6: Verify locally**

```bash
cd web
npm run typecheck
npm test -- --run
npm run dev
```

Open the printed URL, sign in as `test.admin@astoriaprima.com` / `Test1234!`, confirm the nav shows Settings/Master User/SKU Recode; sign out and repeat with `test.ppic@astoriaprima.com`, confirm those three are absent and direct navigation to `/settings` shows the restricted message.

- [ ] **Step 7: Commit**

```bash
git add web
git commit -m "Web: login, session provider, role guards, idle wiring"
```

---

### Task 9: OCR Edge Function proxy and client

**Files:**
- Create: `supabase/functions/formula-ocr/index.ts`
- Create: `web/src/lib/ocr.ts`
- Test: `web/tests/unit/ocr.test.ts`

**Interfaces:**
- Produces: `importPdf(client: { functions: { invoke(...): Promise<{ data: unknown; error: { message: string } | null }> } }, file: File): Promise<unknown>` — throws `Error(error.message)` on function error, or `Error("OCR returned no data")`.
- Deployed function `formula-ocr` reading `N8N_OCR_URL` and `N8N_OCR_TOKEN` from Edge secrets.

- [ ] **Step 1: Write the failing client test**

`web/tests/unit/ocr.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { importPdf } from "../../src/lib/ocr";

const file = new File(["%PDF"], "formula.pdf", { type: "application/pdf" });

describe("ocr client", () => {
  it("returns the function payload", async () => {
    const client = { functions: { invoke: vi.fn(async () => ({ data: { formulaCode: "FF01" }, error: null })) } };
    await expect(importPdf(client, file)).resolves.toEqual({ formulaCode: "FF01" });
    expect(client.functions.invoke).toHaveBeenCalledWith("formula-ocr", { body: expect.any(FormData) });
  });

  it("surfaces function errors", async () => {
    const client = { functions: { invoke: vi.fn(async () => ({ data: null, error: { message: "bad pdf" } })) } };
    await expect(importPdf(client, file)).rejects.toThrow("bad pdf");
  });

  it("rejects an empty payload", async () => {
    const client = { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) } };
    await expect(importPdf(client, file)).rejects.toThrow("OCR returned no data");
  });
});
```

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- --run tests/unit/ocr.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the client and function**

`web/src/lib/ocr.ts`:

```ts
type InvokeClient = {
  functions: {
    invoke(
      name: string,
      opts: { body: FormData },
    ): Promise<{ data: unknown; error: { message: string } | null }>;
  };
};

export async function importPdf(client: InvokeClient, file: File) {
  const body = new FormData();
  body.append("file", file);
  const { data, error } = await client.functions.invoke("formula-ocr", { body });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("OCR returned no data");
  return data;
}
```

`supabase/functions/formula-ocr/index.ts`:

```ts
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization) return json({ error: "missing bearer token" }, 401);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authorization } } },
  );
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return json({ error: "invalid session" }, 401);

  const upstreamUrl = Deno.env.get("N8N_OCR_URL");
  const upstreamToken = Deno.env.get("N8N_OCR_TOKEN");
  if (!upstreamUrl || !upstreamToken) return json({ error: "OCR is not configured" }, 503);

  const form = await req.formData();
  const upstream = await fetch(upstreamUrl, {
    method: "POST",
    headers: { "X-Astoria-Token": upstreamToken },
    body: form,
  });
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}
```

- [ ] **Step 4: Configure and deploy the function**

Generate a new token (do not reuse the old client-visible `1234567890`), update the n8n Header Auth credential `Astoria OCR Token` to the new value, then:

```bash
cd "G:/My Drive/Qoder/Astoria/FG"
SUPABASE_ACCESS_TOKEN="<token>" npx supabase secrets set \
  N8N_OCR_URL="https://n8n-bdghopjw19dv.eu1.sumopod.my.id/webhook/astoria/formula-ocr" \
  N8N_OCR_TOKEN="<new random token>" \
  APP_ORIGIN="<pages preview origin>" \
  --project-ref "txruugumfhnnqimvrmsp"
SUPABASE_ACCESS_TOKEN="<token>" npx supabase functions deploy formula-ocr \
  --project-ref "txruugumfhnnqimvrmsp" --no-verify-jwt
```

`--no-verify-jwt` because the function verifies the JWT itself via `getUser()` (this keeps the CORS/401 behavior explicit).

- [ ] **Step 5: Verify against the deployed function**

```bash
TOKEN=$(curl -s -X POST "https://txruugumfhnnqimvrmsp.supabase.co/auth/v1/token?grant_type=password" \
  -H "apikey: <anon key>" -H "Content-Type: application/json" \
  -d '{"email":"test.admin@astoriaprima.com","password":"Test1234!"}' | jq -r .access_token)
curl -s -X POST "https://txruugumfhnnqimvrmsp.supabase.co/functions/v1/formula-ocr" \
  -H "Authorization: Bearer $TOKEN" -F "file=@<a digitally-exported formula pdf>"
```

Expected: the n8n JSON payload (or a clear n8n error), not a 401.
Run the same curl without `Authorization` and expect `401 {"error":"missing bearer token"}`.

- [ ] **Step 6: Test and commit**

```bash
cd web && npm test -- --run tests/unit/ocr.test.ts
cd ..
git add supabase/functions web/src/lib/ocr.ts web/tests/unit/ocr.test.ts
git commit -m "Web: n8n OCR via Edge Function proxy with server-side token"
```

---

### Task 10: CI checks and GitHub Pages preview at `/next/`

**Files:**
- Create: `.github/workflows/web.yml`
- Modify: GitHub repo Settings → Pages (manual, one time)

**Interfaces:** Produces a Pages deployment where the legacy app stays at the site root and the rewrite is served at `<site>/next/`.

- [ ] **Step 1: Add the workflow**

`.github/workflows/web.yml`:

```yaml
name: web

on:
  push:
    branches: [main]
    paths: ["web/**", "assets/**", "index.html", ".github/workflows/web.yml"]
  pull_request:
    paths: ["web/**"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: web
    env:
      SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
      SUPABASE_PROJECT_REF: ${{ secrets.SUPABASE_PROJECT_REF }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
          cache-dependency-path: web/package-lock.json
      - run: npm ci
      - run: npm run typecheck
      - run: npm test -- --run
      - name: Verify DB types are current
        if: env.SUPABASE_ACCESS_TOKEN != ''
        run: |
          bash scripts/gen-types.sh
          git diff --exit-code -- src/lib/database.types.ts
      - name: Build preview
        env:
          VITE_SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          VITE_SUPABASE_ANON_KEY: ${{ secrets.SUPABASE_ANON_KEY }}
        run: npm run build -- --base="/${{ github.event.repository.name }}/next/"
      - name: Assemble site (legacy root + preview)
        working-directory: .
        run: |
          mkdir -p _site/next
          cp index.html _site/
          cp -r assets _site/
          cp -r web/dist/* _site/next/
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: _site

  deploy:
    if: github.ref == 'refs/heads/main' && github.event_name != 'pull_request'
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

- [ ] **Step 2: Switch Pages to Actions (one time, manual)**

Repo Settings → Pages → Build and deployment → Source: **GitHub Actions**. (If the repo uses a custom domain, set the build base to `/next/` instead of `/<repo>/next/` in the workflow.)

- [ ] **Step 3: Push and verify**

Push to `main`. When the workflow is green, open the site root (legacy app must be unchanged) and `<site>/next/` (login screen). Sign in with a test account and confirm the role-filtered shell.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/web.yml
git commit -m "Web: CI checks and GitHub Pages preview at /next/"
```

---

## Plan self-review

**Spec coverage (Plan 1 scope):**

| Spec decision | Task |
|---|---|
| Staging Supabase project | 1 |
| Vite + React 19 + TS SPA, feature-sliced base | 2 |
| GitHub Pages, preview at `/next/` | 2, 10 |
| Plain CSS tokens | 3 |
| supabase-js + generated types, anon key from CI secrets | 4, 10 |
| RBAC port with server/client drift guard | 5 (parity test); RLS stays authoritative |
| Idle session port | 6 |
| Offline-first sync core ported | 7 |
| Auth/GoTrue, role guards, OAuth stays hidden | 8 (no OAuth button) |
| n8n OCR via Edge Function, server-side token | 9 |
| CI type-drift check | 10 |
| No Go/Rust, no Next.js, no Tailwind, no realtime | Constraint; no task adds them |
| Full parity, port order, print docs | Deferred to Plans 2–6 by design |

**Deferred explicitly (must appear in later plans):** local Store entity mutators and `meta_kv`/`replaceAll` sync branches; table row mappers; feature pages and print documents; Settings/users/audit/recode parity (including the retired local-only mode); Playwright role matrix against real data; cutover.

**Follow-up plan roadmap:**
1. Plan 2 — Store port + Master Data (F/G, brand, formula FFS/FPS, materials, suppliers, customers, BOM).
2. Plan 3 — Sales Order, PPIC netting, MR/PR, Purchasing, Warehouse.
3. Plan 4 — Production, QA/QC, Logistics.
4. Plan 5 — Settings, Users, Audit, Recode + SKU tools, OCR UI integration.
5. Plan 6 — Parity e2e, print diffs, cutover and legacy removal.

## Completed

- Plan 2 (Store + Master Data) complete on 2026-12-07: store port, sync mappers/transport, sync engine replace-all, master pages for F/G, materials, parties, formulas, packaging and BOM.
- Plan 3A (Sales Order + PPIC netting + MR/PR) complete on 2026-12-07: SO lifecycle with locked commercial fields, pure netting engine with legacy golden vectors, PR/call-off/campaign WO generation with supersede, order simulation and MR/PR documents, six synced demand tables.
- Plan 3B (Purchasing + Warehouse) complete on 2026-12-07: PO from requisitions, quarantine receipt, QA lot gate, Kartu Stock ledger, FEFO staging with dispense, PO/pick-list/tag prints, four synced inbound tables, netting against reserved stock.
- Plan 4 (Production + QA/QC + Logistics) complete on 2026-12-07: BMR phases and BTIP, clearance-gated bulk/pack execution with rendemen, IPC limit validation, release disposition, FEFO backflush on FG receipt, Kartu Stock Barang Jadi and Surat Jalan, ten synced tables.
- Plan 5 (Settings, Users, Audit, Recode + SKU tools, OCR UI integration) complete on 2026-12-07: Admin settings with backup/restore/reset, audit housekeeping, Master User roster with password + forced-password flows, audit viewer, one-time SKU recode with crosswalk export, and PDF import for formula plus lab/stability/machine documents through the `formula-ocr` Edge Function (per-kind env routing, not yet deployed).
- Plan 6 code work (dashboard, role matrix, print diffs) complete on 2026-12-08: legacy "live briefing" dashboard ported with its stats helpers, five-role e2e matrix, and a legacy-vs-rewrite print harness that diffs normalised `#print-area` text for BOM / PO / pick list / tag. The harness caught two parity bugs, both fixed: the rewrite BOM print now reproduces the production "BILL OF MATERIAL REQUEST" document, and `savePpicRun` again falls back to the material's supplierId so demo requisitions group into one PO per supplier like legacy. Cutover (root = rewrite, legacy at /legacy/), Edge Function deployment and legacy removal remain open checkpoints awaiting explicit approval.
