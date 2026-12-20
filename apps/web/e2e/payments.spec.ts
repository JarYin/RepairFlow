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

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("the Receptionist takes two Payments, records the contact with a Customer who has no User and returns the device (AC-06, AC-27, AC-28, AC-29, AC-31, AC-35)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const receptionist = await invite(browser, owner, "somsri", "RECEPTIONIST");
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");

  // A repair of 1,000.00 that the Customer has said yes to, and that is done.
  await owner.goto("/work-orders/new");
  await owner.getByLabel("ชื่อ Customer *").fill("สมชาย");
  await owner.getByLabel("รุ่น *").fill("iPhone 13");
  await owner.getByLabel("อาการเสีย *").fill("จอไม่ติด");
  await owner.getByRole("button", { name: "สร้าง Work Order" }).click();
  await expect(owner.getByRole("heading", { name: /^WO-\d+$/ })).toBeVisible();
  const path = new URL(owner.url()).pathname;
  const number = (await owner.getByRole("heading", { name: /^WO-\d+$/ }).innerText());
  await owner.getByRole("button", { name: "→ กำลังตรวจ" }).click();
  await expect(owner.getByText("กำลังตรวจ").first()).toBeVisible();

  await receptionist.goto(path);
  await receptionist.getByRole("button", { name: "ออก Quotation" }).click();
  await receptionist.getByLabel("ค่าแรง (บาท)").fill("1000");
  await receptionist.getByLabel("วันหมดอายุ").fill(inDays(7));
  await receptionist.getByRole("button", { name: "ส่ง Quotation" }).click();
  await receptionist.getByLabel("ช่องทางที่ลูกค้าตอบ").selectOption("PHONE");
  await receptionist.getByRole("button", { name: "บันทึกว่าอนุมัติ" }).click();
  await expect(receptionist.getByText("กำลังซ่อม").first()).toBeVisible();

  // Nothing is owed on the job's contact or payment until the repair is done, but
  // the approved total is already there, and a deposit can be taken (AC-29).
  await expect(receptionist.getByText("ยอด Quotation ที่อนุมัติ 1000.00")).toBeVisible();
  await expect(receptionist.getByText("ยอดค้างชำระ 1000.00")).toBeVisible();
  await expect(receptionist.getByRole("heading", { name: "ติดต่อ Customer" })).toHaveCount(0);

  await owner.goto(path);
  await owner.getByRole("button", { name: "→ ซ่อมเสร็จ" }).click();
  // The button is gone once the change is made. The words alone would match it too.
  await expect(owner.getByRole("button", { name: "→ ซ่อมเสร็จ" })).toHaveCount(0);

  // The Customer has no User, so a Task is open, and the list can be filtered to it
  // (AC-27).
  await receptionist.goto("/work-orders?openContactTask=true");
  await expect(receptionist.getByRole("link", { name: number })).toBeVisible();
  await receptionist.getByRole("link", { name: number }).click();
  await expect(receptionist.getByRole("heading", { name: "ติดต่อ Customer" })).toBeVisible();
  await expect(receptionist.getByText("ยังไม่ได้ติดต่อ Customer")).toBeVisible();

  // The Technician reads both sections and can change neither (AC-28, AC-31).
  await technician.goto(path);
  await expect(technician.getByText("ยังไม่ได้ติดต่อ Customer")).toBeVisible();
  await expect(technician.getByText("ยอดค้างชำระ 1000.00")).toBeVisible();
  await expect(technician.getByRole("button", { name: "บันทึกการติดต่อ" })).toHaveCount(0);
  await expect(technician.getByRole("button", { name: "บันทึก Payment" })).toHaveCount(0);
  await expect(technician.getByRole("button", { name: /คืนเครื่องแล้ว/ })).toHaveCount(0);

  // The contact is recorded once, with the channel (AC-28).
  await receptionist.getByLabel("ช่องทางที่ติดต่อ").selectOption("PHONE");
  await receptionist.getByRole("button", { name: "บันทึกการติดต่อ" }).click();
  await expect(receptionist.getByText(/ติดต่อแล้วโดย somsri ทางโทรศัพท์/)).toBeVisible();
  await expect(receptionist.getByRole("button", { name: "บันทึกการติดต่อ" })).toHaveCount(0);
  await receptionist.goto("/work-orders?openContactTask=true");
  await expect(receptionist.getByRole("heading", { name: "Work Orders" })).toBeVisible();
  await expect(receptionist.getByRole("link", { name: number })).toHaveCount(0);
  await receptionist.goto(path);

  // The first Payment. A try whose reply is lost is sent again with the same key, and
  // the money is taken once (AC-06).
  const keys: (string | undefined)[] = [];
  await receptionist.route("**/payments", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    keys.push(route.request().headers()["idempotency-key"]);
    return keys.length === 1 ? route.abort() : route.continue();
  });
  await receptionist.getByLabel("จำนวนเงิน (บาท)").fill("400");
  await receptionist.getByLabel("วิธีรับเงิน").selectOption("CASH");
  await receptionist.getByRole("button", { name: "บันทึก Payment" }).click();
  await expect(
    receptionist.getByText("ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่"),
  ).toBeVisible();
  await receptionist.getByRole("button", { name: "บันทึก Payment" }).click();

  const payments = receptionist.getByRole("list", { name: "Payments" }).getByRole("listitem");
  await expect(payments).toHaveCount(1);
  await expect(payments.first()).toContainText("400.00");
  await expect(payments.first()).toContainText("เงินสด");
  await expect(payments.first()).toContainText("somsri");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  await expect(receptionist.getByText("ยอดค้างชำระ 600.00")).toBeVisible();
  // Money is still owed, so the device cannot be returned (AC-31).
  await expect(receptionist.getByRole("button", { name: /คืนเครื่องแล้ว/ })).toHaveCount(0);

  // More than is owed is refused, and nothing changes.
  await receptionist.getByLabel("จำนวนเงิน (บาท)").fill("700");
  await receptionist.getByRole("button", { name: "บันทึก Payment" }).click();
  await expect(receptionist.getByRole("alert")).toBeVisible();
  await expect(payments).toHaveCount(1);

  // The second Payment settles it, and the device can go back (AC-29, AC-31).
  await receptionist.getByLabel("จำนวนเงิน (บาท)").fill("600");
  await receptionist.getByLabel("วิธีรับเงิน").selectOption("BANK_TRANSFER");
  await receptionist.getByRole("button", { name: "บันทึก Payment" }).click();
  await expect(payments).toHaveCount(2);
  await expect(receptionist.getByText("ยอดค้างชำระ 0.00")).toBeVisible();
  await expect(receptionist.getByRole("button", { name: "บันทึก Payment" })).toHaveCount(0);

  await receptionist.getByRole("button", { name: /คืนเครื่องแล้ว/ }).click();
  await expect(receptionist.getByText("คืนเครื่องแล้ว").first()).toBeVisible();
  // DELIVERED is the end: nothing is left to press (AC-35).
  await expect(receptionist.getByRole("button", { name: /คืนเครื่องแล้ว/ })).toHaveCount(0);
  await expect(receptionist.getByRole("button", { name: "บันทึก Payment" })).toHaveCount(0);
  await expect(payments).toHaveCount(2);
});

test("a cancelled job paid more than it is charged shows what the shop owes back (AC-30, AC-35)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  await owner.goto("/work-orders/new");
  await owner.getByLabel("ชื่อ Customer *").fill("สมชาย");
  await owner.getByLabel("รุ่น *").fill("iPhone 13");
  await owner.getByLabel("อาการเสีย *").fill("จอไม่ติด");
  await owner.getByRole("button", { name: "สร้าง Work Order" }).click();
  await expect(owner.getByRole("heading", { name: /^WO-\d+$/ })).toBeVisible();
  const path = new URL(owner.url()).pathname;

  // Reaching this state through the page needs a Part issued and then the job
  // cancelled, which is the Parts section's own test. The API's answer is what matters
  // here: 2,500.00 approved, 800.00 charged, 1,000.00 paid.
  await owner.route("**/payments", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          json: {
            approvedTotalSatang: 250000,
            chargedSatang: 80000,
            outstandingBalanceSatang: -20000,
            payments: [
              {
                id: randomUUID(),
                amountSatang: 100000,
                method: "CASH",
                receivedBy: "owner",
                receivedAt: new Date().toISOString(),
              },
            ],
            canRecordPayment: false,
          },
        })
      : route.continue(),
  );
  await owner.goto(path);

  await expect(owner.getByText("ยอด Quotation ที่อนุมัติ 2500.00")).toBeVisible();
  await expect(owner.getByText("ยอดที่คิดจริง (เฉพาะ Part ที่เบิกแล้ว) 800.00")).toBeVisible();
  await expect(owner.getByText("ร้านต้องคืนเงินให้ Customer 200.00")).toBeVisible();
  await expect(owner.getByText("ยอดค้างชำระ")).toHaveCount(0);
  // Nothing is owed by the Customer, so no Payment form is offered.
  await expect(owner.getByRole("button", { name: "บันทึก Payment" })).toHaveCount(0);
});
