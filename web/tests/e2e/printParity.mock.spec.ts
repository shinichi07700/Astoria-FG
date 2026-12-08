import { expect, test, type Page } from "@playwright/test";
import { normalizePrint } from "./printNormalize";

const LEGACY_URL = "http://localhost:4174/index.html";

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

async function mockCloud(page: Page) {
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
        body: JSON.stringify({ role: "Admin", full_name: "Test Admin", email: USER.email, pw_temp: false }),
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
}

interface DemoRefs { poNo: string; stagingNo: string; materialCode: string }

async function bootLegacy(page: Page): Promise<DemoRefs> {
  await page.addInitScript(() => {
    /* The legacy build ships production Supabase config; hide it so the app
       boots straight into offline/local mode with the seed dataset. */
    Object.defineProperty(window, "ASTORIA_SUPABASE", {
      configurable: true, get: () => undefined, set: () => {},
    });
    window.print = () => {};
  });
  await page.route(/supabase\.(co|in)/, (route) => route.abort());
  await page.goto(LEGACY_URL);
  await expect(page.locator("#view .dash-hero")).toBeVisible();

  return page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    w.Store.setUser({ name: "Admin Demo", email: "admin@local", role: "Admin" });
    w.Store.save();
    const res = w.DemoSeed.build();
    if (res.alreadyLoaded) throw new Error(res.message);
    const db = w.Store.get();
    return {
      poNo: db.purchaseOrders[0].poNo,
      stagingNo: db.stagings[0].stagingNo,
      materialCode: db.stagings[0].materialCode,
    };
  });
}

async function legacyDoc(page: Page, kind: "bom" | "po" | "pick" | "tag"): Promise<string> {
  await page.evaluate((k) => {
    const w = window as unknown as Record<string, any>;
    const db = w.Store.get();
    if (k === "bom") w.ViewsBom.printBOM(db.boms[0]);
    else if (k === "po") w.ViewsPurchasing.printPO(db.purchaseOrders[0].poNo);
    else if (k === "pick") w.ViewsWarehouse.printStaging(db.stagings[0].stagingNo);
    else w.ViewsWarehouse.printTag(w.Store.stagingById(db.stagings[0].id));
  }, kind);
  const area = page.locator("#print-area");
  await page.waitForTimeout(120);
  return area.innerText();
}

async function loadWebDemo(page: Page): Promise<void> {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Load demo pipeline" }).click();
  await page.getByRole("button", { name: "Load demo", exact: true }).click();
  await expect(page.locator("#toast-root")).toContainText("Demo pipeline loaded");
}

async function webDoc(page: Page, kind: "bom" | "po" | "pick" | "tag", refs: DemoRefs): Promise<string> {
  if (kind === "bom") {
    await page.goto("/bom");
    await page.getByRole("button", { name: "Print", exact: true }).first().click();
  } else if (kind === "po") {
    await page.goto("/purchasing");
    await page.getByRole("button", { name: "Purchase orders", exact: true }).click();
    await page.locator("tr", { hasText: refs.poNo }).first()
      .getByRole("button", { name: "Print PO", exact: true }).click();
  } else {
    await page.goto("/warehouse");
    await page.getByRole("button", { name: "Staging", exact: true }).click();
    const rows = page.locator("tr").filter({ hasText: refs.stagingNo });
    const row = kind === "pick" ? rows.first() : rows.filter({ hasText: refs.materialCode }).first();
    await row
      .getByRole("button", { name: kind === "pick" ? "Pick list" : "Tag (FR-PP-10)", exact: true })
      .click();
  }
  const area = page.locator("#print-area");
  await page.waitForTimeout(80);
  return area.innerText();
}

test("legacy and rewrite print identical text for BOM, PO, pick list and tag", async ({ context, page }) => {
  const legacy = await context.newPage();
  const refs = await bootLegacy(legacy);

  const legacyText = {
    bom: await legacyDoc(legacy, "bom"),
    po: await legacyDoc(legacy, "po"),
    pick: await legacyDoc(legacy, "pick"),
    tag: await legacyDoc(legacy, "tag"),
  };

  await mockCloud(page);
  await page.goto("/dashboard");
  await loadWebDemo(page);

  for (const kind of ["bom", "po", "pick", "tag"] as const) {
    const webText = await webDoc(page, kind, refs);
    expect(normalizePrint(webText), `${kind}: empty web print`).not.toBe("");
    expect(normalizePrint(webText), `${kind}: legacy=${legacyText[kind]}`)
      .toBe(normalizePrint(legacyText[kind]));
  }
});
