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

async function openWorkOrder(
  page: Page,
  customer: string,
  photo = false,
  phone?: string,
) {
  await page.goto("/work-orders/new");
  await page.getByLabel("ชื่อ Customer *").fill(customer);
  if (phone) await page.locator(`input[name="phone"]`).fill(phone);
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

test("a Customer is invited, sets a password and lands in the Portal, not the staff pages", async ({
  browser,
}) => {
  const { page: owner, slug } = await signUp(browser);
  const receptionist = await invite(browser, owner, "somsri", "RECEPTIONIST");
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");
  const path = await openWorkOrder(receptionist, "สมชาย", false, "081-234-5678");
  await expect(receptionist.getByText("(ยังไม่มี User)")).toBeVisible();
  // Only the front desk invites.
  await technician.goto(path);
  await expect(technician.getByText("(ยังไม่มี User)")).toBeVisible();
  await expect(
    technician.getByRole("button", { name: "เชิญ Customer" }),
  ).toHaveCount(0);

  await receptionist.getByRole("button", { name: "เชิญ Customer" }).click();
  await expect(receptionist.getByText("(มี User รอรับคำเชิญ)")).toBeVisible();
  const first = await receptionist.getByLabel("ลิงก์", { exact: true }).inputValue();
  // A new link replaces the one before it.
  await receptionist.getByRole("button", { name: "ออกลิงก์ใหม่" }).click();
  await expect
    .poll(() => receptionist.getByLabel("ลิงก์", { exact: true }).inputValue())
    .not.toBe(first);
  const link = await receptionist.getByLabel("ลิงก์", { exact: true }).inputValue();

  const old = await newPage(browser);
  await old.goto(first);
  await old.getByLabel("รหัสผ่านใหม่").fill(PASSWORD);
  await old.getByRole("button", { name: "บันทึกและเข้าใช้งาน" }).click();
  await expect(old.getByText("ลิงก์นี้ใช้แล้ว")).toBeVisible();

  const customer = await newPage(browser);
  await customer.goto(link);
  await customer.getByLabel("รหัสผ่านใหม่").fill(PASSWORD);
  await customer.getByRole("button", { name: "บันทึกและเข้าใช้งาน" }).click();
  await expect(customer).toHaveURL(/\/portal$/);
  await expect(
    customer.getByRole("heading", { name: "งานซ่อมของฉัน" }),
  ).toBeVisible();

  // The staff pages send a Customer back, and the API refuses what they ask for.
  await customer.goto("/work-orders");
  await expect(customer).toHaveURL(/\/portal$/);
  expect((await customer.request.get("/api/work-orders")).status()).toBe(403);
  expect((await customer.request.get(`/api${path}`)).status()).toBe(403);

  // Signing in again goes to the Portal too, with the phone as the name.
  await customer.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(customer).toHaveURL(`/s/${slug}/login`);
  await customer.getByLabel("ชื่อผู้ใช้").fill("0812345678");
  await customer.getByLabel("รหัสผ่าน").fill(PASSWORD);
  await customer.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await expect(customer).toHaveURL(/\/portal$/);

  await receptionist.goto(path);
  await expect(receptionist.getByText("(มี User แล้ว)")).toBeVisible();
  await expect(
    receptionist.getByRole("button", { name: "ออกลิงก์ reset รหัสผ่าน" }),
  ).toBeVisible();
  // The Customer is not one of the staff.
  await owner.goto("/users");
  await expect(owner.getByText("0812345678")).toHaveCount(0);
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

test("the Owner keeps the Part list and staff read the stock levels", async ({
  browser,
}) => {
  const { page: owner } = await signUp(browser);
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");

  await owner.getByRole("link", { name: "Parts" }).click();
  await expect(owner.getByText("ยังไม่มี Part")).toBeVisible();
  for (const name of ["Screen i13", "Battery i13"]) {
    await owner.getByRole("button", { name: "+ Part" }).click();
    await owner.getByLabel("ชื่อ Part").fill(name);
    await owner.getByLabel("ต้นทุนต่อชิ้น (บาท)").fill("1200.50");
    await owner.getByLabel("ราคาขาย (บาท)").fill("2500");
    await owner.getByRole("button", { name: "บันทึก" }).click();
    await expect(
      owner.getByRole("cell", { name, exact: true }),
    ).toBeVisible();
  }
  const screen = owner.getByRole("row", { name: /Screen i13/ });
  // Available, Reserved, Quarantine, Defective, At Vendor.
  for (const column of [1, 2, 3, 4, 5]) {
    await expect(screen.getByRole("cell").nth(column)).toHaveText("0");
  }

  await owner.getByRole("button", { name: "แก้ไข Screen i13" }).click();
  await expect(owner.getByLabel("ต้นทุนต่อชิ้น (บาท)")).toHaveValue("1200.50");
  await owner.getByLabel("ชื่อ Part").fill("Screen i14");
  const change = owner.waitForRequest((request) => request.method() === "PATCH");
  await owner.getByRole("button", { name: "บันทึก" }).click();
  // Only what was edited, so an old cost in the form cannot replace a newer one.
  expect((await change).postDataJSON()).toEqual({ name: "Screen i14" });
  await expect(
    owner.getByRole("cell", { name: "Screen i14", exact: true }),
  ).toBeVisible();

  // A name already taken is refused, and the form keeps what was typed.
  await owner.getByRole("button", { name: "+ Part" }).click();
  await owner.getByLabel("ชื่อ Part").fill("battery i13");
  await owner.getByLabel("ต้นทุนต่อชิ้น (บาท)").fill("1");
  await owner.getByLabel("ราคาขาย (บาท)").fill("1");
  await owner.getByRole("button", { name: "บันทึก" }).click();
  await expect(owner.getByRole("alert").first()).toHaveText(
    "มี Part ชื่อนี้อยู่แล้ว",
  );
  await expect(owner.getByLabel("ชื่อ Part")).toHaveValue("battery i13");

  // RECEIPT puts stock on the shelf, at the cost paid.
  await owner.getByRole("button", { name: "ยกเลิก" }).click();
  await owner.getByRole("button", { name: "RECEIPT" }).click();
  await owner
    .getByRole("combobox", { name: /^Part/ })
    .selectOption({ label: "Screen i14" });
  await expect(owner.getByLabel("ต้นทุนต่อชิ้น (บาท)")).toHaveValue("1200.50");
  await owner.getByLabel("จำนวน").fill("3");
  await owner.getByLabel("ต้นทุนต่อชิ้น (บาท)").fill("1300");
  // The answer is lost on the way back, after the API has saved. Pressing save again
  // sends the same Idempotency-Key, so the stock is not received twice.
  await owner.route(
    "**/receipts",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await owner.getByRole("button", { name: "บันทึก" }).click();
  await expect(owner.getByRole("alert").first()).toHaveText(
    "ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่",
  );
  await owner.getByRole("button", { name: "บันทึก" }).click();
  const restocked = owner.getByRole("row", { name: /Screen i14/ });
  await expect(restocked.getByRole("cell").nth(1)).toHaveText("3");

  await owner.getByRole("link", { name: "Stock Movements" }).click();
  const received = owner.getByRole("row", { name: /RECEIPT/ });
  await expect(received).toContainText("ภายนอก → Available");
  await expect(received).toContainText("Screen i14");
  await expect(received).toContainText("1300.00");

  await technician.goto("/parts");
  await expect(
    technician.getByRole("button", { name: "RECEIPT" }),
  ).toHaveCount(0);
  await expect(
    technician.getByRole("link", { name: "Stock Movements" }),
  ).toHaveCount(0);
  await technician.getByLabel("ค้นหา").fill("screen");
  await technician.getByRole("button", { name: "ค้นหา" }).click();
  await expect(
    technician.getByRole("cell", { name: "Screen i14", exact: true }),
  ).toBeVisible();
  await expect(
    technician.getByRole("cell", { name: "Battery i13", exact: true }),
  ).toHaveCount(0);
  await expect(
    technician.getByRole("button", { name: "+ Part" }),
  ).toHaveCount(0);
  await expect(
    technician.getByRole("button", { name: /^แก้ไข/ }),
  ).toHaveCount(0);
});

// Nothing a browser can do writes a Notification yet, so the list is empty here.
test("the Notifications menu asks again when the tab comes back", async ({
  browser,
}) => {
  const { page } = await signUp(browser);
  await page.getByRole("link", { name: "Notifications" }).click();
  await expect(page.getByText("ยังไม่มี Notification")).toBeVisible();

  const again = page.waitForRequest("**/api/notifications/unread-count");
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await again;
});

test("the Owner works on a Part's stock from the Actions menu", async ({
  browser,
}) => {
  const { page } = await signUp(browser);
  await page.goto("/parts");
  await page.getByRole("button", { name: "+ Part" }).click();
  await page.getByLabel("ชื่อ Part").fill("Screen i13");
  await page.getByLabel("ต้นทุนต่อชิ้น (บาท)").fill("1200");
  await page.getByLabel("ราคาขาย (บาท)").fill("2500");
  await page.getByRole("button", { name: "บันทึก" }).click();

  const row = page.getByRole("row", { name: /Screen i13/ });
  // Available, Quarantine, Defective and At Vendor of the Part.
  const levels = async (
    available: number,
    quarantine: number,
    bad: number,
    atVendor = 0,
  ) => {
    await expect(row.getByRole("cell").nth(1)).toHaveText(String(available));
    await expect(row.getByRole("cell").nth(3)).toHaveText(String(quarantine));
    await expect(row.getByRole("cell").nth(4)).toHaveText(String(bad));
    await expect(row.getByRole("cell").nth(5)).toHaveText(String(atVendor));
  };
  const act = async (type: string, fill: () => Promise<unknown>) => {
    await row.getByLabel("Actions Screen i13").click();
    await row.getByRole("button", { name: new RegExp(`^${type}`) }).click();
    await fill();
    await page.getByRole("button", { name: "บันทึก" }).click();
  };
  const quantity = (value: string) => page.getByLabel("จำนวน").fill(value);

  await act("COUNT_ADJUST", async () => {
    await quantity("3");
    await page.getByLabel("ปรับยอด Available").selectOption("INCREASE");
    await page.getByLabel("เหตุผล").fill("นับเจอเพิ่ม");
  });
  await levels(3, 0, 0);
  await act("MARK_DEFECTIVE", async () => {
    await quantity("2");
    await page.getByLabel("สาเหตุที่เสีย").selectOption("DOA");
  });
  await levels(1, 2, 0);
  await act("INSPECT_PASS", () => quantity("1"));
  await levels(2, 1, 0);
  await act("INSPECT_FAIL", () => quantity("1"));
  await levels(2, 0, 1);
  await act("VENDOR_SEND", async () => {
    await quantity("1");
    await page.getByLabel("ส่งไปเพื่อ").selectOption("REPAIR");
    await page.getByLabel("ผู้ขายหรือเลขอ้างอิง").fill("ร้านอะไหล่ A #42");
  });
  await levels(2, 0, 0, 1);
  await act("VENDOR_RESOLVE", async () => {
    await quantity("1");
    await page.getByLabel("ผลจากผู้ขาย").selectOption("REPAIRED");
    await page.getByLabel("ผู้ขายหรือเลขอ้างอิง").fill("ร้านอะไหล่ A #42");
  });
  await levels(3, 0, 0);
  // One more broken one, for Scrap below.
  await act("MARK_DEFECTIVE", async () => {
    await quantity("1");
    await page.getByLabel("สาเหตุที่เสีย").selectOption("STORE_DAMAGE");
  });
  await levels(2, 1, 0);
  await act("INSPECT_FAIL", () => quantity("1"));
  await levels(2, 0, 1);

  // More than there is: refused, and the form stays to be corrected.
  const scrap = async (value: string) => {
    await quantity(value);
    await page.getByLabel("ตัดจากยอด").selectOption("DEFECTIVE");
    await page.getByLabel("เหตุผล").fill("จอแตก");
  };
  await act("SCRAP", () => scrap("2"));
  await expect(page.getByText("ยอดอะไหล่ไม่พอ")).toBeVisible();
  await quantity("1");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await levels(2, 0, 0);

  await page.getByRole("link", { name: "Stock Movements" }).click();
  await expect(page.getByRole("row", { name: /SCRAP/ })).toContainText("จอแตก");
  await expect(
    page.getByRole("row", { name: /MARK_DEFECTIVE.*DOA/ }),
  ).toBeVisible();
  await expect(page.getByRole("row", { name: /VENDOR_SEND/ })).toContainText(
    "REPAIR · ร้านอะไหล่ A #42",
  );
});
