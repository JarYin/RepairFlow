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

// Setting a Work Order up takes the Quotation screen, which is another ticket's, so
// the set-up goes to the API as the Owner's browser would.
async function call<T>(
  page: Page,
  method: "GET" | "POST" | "PUT",
  path: string,
  data?: unknown,
  key?: string,
): Promise<T> {
  const csrf = (await page.context().cookies()).find(
    (cookie) => cookie.name === "rf_csrf",
  )!.value;
  const response = await page.request.fetch(path, {
    method,
    data,
    headers: {
      // The API takes writes only from the Web's own origin.
      origin: new URL(page.url()).origin,
      "x-csrf-token": csrf,
      ...(key ? { "idempotency-key": key } : {}),
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

const receive = (owner: Page, partId: string, quantity: number) =>
  call(
    owner,
    "POST",
    `/api/parts/${partId}/receipts`,
    { quantity, to: "AVAILABLE", unitCostSatang: 120000 },
    randomUUID(),
  );

async function addPart(owner: Page, name: string, onShelf: number) {
  const part = await call<{ id: string }>(owner, "POST", "/api/parts", {
    name,
    unitCostSatang: 120000,
    unitPriceSatang: 250000,
  });
  await receive(owner, part.id, onShelf);
  return part.id;
}

/**
 * Krit's Work Order with a Quotation for Screen x2 and Battery x4, approved by phone.
 * With as many Batteries on the shelf it is IN_PROGRESS, with fewer it is
 * WAITING_FOR_PARTS and the rest is queued.
 */
async function approvedWorkOrder(owner: Page, batteriesOnShelf: number) {
  const screen = await addPart(owner, "Screen", 5);
  const battery = await addPart(owner, "Battery", batteriesOnShelf);
  const technicians = await call<{ id: string; displayName: string }[]>(
    owner,
    "GET",
    "/api/users/technicians",
  );
  const order = await call<{ id: string }>(owner, "POST", "/api/work-orders", {
    customer: { name: "สมชาย" },
    device: { model: "iPhone 13" },
    problemDescription: "จอไม่ติด",
  });
  const path = `/api/work-orders/${order.id}`;
  await call(owner, "PUT", `${path}/technician`, {
    technicianUserId: technicians.find((one) => one.displayName === "krit")!.id,
  });
  await call(owner, "POST", `${path}/status`, { to: "DIAGNOSING" });
  const expiresOn = new Date(Date.now() + 3 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const sent = await call<{ id: string; status: string }[]>(
    owner,
    "POST",
    `${path}/quotations`,
    {
      items: [
        { kind: "PART", partId: screen, quantity: 2 },
        { kind: "PART", partId: battery, quantity: 4 },
      ],
      expiresOn,
    },
  );
  await call(
    owner,
    "POST",
    `${path}/quotations/${sent.find((one) => one.status === "SENT")!.id}/approval`,
    { channel: "PHONE" },
    randomUUID(),
  );
  return { path, screen, battery };
}

const table = (page: Page) => page.getByRole("table", { name: "Parts ของงาน" });
const rowOf = (page: Page, part: string) =>
  table(page)
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: part, exact: true }) });

/** A line of the summary under the Quotation, which must agree with the table. */
const summaryOf = (page: Page, part: string) =>
  page
    .getByRole("list", { name: "อะไหล่ของงานนี้" })
    .getByRole("listitem")
    .filter({ hasText: `${part}:` });

/** Needed, Reserved, Part Request and Issued of a Part, as the table shows them. */
async function levelsOf(page: Page, part: string) {
  await rowOf(page, part).waitFor();
  const cells = await rowOf(page, part).getByRole("cell").allInnerTexts();
  return cells.slice(1, 5).map(Number);
}

test("the Technician resumes when the Battery arrives, issues, reports one broken and returns the rest", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");
  const { path, battery } = await approvedWorkOrder(owner, 3);
  const open = path.replace("/api", "");

  // AC-20: one Battery is still queued, so the repair cannot carry on.
  await technician.goto(open);
  await expect(table(technician)).toBeVisible();
  expect(await levelsOf(technician, "Screen")).toEqual([2, 2, 0, 0]);
  expect(await levelsOf(technician, "Battery")).toEqual([4, 3, 1, 0]);
  await expect(
    technician.getByRole("button", { name: "→ กำลังซ่อม" }),
  ).toHaveCount(0);
  await expect(
    technician.getByRole("button", { name: "Issue ที่เลือก" }),
  ).toHaveCount(0);

  // The last Battery arrives and goes to the queue's head.
  await receive(owner, battery, 1);
  await technician.reload();
  expect(await levelsOf(technician, "Battery")).toEqual([4, 4, 0, 0]);
  await technician.getByRole("button", { name: "→ กำลังซ่อม" }).click();
  await expect(
    technician.getByRole("button", { name: "Issue ที่เลือก" }),
  ).toBeVisible();

  // Issue both Parts with one press. The answer is lost on the way back, after the
  // API has saved, so pressing again must send the same Idempotency-Key.
  const keys: string[] = [];
  await technician.route("**/parts/issues", async (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    if (keys.length > 1) return route.continue();
    await route.fetch();
    return route.abort();
  });
  await technician.getByRole("checkbox", { name: "เลือก Screen" }).check();
  await technician.getByRole("checkbox", { name: "เลือก Battery" }).check();
  await technician.getByRole("button", { name: "Issue ที่เลือก" }).click();
  await expect(technician.getByRole("alert").first()).toHaveText(
    "ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่",
  );
  await technician.getByRole("button", { name: "Issue ที่เลือก" }).click();
  await expect.poll(() => levelsOf(technician, "Screen")).toEqual([2, 0, 0, 2]);
  expect(await levelsOf(technician, "Battery")).toEqual([4, 0, 0, 4]);
  await expect(summaryOf(technician, "Screen")).toHaveText(
    "Screen: Reserved 0, Part Request 0",
  );
  await expect(summaryOf(technician, "Battery")).toHaveText(
    "Battery: Reserved 0, Part Request 0",
  );
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  // The page's route announcer is an empty alert, so only one with text counts.
  await expect(
    technician.getByRole("alert").filter({ hasText: /\S/ }),
  ).toHaveCount(0);

  // AC-24: one Screen turned out dead on arrival, and needs another.
  await technician.getByRole("button", { name: "แจ้งอะไหล่เสีย" }).click();
  await technician
    .getByLabel("Part ที่เบิกแล้ว")
    .selectOption({ label: "Screen (ออกอยู่ 2)" });
  await technician.getByLabel("จำนวน", { exact: true }).fill("1");
  await technician.getByLabel("สาเหตุ").selectOption("DOA");
  await technician.getByLabel("หมายเหตุ", { exact: true }).fill("เปิดไม่ติด");
  await technician.getByLabel("ต้องการชิ้นทดแทน").check();
  await technician.getByRole("button", { name: "บันทึกอะไหล่เสีย" }).click();
  // One is out, and the one reserved for it stands in its place.
  await expect.poll(() => levelsOf(technician, "Screen")).toEqual([2, 1, 0, 1]);
  await expect(summaryOf(technician, "Screen")).toHaveText(
    "Screen: Reserved 1, Part Request 0",
  );

  // AC-23: one Battery was not needed after all.
  await technician.getByRole("button", { name: "คืนของที่ไม่ใช้" }).click();
  // The first listed is a Battery, which sorts before the Screen.
  await technician.getByLabel("จำนวน", { exact: true }).fill("1");
  await technician.getByRole("button", { name: "คืนของ", exact: true }).click();
  await expect.poll(() => levelsOf(technician, "Battery")).toEqual([3, 0, 0, 3]);
  await expect(summaryOf(technician, "Battery")).toHaveText(
    "Battery: Reserved 0, Part Request 0",
  );

  // The stock agrees: the Screen on the shelf is the five less two issued, and the
  // replacement reserved. One Screen is in Quarantine.
  await owner.goto("/parts");
  const screens = owner.getByRole("row", { name: /^Screen/ });
  // Name, Available, Reserved, Quarantine, Defective and At Vendor.
  await expect(screens.getByRole("cell").nth(1)).toHaveText("2");
  await expect(screens.getByRole("cell").nth(2)).toHaveText("1");
  await expect(screens.getByRole("cell").nth(3)).toHaveText("1");
});

test("only the Owner and the assigned Technician get the buttons, and a refusal changes nothing", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const krit = await invite(browser, owner, "krit", "TECHNICIAN");
  const mali = await invite(browser, owner, "mali", "TECHNICIAN");
  const somsri = await invite(browser, owner, "somsri", "RECEPTIONIST");
  const { path } = await approvedWorkOrder(owner, 4);
  const open = path.replace("/api", "");

  // Everyone on the staff reads the table. Nobody else is given the buttons.
  for (const other of [mali, somsri]) {
    await other.goto(open);
    expect(await levelsOf(other, "Screen")).toEqual([2, 2, 0, 0]);
    await expect(
      other.getByRole("button", { name: "Issue ที่เลือก" }),
    ).toHaveCount(0);
    await expect(other.getByRole("checkbox")).toHaveCount(0);
  }
  await owner.goto(open);
  await expect(
    owner.getByRole("button", { name: "Issue ที่เลือก" }),
  ).toBeVisible();

  // The Work Order goes back to waiting while Krit's page still shows IN_PROGRESS.
  await krit.goto(open);
  await krit.getByRole("checkbox", { name: "เลือก Screen" }).check();
  await call(owner, "POST", `${path}/status`, { to: "WAITING_FOR_PARTS" });
  await krit.getByRole("button", { name: "Issue ที่เลือก" }).click();
  await expect(krit.getByRole("alert").first()).toHaveText(
    "เบิกอะไหล่ได้เมื่องานเป็น IN_PROGRESS เท่านั้น",
  );
  // The table and the choice are as they were.
  expect(await levelsOf(krit, "Screen")).toEqual([2, 2, 0, 0]);
  await expect(krit.getByRole("checkbox", { name: "เลือก Screen" })).toBeChecked();
  await krit.reload();
  expect(await levelsOf(krit, "Screen")).toEqual([2, 2, 0, 0]);
  await expect(
    krit.getByRole("button", { name: "Issue ที่เลือก" }),
  ).toHaveCount(0);
});
