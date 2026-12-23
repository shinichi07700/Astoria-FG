import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_ROLE_PERMS, NON_ADMIN_ROLES, PERM_KEYS } from "../../src/lib/permissions";

const ADMIN_ID = "00000000-0000-0000-0000-000000000001";
const RND_ID = "00000000-0000-0000-0000-000000000002";
const FIN_ID = "00000000-0000-0000-0000-000000000003";

interface PermRow { role: string; perm_key: string; level: string }
interface UserPermRow { user_id: string; perm_key: string; level: string }

function seedRoleRows(): PermRow[] {
  const rows: PermRow[] = [];
  for (const role of NON_ADMIN_ROLES) {
    for (const key of PERM_KEYS) {
      rows.push({ role, perm_key: key, level: DEFAULT_ROLE_PERMS[role][key] });
    }
  }
  return rows;
}

const ROSTER = [
  {
    id: ADMIN_ID,
    email: "test.admin@astoriaprima.com",
    full_name: "Test Admin",
    emp_id: "EMP-001",
    role: "Admin",
    updated_at: "2026-12-23T00:00:00Z",
    pw_temp: false,
  },
  {
    id: RND_ID,
    email: "test.rnd.formula@astoriaprima.com",
    full_name: "RND Formulator",
    emp_id: "EMP-002",
    role: "RND Formula",
    updated_at: "2026-12-23T00:00:00Z",
    pw_temp: false,
  },
  {
    id: FIN_ID,
    email: "test.finance@astoriaprima.com",
    full_name: "Finance Staff",
    emp_id: "EMP-003",
    role: "Finance",
    updated_at: "2026-12-23T00:00:00Z",
    pw_temp: false,
  },
];

async function mockCloud(page: Page, userId = ADMIN_ID) {
  const profile = ROSTER.find((r) => r.id === userId) ?? ROSTER[0];
  const session = {
    access_token: "mock-access-token",
    refresh_token: "mock-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 86400,
    user: {
      id: profile.id,
      aud: "authenticated",
      role: "authenticated",
      email: profile.email,
      email_confirmed_at: "2026-01-01T00:00:00Z",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  };

  const state = {
    roleRows: seedRoleRows(),
    userRows: [] as UserPermRow[],
    consoleErrors: [] as string[],
  };

  page.on("console", (msg) => {
    if (msg.type() === "error") state.consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => state.consoleErrors.push(err.message));

  await page.addInitScript((s) => {
    window.localStorage.setItem("sb-127-auth-token", JSON.stringify(s));
    window.print = () => {};
  }, session);

  await page.route("**/rest/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;

    if (path.endsWith("/profiles")) {
      if (url.search.includes("order=")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(ROSTER) });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/vnd.pgrst.object+json",
        body: JSON.stringify({
          role: profile.role,
          full_name: profile.full_name,
          email: profile.email,
          pw_temp: false,
        }),
      });
    }

    if (path.endsWith("/role_permissions")) {
      if (req.method() === "GET") {
        const roleFilter = url.searchParams.get("role");
        const filtered = roleFilter?.startsWith("eq.")
          ? state.roleRows.filter((r) => r.role === roleFilter.slice(3))
          : state.roleRows;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(filtered) });
      }
      if (req.method() === "POST") {
        const body = req.postDataJSON() as PermRow | PermRow[];
        const list = Array.isArray(body) ? body : [body];
        for (const item of list) {
          const idx = state.roleRows.findIndex((r) => r.role === item.role && r.perm_key === item.perm_key);
          if (idx >= 0) state.roleRows[idx] = { ...item };
          else state.roleRows.push({ ...item });
        }
        return route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
      }
    }

    if (path.endsWith("/user_permissions")) {
      if (req.method() === "GET") {
        const userFilter = url.searchParams.get("user_id");
        const filtered = userFilter?.startsWith("eq.")
          ? state.userRows.filter((u) => u.user_id === userFilter.slice(3))
          : state.userRows;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(filtered) });
      }
      if (req.method() === "POST") {
        const body = req.postDataJSON() as UserPermRow | UserPermRow[];
        const list = Array.isArray(body) ? body : [body];
        for (const item of list) {
          const idx = state.userRows.findIndex((u) => u.user_id === item.user_id && u.perm_key === item.perm_key);
          if (idx >= 0) state.userRows[idx] = { ...item };
          else state.userRows.push({ ...item });
        }
        return route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
      }
      if (req.method() === "DELETE") {
        const uidParam = url.searchParams.get("user_id") ?? "";
        const keyParam = url.searchParams.get("perm_key") ?? "";
        const uid = uidParam.startsWith("eq.") ? uidParam.slice(3) : "";
        const keys = keyParam.startsWith("in.(")
          ? keyParam.slice(4, -1).replace(/"/g, "").split(",")
          : [];
        state.userRows = state.userRows.filter((u) => !(u.user_id === uid && keys.includes(u.perm_key)));
        return route.fulfill({ status: 204, contentType: "application/json", body: "" });
      }
    }

    if (req.method() === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    return route.fulfill({ status: 201, contentType: "application/json", body: "" });
  });

  await page.route("**/auth/v1/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) }),
  );

  return state;
}

test("Admin edits Department Matrix and Staff Override Drawer cleanly", async ({ page }) => {
  const state = await mockCloud(page, ADMIN_ID);
  await page.goto("/users");

  await expect(page.getByRole("heading", { name: "Master User & Access" })).toBeVisible();
  await expect(page.getByRole("tab", { name: /Department Matrix/ })).toHaveAttribute("aria-selected", "true");

  // All 11 non-Admin department headers including RND Packaging and QC
  await expect(page.locator(".matrix-dept-name")).toHaveCount(11);
  await expect(page.locator(".matrix-dept-name", { hasText: "RND Packaging" })).toBeVisible();
  await expect(page.locator(".matrix-dept-name", { hasText: "QC" })).toBeVisible();

  // Filter to Master Material (5 sub-tab rows)
  await page.locator(".matrix-toolbar select").selectOption("Master Material");
  await expect(page.locator(".matrix-tbl tbody tr:not(.matrix-group-row)")).toHaveCount(5);

  // Reset group filter and search for Audit Log to verify view-only cap
  await page.locator(".matrix-toolbar select").selectOption("");
  await page.getByPlaceholder("Filter tab or sub-tab...").fill("Audit Log");
  await expect(page.locator(".matrix-tbl tbody tr:not(.matrix-group-row)")).toHaveCount(1);

  const auditFinCell = page.locator('button.matrix-cell-btn[title^="Finance — Audit Log:"]');
  await expect(auditFinCell).toHaveText("View");
  await auditFinCell.click();
  await expect(auditFinCell).toHaveText("—");
  await auditFinCell.click();
  await expect(auditFinCell).toHaveText("View"); // never cycles to Write

  // Edit QA / QC for Finance and save
  await page.getByPlaceholder("Filter tab or sub-tab...").fill("QA / QC");
  const qaFinCell = page.locator('button.matrix-cell-btn[title^="Finance — QA / QC:"]');
  await expect(qaFinCell).toHaveText("—");
  await qaFinCell.click();
  await expect(qaFinCell).toHaveText("View");
  await expect(page.locator(".matrix-dirty-badge")).toContainText("1 unsaved change");

  await page.getByRole("button", { name: "Save Matrix" }).click();
  await expect(page.locator(".matrix-dirty-badge")).toHaveCount(0);

  // Persists across full reload
  await page.reload();
  await page.getByPlaceholder("Filter tab or sub-tab...").fill("QA / QC");
  await expect(page.locator('button.matrix-cell-btn[title^="Finance — QA / QC:"]')).toHaveText("View");

  // Switch to Staff & Email Overrides tab
  await page.getByRole("tab", { name: /Staff & Email Overrides/ }).click();
  await expect(page.getByText("Full access (locked)")).toBeVisible();

  // Verify 12-role dropdown includes RND Packaging and QC
  const roleSelects = page.locator("table select");
  await expect(roleSelects.first().locator("option")).toHaveCount(12);
  await expect(roleSelects.first().locator('option[value="RND Packaging"]')).toHaveCount(1);
  await expect(roleSelects.first().locator('option[value="QC"]')).toHaveCount(1);

  // Open Override Drawer for Finance Staff
  const finRow = page.locator("tbody tr", { hasText: "test.finance@astoriaprima.com" });
  await expect(finRow).toContainText("Inherits dept");
  await finRow.getByRole("button", { name: "Configure" }).click();

  const drawer = page.getByRole("dialog", { name: /Access overrides for/ });
  await expect(drawer).toBeVisible();

  // Audit Log row inside drawer has no Write option (3 buttons: Dept, None, View)
  const auditDrawerRow = drawer.locator(".drawer-row", { hasText: "Audit Log" });
  await expect(auditDrawerRow.locator(".seg-btn")).toHaveCount(3);

  // Set Raw Material override to Write and save
  const rmDrawerRow = drawer.locator(".drawer-row", { hasText: "Raw Material" });
  await rmDrawerRow.getByRole("button", { name: "Write" }).click();
  await drawer.getByRole("button", { name: "Save Overrides" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(finRow).toContainText("1 override");

  // Re-open, reset all to dept, save
  await finRow.getByRole("button", { name: "Configure" }).click();
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "Reset all to dept" }).click();
  await drawer.getByRole("button", { name: "Save Overrides" }).click();
  await expect(finRow).toContainText("Inherits dept");

  expect(state.consoleErrors).toEqual([]);
});

test("RND Formula enforces Material sub-tabs, route guards, and per-user overrides", async ({ page }) => {
  const state = await mockCloud(page, RND_ID);
  await page.goto("/materials");

  // RND Formula default sees Raw material, Premix, SFG, Auxiliary (view-only), and hides Packaging
  await expect(page.getByRole("heading", { name: "Master Material" })).toBeVisible();
  await expect(page.locator("button.chip", { hasText: /Raw material/i })).toBeVisible();
  await expect(page.locator("button.chip", { hasText: /Premix/i })).toBeVisible();
  await expect(page.locator("button.chip", { hasText: /SFG/i })).toBeVisible();
  await expect(page.locator("button.chip", { hasText: /Auxiliary/i })).toBeVisible();
  await expect(page.locator("button.chip", { hasText: /Packaging/i })).toHaveCount(0);

  // Sidebar hides QA / QC and Master User
  await expect(page.locator(".nav-btn", { hasText: "QA / QC" })).toHaveCount(0);
  await expect(page.locator(".nav-btn", { hasText: "Master User" })).toHaveCount(0);

  // Direct URL to QA renders Access restricted card
  await page.goto("/qa");
  await expect(page.getByRole("alert")).toContainText("Access restricted");
  await page.getByRole("button", { name: "Back to Dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // Grant per-email overrides for qa=view and materials.pkg=view, reload, and verify access unlocks
  state.userRows.push(
    { user_id: RND_ID, perm_key: "qa", level: "view" },
    { user_id: RND_ID, perm_key: "materials.pkg", level: "view" },
  );
  await page.goto("/qa");
  await expect(page.locator(".nav-btn", { hasText: "QA / QC" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);

  await page.goto("/materials");
  const pkgTab = page.locator("button.chip", { hasText: /Packaging/i });
  await expect(pkgTab).toBeVisible();
  await pkgTab.click();
  await expect(page.getByRole("button", { name: /New material/i })).toHaveCount(0);

  expect(state.consoleErrors).toEqual([]);
});
