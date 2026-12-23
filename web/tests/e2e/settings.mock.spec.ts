import { expect, test, type Page } from "@playwright/test";

const USER = {
  id: "00000000-0000-0000-0000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: "test.admin@astoriaprima.com",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const SESSION = {
  access_token: "mock-access-token",
  refresh_token: "mock-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 86400,
  user: USER,
};

const ROSTER = {
  id: USER.id,
  email: USER.email,
  full_name: "Test Admin",
  emp_id: "",
  role: "Admin",
  updated_at: "2026-01-01T00:00:00Z",
  pw_temp: false,
};

async function mockCloud(page: Page, initialRole = "Admin") {
  const state = { role: initialRole };
  await page.addInitScript((session) => {
    window.localStorage.setItem("sb-127-auth-token", JSON.stringify(session));
    window.print = () => {};
  }, SESSION);

  await page.route("**/rest/v1/**", async (route) => {
    const req = route.request();
    const url = req.url();
    if (url.includes("/rest/v1/profiles")) {
      if (url.includes("order=")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([ROSTER]) });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/vnd.pgrst.object+json",
        body: JSON.stringify({ role: state.role, full_name: "Test Admin", email: USER.email, pw_temp: false }),
      });
    }
    if (url.includes("/rest/v1/rpc/admin_audit_stats")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ row_count: 12, oldest: "2025-01-05T02:00:00Z", size_bytes: 4096 }),
      });
    }
    if (req.method() === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    return route.fulfill({ status: 201, contentType: "application/json", body: "" });
  });

  await page.route("**/auth/v1/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(SESSION) }),
  );
  return state;
}

/* Same WIB floor as src/features/audit/prune.ts floorDate. */
function floorDate(now: number): string {
  return new Date(now - 730 * 86400000 + 7 * 3600000).toISOString().slice(0, 10);
}

test("settings saves the acting user and audit logs it", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings & Data" })).toBeVisible();

  await page.getByLabel("Name", { exact: true }).fill("Sari Admin");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.locator("#toast-root")).toContainText("Settings saved");
  await expect(page.locator(".account-chip")).toContainText("Sari Admin · Admin");

  await page.getByRole("button", { name: "Audit Log" }).click();
  const row = page.locator(".tbl tbody tr", { hasText: "Settings" }).first();
  await expect(row).toContainText("UPDATE");
  await expect(row).toContainText("user Sari Admin (Admin), NA warning 90 days");
});

test("backup export downloads and import restores", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings & Data" })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export backup (JSON)" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^astoria-fg-suite-backup-.*\.json$/);
  const path = await download.path();
  await page.locator('input[type="file"][accept*="json"]').setInputFiles(path!);
  await expect(page.locator("#toast-root")).toContainText("Backup restored");
});

test("audit housekeeping renders stats and the retention floor", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/settings");
  await expect(page.getByText("Total entries")).toBeVisible();
  await expect(page.locator("dt", { hasText: "Total entries" }).locator("xpath=following-sibling::dd[1]")).toHaveText("12");

  const min = await page.locator('input[type="date"]').getAttribute("min");
  const delta = Math.abs(Date.parse(min!) - Date.parse(floorDate(Date.now())));
  expect(delta).toBeLessThanOrEqual(86400000);
});

test("demo pipeline builds a confirmed sales order and refuses a second load", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/settings");

  await page.getByRole("button", { name: "Load demo pipeline" }).click();
  await page.getByRole("button", { name: "Load demo", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Demo pipeline loaded");

  await page.getByRole("button", { name: "Sales Order" }).click();
  await expect(page.locator(".tbl tbody tr", { hasText: "Confirmed" }).first()).toBeVisible();

  await page.getByRole("button", { name: "Settings & Data" }).click();
  await page.getByRole("button", { name: "Load demo pipeline" }).click();
  await page.getByRole("button", { name: "Load demo", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("already loaded");
});

test("users roster rename, then Marketing loses the page", async ({ page }) => {
  const state = await mockCloud(page);
  await page.goto("/users");
  await page.getByRole("tab", { name: /Staff & Email Overrides/ }).click();
  const row = page.locator(".tbl tbody tr", { hasText: "test.admin@astoriaprima.com" });
  await expect(row).toBeVisible();

  await row.getByPlaceholder("Full name").fill("Sari Admin");
  await row.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Saved");

  state.role = "Marketing";
  await page.goto("/users");
  await expect(page.getByRole("alert")).toContainText("Access restricted");
  await expect(page.locator(".nav-btn", { hasText: "Master User" })).toHaveCount(0);
});

test("audit filter narrows and restores the trail", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.locator("#toast-root")).toContainText("Settings saved");

  await page.getByRole("button", { name: "Audit Log" }).click();
  const filter = page.getByPlaceholder("Filter audit trail...");
  const rows = page.locator(".tbl tbody tr");
  await filter.fill("Settings");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Settings");
  await filter.fill("");
  await expect(rows).toHaveCount(2);
});

test("recode shows the empty state on the 13-char scheme", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/recode");
  await expect(page.getByText("Nothing to recode - every SKU is on the 13-char scheme.")).toBeVisible();
});

test("topbar carries the brand and sign out returns to the login page", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings & Data" })).toBeVisible();
  await expect(page.locator(".shell__brand")).toBeVisible();

  await page.locator(".signout-btn").click();
  const modal = page.locator(".modal");
  await expect(modal).toContainText("Queued local changes stay on this device.");
  await modal.getByRole("button", { name: "Sign out" }).click();

  await expect(page.getByRole("heading", { name: "Astoria App" })).toBeVisible();
  await expect(page.getByRole("img", { name: "PT. Astoria Prima - Cosmetics Manufacture" })).toBeVisible();
});

test("PDF import fills the composition tab without saving", async ({ page }) => {
  await mockCloud(page);
  const external: string[] = [];
  page.on("request", (r) => {
    const host = new URL(r.url()).hostname;
    if (host !== "localhost" && host !== "127.0.0.1") external.push(r.url());
  });
  await page.route("**/functions/v1/formula-ocr", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        formula: {
          ffs: "TO01MR03", kategori: "Cream", customer: "", productName: "Imported Cream",
          lines: [{ materialName: "Glycerin USP", pct: 100 }],
        },
        warnings: ["fixture warning"],
      }),
    }),
  );

  await page.goto("/formulas");
  await page.getByLabel("Search formulas").fill("TO01MR03");
  await page.locator("tr.ffs-row", { hasText: "TO01MR03" }).click();
  await page.locator("tr.ffs-expander.open").getByRole("button", { name: "Edit" }).click();
  const body = page.locator(".modal-body");
  await body.locator('input[type="file"]').setInputFiles({
    name: "formula.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4"),
  });

  await expect(page.getByText("Imported from PDF - review before saving.")).toBeVisible();
  await expect(page.getByText("fixture warning")).toBeVisible();
  await expect(body.getByLabel("Product name")).toHaveValue("Imported Cream");
  await expect(body).toContainText("Σ 100% (balanced)");
  expect(external).toEqual([]);
});
