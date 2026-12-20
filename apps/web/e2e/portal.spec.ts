import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

const PASSWORD = "correct horse battery";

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
  await expect(
    page.getByRole("list", { name: "recovery codes" }).getByRole("listitem"),
  ).toHaveCount(10);
  await page.getByRole("button", { name: "บันทึกแล้ว เริ่มใช้งาน" }).click();
  await expect(
    page.getByRole("heading", { name: "Work Orders" }),
  ).toBeVisible();
  return page;
}

async function inviteTechnician(browser: Browser, owner: Page, name: string) {
  await owner.goto("/users");
  await owner.getByLabel("ชื่อ", { exact: true }).fill(name);
  await owner.getByLabel("ชื่อผู้ใช้").fill(name);
  await owner.locator('select[name="role"]').selectOption("TECHNICIAN");
  await owner.getByRole("button", { name: "เชิญ", exact: true }).click();
  await expect(
    owner.getByRole("heading", { name: `ลิงก์ของ ${name}` }),
  ).toBeVisible();
  const link = await owner.getByLabel("ลิงก์", { exact: true }).inputValue();
  // The Technician must have set a password before they can be given a job.
  const page = await newPage(browser);
  await page.goto(link);
  await page.getByLabel("รหัสผ่านใหม่").fill(PASSWORD);
  await page.getByRole("button", { name: "บันทึกและเข้าใช้งาน" }).click();
  await expect(page.getByRole("heading", { name: "Work Orders" })).toBeVisible();
}

/** A Work Order for a Customer with a phone, taken to DIAGNOSING by the Owner. */
async function diagnosing(owner: Page, customer: string, phone: string) {
  await owner.goto("/work-orders/new");
  await owner.getByLabel("ชื่อ Customer *").fill(customer);
  await owner.locator(`input[name="phone"]`).fill(phone);
  await owner.getByLabel("รุ่น *").fill("iPhone 13");
  await owner.getByLabel("อาการเสีย *").fill("จอไม่ติด");
  await owner.getByRole("button", { name: "สร้าง Work Order" }).click();
  await expect(owner.getByRole("heading", { name: /^WO-\d+$/ })).toBeVisible();
  const path = new URL(owner.url()).pathname;
  await owner.getByLabel("Technician", { exact: true }).selectOption({ label: "krit" });
  await owner.getByRole("button", { name: "→ กำลังตรวจ" }).click();
  await expect(owner.getByText("กำลังตรวจ").first()).toBeVisible();
  return path;
}

/** The Owner invites the Customer of the open Work Order, who sets a password. */
async function inviteCustomer(browser: Browser, owner: Page) {
  await owner.getByRole("button", { name: "เชิญ Customer" }).click();
  const link = await owner.getByLabel("ลิงก์", { exact: true }).inputValue();
  const page = await newPage(browser);
  await page.goto(link);
  await page.getByLabel("รหัสผ่านใหม่").fill(PASSWORD);
  await page.getByRole("button", { name: "บันทึกและเข้าใช้งาน" }).click();
  await expect(page).toHaveURL(/\/portal$/);
  return page;
}

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function sendQuotation(owner: Page, path: string, labor: string) {
  await owner.goto(path);
  await owner.getByRole("button", { name: "ออก Quotation" }).click();
  await owner.getByLabel("ค่าแรง (บาท)").fill(labor);
  await owner.getByLabel("วันหมดอายุ").fill(inDays(7));
  await owner.getByRole("button", { name: "ส่ง Quotation" }).click();
  await expect(owner.getByText("รอคำตอบ").first()).toBeVisible();
}

const quotation = (page: Page, version: string) =>
  page
    .getByRole("list", { name: "Quotations" })
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${version} `) });

test("a Customer sees what the staff recorded, then approves the Quotation, sending the same Idempotency-Key again after a failed try (AC-06, problem 1)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  await inviteTechnician(browser, owner, "krit");
  const path = await diagnosing(owner, "สมชาย", "081-234-5678");
  const customer = await inviteCustomer(browser, owner);
  await sendQuotation(owner, path, "800");

  // The list is by Device, with the status and who is responsible (AC-09).
  await customer.goto("/portal");
  await expect(
    customer.getByRole("heading", { name: "งานซ่อมของฉัน" }),
  ).toBeVisible();
  await expect(customer.getByRole("heading", { name: "iPhone 13" })).toBeVisible();
  const row = customer.getByRole("listitem").filter({ hasText: "WO-1" });
  await expect(row).toContainText("รออนุมัติ");
  await expect(row).toContainText("krit");
  await row.getByRole("link", { name: "เปิด" }).click();

  await expect(customer.getByRole("heading", { name: "WO-1" })).toBeVisible();
  await expect(customer.getByText("จอไม่ติด")).toBeVisible();

  // The Status History is what the staff see, without who made each change.
  await owner.goto(path);
  await expect(
    owner.getByRole("list", { name: "Status History" }).getByRole("listitem"),
  ).toHaveCount(3);
  await expect(
    customer.getByRole("list", { name: "Status History" }).getByRole("listitem"),
  ).toHaveCount(3);
  const recorded = (
    await owner
      .getByRole("list", { name: "Status History" })
      .getByRole("listitem")
      .allInnerTexts()
  ).map((text) => text.replace(/ โดย .*$/, "").replace(/\s+/g, " ").trim());
  expect(recorded).toHaveLength(3);
  const shown = (
    await customer
      .getByRole("list", { name: "Status History" })
      .getByRole("listitem")
      .allInnerTexts()
  ).map((text) => text.replace(/\s+/g, " ").trim());
  expect(shown).toEqual(recorded);
  await expect(customer.getByText("โดย")).toHaveCount(0);

  // Nothing of money or the shop's own notes reaches the Customer.
  await expect(customer.getByText(/Outstanding|Payment|ต้นทุน/)).toHaveCount(0);

  const sent = quotation(customer, "v1");
  await expect(sent).toContainText("800.00");
  await expect(sent).toContainText("ค่าแรง");
  await expect(sent.getByRole("button", { name: "ปฏิเสธ" })).toBeVisible();

  // A try that fails is sent again with the same key, and nothing is answered twice.
  const keys: (string | undefined)[] = [];
  await customer.route("**/approval", (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    return keys.length === 1 ? route.abort() : route.continue();
  });
  await sent.getByRole("button", { name: "อนุมัติ" }).click();
  await expect(
    customer.getByText("ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่"),
  ).toBeVisible();
  await expect(sent.getByRole("button", { name: "อนุมัติ" })).toBeVisible();
  await sent.getByRole("button", { name: "อนุมัติ" }).click();

  await expect(sent).toContainText("อนุมัติแล้ว");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  // The status is read again, and no reply is left to give (AC-17).
  await expect(
    customer.getByText("กำลังซ่อม", { exact: true }).first(),
  ).toBeVisible();
  await expect(sent.getByRole("button")).toHaveCount(0);
  await expect(
    customer.getByRole("list", { name: "Status History" }).getByRole("listitem"),
  ).toHaveCount(4);

  // The staff see that the answer came through the Portal.
  await owner.goto(path);
  await expect(quotation(owner, "v1")).toContainText("Portal");
  await expect(owner.getByText("กำลังซ่อม").first()).toBeVisible();

  // Done: the Customer is told in their own Notifications.
  await owner.getByRole("button", { name: "→ ซ่อมเสร็จ" }).click();
  await expect(owner.getByText("ซ่อมเสร็จ").first()).toBeVisible();
  await customer.goto("/portal");
  await customer.getByRole("link", { name: /^Notifications/ }).click();
  await expect(
    customer.getByRole("heading", { name: "Notifications" }),
  ).toBeVisible();
  await expect(customer.getByText(/WO-1/).first()).toBeVisible();
  await customer.getByRole("link", { name: "ดูงานซ่อม" }).first().click();
  await expect(customer.getByRole("heading", { name: "WO-1" })).toBeVisible();
});

test("a Customer rejects a Quotation, and cannot see another Customer's work (AC-04)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  await inviteTechnician(browser, owner, "krit");
  const pathA = await diagnosing(owner, "สมชาย", "0811111111");
  const customerA = await inviteCustomer(browser, owner);
  await sendQuotation(owner, pathA, "500");
  const pathB = await diagnosing(owner, "สมหญิง", "0822222222");
  const customerB = await inviteCustomer(browser, owner);
  const idA = pathA.split("/").pop()!;
  const idB = pathB.split("/").pop()!;
  const missing = randomUUID();

  // Each Customer lists only their own.
  await customerB.goto("/portal");
  await expect(customerB.getByRole("link", { name: "เปิด" })).toHaveCount(1);
  await expect(customerB.getByRole("link", { name: "เปิด" })).toHaveAttribute(
    "href",
    `/portal/work-orders/${idB}`,
  );

  // Another Customer's URL says the same as one that is not there.
  await customerB.goto(`/portal/work-orders/${idA}`);
  await expect(customerB.getByText("ไม่พบงานซ่อมนี้")).toBeVisible();
  await expect(customerB.getByText("สมชาย")).toHaveCount(0);
  await expect(customerB.getByText("จอไม่ติด")).toHaveCount(0);
  await customerB.goto(`/portal/work-orders/${missing}`);
  await expect(customerB.getByText("ไม่พบงานซ่อมนี้")).toBeVisible();
  for (const path of [
    `/api/portal/work-orders/${idA}`,
    `/api/portal/work-orders/${idA}/quotations`,
  ]) {
    const refused = await customerB.request.get(path);
    const absent = await customerB.request.get(
      path.replace(idA, missing),
    );
    expect(refused.status()).toBe(404);
    expect(await refused.json()).toEqual(await absent.json());
  }

  // A rejection of the first Quotation sends the job back to diagnosing (AC-18).
  await customerA.goto(`/portal/work-orders/${idA}`);
  const sent = quotation(customerA, "v1");
  await expect(sent).toContainText("500.00");
  await sent.getByRole("button", { name: "ปฏิเสธ" }).click();
  await expect(sent).toContainText("ปฏิเสธแล้ว");
  await expect(sent.getByRole("button")).toHaveCount(0);
  await expect(
    customerA.getByText("กำลังตรวจ", { exact: true }).first(),
  ).toBeVisible();

  // The staff see the rejection and that it came through the Portal.
  await owner.goto(pathA);
  await expect(quotation(owner, "v1")).toContainText("ปฏิเสธแล้ว");
  await expect(quotation(owner, "v1")).toContainText("Portal");
});
