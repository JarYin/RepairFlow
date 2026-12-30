import { expect, test, type Page } from "@playwright/test";
import {
  call,
  invite,
  newPage,
  PASSWORD,
  setSuspended,
  signUp,
  violations,
} from "./support";

test.afterEach(() => expect(violations).toEqual([]));

/** The page of a Suspended Shop: the message, a way out, and nothing of the Shop's. */
async function expectSuspendedPage(page: Page) {
  await expect(page).toHaveURL(/\/suspended$/);
  await expect(
    page.getByRole("heading", { name: "ร้านถูกระงับ ใช้งานไม่ได้" }),
  ).toBeVisible();
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("button")).toHaveText(["ออกจากระบบ"]);
}

test("suspending a Shop leaves staff and Customer with only the suspended page and a way out, and opening it again gives everything back (AC-05)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");
  const { shop } = await call<{ shop: { slug: string } }>(
    owner,
    "GET",
    "/api/auth/me",
  );

  // A Customer with a Work Order, signed in to the Portal.
  const order = await call<{ customer: { id: string } }>(
    owner,
    "POST",
    "/api/work-orders",
    {
      customer: { name: "สมชาย", phone: "081-234-5678" },
      device: { model: "iPhone 13" },
      problemDescription: "จอไม่ติด",
    },
  );
  const { link } = await call<{ link: { token: string } }>(
    owner,
    "POST",
    `/api/customers/${order.customer.id}/access-link`,
  );
  const customer = await newPage(browser);
  await customer.goto(`/s/${shop.slug}/access#${link.token}`);
  await customer.getByLabel("รหัสผ่านใหม่").fill(PASSWORD);
  await customer.getByRole("button", { name: "บันทึกและเข้าใช้งาน" }).click();
  await expect(
    customer.getByRole("heading", { name: "งานซ่อมของฉัน" }),
  ).toBeVisible();

  // The Owner is half way through opening another Work Order.
  await owner.goto("/work-orders/new");
  await owner.getByLabel("ชื่อ Customer *").fill("สมหญิง");
  await owner.getByLabel("รุ่น *").fill("Pixel 8");
  await owner.getByLabel("อาการเสีย *").fill("ชาร์จไม่เข้า");

  await setSuspended(shop.slug, true);

  // A write, from a page that was already open.
  await owner.getByRole("button", { name: "สร้าง Work Order" }).click();
  await expectSuspendedPage(owner);

  // Reads, by moving to another page of a menu that was already there.
  await technician.getByRole("link", { name: "Parts" }).click();
  await expectSuspendedPage(technician);

  // The Customer comes back after the access token has run out, so it is the renewal
  // that says the Shop is suspended.
  await customer.context().clearCookies({ name: "rf_access" });
  await customer.getByRole("link", { name: "เปิด" }).click();
  await expectSuspendedPage(customer);

  // Logging in says why it will not.
  const visitor = await newPage(browser);
  await visitor.goto(`/s/${shop.slug}/login`);
  await visitor.getByLabel("ชื่อผู้ใช้").fill("owner");
  await visitor.getByLabel("รหัสผ่าน").fill(PASSWORD);
  await visitor.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await expect(
    visitor.getByRole("alert").filter({ hasText: "ร้านถูกระงับ" }),
  ).toBeVisible();

  // Both log out, the Technician with an access token and the Customer without one.
  for (const page of [technician, customer]) {
    await page.getByRole("button", { name: "ออกจากระบบ" }).click();
    await expect(page).toHaveURL(new RegExp(`/s/${shop.slug}/login$`));
  }

  await setSuspended(shop.slug, false);

  // Who did not log out carries on with the same session and the same data.
  await owner.reload();
  await expect(
    owner.getByRole("heading", { name: "Work Orders" }),
  ).toBeVisible();
  await expect(owner.getByText("สมชาย")).toBeVisible();
  await expect(owner.getByText("สมหญิง")).toHaveCount(0);

  // Who did has to log in again.
  for (const [page, path] of [
    [customer, "/portal"],
    [technician, "/work-orders"],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/s/${shop.slug}/login$`));
  }
});
