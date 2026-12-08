import { expect, test } from "@playwright/test";

// Opens a login page on the real URL (docs/architecture.md, delivery). It does not log
// in, so it needs no account and never wakes the database.
test("a Shop's login page opens", async ({ page }) => {
  await page.goto("/s/smoke-test/login");

  await expect(page.getByLabel("ชื่อผู้ใช้")).toBeVisible();
  await expect(page.getByLabel("รหัสผ่าน")).toBeVisible();
});
