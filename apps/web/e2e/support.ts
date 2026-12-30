import { randomUUID } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";

export const PASSWORD = "correct horse battery";

// Pages under a strict CSP fail quietly, so every page here reports what it blocked.
// A spec files `test.afterEach(() => expect(violations).toEqual([]))`.
export const violations: string[] = [];

export async function newPage(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) {
      violations.push(message.text());
    }
  });
  return page;
}

/** A new Shop and its Owner, signed in on the Work Orders page. */
export async function signUp(browser: Browser) {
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

/** A staff member the Owner invites, who sets a password and is signed in. */
export async function invite(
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

/**
 * A request as the page's own browser would send it: the API takes writes only from
 * the Web's origin and with the CSRF token. The answer is returned whatever it is.
 */
export async function send(
  page: Page,
  method: "GET" | "POST" | "PUT",
  path: string,
  data?: unknown,
  key?: string,
) {
  const csrf = (await page.context().cookies()).find(
    (cookie) => cookie.name === "rf_csrf",
  )?.value;
  const response = await page.request.fetch(path, {
    method,
    data,
    headers: {
      origin: new URL(page.url()).origin,
      ...(csrf ? { "x-csrf-token": csrf } : {}),
      ...(key ? { "idempotency-key": key } : {}),
    },
  });
  return { status: response.status(), body: (await response.json()) as unknown };
}

/** The same, for set-up that must work. */
export async function call<T>(
  page: Page,
  method: "GET" | "POST" | "PUT",
  path: string,
  data?: unknown,
  key?: string,
): Promise<T> {
  const { status, body } = await send(page, method, path, data, key);
  expect(status, JSON.stringify(body)).toBeLessThan(300);
  return body as T;
}

/** A Part with `onShelf` pieces, made through the API the Owner's browser calls. */
export async function addPart(
  owner: Page,
  name: string,
  onShelf: number,
  unitPriceSatang = 250000,
) {
  const part = await call<{ id: string }>(owner, "POST", "/api/parts", {
    name,
    unitCostSatang: 120000,
    unitPriceSatang,
  });
  await call(
    owner,
    "POST",
    `/api/parts/${part.id}/receipts`,
    { quantity: onShelf, to: "AVAILABLE", unitCostSatang: 120000 },
    randomUUID(),
  );
  return part.id;
}

export const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** One Quotation of the Work Order, found by its version (v1 is the first). */
export const quotation = (page: Page, version: string) =>
  page
    .getByRole("list", { name: "Quotations" })
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${version} `) });

/**
 * No route suspends a Shop until ticket 08, so this writes to the Postgres of
 * compose.yaml. The URL is fixed, so no environment can point a test at Neon.
 */
export async function setSuspended(slug: string, suspended: boolean) {
  const client = new Client({
    connectionString: "postgres://postgres@127.0.0.1:5432/repairflow",
  });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      "UPDATE shops SET suspended_at = CASE WHEN $2 THEN now() END WHERE slug = $1",
      [slug, suspended],
    );
    expect(rowCount).toBe(1);
  } finally {
    await client.end();
  }
}
