import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  addPart,
  call,
  inDays,
  invite,
  newPage,
  PASSWORD,
  quotation,
  send,
  signUp,
  violations,
} from "./support";

test.afterEach(() => expect(violations).toEqual([]));

// The whole of a repair, from the counter to the hand-back, on the pages each role is
// given. Whatever the pages could not do before is set up through the API, but every
// step of the story itself is a button somebody presses.

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Opens a Work Order at the counter and returns where it lives. */
async function receive(staff: Page, customer: string, phone: string) {
  await staff.goto("/work-orders/new");
  await staff.getByLabel("ชื่อ Customer *").fill(customer);
  await staff.locator(`input[name="phone"]`).fill(phone);
  await staff.getByLabel("รุ่น *").fill("iPhone 13");
  await staff.getByLabel("อาการเสีย *").fill("จอไม่ติด");
  await staff.getByRole("button", { name: "สร้าง Work Order" }).click();
  const heading = staff.getByRole("heading", { name: /^WO-\d+$/ });
  await expect(heading).toBeVisible();
  return {
    path: new URL(staff.url()).pathname,
    number: await heading.innerText(),
  };
}

/** Gives the open Work Order to a Technician and waits until it is saved. */
async function assign(staff: Page, technician: string) {
  await Promise.all([
    staff.waitForResponse(
      (response) =>
        response.url().endsWith("/technician") &&
        response.request().method() === "PUT",
    ),
    staff
      .getByLabel("Technician", { exact: true })
      .selectOption({ label: technician }),
  ]);
  await expect(staff.getByLabel("Technician", { exact: true })).toHaveValue(/.+/);
}

/** The Technician takes the device on the bench. */
async function startDiagnosing(technician: Page, path: string) {
  await technician.goto(path);
  await technician.getByRole("button", { name: "→ กำลังตรวจ" }).click();
  await expect(technician.getByText("กำลังตรวจ").first()).toBeVisible();
}

interface Line {
  part?: string;
  quantity?: number;
}

/** Sends a Quotation from the open Work Order: labour, and Parts by name. */
async function sendQuotation(
  staff: Page,
  path: string,
  { labor, lines = [] }: { labor?: string; lines?: Line[] },
) {
  await staff.goto(path);
  await staff
    .getByRole("button", { name: /^ออก Quotation/ })
    .click();
  if (labor) await staff.getByLabel("ค่าแรง (บาท)").fill(labor);
  for (const [index, line] of lines.entries()) {
    if (index > 0) await staff.getByRole("button", { name: "+ เพิ่มแถว" }).click();
    await staff.getByLabel(`Part ${index + 1}`).selectOption({ label: line.part! });
    await staff.getByLabel(`จำนวน (แถว ${index + 1})`).fill(String(line.quantity ?? 1));
  }
  await staff.getByLabel("วันหมดอายุ").fill(inDays(7));
  await staff.getByRole("button", { name: "ส่ง Quotation" }).click();
  await expect(staff.getByText("รออนุมัติ").first()).toBeVisible();
}

/** The Owner or Receptionist invites the Customer of the open Work Order. */
async function inviteCustomer(browser: Browser, staff: Page) {
  await staff.getByRole("button", { name: "เชิญ Customer" }).click();
  const link = await staff.getByLabel("ลิงก์", { exact: true }).inputValue();
  const page = await newPage(browser);
  await page.goto(link);
  await page.getByLabel("รหัสผ่านใหม่").fill(PASSWORD);
  await page.getByRole("button", { name: "บันทึกและเข้าใช้งาน" }).click();
  await expect(page).toHaveURL(/\/portal$/);
  return page;
}

const partsTable = (page: Page) => page.getByRole("table", { name: "Parts ของงาน" });

const rowOf = (page: Page, part: string) =>
  partsTable(page)
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: part, exact: true }) });

/** Needed, Reserved, Part Request and Issued of a Part, as the table shows them. */
async function levelsOf(page: Page, part: string) {
  await rowOf(page, part).waitFor();
  const cells = await rowOf(page, part).getByRole("cell").allInnerTexts();
  return cells.slice(1, 5).map(Number);
}

/** The Technician issues what is held of a Part, or `quantity` of it. */
async function issue(
  technician: Page,
  path: string,
  part: string,
  quantity?: number,
) {
  await technician.goto(path);
  await expect(partsTable(technician)).toBeVisible();
  await technician.getByRole("checkbox", { name: `เลือก ${part}` }).check();
  if (quantity) {
    await technician.getByLabel(`จำนวน Issue ${part}`).fill(String(quantity));
  }
  await technician.getByRole("button", { name: "Issue ที่เลือก" }).click();
}

const paymentsOf = (page: Page) =>
  page.getByRole("list", { name: "Payments" }).getByRole("listitem");

async function pay(
  staff: Page,
  amount: string,
  method: "CASH" | "BANK_TRANSFER",
) {
  await staff.getByLabel("จำนวนเงิน (บาท)").fill(amount);
  await staff.getByLabel("วิธีรับเงิน").selectOption(method);
  await staff.getByRole("button", { name: "บันทึก Payment" }).click();
}

test("a Work Order goes from RECEIVED to DELIVERED, each role doing its own part (AC-36, AC-10, AC-11, AC-13, AC-15, AC-17, AC-27, AC-29, AC-30, AC-31, AC-32)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const receptionist = await invite(browser, owner, "somsri", "RECEPTIONIST");
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");
  const screen = `จอ ${randomUUID().slice(0, 8)}`;
  await addPart(owner, screen, 5);

  // The Receptionist opens the job and gives it to Krit, who alone starts looking.
  const { path, number } = await receive(receptionist, "สมชาย", "081-234-5678");
  await expect(
    receptionist.getByRole("button", { name: "→ กำลังตรวจ" }),
  ).toHaveCount(0);
  await assign(receptionist, "krit");
  await startDiagnosing(technician, path);

  // The Receptionist sends the Quotation (800.00 labour and a 2,500.00 Part), which
  // moves the job to waiting for approval by itself. The Technician sends none.
  await technician.goto(path);
  await expect(
    technician.getByRole("button", { name: /^ออก Quotation/ }),
  ).toHaveCount(0);
  await sendQuotation(receptionist, path, {
    labor: "800",
    lines: [{ part: screen }],
  });
  await expect(quotation(receptionist, "v1")).toContainText("3300.00");
  const customer = await inviteCustomer(browser, receptionist);

  // The Customer finds the job in the Portal, and approves in their own name.
  const row = customer.getByRole("listitem").filter({ hasText: number });
  await expect(row).toContainText("รออนุมัติ");
  await expect(row).toContainText("krit");
  await row.getByRole("link", { name: "เปิด" }).click();
  await expect(customer.getByRole("heading", { name: number })).toBeVisible();
  const sent = quotation(customer, "v1");
  await expect(sent).toContainText("3300.00");
  await sent.getByRole("button", { name: "อนุมัติ" }).click();
  await expect(sent).toContainText("อนุมัติแล้ว");
  await expect(
    customer.getByText("กำลังซ่อม", { exact: true }).first(),
  ).toBeVisible();
  await expect(sent.getByRole("button")).toHaveCount(0);

  // An answer sent again, from a page that did not know, changes nothing (AC-17).
  const id = path.split("/").pop()!;
  const quotations = await call<{ id: string }[]>(
    customer,
    "GET",
    `/api/portal/work-orders/${id}/quotations`,
  );
  const again = await send(
    customer,
    "POST",
    `/api/portal/work-orders/${id}/quotations/${quotations[0].id}/approval`,
    undefined,
    randomUUID(),
  );
  expect(again.status).toBe(409);

  // The staff see who answered and how, and the Part is held for the repair.
  await receptionist.goto(path);
  await expect(quotation(receptionist, "v1")).toContainText("Portal");
  await expect(
    receptionist.getByText(`${screen}: Reserved 1, Part Request 0`),
  ).toBeVisible();
  await expect(receptionist.getByText("ยอดค้างชำระ 3300.00")).toBeVisible();

  // The Technician issues the Part and finishes. The Receptionist cannot do either.
  await expect(
    receptionist.getByRole("button", { name: "Issue ที่เลือก" }),
  ).toHaveCount(0);
  await expect(
    receptionist.getByRole("button", { name: "→ ซ่อมเสร็จ" }),
  ).toHaveCount(0);
  await issue(technician, path, screen);
  await expect.poll(() => levelsOf(technician, screen)).toEqual([1, 0, 0, 1]);
  // The summary under the Quotation says the same, without a reload.
  await expect(
    technician.getByText(`${screen}: Reserved 0, Part Request 0`),
  ).toBeVisible();
  await technician.getByRole("button", { name: "→ ซ่อมเสร็จ" }).click();
  await expect(technician.getByRole("button", { name: "→ ซ่อมเสร็จ" })).toHaveCount(0);
  // The Technician cannot give the device back.
  await expect(technician.getByRole("button", { name: /คืนเครื่องแล้ว/ })).toHaveCount(0);

  // The Customer has a User, so the Customer is told in the Portal, and no Task is
  // left for the counter to ring them (AC-27).
  await customer.goto("/portal");
  await customer.getByRole("link", { name: /^Notifications/ }).click();
  await expect(customer.getByText(new RegExp(number)).first()).toBeVisible();
  await receptionist.goto(path);
  await expect(receptionist.getByRole("heading", { name: "ติดต่อ Customer" })).toHaveCount(0);

  // Two part Payments. Until the second the device stays, and the form takes no more
  // than is owed (AC-29, AC-30, AC-31).
  await pay(receptionist, "1000", "CASH");
  await expect(paymentsOf(receptionist)).toHaveCount(1);
  await expect(receptionist.getByText("ยอดค้างชำระ 2300.00")).toBeVisible();
  await expect(receptionist.getByRole("button", { name: /คืนเครื่องแล้ว/ })).toHaveCount(0);
  await pay(receptionist, "2300.01", "BANK_TRANSFER");
  await expect(receptionist.getByRole("alert").filter({ hasText: /\S/ })).toBeVisible();
  await expect(paymentsOf(receptionist)).toHaveCount(1);
  await pay(receptionist, "2300", "BANK_TRANSFER");
  await expect(paymentsOf(receptionist)).toHaveCount(2);
  await expect(receptionist.getByText("ยอดค้างชำระ 0.00")).toBeVisible();
  await receptionist.getByRole("button", { name: "→ คืนเครื่องแล้ว" }).click();
  await expect(receptionist.getByRole("button", { name: /คืนเครื่องแล้ว/ })).toHaveCount(0);

  // DELIVERED is the end: the Owner has nothing left to press either (AC-32).
  await owner.goto(path);
  await expect(owner.getByText("คืนเครื่องแล้ว").first()).toBeVisible();
  await expect(owner.getByRole("button", { name: /^→ / })).toHaveCount(0);
  await expect(owner.getByRole("button", { name: "ยกเลิก Work Order" })).toHaveCount(0);
  await expect(owner.getByRole("button", { name: "บันทึก Payment" })).toHaveCount(0);

  // The Customer sees the end, and every step that led to it, without who took it.
  await customer.goto(`/portal/work-orders/${id}`);
  await expect(customer.getByText("คืนเครื่องแล้ว").first()).toBeVisible();
  // Newest first.
  const steps = [
    ["(เปิดงาน)", "รับเครื่องแล้ว"],
    ["รับเครื่องแล้ว", "กำลังตรวจ"],
    ["กำลังตรวจ", "รออนุมัติ"],
    ["รออนุมัติ", "กำลังซ่อม"],
    ["กำลังซ่อม", "ซ่อมเสร็จ"],
    ["ซ่อมเสร็จ", "คืนเครื่องแล้ว"],
  ];
  await expect(
    customer.getByRole("list", { name: "Status History" }).getByRole("listitem"),
  ).toHaveText(
    steps
      .reverse()
      .map(([from, to]) => new RegExp(`${escape(from)} → ${escape(to)}$`)),
  );
  await expect(customer.getByText(/Outstanding|Payment|ต้นทุน|ค้างชำระ/)).toHaveCount(0);
});

test("an extra Quotation that the Customer rejects puts the job back to repairing and the balance is as it was (AC-26, AC-18, AC-30)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const receptionist = await invite(browser, owner, "somsri", "RECEPTIONIST");
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");
  const screen = `จอ ${randomUUID().slice(0, 8)}`;
  await addPart(owner, screen, 5);

  const { path, number } = await receive(owner, "สมหญิง", "082-222-2222");
  await assign(owner, "krit");
  await startDiagnosing(technician, path);
  await sendQuotation(owner, path, { labor: "800", lines: [{ part: screen }] });
  const customer = await inviteCustomer(browser, owner);
  await customer.goto(`/portal/work-orders/${path.split("/").pop()}`);
  await quotation(customer, "v1").getByRole("button", { name: "อนุมัติ" }).click();
  await expect(quotation(customer, "v1")).toContainText("อนุมัติแล้ว");

  // The Part goes in, and the Technician finds more to do.
  await issue(technician, path, screen);
  await expect.poll(() => levelsOf(technician, screen)).toEqual([1, 0, 0, 1]);

  // More work costs more, and only a Quotation can say so: the job waits for the
  // Customer again (AC-26). The 3,300.00 is still all that is owed.
  await sendQuotation(receptionist, path, { labor: "500" });
  await expect(quotation(receptionist, "v2")).toContainText("500.00");
  await expect(receptionist.getByText("ยอดค้างชำระ 3300.00")).toBeVisible();
  await technician.reload();
  await expect(technician.getByText("รออนุมัติ").first()).toBeVisible();
  await expect(technician.getByRole("button", { name: "→ ซ่อมเสร็จ" })).toHaveCount(0);

  // The Customer says no. The first approval and the Part still stand, so the repair
  // carries on where it was and not back at the bench (AC-18).
  await customer.reload();
  const extra = quotation(customer, "v2");
  await expect(extra).toContainText("500.00");
  await extra.getByRole("button", { name: "ปฏิเสธ" }).click();
  await expect(extra).toContainText("ปฏิเสธแล้ว");
  await expect(extra.getByRole("button")).toHaveCount(0);
  await expect(
    customer.getByText("กำลังซ่อม", { exact: true }).first(),
  ).toBeVisible();
  await expect(customer.getByText("กำลังตรวจ", { exact: true })).toHaveCount(0);

  await receptionist.goto(path);
  await expect(quotation(receptionist, "v2")).toContainText("ปฏิเสธแล้ว");
  await expect(quotation(receptionist, "v1")).toContainText("อนุมัติแล้ว");
  await expect(receptionist.getByText("ยอด Quotation ที่อนุมัติ 3300.00")).toBeVisible();
  await expect(receptionist.getByText("ยอดค้างชำระ 3300.00")).toBeVisible();
  await expect(
    receptionist.getByRole("list", { name: "Status History" }).getByRole("listitem").first(),
  ).toContainText("รออนุมัติ → กำลังซ่อม");

  // The Technician finishes the job as if nothing had been asked.
  await technician.reload();
  await technician.getByRole("button", { name: "→ ซ่อมเสร็จ" }).click();
  await expect(technician.getByRole("button", { name: "→ ซ่อมเสร็จ" })).toHaveCount(0);
  await expect(owner.getByText(number).first()).toBeVisible();
  await owner.goto(path);
  await expect(owner.getByText("ซ่อมเสร็จ").first()).toBeVisible();
  await expect(owner.getByText("ยอดค้างชำระ 3300.00")).toBeVisible();
});

test("a job cancelled after part of it was issued is paid for what was issued, then the device goes back (AC-33, AC-34, AC-29, AC-30, AC-35)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const receptionist = await invite(browser, owner, "somsri", "RECEPTIONIST");
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");
  const screen = `จอ ${randomUUID().slice(0, 8)}`;
  const battery = `แบต ${randomUUID().slice(0, 8)}`;
  await addPart(owner, screen, 5);
  await addPart(owner, battery, 3, 90000);

  const { path } = await receive(receptionist, "สมชาย", "081-111-1111");
  await assign(receptionist, "krit");
  await startDiagnosing(technician, path);
  // 800.00 labour, two Screens at 2,500.00 and a Battery at 900.00: 6,700.00.
  await sendQuotation(receptionist, path, {
    labor: "800",
    lines: [
      { part: screen, quantity: 2 },
      { part: battery, quantity: 1 },
    ],
  });
  await receptionist
    .getByLabel("ช่องทางที่ลูกค้าตอบ")
    .selectOption("WALK_IN");
  await receptionist.getByRole("button", { name: "บันทึกว่าอนุมัติ" }).click();
  await expect(receptionist.getByText("กำลังซ่อม").first()).toBeVisible();
  await expect(receptionist.getByText("ยอดค้างชำระ 6700.00")).toBeVisible();

  // A deposit is taken, and one Screen goes in. The rest stays held.
  await pay(receptionist, "1000", "CASH");
  await expect(paymentsOf(receptionist)).toHaveCount(1);
  await issue(technician, path, screen, 1);
  await expect.poll(() => levelsOf(technician, screen)).toEqual([2, 1, 0, 1]);
  await technician.reload();
  // Cancelling is not the Technician's to do (AC-33).
  await expect(technician.getByRole("button", { name: "ยกเลิก Work Order" })).toHaveCount(0);

  // The Customer walks away. A reason is needed, and it is the Receptionist's call.
  await receptionist.reload();
  await receptionist.getByLabel("เหตุผลที่ยกเลิก").fill("ลูกค้าไม่ซ่อมต่อ");
  await receptionist.getByRole("button", { name: "ยกเลิก Work Order" }).click();
  await expect(receptionist.getByText("ลูกค้าไม่ซ่อมต่อ").first()).toBeVisible();

  // Only the Part that was issued is charged, at the price in the Quotation, and no
  // labour. The deposit is part of it. The device cannot go back until it is paid.
  await expect(receptionist.getByText("ยอด Quotation ที่อนุมัติ 6700.00")).toBeVisible();
  await expect(
    receptionist.getByText("ยอดที่คิดจริง (เฉพาะ Part ที่เบิกแล้ว) 2500.00"),
  ).toBeVisible();
  await expect(receptionist.getByText("ยอดค้างชำระ 1500.00")).toBeVisible();
  await expect(receptionist.getByRole("button", { name: /คืนเครื่องแล้ว/ })).toHaveCount(0);

  // What was held and not issued is back on the shelf (AC-34).
  await owner.goto("/parts");
  const screens = owner.getByRole("row", { name: new RegExp(`^${escape(screen)}`) });
  await expect(screens.getByRole("cell").nth(1)).toHaveText("4");
  await expect(screens.getByRole("cell").nth(2)).toHaveText("0");
  const batteries = owner.getByRole("row", { name: new RegExp(`^${escape(battery)}`) });
  await expect(batteries.getByRole("cell").nth(1)).toHaveText("3");
  await expect(batteries.getByRole("cell").nth(2)).toHaveText("0");

  // The rest is paid, and the cancelled job goes back like any other (AC-35).
  await pay(receptionist, "1500", "BANK_TRANSFER");
  await expect(paymentsOf(receptionist)).toHaveCount(2);
  await expect(receptionist.getByText("ยอดค้างชำระ 0.00")).toBeVisible();
  await receptionist.getByRole("button", { name: "→ คืนเครื่องแล้ว" }).click();
  await expect(receptionist.getByRole("button", { name: /คืนเครื่องแล้ว/ })).toHaveCount(0);
  await expect(receptionist.getByText("คืนเครื่องแล้ว").first()).toBeVisible();
  // It is still charged for what was issued, and not the full Quotation.
  await expect(
    receptionist.getByText("ยอดที่คิดจริง (เฉพาะ Part ที่เบิกแล้ว) 2500.00"),
  ).toBeVisible();
  await expect(receptionist.getByText("ยอดค้างชำระ 0.00")).toBeVisible();
});

test("a Customer who opens another Customer's job finds nothing, by the page or by the API (AC-04, AC-13)", async ({
  browser,
}) => {
  const owner = await signUp(browser);
  const technician = await invite(browser, owner, "krit", "TECHNICIAN");
  const first = await receive(owner, "สมชาย", "081-111-1111");
  await assign(owner, "krit");
  await startDiagnosing(technician, first.path);
  await sendQuotation(owner, first.path, { labor: "500" });
  const customerA = await inviteCustomer(browser, owner);
  const second = await receive(owner, "สมหญิง", "082-222-2222");
  const customerB = await inviteCustomer(browser, owner);
  const idA = first.path.split("/").pop()!;
  const idB = second.path.split("/").pop()!;
  const missing = randomUUID();

  // The owner of the job can open it. This is what the other cannot do.
  await customerA.goto(`/portal/work-orders/${idA}`);
  await expect(customerA.getByRole("heading", { name: first.number })).toBeVisible();
  const quotes = await call<{ id: string }[]>(
    customerA,
    "GET",
    `/api/portal/work-orders/${idA}/quotations`,
  );

  // By the page: the same words as for a job that is not there.
  await customerB.goto(`/portal/work-orders/${idA}`);
  await expect(customerB.getByText("ไม่พบงานซ่อมนี้")).toBeVisible();
  await expect(customerB.getByText("สมชาย")).toHaveCount(0);
  await expect(customerB.getByText("จอไม่ติด")).toHaveCount(0);
  await customerB.goto(`/portal/work-orders/${missing}`);
  await expect(customerB.getByText("ไม่พบงานซ่อมนี้")).toBeVisible();

  // By the API: reading, and answering, give the same 404 as a job that is not there.
  for (const [method, path] of [
    ["GET", `/api/portal/work-orders/${idA}`],
    ["GET", `/api/portal/work-orders/${idA}/quotations`],
    ["POST", `/api/portal/work-orders/${idA}/quotations/${quotes[0].id}/approval`],
    ["POST", `/api/portal/work-orders/${idA}/quotations/${quotes[0].id}/rejection`],
  ] as const) {
    const refused = await send(customerB, method, path, undefined, randomUUID());
    const absent = await send(
      customerB,
      method,
      path.replace(idA, missing),
      undefined,
      randomUUID(),
    );
    expect(refused.status, path).toBe(404);
    expect(refused.body, path).toEqual(absent.body);
  }
  // The staff's own routes are not a Customer's either.
  for (const path of [
    `/api/work-orders/${idA}`,
    `/api/work-orders/${idA}/quotations`,
    `/api/work-orders/${idA}/payments`,
  ]) {
    expect((await send(customerB, "GET", path)).status, path).toBe(403);
  }
  // Their own list holds their own job and nothing else.
  await customerB.goto("/portal");
  await expect(customerB.getByRole("link", { name: "เปิด" })).toHaveCount(1);
  await expect(customerB.getByRole("link", { name: "เปิด" })).toHaveAttribute(
    "href",
    `/portal/work-orders/${idB}`,
  );

  // Nothing was answered on the way: the Quotation still waits for its own Customer.
  await owner.goto(first.path);
  await expect(quotation(owner, "v1")).toContainText("รอคำตอบ");
  await expect(owner.getByText("รออนุมัติ").first()).toBeVisible();
});
