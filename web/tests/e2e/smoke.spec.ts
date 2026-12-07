import { expect, test } from "@playwright/test";

test("boots the suite", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Astoria MES" })).toBeVisible();
});
