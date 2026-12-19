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
      return route.fulfill({
        status: 200,
        contentType: "application/vnd.pgrst.object+json",
        headers: { "content-range": "0-0/1" },
        body: JSON.stringify({ role: state.role, full_name: "Test Admin", email: USER.email }),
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

async function createConfirmedOrder(page: Page) {
  await page.goto("/so");
  await page.getByRole("button", { name: "+ New Sales Order" }).click();
  const combos = page.locator(".modal-body .combo input");
  await combos.nth(0).click();
  await page.locator(".combo.open .combo-opt", { hasText: "Marieskinlian" }).first().click();
  await combos.nth(1).click();
  await page.locator(".combo.open .combo-opt", { hasText: "Marieskinlian Glowing Skin Toner 100 ml" }).first().click();
  await expect(page.getByLabel("F/G Code")).toHaveValue("MSLSKLQ001A01");
  await page.getByLabel("Order Qty (pcs)").fill("1000");
  await page.getByLabel("Delivery Date").fill("2026-10-01");
  await page.getByRole("button", { name: "Save Sales Order" }).click();
  await expect(page.locator("#toast-root")).toContainText("saved");

  const row = page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first();
  await expect(row).toContainText("Draft");
  await row.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(row).toContainText("Confirmed");
}

test("marketing raises and confirms a sales order", async ({ page }) => {
  await mockCloud(page, "Marketing");
  await createConfirmedOrder(page);
});

test("marketing registers a multi-line customer PO and opens split SOs", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await mockCloud(page, "Marketing");
  await page.goto("/customer-po");
  await page.getByRole("button", { name: "+ Register Customer PO" }).click();
  await page.locator(".modal-body .combo input").first().click();
  await page.locator(".combo.open .combo-opt", { hasText: "Marieskinlian" }).first().click();
  await page.getByLabel("Customer PO No").fill("PO-MSL-0042");
  await page.getByLabel("PO Date").fill("2026-12-19");
  const first = page.locator(".customer-po-line").first();
  await first.locator(".combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "Marieskinlian Glowing Skin Toner 100 ml" }).first().click();
  await first.getByLabel("PO Qty (pcs)").fill("10000");
  await first.getByLabel("Requested Delivery Date").fill("2027-02-15");
  await page.getByRole("button", { name: "+ Add line" }).click();
  const second = page.locator(".customer-po-line").nth(1);
  await second.locator(".combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "Marieskinlian" }).last().click();
  await second.getByLabel("PO Qty (pcs)").fill("5000");
  await second.getByLabel("Requested Delivery Date").fill("2027-03-01");
  await page.getByRole("button", { name: "Save Customer PO", exact: true }).click();
  await expect(page.locator(".tbl tbody")).toContainText("PO-MSL-0042");
  await page.getByRole("button", { name: "View", exact: true }).first().click();
  const ln = page.locator(".customer-po-detail .tbl tbody tr").first();
  await expect(ln).toContainText("10000");
  await ln.getByRole("button", { name: "Open SO", exact: true }).click();
  await expect(page.getByRole("textbox", { name: /^Customer/ })).toBeDisabled();
  await page.getByLabel("Order Qty (pcs)").fill("6000");
  await page.getByRole("button", { name: "Save Sales Order" }).click();
  await expect(ln).toContainText("Partial");
  await expect(ln).toContainText("4000");
  await ln.getByRole("button", { name: "Open SO", exact: true }).click();
  await page.getByLabel("Order Qty (pcs)").fill("4001");
  await page.getByRole("button", { name: "Save Sales Order" }).click();
  await expect(page.locator("#toast-root")).toContainText("exceeds the PO line open qty 4000");
  await page.getByLabel("Order Qty (pcs)").fill("4000");
  await page.getByRole("button", { name: "Save Sales Order" }).click();
  await expect(ln).toContainText("Fully opened");
  await expect(ln.getByRole("button", { name: "Open SO", exact: true })).toBeDisabled();
  await page.locator(".modal-x").click();
  await page.getByRole("button", { name: "Sales Order", exact: true }).click();
  await expect(page.locator(".tbl tbody tr", { hasText: "PO-MSL-0042" })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "+ New Sales Order" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("warehouse sees customer POs read-only", async ({ page }) => {
  await mockCloud(page, "Warehouse");
  await page.goto("/customer-po");
  await expect(page.getByRole("heading", { name: "Customer PO", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Register Customer PO" })).toHaveCount(0);
  await expect(page.getByText(/Read-only for Warehouse/)).toBeVisible();
});

test("ppic nets a confirmed order and saves PR, call-off and campaign", async ({ page }) => {
  const state = await mockCloud(page, "Marketing");
  await createConfirmedOrder(page);

  state.role = "PPIC";
  await page.goto("/ppic");
  await page.locator(".combo input").first().click();
  await page.locator(".combo.open .combo-opt", { hasText: "MSLSKLQ001A01" }).first().click();
  await page.getByRole("button", { name: "Run netting" }).click();

  await expect(page.getByText("Netting result - MSLSKLQ001A01")).toBeVisible();
  await expect(page.getByText("103 kg")).toBeVisible();
  await expect(page.getByText("1 batch(es)")).toBeVisible();
  await expect(page.getByText("30200001").first()).toBeVisible();

  await page.getByRole("button", { name: "Save plan (PR + call-off + campaign)" }).click();
  await expect(page.locator("#toast-root")).toContainText("Plan saved:");

  await page.goto("/so");
  const row = page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first();
  await row.getByRole("button", { name: "View" }).click();
  const body = page.locator(".modal-body");
  await expect(body).toContainText("Call-off lines (customer-supplied)");
  await expect(body).toContainText("Bulk campaign batches");
  await expect(body).toContainText("30200001");
  await expect(body).toContainText("None yet - run PPIC netting for this order.");
});

test("simulation emits MR and PR documents", async ({ page }) => {
  await mockCloud(page, "PPIC");
  await page.goto("/sim");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByText("Requirement plan - MSLSKLQ001A01 x 1000 pcs")).toBeVisible();

  await page.getByRole("button", { name: "Generate MR & PR" }).click();
  await expect(page).toHaveURL(/\/requests$/);
  await expect(page.locator(".tbl tbody tr")).toHaveCount(2);
  await expect(page.locator(".tbl tbody")).toContainText("MR/");
  await expect(page.locator(".tbl tbody")).toContainText("PR/");

  const mrRow = page.locator(".tbl tbody tr", { hasText: "MR/" }).first();
  await mrRow.getByRole("button", { name: "Print" }).click();
  await expect(page.locator("#print-area .doc")).toContainText("MATERIAL REQUEST");
});

test("warehouse sees sales and netting read-only", async ({ page }) => {
  await mockCloud(page, "Warehouse");
  await page.goto("/so");
  await expect(page.getByRole("button", { name: "+ New Sales Order" })).toHaveCount(0);
  await expect(page.getByText(/Read-only for Warehouse/)).toBeVisible();

  await page.goto("/ppic");
  await expect(page.getByText(/Read-only for Warehouse/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Save plan/ })).toHaveCount(0);
});
