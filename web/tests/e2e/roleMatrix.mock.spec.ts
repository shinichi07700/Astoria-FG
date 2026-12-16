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

async function pushRole(page: Page, state: { role: string }, role: string) {
  state.role = role;
  await page.goto("/dashboard");
  await expect(page.locator(".dash-hero")).toBeVisible();
}

test("admin dashboard shows seed counts, three tiles and the nearest expiry", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/dashboard");
  await expect(page.locator(".hero-total")).toHaveText("16");
  await expect(page.locator(".dash-tile")).toHaveCount(3);
  await expect(page.locator(".watch-item .w-kode").first()).toHaveText("SKDLPLS002A01");

  await page.getByRole("button", { name: /New F\/G SKU/ }).click();
  await expect(page).toHaveURL(/\/fg$/);
  await expect(page.getByRole("heading", { name: "Master F/G" })).toBeVisible();
});

test("PPIC loses the Control nav and cannot open settings, but keeps a read-only F/G list", async ({ page }) => {
  const state = await mockCloud(page, "PPIC");
  await pushRole(page, state, "PPIC");

  await expect(page.locator(".nav-btn", { hasText: "Settings & Data" })).toHaveCount(0);
  await expect(page.locator(".nav-btn", { hasText: "Master User" })).toHaveCount(0);
  await expect(page.locator(".nav-btn", { hasText: "SKU Recode" })).toHaveCount(0);

  await page.goto("/settings");
  await expect(page.getByRole("alert")).toHaveText("This page is restricted to Admin.");

  await page.goto("/fg");
  await expect(page.getByRole("heading", { name: "Master F/G" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New F/G" })).toHaveCount(0);
});

test("Marketing sees the dashboard feed entry and cannot create formulas", async ({ page }) => {
  const state = await mockCloud(page, "Marketing");
  await pushRole(page, state, "Marketing");

  const feed = page.locator(".feed-item").first();
  await expect(feed).toContainText("CREATE Master F/G");

  await page.goto("/formulas");
  await expect(page.getByRole("button", { name: /New Formula/i })).toHaveCount(0);
});

test("QA cannot open the user roster", async ({ page }) => {
  const state = await mockCloud(page, "QA");
  await pushRole(page, state, "QA");
  await page.goto("/users");
  await expect(page.getByRole("alert")).toHaveText("This page is restricted to Admin.");
});

test("Warehouse sees the dashboard tiles", async ({ page }) => {
  const state = await mockCloud(page, "Warehouse");
  await pushRole(page, state, "Warehouse");
  await expect(page.locator(".dash-tile")).toHaveCount(3);
  await expect(page.getByRole("button", { name: /Browse Master F\/G/ })).toBeVisible();
});
