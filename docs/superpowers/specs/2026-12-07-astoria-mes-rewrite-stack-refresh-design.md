# Astoria MES Rewrite — Stack Refresh

Date: 2026-12-07
Status: Agreed 2026-12-07. Supersedes the MES-rewrite and automation decisions of
`2026-11-11-astoria-platform-stack-design.md`; HR-eval/HRIS platform decisions carry forward.
Scope: Astoria MES (this repo) + platform decisions that govern its shared Supabase project

## Context

- The 2026-11-11 spec agreed one Supabase project for MES + HR-eval + HRIS, Option B
  (separate apps), and deferred the MES React rewrite indefinitely.
- Since then: migration 019 (730-day audit retention) and 020 (13-char SKU codification,
  brand master, FPS revision, role-guarded RLS) shipped; the n8n formula-OCR workflow went
  live on Sumopod with header-token auth; Google OAuth PKCE code shipped but the provider is
  disabled and the button hidden; HR-eval remains parked awaiting the HR team's KPI evaluation.
- A full re-brainstorm on 2026-12-07 re-examined the stack from scratch. The driver was the
  **MES rewrite plan**. The rewrite must buy **velocity and maintainability** only — not
  performance/realtime and not skills/career. Those goals decided against adding infrastructure.

## Decisions

1. **Rewrite timing — now.** Start during the HR-eval wait. Vanilla JS is frozen to hotfixes
   for the rewrite window; big-bang cutover when parity is reached.
2. **Framework — Vite + React 19 + TypeScript 5 SPA.** No Next.js for the MES: the app is
   purely client-side against Supabase + RLS, needs no SSR or server routes, and stays
   statically hosted. HR-eval keeps its own Next.js plan when it restarts.
3. **Hosting — GitHub Pages.** During the freeze the legacy app stays at `/` and the rewrite
   deploys as a live preview at `/next/` from the same repo. At cutover, Pages serves
   `web/dist` at the root and the legacy files are removed from the tree (kept in history).
4. **App structure — feature-sliced.** `web/src/features/<domain>/` for master-fg, formula,
   brand, bom, sales-order, ppic, purchasing, warehouse, production, qa, logistics, recode,
   users, settings, audit, ocr. Shared layers: `src/lib` (Supabase client, RBAC map, sync
   engine, generated types), `src/ui` (primitives), `src/routes`.
5. **Styling — plain CSS.** Existing rose/cream design tokens become CSS variables; component
   CSS uses CSS modules. No Tailwind. Print-faithful document CSS is preserved. No visual
   redesign at cutover — parity first.
6. **Data access — supabase-js v2 + generated types.** TypeScript types generated from the
   project DB after each migration and checked in. Anon key injected at build time from GitHub
   Actions secrets. RLS stays the server-side source of truth; no backend rewrite.
7. **Offline-first core is ported, not replaced.** `store.js` (localStorage db, audit trail)
   and `sync.js` (pending marks, audit queue, 1.2 s debounced flush, online detection,
   `local/login/syncing/cloud/offline` status) become typed modules consumed through React
   hooks. Offline edits keep queuing and flushing exactly as today.
8. **Auth — unchanged GoTrue.** Session in localStorage, idle-session timeout ported, `rbac.js`
   ported to TS as the single source for nav and route guards, temp-password flow preserved,
   Admin-only Settings preserved. Google OAuth code path kept but hidden until the provider is
   configured in the Supabase dashboard.
9. **n8n is a formal integration layer.** The self-hosted n8n (Sumopod) handles OCR and future
   document imports. The browser calls a Supabase Edge Function (`formula-ocr`) that verifies
   the user's JWT, holds the n8n token server-side, and forwards the PDF. The token never ships
   to the client. Planned lab/stability/machine webhooks follow the same proxy pattern.
10. **Environments — production only (revised 2026-12-07).** Originally a second staging
    project mirrored production for development and migration dry-runs. The user dropped
    staging the same day: the database holds no real business data yet, so the rewrite
    (including the `/next/` preview) targets production `txruugumfhnnqimvrmsp` directly.
    Migrations 015–019 applied to production on 2026-12-07; 020 was already applied. Revisit
    a dev/staging project once real production data exists.
11. **Testing.** Vitest ports the existing pure-logic tests with their fixtures (netting,
    sku-code, sku-store, audit-prune, demo-seed, OCR normalization) before each module is
    ported. Playwright covers the nine role views, golden paths, offline-queue flush, and
    per-document print diffs. A CI check fails if regenerated DB types differ; a startup schema
    probe shows a banner if the database lags the checked-in types (replaces ad-hoc
    optional-column probes).
12. **Full parity at cutover.** Every module, role view, print document, audit view, settings
    page, user admin, and the 13-char SKU tools move in one cutover. Vanilla is retired.
13. **No Go/Rust for the MES.** PostgREST + RLS, Edge Functions, and `pg_cron` cover every
    current backend need. A Go service is introduced only on a concrete trigger (heavy
    multi-step orchestration, reporting Postgres cannot serve, or a shared MES+HRIS backend);
    Rust remains reserved for stateless HRIS payroll compute. One language (TypeScript) across
    client and serverless keeps velocity high.
14. **Out of scope.** Realtime additions, SSR, an offline-sync library (RxDB/PowerSync), mobile
    clients, the HR-eval build, and any schema change in this refresh.

## Architecture

```
web/
  index.html            vite.config.ts
  src/
    main.tsx
    routes/             typed route tree, role guards
    lib/
      supabase.ts       client singleton + generated types
      rbac.ts           ported role map (nav + guards)
      store/            ported localStorage db + audit trail
      sync/             ported pending queue + debounced flush
      ocr.ts            Edge Function client
    ui/                 primitives, tokens.css, print/
    features/<domain>/  routes, components, queries, zod schemas
  tests/unit/           Vitest
  tests/e2e/            Playwright
supabase/
  migrations/           unchanged; 019-020 are the current baseline
  functions/formula-ocr/  JWT verify + n8n token proxy
```

**Port order:** shell/auth/RBAC/session → master F/G, brand, formula (FFS/FPS) →
BOM/materials/suppliers → sales order/PPIC → purchasing/warehouse → production/QA →
logistics → users/settings/audit → OCR → recode tools, each shipped with its print documents.

**Data flow:** React hooks → ported store (instant local state) → ported sync engine
(debounced upsert/delete marks) → PostgREST under RLS. OCR: form → Edge Function (JWT +
secret) → n8n → JSON back to the prefilled editor.

## Cutover gate

1. Playwright parity suite green against the target database.
2. Print outputs diff-approved per document.
3. Migration 020 confirmed applied on production; backup verified.
4. Pages deploy switched to `web/dist` at root; legacy files removed.

Rollback is a Pages redeploy of the legacy files, which remain in git history until the
rewrite branch is retired.

## Carried-forward platform decisions (unchanged from 2026-11-11)

- One Supabase project (`txruugumfhnnqimvrmsp`) for all Astoria systems; MES data never moves.
- HR-eval owns the employee model; the MES never creates `employees`; `profiles` stays as-is.
- Shared GoTrue identity; HR-eval/HRIS stack (Next.js 16/React 19/Tailwind, `@supabase/ssr`,
  TanStack Query, zod, react-hook-form) unchanged while parked.
- Schema ownership: `public` = MES migrations, `hr` = HR; expose `hr` in API settings.
- Account lifecycle owned by HR once HRIS exists; departments map 1:1 to the nine MES roles.
- Job-runner convention: small SQL → `pg_cron`; server logic → Edge Functions; n8n for
  external document/integration workflows; one shared Go service only when triggered.
- Security posture: default-deny RLS, salary-column protection in `hr`, minimal `service_role`,
  PITR/daily backups with a tested restore. PQC readiness is vendor-driven (TLS terminated by
  GitHub/Supabase; HS256 JWTs are symmetric); no app-level crypto.
- Additive-only schema evolution once mobile/beyond-web clients exist.
- MES audit retention stays 730 days; HR/payroll follows Indonesian law when it arrives.
- Mobile readiness: same Supabase client model, no backend rebuild; client choice deferred.

## Future HR integration (after HRIS authorization)

- Current scope is **MES only**. HR-eval/HRIS is not built and not integrated; `profiles` remains
  the MES-local identity. Nothing in the rewrite depends on an `hr` schema or employee IDs.
- When authorization to build HRIS for Astoria arrives, HR-eval/HRIS creates the `hr` schema and
  `hr.employees`; shared GoTrue identity is already in place, so no auth work is needed.
- One linking migration: `profiles.employee_id uuid references hr.employees`, backfilled by
  matching `emp_id`. Optional: Master User picks from `employees`, department defaults the MES role.
- No other MES changes; MES never writes `hr.*`; HR joins the existing Supabase project and no MES
  data moves.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Freeze overrun blocks business work | Timebox per module; master data first; hotfix channel stays open |
| Offline engine port regresses | Port engine tests first (TDD); Playwright offline scenarios |
| Print fidelity drifts | Per-document visual diff gate before cutover |
| Generated types drift from prod | CI regen check + runtime schema probe banner |
| Solo-dev bus factor | This spec + README port order + test suite as living documentation |

## Open actions

- ~~Create the staging Supabase project~~ — dropped 2026-12-07 (production has no real data yet); migrations 015–019 applied to production instead.
- Create the 11 `test.*@astoriaprima.com` accounts on production and add the four GitHub secrets.
- Set the rewrite kickoff date and announce the hotfix-only freeze.
- Rotate the OCR header token when moving it behind the Edge Function (the current value was
  client-visible in `supabase-config.js`).
- Configure the Google OAuth provider in the dashboard, or explicitly defer it.
- Review the n8n workflow README (states `gpt-4o-mini`) against the live model configuration;
  make n8n the single source of truth for the prompt/model.
- Verify migration 020 is applied on production before cutover.

## Supersession map

| 2026-11-11 decision | Status |
|---|---|
| 1 One Supabase, 2 HR owns employees, 3 shared identity, 4 HR-eval stack, 7 schema ownership, 8 account lifecycle, 9 role mapping, 11 security, 12 expose hr, 13 environments, 14 additive-only, 15 retention | Carried forward unchanged |
| 5 MES React rewrite deferred | Replaced — rewrite starts now |
| 6 Backend growth path | Updated — Edge Functions first; no Go/Rust for the MES |
| 10 Job runner | Updated — n8n formalized as the integration layer |
| 15 MES testing clause | Updated — Vitest + Playwright replace plain Node scripts |
| App topology Option B | Unchanged |
