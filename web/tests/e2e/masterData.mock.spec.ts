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

async function mockCloud(page: Page, role = "Admin") {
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
        body: JSON.stringify({ role, full_name: "Test Admin", email: USER.email }),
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
}

test("master data pages render against a mocked cloud", async ({ page }) => {
  await mockCloud(page);

  await page.goto("/fg");
  await expect(page.locator(".tbl tbody tr")).toHaveCount(16);
  await expect(page.locator(".chip", { hasText: "Pending BPOM" })).toBeVisible();
  await expect(page.getByText("Legacy rows detected")).toHaveCount(0);
  await expect(page.locator(".sync-chip")).toHaveText("Cloud synced", { timeout: 15000 });

  await page.goto("/materials");
  await page.getByPlaceholder("Search code or description…").fill("niacin");
  await expect(page.locator(".tbl tbody tr")).toHaveCount(1);
  await expect(page.locator(".tbl tbody tr")).toContainText("RM-1003");

  await page.goto("/formulas");
  const formulaRow = page.locator("tr.ffs-row").first();
  await expect(formulaRow).toBeVisible();
  await expect(page.locator(".ffs thead")).toContainText("Dosage");
  await expect(formulaRow.locator(".ffs-form")).toHaveText(/\w+/);
  await formulaRow.click();
  await expect(page.locator("tr.ffs-expander.open")).toBeVisible();
  await page.locator("tr.ffs-expander.open").getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("button", { name: /Composition/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Lab specification/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Stability/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Machine setup/ })).toBeVisible();
  await expect(page.locator(".modal-body")).toContainText("Σ");
  await page.getByRole("button", { name: "Close" }).last().click();

  await page.goto("/packagings");
  await expect(page.locator(".tbl tbody tr").first()).toContainText("mL");

  await page.goto("/customers");
  await expect(page.locator(".page-head")).toContainText("customers");

  await page.goto("/bom");
  await expect(page.locator(".tbl tbody")).toContainText("01/020/BoM/VII/2026");
  await page.getByRole("button", { name: "Print" }).first().click();
  await expect(page.locator("#print-area .doc")).toContainText("BILL OF MATERIAL");
  await expect(page.locator("#print-area .doc")).toContainText("Aqua (Demineralized Water)");
  await expect(page.locator(".sync-chip")).toHaveText("Cloud synced");
});

test("guards trigger the expected validation toasts", async ({ page }) => {
  await mockCloud(page);

  await page.goto("/materials");
  const row = page.locator(".tbl tbody tr", { hasText: "RM-1001" });
  await row.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.locator("#toast-root")).toContainText("Material is used in a BOM - cannot delete");

  await page.goto("/formulas");
  await page.getByRole("button", { name: /New Formula/i }).click();
  await page.getByRole("button", { name: "Save all" }).click();
  await expect(page.locator("#toast-root")).toContainText("Formula code is required");
  await page.getByLabel("Formula code").fill("TEST-FFS-1");
  await page.getByRole("button", { name: "Save all" }).click();
  await expect(page.locator("#toast-root")).toContainText("Dosage form is required");
  await page.getByRole("button", { name: "Close" }).last().click();

  await page.goto("/packagings");
  await page.getByRole("button", { name: "Edit" }).first().click();
  await page.getByLabel("Fill min (mL)").fill("999");
  await page.getByLabel("Fill max (mL)").fill("50");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#toast-root")).toContainText("Fill max must be ≥ fill min");
  await page.getByRole("button", { name: "Close" }).last().click();

  await page.goto("/fg");
  await page.getByRole("button", { name: "New F/G" }).click();
  const combos = page.locator(".modal-body .combo input");
  await combos.nth(0).click();
  await page.locator(".combo-opt", { hasText: "MSL — Marieskinlian" }).click();
  await combos.nth(1).click();
  await page.locator(".combo-opt", { hasText: "TO01MR03" }).click();
  await combos.nth(2).click();
  await page.locator(".combo-opt", { hasText: "100200100" }).click();
  await expect(page.locator(".modal-body")).toContainText("MSLSKLQ001A01");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#toast-root")).toContainText("SKU already exists");
});

test("material editor defaults the UOM and requires one for auxiliary QA", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/materials");
  await page.getByRole("button", { name: "New material" }).click();
  await expect(page.getByLabel("Category").locator("option")).toHaveCount(3);
  await page.getByRole("button", { name: "Close" }).click();

  await page.locator(".chip", { hasText: "Auxiliary QA/QC" }).click();
  await page.getByRole("button", { name: "New material" }).click();
  await page.getByLabel("Item code").fill("TEST-UOM-1");
  await page.getByLabel("Description").fill("UOM probe");
  await expect(page.getByLabel("Category")).toHaveCount(0);
  await expect(page.getByLabel("Unit of measure")).toHaveValue("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#toast-root")).toContainText("Unit of measure is required");

  await page.getByLabel("Unit of measure").selectOption("ml");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#toast-root")).toContainText("Material saved");
  await expect(page.locator(".tbl tbody tr", { hasText: "TEST-UOM-1" })).toBeVisible();
});

test("editing a material keeps its existing UOM", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/materials");
  const row = page.locator(".tbl tbody tr", { hasText: "RM-1001" });
  await row.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByLabel("Unit of measure")).toHaveValue("gr");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#toast-root")).toContainText("Material saved");
  await expect(page.locator(".tbl tbody tr", { hasText: "RM-1001" })).toContainText("gr");
});

test("supplier editor uses tabs, simplified category and an automatic code", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Load demo pipeline" }).click();
  await page.getByRole("button", { name: "Load demo", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Demo pipeline loaded");

  await page.goto("/suppliers");
  await expect(page.locator(".tbl tbody tr", { hasText: "SUP-DEMO-CHEM" })).toContainText("Internal");
  await page.getByPlaceholder("Search code, name or PIC…").fill("chemindo");
  await expect(page.locator(".tbl tbody tr")).toHaveCount(1);

  await page.getByRole("button", { name: "New supplier" }).click();
  await expect(page.getByLabel("Supplier code")).toBeDisabled();
  await expect(page.getByLabel("Supplier code")).toHaveValue("SUP-0001");
  await expect(page.getByLabel("Category").locator("option")).toHaveCount(3);
});

test("non-editor roles see master pages read-only", async ({ page }) => {
  await mockCloud(page, "PPIC");

  await page.goto("/customers");
  await expect(page.getByRole("button", { name: "New customer" })).toHaveCount(0);
  await expect(page.getByText("Read only").first()).toBeVisible();

  await page.goto("/fg");
  await expect(page.getByRole("button", { name: "New F/G" })).toHaveCount(0);
});

test("brand editor links one brand to several customers and both customers list it", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/brands");
  const row = page.locator(".tbl tbody tr", { hasText: "MSL" });
  await expect(row).toContainText("Marieskinlian");
  await row.getByRole("button", { name: "Edit" }).click();
  await page.locator(".modal-body button.input").click();
  await page.locator(".modal-body label.check-row", { hasText: "CUST-LVR" }).locator("input").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#toast-root")).toContainText("Brand saved");
  await expect(page.locator(".tbl tbody tr", { hasText: "MSL" })).toContainText("LOVRA");

  await page.goto("/customers");
  await expect(page.locator(".tbl thead")).toContainText("Brands");
  await expect(page.locator(".tbl tbody tr", { hasText: "CUST-LVR" })).toContainText("MSL");
  await expect(page.locator(".tbl tbody tr", { hasText: "CUST-MSL" })).toContainText("MSL");
});

test("new brand locks the code field and derives three letters from the name", async ({ page }) => {
  await mockCloud(page);
  await page.goto("/brands");
  await page.getByRole("button", { name: "New brand" }).click();
  const code = page.getByLabel("Brand code");
  await expect(code).toBeDisabled();
  await expect(code).toHaveValue("");
  await page.getByLabel("Brand name", { exact: true }).fill("Glow Lab");
  await expect(code).toHaveValue("GLW");
  await expect(page.locator(".modal-body")).toContainText('How it was generated: First letter "G" plus consonants "L", "W"');
  await expect(page.locator(".modal-body")).toContainText("Hard to pronounce");
  await page.locator(".modal-body button.input").click();
  await page.locator(".modal-body label.check-row", { hasText: "CUST-MSL" }).locator("input").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#toast-root")).toContainText("Brand saved");
  await expect(page.locator(".tbl tbody tr", { hasText: "GLW" })).toContainText("Glow Lab");
});
