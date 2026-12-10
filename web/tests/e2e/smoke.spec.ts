import { expect, test } from "@playwright/test";

test("boots the suite", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("img", { name: "PT. Astoria Prima - Cosmetics Manufacture" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Manufacturing Execution Suite" })).toBeVisible();
});
