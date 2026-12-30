import { expect, test } from "@playwright/test";
import { PASSWORD, signUp, violations } from "./support";

test.afterEach(() => expect(violations).toEqual([]));

// Until React has hydrated a form, the browser submits it by itself. With GET, what
// was typed ends up in the address bar, and so in history and server logs.
test.describe("a password form submitted before the page has hydrated", () => {
  test.use({ javaScriptEnabled: false });

  const forms = [
    {
      path: "/signup",
      field: "รหัสผ่าน",
      button: "สมัครร้าน",
    },
    {
      path: "/s/any-shop/login",
      field: "รหัสผ่าน",
      button: "เข้าสู่ระบบ",
    },
    {
      path: "/s/any-shop/recover",
      field: "รหัสผ่านใหม่",
      button: "ตั้งรหัสผ่านใหม่",
    },
    {
      path: "/s/any-shop/access#token",
      field: "รหัสผ่านใหม่",
      button: "บันทึกและเข้าใช้งาน",
    },
  ];

  for (const { path, field, button } of forms) {
    test(`keeps the password out of the URL: ${path}`, async ({ page }) => {
      await page.goto(path);
      // Every field, so the browser's own checks let the form go.
      for (const input of await page.locator("form input").all()) {
        await input.fill(PASSWORD);
      }
      await expect(page.getByLabel(field)).toHaveValue(PASSWORD);

      const submitted = page.waitForResponse((response) =>
        response.request().isNavigationRequest(),
      );
      await page.getByRole("button", { name: button }).click();
      const response = await submitted;

      expect(response.request().method()).toBe("POST");
      expect(new URL(response.url()).search).toBe("");
      // The page comes back, so the visitor can type it again.
      expect(response.status()).toBe(200);
      await expect(page.getByLabel(field)).toBeVisible();
    });
  }
});

// This form is drawn only in the browser, so it cannot be sent before hydration. It
// keeps the same method as the others, whatever draws it later.
test("the recovery codes form never sends its password in the URL", async ({
  browser,
}) => {
  const page = await signUp(browser);
  await page.goto("/users");

  await expect(
    page.locator("form", { has: page.getByLabel("รหัสผ่านของคุณ") }),
  ).toHaveAttribute("method", "post");
});
