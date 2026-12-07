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

async function runManualNetting(page: Page, qty: number) {
  await page.goto("/ppic");
  await page.getByLabel("Mode").selectOption("manual");
  await page.locator(".combo input").first().click();
  await page.locator(".combo.open .combo-opt", { hasText: "Marieskinlian Glowing Skin Toner 100 ml" }).first().click();
  await page.getByLabel("Order Qty (pcs)").fill(String(qty));
  await page.getByLabel("Delivery Date").fill("2026-12-31");
  await page.getByRole("button", { name: "Run netting" }).click();
  await expect(page.getByText("Netting result - MSLSKLQ001A01")).toBeVisible();
  await page.getByRole("button", { name: /Save plan/ }).click();
  await expect(page.locator("#toast-root")).toContainText("Plan saved:");
}

test("purchasing receives, QA releases, warehouse stages and dispenses", async ({ page }) => {
  const state = await mockCloud(page, "PPIC");
  await runManualNetting(page, 20000);

  /* Purchasing raises a PO from the RM-1001 requisition line. */
  state.role = "Purchasing";
  await page.goto("/purchasing");
  const prRow = page.locator(".tbl tbody tr", { hasText: "RM-1001" }).first();
  await expect(prRow).toContainText("Open");
  await prRow.locator("input[type=checkbox]").check();
  await page.getByRole("button", { name: "Create PO from selected" }).click();
  await page.getByRole("button", { name: "Create Purchase Order" }).click();
  await expect(page.locator("#toast-root")).toContainText("created");

  /* Receive the line into a Quarantine lot. */
  const poRow = page.locator(".tbl tbody tr", { hasText: "RM-1001" }).first();
  await expect(poRow).toContainText("Open");
  await poRow.getByRole("button", { name: "Receive" }).click();
  const modal = page.locator(".modal-body");
  await modal.getByLabel(/Qty received/).fill("1000");
  await modal.getByLabel(/No. Analisa/).fill("CIKC001");
  await modal.getByLabel("Expiry date").fill("2027-06-30");
  await page.getByRole("button", { name: "Receive into Quarantine" }).click();
  await expect(page.locator("#toast-root")).toContainText("Received");
  await expect(page.locator(".tbl tbody tr", { hasText: "RM-1001" }).first()).toContainText("Closed");

  /* QA releases the quarantine lot. */
  state.role = "QA";
  await page.goto("/warehouse");
  const lotRow = page.locator(".tbl tbody tr", { hasText: "CIKC001" }).first();
  await expect(lotRow).toContainText("Quarantine");
  await lotRow.getByRole("button", { name: "Release" }).click();
  await page.getByRole("button", { name: "Release lot" }).click();
  await expect(page.locator("#toast-root")).toContainText("Lot released");
  await expect(lotRow).toContainText("Released");

  /* Warehouse stages 100 from the released lot, dispenses it, and prints. */
  state.role = "Warehouse";
  await page.goto("/warehouse");
  await page.getByRole("button", { name: "Staging", exact: true }).click();
  await page.locator(".toolbar .combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "RM-1001" }).first().click();
  await page.locator(".toolbar input[type=number]").fill("100");
  await page.getByRole("button", { name: "Add pick line" }).click();
  await page.getByRole("button", { name: "Create staging pick list" }).click();
  await expect(page.locator("#toast-root")).toContainText("created");

  const stgRow = page.locator(".tbl tbody tr", { hasText: "RM-1001" }).last();
  await expect(stgRow).toContainText("Reserved");
  await stgRow.getByRole("button", { name: "Dispense" }).click();
  await page.getByRole("button", { name: "Dispense & weigh" }).click();
  await expect(page.locator("#toast-root")).toContainText("Dispensed");
  await expect(stgRow).toContainText("Dispensed");

  await stgRow.getByRole("button", { name: "Pick list" }).click();
  await expect(page.locator("#print-area .doc")).toContainText("RAW MATERIAL STAGING / PICK LIST (FR-PP-01)");

  /* Kartu Stock shows the RECEIPT and ISSUE with a running balance. */
  await page.getByRole("button", { name: "Kartu Stock", exact: true }).click();
  await page.locator(".combo input").first().click();
  await page.locator(".combo.open .combo-opt", { hasText: "RM-1001" }).first().click();
  const ledger = page.locator(".tbl tbody");
  await expect(ledger).toContainText("RECEIPT");
  await expect(ledger).toContainText("ISSUE");
  await expect(ledger).toContainText("+1000");
  await expect(ledger).toContainText("-100");
  await expect(ledger).toContainText("1850");
  await expect(ledger).toContainText("1750");
});

test("marketing sees purchasing read-only", async ({ page }) => {
  await mockCloud(page, "Marketing");
  await page.goto("/purchasing");
  await expect(page.getByText(/Read-only for Marketing/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Create PO from selected" })).toHaveCount(0);
});
