import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "correct horse battery";

// Pages under a strict CSP fail quietly, so the page reports what it blocked.
const violations: string[] = [];
test.afterEach(() => expect(violations).toEqual([]));

async function signUp(page: Page) {
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) {
      violations.push(message.text());
    }
  });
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
}

/** The numbers in a Part's row, in the order of the table: the five levels. */
async function levelsOf(page: Page, name: string) {
  const cells = page.getByRole("row", { name }).getByRole("cell");
  return (await cells.allInnerTexts()).slice(1, 6).map(Number);
}

async function act(page: Page, name: string, action: string) {
  await page.getByLabel(`Actions ${name}`).click();
  await page.getByRole("button", { name: action }).click();
}

test("the Owner adds a Part, receives it, reports it broken, inspects it and reads the history", async ({
  page,
}) => {
  await signUp(page);
  const name = `จอ ${randomUUID().slice(0, 8)}`;
  await page.goto("/parts");

  // Add the Part.
  await page.getByRole("button", { name: "+ Part" }).click();
  await page.getByLabel("ชื่อ Part").fill(name);
  await page.getByLabel(/ต้นทุนต่อชิ้น/).fill("1200");
  await page.getByLabel(/ราคาขาย/).fill("2500");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await expect(page.getByRole("row", { name })).toBeVisible();
  expect(await levelsOf(page, name)).toEqual([0, 0, 0, 0, 0]);

  // RECEIPT of five onto the shelf.
  await page.getByRole("button", { name: "RECEIPT" }).click();
  await page
    .getByRole("combobox", { name: "Part", exact: true })
    .selectOption({ label: name });
  await page.getByLabel("จำนวน").fill("5");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await expect.poll(() => levelsOf(page, name)).toEqual([5, 0, 0, 0, 0]);

  // Two found broken on the shelf go to Quarantine.
  await act(page, name, "MARK_DEFECTIVE");
  await page.getByLabel("จำนวน").fill("2");
  await page.getByLabel("สาเหตุที่เสีย").selectOption("STORE_DAMAGE");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await expect.poll(() => levelsOf(page, name)).toEqual([3, 0, 2, 0, 0]);

  // Inspected: one passes back to the shelf, one fails to Defective.
  await act(page, name, "INSPECT_PASS");
  await page.getByLabel("จำนวน").fill("1");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await expect.poll(() => levelsOf(page, name)).toEqual([4, 0, 1, 0, 0]);

  await act(page, name, "INSPECT_FAIL");
  await page.getByLabel("จำนวน").fill("1");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await expect.poll(() => levelsOf(page, name)).toEqual([4, 0, 0, 1, 0]);

  // The history shows each step, and its moves add up to the levels above.
  await page.getByRole("link", { name: "Stock Movements" }).click();
  const rows = page.getByRole("row").filter({ hasText: name });
  await expect(rows).toHaveCount(4);
  for (const type of [
    "RECEIPT",
    "MARK_DEFECTIVE",
    "INSPECT_PASS",
    "INSPECT_FAIL",
  ]) {
    await expect(rows.filter({ hasText: type })).toHaveCount(1);
  }
  await expect(rows.filter({ hasText: "STORE_DAMAGE" })).toHaveCount(1);
});
