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

test("netting to delivery runs through production, QA, warehouse and shipping", async ({ page }) => {
  const state = await mockCloud(page, "PPIC");
  await runManualNetting(page, 20000);

  /* QA raises and passes the FR-QA-21 mixing clearance. */
  state.role = "QA";
  await page.goto("/qa");
  await page.getByRole("button", { name: "New clearance" }).click();
  await page.locator(".modal-body .combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "BULK" }).first().click();
  await page.getByRole("button", { name: "Create clearance" }).click();
  await expect(page.locator("#toast-root")).toContainText("created (Open)");

  const lc21 = page.locator(".tbl tbody tr", { hasText: "FR-QA-21" }).first();
  await lc21.getByRole("button", { name: "Pass", exact: true }).click();
  await page.getByRole("button", { name: "Pass clearance" }).click();
  await expect(page.locator("#toast-root")).toContainText("Clearance passed");
  await lc21.getByRole("button", { name: "Print", exact: true }).click();
  await expect(page.locator("#print-area .doc")).toContainText("LINE CLEARANCE (FR-QA-21)");

  /* PPIC releases the bulk batch; Production mixes it, seeds BMR phases and prints. */
  state.role = "PPIC";
  await page.goto("/production");
  const bulkRow = page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first();
  await expect(bulkRow).toContainText("Planned");
  await bulkRow.getByRole("button", { name: "Released", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Bulk WO Released");

  state.role = "Production";
  await page.goto("/production");
  await page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first()
    .getByRole("button", { name: "InProgress", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Bulk WO InProgress");
  await page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first()
    .getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Bulk WO Done");

  await page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first()
    .getByRole("button", { name: "BMR" }).click();
  await page.getByRole("button", { name: "Seed phases from BOM" }).click();
  await expect(page.locator("#toast-root")).toContainText("Seeded");
  await expect(page.locator(".modal-body")).toContainText("RM-1001");
  await page.getByRole("button", { name: "Print BMR" }).click();
  await expect(page.locator("#print-area .doc")).toContainText("BATCH MANUFACTURING RECORD - MIXING");

  /* Create the packing work order from the Done bulk batch. */
  await page.getByRole("button", { name: "Pack work orders", exact: true }).click();
  await page.getByRole("button", { name: "New pack WO" }).click();
  await page.locator(".modal-body .combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "MSLSKLQ001A01" }).first().click();
  await page.getByLabel("Theoretical output").fill("1000");
  await page.getByRole("button", { name: "Create pack WO" }).click();
  await expect(page.locator("#toast-root")).toContainText("Pack WO");

  /* PPIC releases the pack WO; QA passes FR-QA-22. */
  state.role = "PPIC";
  await page.goto("/production");
  await page.getByRole("button", { name: "Pack work orders", exact: true }).click();
  await page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first()
    .getByRole("button", { name: "Released", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Pack WO Released");

  state.role = "QA";
  await page.goto("/qa");
  await page.getByRole("button", { name: "New clearance" }).click();
  await page.locator(".modal-body .combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "PACK" }).first().click();
  await page.getByLabel("Clearance type").selectOption("FR-QA-22");
  await page.getByRole("button", { name: "Create clearance" }).click();
  await expect(page.locator("#toast-root")).toContainText("created (Open)");

  const lc22 = page.locator(".tbl tbody tr", { hasText: "FR-QA-22" }).first();
  await lc22.getByRole("button", { name: "Pass", exact: true }).click();
  await page.getByRole("button", { name: "Pass clearance" }).click();
  await expect(page.locator("#toast-root")).toContainText("Clearance passed");
  await lc22.getByRole("button", { name: "Print", exact: true }).click();
  await expect(page.locator("#print-area .doc")).toContainText("LINE CLEARANCE (FR-QA-22)");

  /* Production packs it, records yield 1000 / 1000 and closes the pack WO. */
  state.role = "Production";
  await page.goto("/production");
  await page.getByRole("button", { name: "Pack work orders", exact: true }).click();
  await page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first()
    .getByRole("button", { name: "InProgress", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Pack WO InProgress");
  await page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first()
    .getByRole("button", { name: "Record yield" }).click();
  await page.getByLabel("Actual yield").fill("1000");
  await page.getByRole("button", { name: "Save yield" }).click();
  await expect(page.locator("#toast-root")).toContainText("Yield saved");
  await page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first()
    .getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Pack WO Done");
  await page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first()
    .getByRole("button", { name: "Print", exact: true }).click();
  await expect(page.locator("#print-area .doc")).toContainText("FILLING & PACKING (FR-QA-13)");

  /* QA raises the release and approves it. */
  state.role = "QA";
  await page.goto("/qa");
  await page.getByRole("button", { name: "Release", exact: true }).click();
  await page.getByRole("button", { name: "New release" }).click();
  await page.locator(".modal-body .combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "MSLSKLQ001A01" }).first().click();
  await page.getByLabel("FG batch / lot").fill("FGA-001");
  await page.getByRole("button", { name: "Create release (Pending)" }).click();
  await expect(page.locator("#toast-root")).toContainText("created (Pending)");

  const relRow = page.locator(".tbl tbody tr", { hasText: "FGA-001" }).first();
  await relRow.getByRole("button", { name: "Approved", exact: true }).click();
  await page.getByRole("button", { name: "Approved release" }).click();
  await expect(page.locator("#toast-root")).toContainText("Release Approved");
  await relRow.getByRole("button", { name: "Print", exact: true }).click();
  await expect(page.locator("#print-area .doc")).toContainText("RELEASE CERTIFICATE (FR-QC-06)");

  /* Warehouse receives the approved batch into FG stock. */
  state.role = "Warehouse";
  await page.goto("/logistics");
  await page.getByRole("button", { name: "New FG receipt" }).click();
  await page.locator(".modal-body .combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "MSLSKLQ001A01" }).first().click();
  await page.getByLabel("Received qty").fill("1000");
  await page.getByLabel("Batch / lot").fill("FGA-001");
  await page.getByRole("button", { name: "Receive into FG stock" }).click();
  await expect(page.locator("#toast-root")).toContainText("FG receipt");
  await expect(page.locator("#toast-root")).toContainText("into Kartu Stock");
  await page.locator(".tbl tbody tr", { hasText: "FGA-001" }).first()
    .getByRole("button", { name: "Print", exact: true }).click();
  await expect(page.locator("#print-area .doc")).toContainText("FINISHED GOODS RECEIPT (FR-PR-02)");

  /* Marketing confirms the sales order for the received batch. */
  state.role = "Marketing";
  await page.goto("/so");
  await page.getByRole("button", { name: "+ New Sales Order" }).click();
  const combos = page.locator(".modal-body .combo input");
  await combos.nth(0).click();
  await page.locator(".combo.open .combo-opt", { hasText: "Marieskinlian" }).first().click();
  await combos.nth(1).click();
  await page.locator(".combo.open .combo-opt", { hasText: "Marieskinlian Glowing Skin Toner 100 ml" }).first().click();
  await page.getByLabel("Order Qty (pcs)").fill("1000");
  await page.getByLabel("Delivery Date").fill("2026-12-31");
  await page.getByRole("button", { name: "Save Sales Order" }).click();
  await expect(page.locator("#toast-root")).toContainText("saved");
  const soRow = page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first();
  await soRow.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(soRow).toContainText("Confirmed");

  /* Warehouse ships it on a Surat Jalan, drawing the FG ledger down. */
  state.role = "Warehouse";
  await page.goto("/logistics");
  await page.getByRole("button", { name: "Surat Jalan", exact: true }).click();
  await page.getByRole("button", { name: "New Surat Jalan" }).click();
  await page.locator(".modal-body .combo input").click();
  await page.locator(".combo.open .combo-opt", { hasText: "MSLSKLQ001A01" }).first().click();
  await page.getByLabel("Ship qty").fill("1000");
  await page.getByRole("button", { name: "Create Surat Jalan" }).click();
  await expect(page.locator("#toast-root")).toContainText("Surat Jalan");
  await expect(page.locator("#toast-root")).toContainText("created");

  const sjRow = page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first();
  await expect(sjRow).toContainText("Open");
  await sjRow.getByRole("button", { name: "Close / ship" }).click();
  await page.getByRole("button", { name: "Close & ship" }).click();
  await expect(page.locator("#toast-root")).toContainText("Surat Jalan closed");
  await expect(sjRow).toContainText("Closed");
  await sjRow.getByRole("button", { name: "Print SJ" }).click();
  await expect(page.locator("#print-area .doc")).toContainText("SURAT JALAN / DELIVERY ORDER");

  /* The sales order closed and the Kartu Stock shows the receipt and the issue. */
  await page.goto("/so");
  await expect(page.locator(".tbl tbody tr", { hasText: "MSLSKLQ001A01" }).first()).toContainText("Closed");

  await page.goto("/logistics");
  await page.getByRole("button", { name: "Kartu Stock Barang Jadi", exact: true }).click();
  await page.locator(".combo input").first().click();
  await page.locator(".combo.open .combo-opt", { hasText: "MSLSKLQ001A01" }).first().click();
  const ledger = page.locator(".tbl tbody");
  await expect(ledger).toContainText("RECEIPT");
  await expect(ledger).toContainText("ISSUE");
  await expect(ledger).toContainText("+1000");
  await expect(ledger).toContainText("-1000");
});

test("marketing sees production read-only", async ({ page }) => {
  await mockCloud(page, "Marketing");
  await page.goto("/production");
  await expect(page.getByText(/Read-only for Marketing/)).toBeVisible();
  await expect(page.getByRole("button", { name: "New transfer" })).toHaveCount(0);
});
