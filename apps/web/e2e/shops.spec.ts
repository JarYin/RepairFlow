import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

const PASSWORD = "correct horse battery";
// A real 1x1 PNG, so the browser can decode, compress and show it.
const PHOTO = {
  name: "front.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
};

// Pages under a strict CSP fail quietly, so every page here reports what it blocked.
const violations: string[] = [];
test.afterEach(() => expect(violations).toEqual([]));

async function newPage(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) {
      violations.push(message.text());
    }
  });
  return page;
}

async function signUp(browser: Browser) {
  const page = await newPage(browser);
  const slug = `e2e-${randomUUID().slice(0, 12)}`;
  await page.goto("/signup");
  await page.getByLabel("ชื่อร้าน").fill(`ร้าน ${slug}`);
  await page.getByLabel("ชื่อ URL ของร้าน").fill(slug);
  await page.getByLabel("ชื่อของคุณ").fill("เจ้าของ");
  await page.getByLabel("ชื่อผู้ใช้").fill("owner");
  await page.getByLabel("รหัสผ่าน").fill(PASSWORD);
  await page.getByRole("button", { name: "สมัครร้าน" }).click();
  const codes = page.getByRole("list", { name: "recovery codes" });
  await expect(codes.getByRole("listitem")).toHaveCount(10);
  const recoveryCode = await codes.getByRole("listitem").first().innerText();
  await page.getByRole("button", { name: "บันทึกแล้ว เริ่มใช้งาน" }).click();
  await expect(
    page.getByRole("heading", { name: "Work Orders" }),
  ).toBeVisible();
  return { page, slug, recoveryCode };
}

async function invite(
  browser: Browser,
  owner: Page,
  name: string,
  role: "RECEPTIONIST" | "TECHNICIAN",
) {
  await owner.goto("/users");
  await owner.getByLabel("ชื่อ", { exact: true }).fill(name);
  await owner.getByLabel("ชื่อผู้ใช้").fill(name);
  await owner.locator('select[name="role"]').selectOption(role);
  await owner.getByRole("button", { name: "เชิญ", exact: true }).click();
  await expect(
    owner.getByRole("heading", { name: `ลิงก์ของ ${name}` }),
  ).toBeVisible();
  const link = await owner.getByLabel("ลิงก์", { exact: true }).inputValue();

  const page = await newPage(browser);
  await page.goto(link);
  await page.getByLabel("รหัสผ่านใหม่").fill(PASSWORD);
  await page.getByRole("button", { name: "บันทึกและเข้าใช้งาน" }).click();
  await expect(
    page.getByRole("heading", { name: "Work Orders" }),
  ).toBeVisible();
  return page;
}

async function openWorkOrder(page: Page, customer: string, photo = false) {
  await page.goto("/work-orders/new");
  await page.getByLabel("ชื่อ Customer *").fill(customer);
  await page.getByLabel("รุ่น *").fill("iPhone 13");
  await page.getByLabel("อาการเสีย *").fill("จอไม่ติด");
  if (photo) await page.getByLabel(/^รูปภาพ/).setInputFiles(PHOTO);
  await page.getByRole("button", { name: "สร้าง Work Order" }).click();
  await expect(page.getByRole("heading", { name: /^WO-\d+$/ })).toBeVisible();
  return new URL(page.url()).pathname;
}

test("two Shops work at once and cannot see each other (AC-04)", async ({
  browser,
}) => {
  const [a, b] = await Promise.all([signUp(browser), signUp(browser)]);
  const [pathA] = await Promise.all([
    openWorkOrder(a.page, "ลูกค้าของร้าน A"),
    openWorkOrder(b.page, "ลูกค้าของร้าน B"),
  ]);

  await b.page.goto("/work-orders");
  await expect(b.page.getByRole("cell", { name: "ลูกค้าของร้าน B" })).toBeVisible();
  await expect(b.page.getByText("ลูกค้าของร้าน A")).toHaveCount(0);

  await b.page.goto(pathA);
  await expect(b.page.getByRole("alert").first()).toHaveText(
    "ไม่พบ Work Order",
  );
  const direct = await b.page.request.get(`/api${pathA}`);
  expect(direct.status()).toBe(404);
});

test("front desk and Technician take a Work Order through its statuses", async ({
  browser,
}) => {
  const { page: owner } = await signUp(browser);
  const receptionist = await invite(browser, owner, "somsri", "RECEPTIONIST");
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");

  const path = await openWorkOrder(receptionist, "สมชาย", true);
  await expect(receptionist.getByRole("img", { name: "รูปที่ 1" })).toBeVisible();
  await expect
    .poll(() =>
      receptionist
        .getByRole("img", { name: "รูปที่ 1" })
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  // AC-10: the front desk cannot start diagnosing.
  await expect(
    receptionist.getByRole("button", { name: "→ กำลังตรวจ" }),
  ).toHaveCount(0);
  await receptionist
    .getByLabel("Technician", { exact: true })
    .selectOption({ label: "krit" });

  // PRD problem 2: filtering by Technician finds what was assigned.
  await technician.goto("/work-orders");
  await technician
    .locator('select[name="technicianId"]')
    .selectOption({ label: "krit" });
  await technician.getByRole("button", { name: "กรอง" }).click();
  await technician.getByRole("link", { name: "WO-1" }).click();
  await technician.getByRole("button", { name: "→ กำลังตรวจ" }).click();
  await technician.getByLabel("ผลการซ่อม").fill("สายจอหลวม");
  await technician.getByRole("button", { name: "บันทึก" }).click();
  await expect(
    technician.getByRole("button", { name: "ยกเลิก Work Order" }),
  ).toHaveCount(0);

  await receptionist.goto(path);
  await receptionist.getByLabel("เหตุผลที่ยกเลิก").fill("ลูกค้าไม่ซ่อม");
  await receptionist
    .getByRole("button", { name: "ยกเลิก Work Order" })
    .click();
  await receptionist
    .getByRole("button", { name: "→ คืนเครื่องแล้ว" })
    .click();

  const history = receptionist.getByRole("list", { name: "Status History" });
  await expect(history.getByRole("listitem")).toHaveCount(4);
});

test("a lost access token is renewed without logging in again", async ({
  browser,
}) => {
  const { page } = await signUp(browser);
  await page.context().clearCookies({ name: "rf_access" });

  await page.goto("/work-orders");

  await expect(page.getByText("ไม่พบ Work Order")).toBeVisible();
  await expect(page).toHaveURL(/\/work-orders$/);
});

test("logging out and recovering the Owner with a recovery code", async ({
  browser,
}) => {
  const { page, slug, recoveryCode } = await signUp(browser);
  await page.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page).toHaveURL(`/s/${slug}/login`);
  // Signed out, a staff page sends the visitor back to this Shop's login.
  await page.goto("/work-orders");
  await expect(page).toHaveURL(`/s/${slug}/login`);

  await page.getByRole("link", { name: "Owner ลืมรหัสผ่าน" }).click();
  // The login page has the same field names, so wait for the new page first.
  await expect(
    page.getByRole("heading", { name: "กู้บัญชี Owner" }),
  ).toBeVisible();
  await page.getByLabel("ชื่อผู้ใช้").fill("owner");
  await page.getByLabel("Recovery code").fill(recoveryCode);
  await page.getByLabel("รหัสผ่านใหม่").fill("a brand new password");
  await page.getByRole("button", { name: "ตั้งรหัสผ่านใหม่" }).click();

  await expect(
    page.getByRole("heading", { name: "Work Orders" }),
  ).toBeVisible();
});
