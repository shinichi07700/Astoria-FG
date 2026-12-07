# Settings, Users, Audit, Recode & OCR Implementation Plan (Plan 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the last unported control surfaces — Admin Settings & Data (backup/restore/reset, audit housekeeping, demo pipeline), the Master User roster with password flows and a forced-password gate, the Audit Log viewer, the one-time SKU Recode tool with crosswalk export, and PDF import into Master Formula (formula plus lab/stability/machine sub-documents) through the `formula-ocr` Edge Function.

**Architecture:** The store gains four legacy APIs (`saveSettings`, `exportJSON`, `importJSON`, `resetToSample`) and a downloadable-backup hook; auth gains roster/password helpers and the session exposes `pw_temp` plus a PASSWORD_RECOVERY flag; four React pages join `PAGES`; OCR splits into a client (`lib/ocr.ts`, kind selector + validation) and pure draft mappers (`features/formulas/ocrDrafts.ts`) ported line-for-line from `assets/js/ocr-import.js`; the Edge Function routes per document kind through per-kind env vars, falling back to the formula upstream only for `formula`.

**Tech Stack:** Vite 8, React 19, TypeScript strict, TanStack Router, supabase-js v2, Vitest + Testing Library (jsdom), Playwright (mocked Supabase), oxlint, Deno Edge Function (code only, no deploy). No new dependencies.

**Spec:** [2026-12-07-mes-rewrite-foundation.md](file:///G:/My%20Drive/Qoder/Astoria/FG/docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md) (roadmap item "Plan 5 — Settings, Users, Audit, Recode + SKU tools, OCR UI integration"), [2026-12-07-astoria-mes-rewrite-stack-refresh-design.md](file:///G:/My%20Drive/Qoder/Astoria/FG/docs/superpowers/specs/2026-12-07-astoria-mes-rewrite-stack-refresh-design.md), legacy sources `assets/js/views-sim.js` (`settings`, `audit`), `assets/js/views-users.js`, `assets/js/views-recode.js`, `assets/js/ocr-import.js`, `assets/js/audit-prune.js`, `assets/js/demo-seed.js`, `assets/js/store.js` (`exportJSON`/`importJSON`/`resetToSample`), `assets/js/views-master.js` (import handler), `tests/audit-prune.test.js`, `tests/ocr-import.test.js`, `tests/demo-seed.test.js`.

## Global Constraints

- Work in the local clone `C:/Qoder/Astoria-FG` on branch `mes-rewrite`; every shell block starts with `cd /c/Qoder/Astoria-FG/web`.
- TypeScript strict; no `any` in public signatures; no new npm dependencies.
- **No local-only mode.** A signed-in cloud session is assumed everywhere. Settings, Users and Recode stay Admin-gated (`canOpenNav` already hides them; pages re-check via `useSession().role`). There is no `!(window.Sync && Sync.enabled())` escape hatch from the legacy app.
- The per-document n8n webhook URL/token card from legacy Settings is **not ported**. Tokens live in Edge Function env vars; no secret may appear in browser code or the database. The UI therefore ships without that card by design.
- Store logic is ported **verbatim** from `assets/js/store.js` in wording: audit action/entity/detail strings, toast text, confirm text and validation order must match the legacy sources. `sync?.mark` / `markAll` fire exactly where `Sync.mark` did.
- OCR is tolerant by contract: unknown keys are ignored, unmatched masters become blank plus a warning, and no value is invented. The n8n payload's own `warnings` array is passed through.
- Edge Function changes are **code only**; deploying it is Plan 6 (cutover). Never log or echo `N8N_OCR_TOKEN`.
- Print output continues to use `docShell` and `Engine.esc`. UI copy is English; keep the rose/cream tokens.
- Out of scope: Plan 6 parity e2e/print diffs/cutover, new dashboards, new tables or migrations.

---

### Task 1: Store settings, backup export/import and reset

**Files:**
- Modify: `src/lib/store/types.ts` (Meta demo flags)
- Modify: `src/lib/store/createStore.ts` (opts + four APIs)
- Test: `tests/unit/storeSettings.test.ts`

**Interfaces:**
- Consumes: `normalizeDb`, `seed`, `Engine.download`, `Engine.todayISO`, `SeqKey` helpers, existing `StoreSync`.
- Produces: `createStore(opts)` accepts `download?: (filename: string, text: string, mime?: string) => void` (default `Engine.download`).
- Produces: `saveSettings(user: Meta["user"], expWarnDays: number): void`, `exportJSON(): string`, `importJSON(text: string): void`, `resetToSample(): void` on `StoreApi`.
- Produces: optional `Meta` fields `demoLoaded`, `demoSoId`, `demoFgId`, `demoPackWoId` consumed by Tasks 7 and 8.

- [ ] **Step 1: Write the failing test** `tests/unit/storeSettings.test.ts`.

```ts
import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { SEQ_KEYS } from "../../src/lib/store/types";

function memoryStorage() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_k: string, next: string) => { value = next; } };
}

describe("store settings and backup", () => {
  it("saves acting user, warning window and audits the change", () => {
    const store = createStore({ storage: memoryStorage(), seed });
    store.saveSettings({ name: "  Sari  ", email: "sari@astoriaprima.co.id", role: "Admin" }, 30);
    expect(store.get().meta.user).toEqual({
      name: "Sari", email: "sari@astoriaprima.co.id", role: "Admin",
    });
    expect(store.get().meta.expWarnDays).toBe(30);
    expect(store.get().audit[0]).toMatchObject({
      action: "UPDATE", entity: "Settings",
      detail: "user Sari (Admin), NA warning 30 days",
    });
    expect(store.get().meta.user.name).toBe("Sari");
  });

  it("defaults name and warning window like the legacy form", () => {
    const store = createStore({ storage: memoryStorage(), seed });
    store.saveSettings({ name: "   ", email: "", role: "PPIC" }, Number.NaN);
    expect(store.get().meta.user.name).toBe("User");
    expect(store.get().meta.expWarnDays).toBe(90);
  });

  it("exports a dated JSON backup through the download hook", () => {
    const calls: string[] = [];
    const store = createStore({
      storage: memoryStorage(), seed,
      download: (filename, text) => calls.push(`${filename}|${text.slice(0, 1)}`),
    });
    const text = store.exportJSON();
    expect(JSON.parse(text).fgs.length).toBeGreaterThan(0);
    expect(calls[0]).toMatch(/^astoria-fg-suite-backup-\d{4}-\d{2}-\d{2}\.json\|/);
  });

  it("rejects a file that is not a backup", () => {
    const store = createStore({ storage: memoryStorage(), seed });
    expect(() => store.importJSON("{\"foo\":1}")).toThrow("Not a valid backup file");
  });

  it("restores a backup, audits it and marks every table dirty", () => {
    const marks: string[] = [];
    const store = createStore({ storage: memoryStorage(), seed });
    store.bindSync({
      mark: () => {}, markAudit: () => {}, flushSoon: () => {},
      markAll: () => { marks.push("all"); },
    });
    const backup = store.get();
    backup.fgs[0].deskripsi = "Restored Product";
    store.hydrate(seed());
    store.importJSON(JSON.stringify(backup));
    expect(store.get().fgs[0].deskripsi).toBe("Restored Product");
    expect(store.get().audit[0]).toMatchObject({ action: "IMPORT", entity: "Database", detail: "Full backup restored" });
    expect(marks).toContain("all");
  });

  it("resets to the sample dataset with a complete sequence map", () => {
    const store = createStore({ storage: memoryStorage(), seed });
    store.get().fgs = [];
    store.resetToSample();
    expect(store.get().fgs.length).toBeGreaterThan(0);
    for (const key of SEQ_KEYS) expect(typeof store.get().meta.seq[key]).toBe("number");
  });
});
```

- [ ] **Step 2: Run it and confirm failure.**

Run: `npx vitest --run tests/unit/storeSettings.test.ts`
Expected: FAIL — `saveSettings`/`exportJSON`/`importJSON`/`resetToSample` are not functions.

- [ ] **Step 3: Extend `Meta`** in `types.ts` (after `fgStatus`):

```ts
  /* demo pipeline flags written by the Admin seed (Plan 5) */
  demoLoaded?: boolean;
  demoSoId?: string;
  demoFgId?: string;
  demoPackWoId?: string;
```

- [ ] **Step 4: Implement in `createStore.ts`.**

Extend the opts type:

```ts
export function createStore(opts: {
  storage?: StorageLike;
  seed?: () => Db;
  download?: (filename: string, text: string, mime?: string) => void;
} = {}) {
  const storage = opts.storage ?? window.localStorage;
  const seedFn = opts.seed ?? seed;
  const download = opts.download ?? Engine.download;
```

Add after `setUser`:

```ts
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
```

Export the four in the returned object next to `setUser`:

```ts
    setUser, saveSettings, exportJSON, importJSON, resetToSample,
```

- [ ] **Step 5: Run the test, then the full unit suite.**

Run: `npx vitest --run tests/unit/storeSettings.test.ts` → PASS.
Run: `npx vitest --run` → no regressions.
Run: `npx tsc -b` → clean.

- [ ] **Step 6: Commit.**

```bash
git add web/src/lib/store/types.ts web/src/lib/store/createStore.ts web/tests/unit/storeSettings.test.ts
git commit -m "feat(web): settings, backup restore and sample reset in the store"
```

---

### Task 2: Audit prune core and RPC wrappers

**Files:**
- Create: `src/features/audit/prune.ts`
- Test: `tests/unit/auditPrune.test.ts`

**Interfaces:**
- Produces: `RETENTION_DAYS = 730`, `WIB_MS`, `floorDate(nowMs: number): string`, `cutoffUtc(day: string): string | null`, `fmtBytes(n: unknown): string`, `fmtOldest(iso: unknown): string`.
- Produces: `AuditStats { row_count: number; oldest: string | null; size_bytes: number }`, `loadAuditStats(client?): Promise<AuditStats>`, `pruneAudit(day: string, client?): Promise<{ removed: number }>` (throws `"Pick a cutoff date first."` when `cutoffUtc` is null).

- [ ] **Step 1: Port every golden vector from `tests/audit-prune.test.js`** into `tests/unit/auditPrune.test.ts` (same values):

```ts
import { describe, expect, it } from "vitest";
import {
  RETENTION_DAYS, cutoffUtc, floorDate, fmtBytes, fmtOldest,
} from "../../src/features/audit/prune";

describe("audit prune", () => {
  it("retains 730 days", () => expect(RETENTION_DAYS).toBe(730));
  it("floors the date in WIB", () => {
    expect(floorDate(Date.UTC(2026, 9, 7))).toBe("2024-10-07");
    expect(floorDate(Date.UTC(2026, 9, 7, 14, 0))).toBe("2024-10-07");
    expect(floorDate(Date.UTC(2026, 9, 7, 16, 59))).toBe("2024-10-06");
    expect(floorDate(Date.UTC(2026, 9, 7, 17, 0))).toBe("2024-10-07");
    expect(floorDate(Number.NaN)).toBe("");
  });
  it("converts a plain date to a WIB-midnight UTC cutoff", () => {
    expect(cutoffUtc("2025-10-07")).toBe("2025-10-06T17:00:00.000Z");
    expect(cutoffUtc("2026-01-01")).toBe("2025-12-31T17:00:00.000Z");
    expect(cutoffUtc("2025-02-30")).toBeNull();
    expect(cutoffUtc("2025-10-07T00:00")).toBeNull();
    expect(cutoffUtc("garbage")).toBeNull();
  });
  it("formats byte sizes", () => {
    expect(fmtBytes(0)).toBe("0 B");
    expect(fmtBytes(736)).toBe("736 B");
    expect(fmtBytes(1024)).toBe("1.0 KB");
    expect(fmtBytes(90112)).toBe("88.0 KB");
    expect(fmtBytes(1572864)).toBe("1.5 MB");
    expect(fmtBytes(1073741824)).toBe("1.0 GB");
    expect(fmtBytes("x")).toBe("-");
  });
  it("formats the oldest entry in WIB", () => {
    expect(fmtOldest("2025-10-06T17:00:00.000Z")).toBe("2025-10-07 00:00");
    expect(fmtOldest("")).toBe("-");
    expect(fmtOldest(null)).toBe("-");
  });
});
```

Add RPC wrapper tests with a fake client:

```ts
  it("throws before calling the server on an invalid day", async () => {
    const rpc = vi.fn();
    await expect(pruneAudit("nope", { rpc })).rejects.toThrow("Pick a cutoff date first.");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("passes the cutoff and returns the removed count", async () => {
    const rpc = vi.fn(async () => ({ data: { removed: 7 }, error: null }));
    await expect(pruneAudit("2025-10-07", { rpc })).resolves.toEqual({ removed: 7 });
    expect(rpc).toHaveBeenCalledWith("admin_prune_audit", { cutoff: "2025-10-06T17:00:00.000Z" });
  });
```

Run `npx vitest --run tests/unit/auditPrune.test.ts` → FAIL (module missing).

- [ ] **Step 2: Implement `prune.ts`** as a verbatim port: `WIB_MS = 7 * 60 * 60 * 1000`; `floorDate` shifts `nowMs + WIB_MS` by 730 days using UTC parts; `cutoffUtc` accepts `/^\d{4}-\d{2}-\d{2}$/` only, round-trips the built UTC date to reject impossible dates, returns `new Date(Date.UTC(y,m-1,d) - WIB_MS).toISOString()`; `fmtBytes` follows the legacy 0/736/1024/… thresholds; `fmtOldest` parses ISO or returns `"-"`; `loadAuditStats` calls `client.rpc("admin_audit_stats", {})` and normalizes `{row_count, oldest, size_bytes}` with safe defaults; `pruneAudit` validates via `cutoffUtc` first.

- [ ] **Step 3: Green + types.**

Run: `npx vitest --run tests/unit/auditPrune.test.ts` → PASS.
Run: `npx tsc -b` → clean.

- [ ] **Step 4: Commit.**

```bash
git add web/src/features/audit/prune.ts web/tests/unit/auditPrune.test.ts
git commit -m "feat(web): audit prune core with RPC wrappers"
```

---

### Task 3: Session and auth plumbing (pw_temp, recovery, roster, passwords)

**Files:**
- Modify: `src/lib/auth.ts`
- Modify: `src/features/auth/SessionProvider.tsx`
- Test: `tests/unit/authPassword.test.ts` (extend `tests/unit/auth.test.ts` if preferred)

**Interfaces:**
- Produces: `loadProfile(userId, client?)` now selects `role, full_name, email, pw_temp` and returns `{ role, fullName, email, pwTemp: boolean }`.
- Produces: `ProfileRow { id, email, full_name, emp_id, role, updated_at, pw_temp }`.
- Produces: `listProfiles(client?)`, `upsertProfile(patch: {id; full_name?; role?; email?; emp_id?; pw_temp?}, client?)`, `changePassword(email, current, next, client?)` (re-auth then `updateUser`), `setNewPassword(next, client?)`, `sendResetEmail(email, redirectTo, client?)`.
- Produces: `SessionState` signedIn gains `pwTemp: boolean`; `useSessionOps()` returns `{ reload(): Promise<void>; recovery: boolean; clearRecovery(): void }`.
- Consumes: `getSupabase()`; all functions accept an injected minimal client for tests.

- [ ] **Step 1: Write failing tests** with chain fakes:

```ts
it("lists the roster ordered by email", async () => {
  const rows = [{ id: "u1", email: "a@x", full_name: "A", emp_id: "E1", role: "Admin", updated_at: "", pw_temp: false }];
  const order = vi.fn(async () => ({ data: rows, error: null }));
  const select = vi.fn(() => ({ order }));
  const client = { from: () => ({ select }) };
  await expect(listProfiles(client)).resolves.toEqual(rows);
  expect(select).toHaveBeenCalledWith("id, email, full_name, emp_id, role, updated_at, pw_temp");
  expect(order).toHaveBeenCalledWith("email", { ascending: true });
});

it("re-authenticates before changing a password", async () => {
  const signInWithPassword = vi.fn(async () => ({ error: null }));
  const updateUser = vi.fn(async () => ({ error: null }));
  const client = { auth: { signInWithPassword, updateUser } };
  await changePassword("a@x", "old-pass", "new-pass-1", client);
  expect(signInWithPassword).toHaveBeenCalledWith({ email: "a@x", password: "old-pass" });
  expect(updateUser).toHaveBeenCalledWith({ password: "new-pass-1" });
});

it("stops when the current password is wrong", async () => {
  const client = {
    auth: {
      signInWithPassword: vi.fn(async () => ({ error: new Error("Invalid login credentials") })),
      updateUser: vi.fn(),
    },
  };
  await expect(changePassword("a@x", "bad", "new-pass-1", client)).rejects.toThrow("Invalid login credentials");
  expect(client.auth.updateUser).not.toHaveBeenCalled();
});

it("sends a reset link with the app redirect", async () => {
  const resetPasswordForEmail = vi.fn(async () => ({ error: null }));
  const client = { auth: { resetPasswordForEmail } };
  await sendResetEmail("a@x", "https://example.test/app/", client);
  expect(resetPasswordForEmail).toHaveBeenCalledWith("a@x", { redirectTo: "https://example.test/app/" });
});
```

Also assert `loadProfile` maps `pw_temp: true` into `pwTemp: true` and defaults to `false` when null.

- [ ] **Step 2: Run and confirm failure** (`npx vitest --run tests/unit/authPassword.test.ts`).

- [ ] **Step 3: Implement.** `listProfiles` selects the exact column list and orders `email` ascending. `upsertProfile`:

```ts
export async function upsertProfile(
  patch: Partial<ProfileRow> & { id: string },
  client = getSupabase(),
): Promise<void> {
  const { error } = await client.from("profiles").upsert({ ...patch, updated_at: new Date().toISOString() });
  if (error) throw error;
}
```

`changePassword` calls `signInWithPassword`, throws its error, then `updateUser({ password: next })` and throws that error. `setNewPassword` calls only `updateUser`. `sendResetEmail` calls `resetPasswordForEmail(email, { redirectTo })`.

- [ ] **Step 4: Extend `SessionProvider`.** `signedIn` state becomes `{ state; user; role; pwTemp }`. Keep `pwTemp` false when the profile is missing. Add:

```ts
const OpsContext = createContext<SessionOps>({
  reload: async () => {}, recovery: false, clearRecovery: () => {},
});
```

`reload()` re-runs `getSession` + `loadProfile` and sets state. In `onAuthStateChange`, when `_event === "PASSWORD_RECOVERY"` set `recovery` true before loading the profile. Sign-out clears recovery. Export `useSessionOps()`.

- [ ] **Step 5: Green + types.**

Run: `npx vitest --run tests/unit/authPassword.test.ts tests/unit/auth.test.ts` → PASS.
Run: `npx tsc -b` → clean.

- [ ] **Step 6: Commit.**

```bash
git add web/src/lib/auth.ts web/src/features/auth/SessionProvider.tsx web/tests/unit/authPassword.test.ts
git commit -m "feat(web): session temp-password flag, recovery, roster and password helpers"
```

---

### Task 4: Account chip, password panel, forced-password gate, forgot password

**Files:**
- Create: `src/features/auth/PasswordPanel.tsx`
- Create: `src/features/auth/AccountModal.tsx`
- Create: `src/features/auth/ForcePasswordPage.tsx`
- Modify: `src/features/auth/LoginPage.tsx`
- Modify: `src/ui/shell/AppShell.tsx`, `src/ui/shell/shell.css`
- Modify: `src/routes/router.tsx`
- Test: `tests/unit/passwordValidation.test.ts`

**Interfaces:**
- Produces: `validatePasswordChange(input: { current: string; next: string; repeat: string; recovery?: boolean }): string | null` with the legacy messages in order: `"Enter your current password"`, `"New password must be at least 8 characters"`, `"New passwords do not match"`, `"New password must differ from the current one"`.
- Produces: `PasswordPanel({ recovery?, onSubmit(mode, current, next): Promise<void> })` rendering three password fields (current hidden in recovery) and inline errors.
- Produces: `AppShell` topbar with `AccountChip` (`<name> · <role>`, opens `AccountModal`); modal shows email, role, PasswordPanel, Sign out.
- Consumes: `useSession`, `useSessionOps`, `changePassword`, `setNewPassword`, `upsertProfile`, `signOut`.

- [ ] **Step 1: Write the failing validation test.** Cover each branch and the success case (`null`). Also assert mismatch wins over length? No — legacy checks length before mismatch; keep that order and assert `{ next: "123", repeat: "456" }` returns the length message.

- [ ] **Step 2: Implement the panel and pages.**
  - `PasswordPanel` submits via `changePassword(email, current, next)` when not recovery, else `setNewPassword(next)`.
  - `ForcePasswordPage` renders when `pwTemp || recovery`; copy: `"Choose a new password to continue."`; on success: when `pwTemp` call `upsertProfile({ id, pw_temp: false })`, then `reload()`, `clearRecovery()`.
  - `AccountModal` reuses `PasswordPanel`, toasts `"Password updated"`, closes; Sign out calls `signOut()`.
  - `LoginPage` gains a `Forgot your password?` toggle; submit calls `sendResetEmail(email, window.location.origin + routerBasepath(import.meta.env.BASE_URL))` and shows `Reset link sent to <email> — check the inbox.`
  - `ShellRoute` gates before `CloudStoreProvider`: if `session.pwTemp || ops.recovery` render `ForcePasswordPage`.
  - `AppShell` adds a topbar above the nav view: `.shell__top` with the chip; keep `SyncChip` untouched.

- [ ] **Step 3: Gate.**

Run: `npx vitest --run tests/unit/passwordValidation.test.ts` → PASS.
Run: `npx tsc -b` and `npx oxlint src` → clean (0 errors; baseline warnings allowed).

- [ ] **Step 4: Commit.**

```bash
git add web/src/features/auth web/src/ui/shell/AppShell.tsx web/src/ui/shell/shell.css web/src/routes/router.tsx web/tests/unit/passwordValidation.test.ts
git commit -m "feat(web): account chip, password panel and forced-password gate"
```

---

### Task 5: Master User roster

**Files:**
- Create: `src/features/users/rules.ts`
- Create: `src/features/users/UsersPage.tsx`
- Test: `tests/unit/usersRules.test.ts`

**Interfaces:**
- Produces: `demoteBlocked(rows: { id: string; role: string }[], id: string, nextRole: string): boolean` — true only when the target is the sole Admin being demoted.
- Consumes: `ROLES` from `src/lib/rbac`, `listProfiles`, `upsertProfile`, `useSession`, `useSessionOps().reload`, `useToast`, `useConfirm`.

- [ ] **Step 1: Test `demoteBlocked`**: sole Admin → true; Admin with a peer → false; non-Admin → false; no-op Admin→Admin → false.

- [ ] **Step 2: Build the page.**
  - Admin-only card: `"Master User"` head; if `role !== "Admin"` show `role="alert"` `"Restricted to Admin."`.
  - Info card `"What this page can and cannot do"` with the legacy kv copy: roster edits sync to Supabase `profiles`; passwords are changed through the account modal; deleting accounts happens in the Supabase dashboard.
  - Roster `DataTable` columns: Email, Name (`TextInput`), Emp ID (`TextInput`), Role (`Select` over `ROLES`), Last change, action Save.
  - Save validations in legacy order: empty name → `"Full name is required"`; `demoteBlocked` → `"This is the only Admin account - promote another person to Admin first"`; no-op diff → `Nothing changed for <email>`.
  - Commit: `upsertProfile({ id, full_name, emp_id, role })`; audit happens through the settings/profile path only when self-editing — for other users no local audit (legacy audit lives server-side via updated_at). Refresh rows; toast `Saved <email>`.
  - Self-edit: after upsert call `reload()` so role changes re-render nav immediately.

- [ ] **Step 3: Gate.** `npx vitest --run tests/unit/usersRules.test.ts`; `npx tsc -b`; `npx oxlint src`.

- [ ] **Step 4: Commit.**

```bash
git add web/src/features/users web/tests/unit/usersRules.test.ts
git commit -m "feat(web): master user roster with last-admin guard"
```

---

### Task 6: Audit log page

**Files:**
- Create: `src/features/audit/filter.ts`
- Create: `src/features/audit/AuditPage.tsx`
- Test: `tests/unit/auditFilter.test.ts`

**Interfaces:**
- Produces: `filterAudit(rows: AuditEntry[], q: string): AuditEntry[]` — case-insensitive substring across `ts`, `user`, `role`, `action`, `entity`, `detail`; trimmed query returns the input array.
- Consumes: `useDb().audit`, `PageHead`, `Card`, `DataTable`, `TextInput`.

- [ ] **Step 1: Test `filterAudit`** with three rows (WIB timestamps, mixed users/entities): empty query returns all; `"recode"` matches entity; `"sari"` matches user; no match returns `[]`.

- [ ] **Step 2: Build the page**: `Audit Log` head with count hint; filter input; columns Waktu (WIB), User, Role, Action, Entity, Detail; empty text `"No audit entries yet."`.

- [ ] **Step 3: Gate + commit.**

```bash
git add web/src/features/audit/filter.ts web/src/features/audit/AuditPage.tsx web/tests/unit/auditFilter.test.ts
git commit -m "feat(web): audit log viewer"
```

---

### Task 7: Settings & Data page

**Files:**
- Modify: `src/store/StoreProvider.tsx` (expose sync engine)
- Create: `src/features/settings/SettingsPage.tsx`
- Test: covered by Plan 5 e2e (Task 13) plus store tests from Task 1

**Interfaces:**
- Produces: `useSyncEngine(): SyncEngine | null` context (set from `startCloudSync` result, cleared on unmount) exposing `pendingCount()`, `flush()`, `status()`.
- Consumes: `useStore`, `useDb`, `useSession`, `useSessionOps`, `useToast`, `useConfirm`, `upsertProfile`, `loadAuditStats`, `pruneAudit`, `floorDate`, `fmtBytes`, `fmtOldest`, `buildDemoPipeline` (Task 8 — for this task, render the demo card only after Task 8; until then the card does not exist and the import is added in Task 8).

- [ ] **Step 1: Expose the engine** in `StoreProvider`: `const EngineContext = createContext<SyncEngine | null>(null)`; store the result in state on resolve; provide it; `useSyncEngine()` throws outside provider.

- [ ] **Step 2: Build the page**, Admin-only with `"Restricted to Admin."` fallback:
  - **Cloud database (Supabase)** — status via `SYNC_LABEL`, account email, role, `String(engine?.pendingCount() ?? 0)`, buttons `Sync now` (calls `engine.flush()` then toast `"Sync started"`) and `Sign out` (`signOut()`).
  - **Acting user & parameters** — Name, Email, Role (locked with hint `"Only Admin can change roles."` when the acting role is not Admin — unreachable on this page but kept for parity), NA warning days. Save: `store.saveSettings({name,email,role}, days)`; then `upsertProfile({ id, full_name, role, email })` swallowing remote errors like legacy; `reload()`; toast `"Settings saved"`.
  - **Data management** — `Export backup (JSON)` → `store.exportJSON()`; `Import backup (JSON)` → hidden file input, `store.importJSON(text)` and toast `"Backup restored"`, catch toast `Import failed: <message>`; `Export Master F/G CSV` → `store.exportMasterCSV()`; `Reset to sample data` → confirm `"Replace ALL current data with the sample dataset?"` then `startTransition`-free `store.resetToSample()` + toast `"Sample data restored"`.
  - **Audit log housekeeping** — stats kv (Total entries, Oldest entry (WIB), Table size) with `Refresh stats`; date input min/value `floorDate(Date.now())`; hint `"Retention floor: the last 730 days can never be pruned - the server refuses a newer cutoff."`; `Prune older entries` validates `cutoffUtc(day)` else toast `"Pick a cutoff date first."`; confirm `"Permanently delete every audit entry older than <day> (WIB)? This cannot be undone."`; on success: filter local `db.audit` by date prefix, `store.audit("DELETE","Audit Log",...)`, `store.save()`, `engine.flush()`, toast `"<n> audit entries pruned"`, refresh stats. Errors toast `Prune failed: <message>`.
  - **Business rules implemented (v1)** — static list with the six legacy bullets.
  - No OCR webhook card (see Global Constraints).

- [ ] **Step 3: Gate.**

Run: `npx vitest --run` (regressions), `npx tsc -b`, `npx oxlint src`.

- [ ] **Step 4: Commit.**

```bash
git add web/src/store/StoreProvider.tsx web/src/features/settings/SettingsPage.tsx
git commit -m "feat(web): settings and data page with audit housekeeping"
```

---

### Task 8: Demo pipeline seed

**Files:**
- Create: `src/lib/store/demoSeed.ts`
- Modify: `src/features/settings/SettingsPage.tsx` (demo card)
- Test: `tests/unit/demoSeed.test.ts`

**Interfaces:**
- Produces: `buildDemoPipeline(store: StoreApi): { alreadyLoaded: boolean; ok: boolean; soNo: string; packWoNo: string; releaseNo: string; message: string }` plus constants `DEMO_FG`, `CUST_ID`, `ORDER_QTY`.
- Consumes: `createRbac`, `Netting.plan`, `buildPlanInput`, store APIs `saveMaster`, `saveMaterial`, `saveSalesOrder`, `transitionSO`, `savePpicRun`, `createPoFromPr`, `receivePoLine`, `setLotStatus`, `createLineClearance`, `setClearanceStatus`, `transitionBulkWo`, `fefoPick`, `createStaging`, `dispenseStaging`, `saveBulkPhase`, `createBtipTransfer`, `saveBtipTransfer`, `createPackWo`, `saveWorkOrderPack`, `transitionPackWo`, `createRelease`, `setReleaseDisposition`, `releaseApproved`, `audit`, `save`.

- [ ] **Step 1: Write the failing test** (adapted from `tests/demo-seed.test.js`): fresh store with `storage`, role Admin, `seed`; `buildDemoPipeline(store)`; assert `ok === true`, SO `Confirmed`, pack WO `Done`, approved release, `meta.demoLoaded === true`, and that the audit detail starts with `"Loaded end-to-end sample for MSLSKLQ001A01"`. Second call returns `alreadyLoaded: true` without mutating.
  For non-Admin (`store.setUser({name:"U",email:"u@x",role:"PPIC"})`) it throws `"Load the demo pipeline as Admin - the chain signs off every department's state machine."`

- [ ] **Step 2: Port `demo-seed.js` verbatim** into `demoSeed.ts`, substituting:
  - `Store.saveCustomer` → `store.saveMaster("customer", cust, !store.customerById(CUST_ID), CUST_ID)`;
  - `Store.saveSupplier` → `store.saveMaster("supplier", s, !store.supplierById(s.id), s.id)`;
  - `RBAC.isAdmin()` → `createRbac(store.get().meta.user.role).isAdmin()`;
  - `Netting.plan(buildPlanInput(bom, {...}))` → `Netting.plan(buildPlanInput({ bom, orderQty, nettoPerUnit, bj, lossFactor, deliveryDate, materials: db.materials, mixers: db.mixers, allocated: store.allocatedOf }))`.
  Keep every constant (`DEMO_FG`, `CUST_ID`, `ORDER_QTY 9500`, `NETTO 0.1`, `BJ 1`, `LOSS 0.03`, `YIELD_PCS 9310`, `REJECTS 190`, `BATCH_LOT`, suppliers, `MAT_ENRICH`), both clearance checklists, phase definitions and the final audit/message strings exactly. Write the demo flags with `Object.assign(db.meta, { demoLoaded: true, demoSoId: so.id, demoFgId: DEMO_FG, demoPackWoId: pack.id })`.

- [ ] **Step 3: Add the demo card** to Settings (Admin always true on this page): title `"Demo pipeline (end-to-end sample)"`, the legacy description paragraph, button `Load demo pipeline`; confirm `"Load the demo pipeline? This adds sample master data and documents to the current dataset."`; toast `res.message` with `"err"` when `alreadyLoaded`; catch toast `Demo build failed: <message>`.

- [ ] **Step 4: Gate.** `npx vitest --run tests/unit/demoSeed.test.ts`; full unit suite; `npx tsc -b`; `npx oxlint src`.

- [ ] **Step 5: Commit.**

```bash
git add web/src/lib/store/demoSeed.ts web/src/features/settings/SettingsPage.tsx web/tests/unit/demoSeed.test.ts
git commit -m "feat(web): demo pipeline seed and settings card"
```

---

### Task 9: SKU Recode page and crosswalk export

**Files:**
- Create: `src/features/recode/propose.ts`
- Create: `src/features/recode/RecodePage.tsx`
- Test: `tests/unit/recodePropose.test.ts`

**Interfaces:**
- Produces: `waktuVal(s: string): number`, `legacyRows(db: Db): Fg[]` (id contains `"|"`, no brandId/seq; sorted oldest first via recent compare), `proposeRecode(db: Db, state: RecodeState): RecodeState` filling `app/form/netto/rev/seq/size` with `Engine.seqFor`/`Engine.sizeFor`, `recodeError(db: Db, state: RecodeState): string | null` returning the first legacy toast message.
- Consumes: `Engine.appOf`, `Engine.skuCode`, `Engine.validSkuCode`, `store.recodeFG`, `store.exportCrosswalkCSV`, `useConfirm`/`useToast` (no confirm — legacy confirms per row with a button).

- [ ] **Step 1: Test the proposal and validation order** with a fixture DB: two legacy FGs + one modern FG (excluded); a brand/formula/packaging triple yields the expected 13-char code; missing brand → `"Pick a brand"`; formula without `dosageForm` → `"Formula needs category + dosage form first"`; seq 0 or size `"!"` → `"Seq/size invalid"`; duplicate code of an existing FG → `"Code already issued: <code>"`; happy path → `null`.

- [ ] **Step 2: Implement `propose.ts`** as a direct port (including `waktuVal`'s non-padded timestamp parser and `fgCompare` tie-break).

- [ ] **Step 3: Build `RecodePage`:**
  - Head `"SKU Recode"` with `Export crosswalk CSV` (calls `exportCrosswalkCSV`).
  - Hint: `"<n> legacy SKU(s). Rows are proposed oldest-first; confirm each row (or fix the proposal) to issue its 13-char code. Ids and downstream documents never change; the old code is kept as Legacy Code."` or `"Nothing to recode - every SKU is on the 13-char scheme."`
  - Each row is a `Card`/preview box with old code + description, Brand/Formula/FPS `ComboBox`, Seq/Size overrides, read-only `New code` (mono), `Confirm recode` primary button.
  - Recompute on combo change; on confirm run `recodeError` → toast err, else `store.recodeFG(f.id, {brand, formulaId, packagingId, app, form, seq, size, netto, rev})` and toast `"Recoded <old> -> <code>"`.
  - Use `useDb()` for re-render after recode.

- [ ] **Step 4: Gate + commit.**

```bash
git add web/src/features/recode web/tests/unit/recodePropose.test.ts
git commit -m "feat(web): SKU recode page with crosswalk export"
```

---

### Task 10: OCR client validation, kinds and Edge Function routing

**Files:**
- Modify: `src/lib/ocr.ts`
- Modify: `supabase/functions/formula-ocr/index.ts`
- Test: `tests/unit/ocr.test.ts` (extend)

**Interfaces:**
- Produces: `OcrKind = "formula" | "lab" | "stab" | "machine"`; `importPdf(client, file, opts?: { kind?: OcrKind; timeoutMs?: number }): Promise<unknown>`.
- Validation order: `.pdf` only → `"Only .pdf files are supported - convert the Word document to PDF first"`; `size > 10 MB` → `"The PDF is larger than 10 MB"`; 120 s default timeout → `"Timed out waiting for the OCR workflow - try again or enter the data manually"`; function error message surfaced as-is; empty payload → `"OCR returned no data"`.
- Edge Function: reads header `x-ocr-kind` (allowlist; default `formula`), maps to `N8N_OCR_LAB_URL` / `N8N_OCR_STAB_URL` / `N8N_OCR_MACHINE_URL`, and only `formula` falls back to `N8N_OCR_URL`. Missing upstream → 503 `{ error: "<kind> OCR is not configured" }`.

- [ ] **Step 1: Extend the tests**: non-PDF rejection; 11 MB rejection (define `size`); `kind: "lab"` forwarded as header `{ "x-ocr-kind": "lab" }`; timeout with `timeoutMs: 1` and a never-resolving `invoke` rejecting with the timeout text.

- [ ] **Step 2: Implement** the checks before invoking; append nothing else to the FormData; forward `headers: { "x-ocr-kind": kind }`; race the invoke against a timer that rejects with the timeout message and clears on settle.

- [ ] **Step 3: Edge Function** rewrite of the upstream selection block:

```ts
const kindHeader = req.headers.get("x-ocr-kind") ?? "formula";
const kind = (["formula", "lab", "stab", "machine"].includes(kindHeader) ? kindHeader : "formula");
const envByKind: Record<string, string | undefined> = {
  formula: Deno.env.get("N8N_OCR_URL"),
  lab: Deno.env.get("N8N_OCR_LAB_URL"),
  stab: Deno.env.get("N8N_OCR_STAB_URL"),
  machine: Deno.env.get("N8N_OCR_MACHINE_URL"),
};
const upstreamUrl = envByKind[kind];
const upstreamToken = Deno.env.get("N8N_OCR_TOKEN");
if (!upstreamUrl || !upstreamToken) return json({ error: `${kind} OCR is not configured` }, 503);
```

- [ ] **Step 4: Gate + commit.** `npx vitest --run tests/unit/ocr.test.ts`; `npx tsc -b`; `npx oxlint src`.

```bash
git add web/src/lib/ocr.ts web/tests/unit/ocr.test.ts supabase/functions/formula-ocr/index.ts
git commit -m "feat(web): OCR client kinds and per-document Edge Function routing"
```

*(No deploy in Plan 5. The legacy token `1234567890` remains client-visible only in the old app; rotate it when the new upstreams are configured.)*

---

### Task 11: OCR draft mappers (formula, lab, stab, machine)

**Files:**
- Create: `src/features/formulas/ocrDrafts.ts`
- Test: `tests/unit/ocrDrafts.test.ts`, `tests/unit/ocrDraftsSub.test.ts`

**Interfaces:**
- Produces: `norm`, `num`, `stab`, `matchCustomer`, `matchMaterial`, `mapToFormulaDraft`, `mapToLabDraft`, `mapToStabDraft`, `mapToMachineDraft`, plus `DraftResult<T> { draft: T; warnings: string[]; existing: T | null }`.
- Drafts are full store records (`Formula` with default `bj:1`, `phMin:""`, `phMax:""`, `stab*:"-"`; `FormulaLab` seeded from `emptyLab`; `FormulaStab` from `emptyStab`; `FormulaMachine` from `emptyMachine`) with `id` resolved through `matchFormula` when the code exists, else the raw code.

- [ ] **Step 1: Port the golden vectors** from `tests/ocr-import.test.js` (fixtures C-001/C-002, RM-1001/RM-1002/PR-2001/PK-3001, formula `MR03-BN-01`):
  - `norm`, `num`, `stab`, customer cascade, material cascade (KEMAS rejected).
  - Formula payload: id trimmed, customer resolved, unknown `density` ignored, three kept lines (nameless dropped), unmatched line note `"from supplier X [unmatched: Mystery Powder]"`, warnings include the 105.000% sum, the unmatched material and pass through the n8n warning, no customer warning on success, `existing` found.
  - Missing-field payload: defaults and `"Customer not found in the document - pick it manually"`.
  - Sub-documents: lab `{ lab: { formulaCode, specs:[{parameter, std, method}], shelfLife, spr, storage } }`; stab with `TK/TKUL/T50/TM` plus an unknown condition warning and `stab()` folding; machine with a mixer name match, `parseEquipment` strings/objects, a legacy flat phase gaining `[speed: 120 rpm]`, and `timeType` default `"Pengadukan"`.

- [ ] **Step 2: Implement** the mapper module by porting `assets/js/ocr-import.js` lines 1–320, adapting field names only where the web types require it (`stabTk`… instead of `stabTk` already matches; `FormulaLab` cache columns come from `emptyLab`). Keep every warning string byte-identical.

- [ ] **Step 3: Gate + commit.**

```bash
git add web/src/features/formulas/ocrDrafts.ts web/tests/unit/ocrDrafts.test.ts web/tests/unit/ocrDraftsSub.test.ts
git commit -m "feat(web): OCR draft mappers for formula and sub-documents"
```

---

### Task 12: Formula editor PDF import UI

**Files:**
- Modify: `src/features/formulas/FormulaEditor.tsx`
- Test: covered by Task 13 e2e (`**/functions/v1/formula-ocr` route) and mapper unit tests

**Interfaces:**
- Consumes: `importPdf` with kind per tab (`comp → "formula"`, `lab → "lab"`, `stab → "stab"`, `machine → "machine"`), the four mappers, `getSupabase`.
- Produces: per-tab `Import PDF` button + hidden `<input type="file" accept=".pdf">`; an import banner with a `Dismiss` action; warnings rendered as a list.

- [ ] **Step 1: Implement the import flow** in the editor:
  - `const [importInfo, setImportInfo] = useState<{ kind: Tab; warnings: string[] } | null>(null)`.
  - Composition: `mapToFormulaDraft(payload, db)`; merge `setFormula({ ...draft, id: formula.id || draft.id, lines: draft.lines })`, ignoring draft lines when empty (keep current lines and warn instead? No — legacy replaces when the draft has lines; when empty, keep current lines).
  - Lab/stab/machine: call the matching mapper; `setLab({ ...draft, id: formula.id || draft.id })` etc.
  - On failure toast the error message; on success set banner `"Imported from PDF - review before saving."` plus warnings; imports never save by themselves (Save all persists with `status: "Draft"` stamps already in place).
  - Disable the import button while `busy`.

- [ ] **Step 2: Manual smoke** via the e2e route in Task 13 (mock returns `{ ok:true, formula:{...} }`).

- [ ] **Step 3: Gate + commit.**

```bash
git add web/src/features/formulas/FormulaEditor.tsx
git commit -m "feat(web): PDF import into the formula editor tabs"
```

---

### Task 13: Plan 5 e2e, full gate, completion note

**Files:**
- Create: `web/tests/e2e/settings.mock.spec.ts`
- Modify: `web/src/routes/router.tsx` (register `settings`, `users`, `audit`, `recode`)
- Modify: `docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md` (Completed section)

**Interfaces:**
- Consumes: the `mockCloud` harness pattern from `demand.mock.spec.ts`; a profiles responder that returns the roster array for roster selects and the object for `maybeSingle`.

- [ ] **Step 1: Register the pages** in `PAGES`:

```ts
  recode: RecodePage,
  audit: AuditPage,
  users: UsersPage,
  settings: SettingsPage,
```

- [ ] **Step 2: Write the e2e spec** (Admin unless stated):
  1. **Settings saves the acting user** — `/settings`; change Name to `Sari Admin`, click `Save settings`; toast `Settings saved`; the account chip shows `Sari Admin · Admin`; `/audit` shows `UPDATE` / `Settings` / `user Sari Admin (Admin), NA warning 90 days`.
  2. **Backup round-trip** — click `Export backup (JSON)` and await a download named `astoria-fg-suite-backup-*.json`; then `Import backup (JSON)` with that file via `setInputFiles` (read the download first, or synthesize `JSON.stringify` of a fixture); toast `Backup restored`.
  3. **Audit housekeeping renders** — Total entries label and the date input whose min is today−730 days; prune button disabled path is covered by the unit test (avoid deleting rows in e2e).
  4. **Demo pipeline** — click `Load demo pipeline`, confirm `Load demo`, wait for toast `Demo pipeline loaded`; `/so` contains a `Confirmed` row; `/settings` demo card error path on a second load shows the `already loaded` message.
  5. **Users roster** — `/users` lists `test.admin@astoriaprima.com`; editing the name and saving shows toast `Saved`; with role `Marketing` the nav item is absent and direct `/users` shows `This page is restricted to Admin.`
  6. **Audit filter** — type `Settings` and see only matching rows; clear restores all.
  7. **Recode empty state** — `/recode` shows `Nothing to recode - every SKU is on the 13-char scheme.`
  8. **OCR import** — route `**/functions/v1/formula-ocr` → `{ ok:true, formula:{ ffs:"MR03-BN-01", kategori:"Cream", customer:"", productName:"Imported Cream", lines:[{materialName:"Glycerin USP",pct:100}] }, warnings:["fixture"] }`; open Master Formula, edit `MR03-BN-01`, Composition tab, set the file input to a small `%PDF` buffer; banner `Imported from PDF - review before saving.` and product name `Imported Cream` are visible; no network call to n8n occurs.

- [ ] **Step 3: Run the full gate** in this order:

```bash
cd /c/Qoder/Astoria-FG/web
npx vitest --run
npx tsc -b
npx oxlint src
npx playwright test
npm run build
```

Expected: all tests pass (Plan 4 baseline 154 unit + new suites; e2e 12 + new spec), `tsc` clean, oxlint 0 errors (baseline warnings only), build OK with the chunk-size warning.

- [ ] **Step 4: Append the completion bullet** to `docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md`:

```markdown
- Plan 5 (Settings, Users, Audit, Recode + SKU tools, OCR UI integration) complete on 2026-12-07: Admin settings with backup/restore/reset, audit housekeeping, Master User roster with password + forced-password flows, audit viewer, one-time SKU recode with crosswalk export, and PDF import for formula plus lab/stability/machine documents through the `formula-ocr` Edge Function (per-kind env routing, not yet deployed).
```

- [ ] **Step 5: Final commit.**

```bash
git add web/src/routes/router.tsx web/tests/e2e/settings.mock.spec.ts docs/superpowers/plans/2026-12-07-mes-rewrite-foundation.md
git commit -m "feat(web): settings, users, audit and recode - finish Plan 5"
```

---

## Self-Review Notes

- Spec coverage: settings (Task 7), users + password flows (Tasks 3–5), audit viewer + housekeeping (Tasks 2, 6, 7), recode + crosswalk (Task 9), OCR client + mappers + editor integration + Edge Function kind routing (Tasks 10–12), demo pipeline (Task 8), parity gate (Task 13). The dropped webhook-config card is called out in Global Constraints and Task 7.
- Type consistency: `pwTemp` (session/auth) vs `pw_temp` (profiles row) is intentional; `DraftResult.existing` is `T | null` in every mapper; recode uses `size`/`sizeLetter` mapping at the store boundary exactly as legacy does.
- No deploy, no migration, no new dependency.
