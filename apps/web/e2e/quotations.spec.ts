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

/** A Part on the shelf with `stock` pieces, or none to leave it empty. */
async function addPart(owner: Page, name: string, price: string, stock = 0) {
  await owner.goto("/parts");
  await owner.getByRole("button", { name: "+ Part" }).click();
  await owner.getByLabel("ชื่อ Part").fill(name);
  await owner.getByLabel(/ต้นทุนต่อชิ้น/).fill("1000");
  await owner.getByLabel(/ราคาขาย/).fill(price);
  await owner.getByRole("button", { name: "บันทึก" }).click();
  await expect(owner.getByRole("row", { name })).toBeVisible();
  if (stock === 0) return;
  await owner.getByRole("button", { name: "RECEIPT" }).click();
  await owner
    .getByRole("combobox", { name: "Part", exact: true })
    .selectOption({ label: name });
  await owner.getByLabel("จำนวน").fill(String(stock));
  await owner.getByRole("button", { name: "บันทึก" }).click();
  await expect(
    owner.getByRole("row", { name }).getByRole("cell").nth(1),
  ).toHaveText(String(stock));
}

/** A Work Order that the Owner has taken to DIAGNOSING. */
async function diagnosing(owner: Page) {
  await owner.goto("/work-orders/new");
  await owner.getByLabel("ชื่อ Customer *").fill("สมชาย");
  await owner.getByLabel("รุ่น *").fill("iPhone 13");
  await owner.getByLabel("อาการเสีย *").fill("จอไม่ติด");
  await owner.getByRole("button", { name: "สร้าง Work Order" }).click();
  await expect(owner.getByRole("heading", { name: /^WO-\d+$/ })).toBeVisible();
  const path = new URL(owner.url()).pathname;
  await owner.getByRole("button", { name: "→ กำลังตรวจ" }).click();
  await expect(owner.getByText("กำลังตรวจ").first()).toBeVisible();
  return path;
}

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const quotation = (page: Page, version: string) =>
  page
    .getByRole("list", { name: "Quotations" })
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${version} `) });

test("the Receptionist sends a Quotation, answers for the Customer with the same Idempotency-Key after a lost reply and the repair starts (AC-06)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const name = `จอ ${randomUUID().slice(0, 8)}`;
  await addPart(owner, name, "2500", 5);
  const receptionist = await invite(browser, owner, "somsri", "RECEPTIONIST");
  const path = await diagnosing(owner);

  await receptionist.goto(path);
  await receptionist.getByRole("button", { name: "ออก Quotation" }).click();
  await receptionist.getByLabel("ค่าแรง (บาท)").fill("800");
  await receptionist.getByLabel("Part 1").selectOption({ label: name });
  // The price starts from the Part's and can be changed before it is sent.
  await expect(receptionist.getByLabel("ราคา (แถว 1)")).toHaveValue("2500.00");
  await receptionist.getByLabel("ราคา (แถว 1)").fill("1700");
  await receptionist.getByLabel("วันหมดอายุ").fill(inDays(7));
  await receptionist.getByRole("button", { name: "ส่ง Quotation" }).click();

  const sent = quotation(receptionist, "v1");
  await expect(sent).toContainText("รอคำตอบ");
  await expect(sent).toContainText("2500.00");
  await expect(sent).toContainText("ค่าแรง");
  await expect(sent).toContainText(name);
  await expect(receptionist.getByText("รออนุมัติ").first()).toBeVisible();
  // A Quotation that is sent cannot be edited (AC-12).
  await expect(receptionist.getByRole("button", { name: /แก้ไข/ })).toHaveCount(
    0,
  );

  // The Customer says yes on the phone. A failed try is sent again with the same key.
  const keys: (string | undefined)[] = [];
  await receptionist.route("**/approval", (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    return keys.length === 1 ? route.abort() : route.continue();
  });
  await receptionist.getByLabel("ช่องทางที่ลูกค้าตอบ").selectOption("PHONE");
  await receptionist.getByRole("button", { name: "บันทึกว่าอนุมัติ" }).click();
  await expect(
    receptionist.getByText("ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่"),
  ).toBeVisible();
  await receptionist.getByRole("button", { name: "บันทึกว่าอนุมัติ" }).click();

  await expect(receptionist.getByText("กำลังซ่อม").first()).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  await expect(sent).toContainText("อนุมัติแล้ว");
  await expect(sent).toContainText("somsri");
  await expect(sent).toContainText("โทรศัพท์");
  // No reply is left to give (AC-17).
  await expect(
    receptionist.getByRole("button", { name: "บันทึกว่าอนุมัติ" }),
  ).toHaveCount(0);
  // The Part is held for the repair (AC-16).
  await expect(
    receptionist.getByText(`${name}: Reserved 1, Part Request 0`),
  ).toBeVisible();
});

test("a new version replaces the old, a rejection goes back to diagnosing, and a short Part waits (AC-12, AC-15, AC-18)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const stocked = `จอ ${randomUUID().slice(0, 8)}`;
  const empty = `แบต ${randomUUID().slice(0, 8)}`;
  await addPart(owner, stocked, "2500", 5);
  await addPart(owner, empty, "900");
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");
  const path = await diagnosing(owner);

  // The Technician reads Quotations but sends none (AC-11).
  await technician.goto(path);
  await expect(technician.getByRole("heading", { name: "Quotation" })).toBeVisible();
  await expect(
    technician.getByRole("button", { name: "ออก Quotation" }),
  ).toHaveCount(0);

  await owner.goto(path);
  await owner.getByRole("button", { name: "ออก Quotation" }).click();
  await owner.getByLabel("ค่าแรง (บาท)").fill("500");
  await owner.getByLabel("วันหมดอายุ").fill(inDays(3));
  await owner.getByRole("button", { name: "ส่ง Quotation" }).click();
  await expect(quotation(owner, "v1")).toContainText("รอคำตอบ");

  // A second one while the first waits replaces it.
  await owner.getByRole("button", { name: "ออก Quotation ฉบับใหม่" }).click();
  await owner.getByLabel("ค่าแรง (บาท)").fill("600");
  await owner.getByLabel("วันหมดอายุ").fill(inDays(3));
  await owner.getByRole("button", { name: "ส่ง Quotation" }).click();
  await expect(quotation(owner, "v2")).toContainText("รอคำตอบ");
  await expect(quotation(owner, "v1")).toContainText("ถูกแทนแล้ว");
  await expect(quotation(owner, "v1").getByRole("button")).toHaveCount(0);

  // The Customer says no: the first Quotation sends the job back to diagnosing.
  await owner.getByLabel("ช่องทางที่ลูกค้าตอบ").selectOption("WALK_IN");
  await owner.getByRole("button", { name: "บันทึกว่าปฏิเสธ" }).click();
  await expect(quotation(owner, "v2")).toContainText("ปฏิเสธแล้ว");
  await expect(owner.getByText("กำลังตรวจ").first()).toBeVisible();

  // A Part with no stock leaves the job waiting for it.
  await owner.getByRole("button", { name: "ออก Quotation" }).click();
  await owner.getByLabel("Part 1").selectOption({ label: stocked });
  await owner.getByRole("button", { name: "+ เพิ่มแถว" }).click();
  await owner.getByLabel("Part 2").selectOption({ label: empty });
  await owner.getByLabel("จำนวน (แถว 2)").fill("2");
  await owner.getByLabel("วันหมดอายุ").fill(inDays(3));
  await owner.getByRole("button", { name: "ส่ง Quotation" }).click();
  await expect(quotation(owner, "v3")).toContainText("4300.00");

  await owner.getByLabel("ช่องทางที่ลูกค้าตอบ").selectOption("OTHER");
  await owner.getByRole("button", { name: "บันทึกว่าอนุมัติ" }).click();
  await expect(owner.getByText("รออะไหล่").first()).toBeVisible();
  await expect(
    owner.getByText(`${stocked}: Reserved 1, Part Request 0`),
  ).toBeVisible();
  await expect(
    owner.getByText(`${empty}: Reserved 0, Part Request 2`),
  ).toBeVisible();
});
