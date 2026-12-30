import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Dashboard } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  signUpShop,
  type TestShop,
} from './support.js';

// Every number here is written out by hand next to the rows it comes from. Nothing is
// worked out again with a query like the one under test.

let app: INestApplication<App>;
let admin: Client;

const DASHBOARD = '/api/reports/dashboard';

/** The months the seeded rows are dated in. */
const MARCH = 'from=2026-03-01&to=2026-03-31';
const APRIL = 'from=2026-04-01&to=2026-04-30';

interface Seeded {
  status: string;
  technicianId?: string;
  promisedDate?: string;
  /** Status History, oldest first. */
  history?: [to: string, at: string][];
}

let lastNumber = 1000;

/** A Work Order written straight to the database, in whatever state is asked for. */
async function workOrder(shop: TestShop, seeded: Seeded): Promise<string> {
  const customerId = randomUUID();
  const deviceId = randomUUID();
  const id = randomUUID();
  await admin.query(
    `INSERT INTO customers (shop_id, id, name) VALUES ($1, $2, 'ลูกค้า')`,
    [shop.id, customerId],
  );
  await admin.query(
    `INSERT INTO devices (shop_id, id, customer_id, model)
     VALUES ($1, $2, $3, 'iPhone 13')`,
    [shop.id, deviceId, customerId],
  );
  await admin.query(
    `INSERT INTO work_orders (shop_id, id, number, device_id, status,
       problem_description, technician_user_id, promised_date,
       created_by_user_id, cancellation_reason)
     VALUES ($1, $2, $3, $4, $5::work_order_status, 'จอแตก', $6, $7, $8,
       CASE WHEN $5::text = 'CANCELLED' THEN 'ลูกค้าไม่ซ่อม' END)`,
    [
      shop.id,
      id,
      (lastNumber += 1),
      deviceId,
      seeded.status,
      seeded.technicianId ?? null,
      seeded.promisedDate ?? null,
      shop.ownerId,
    ],
  );
  let from: string | null = null;
  for (const [to, at] of seeded.history ?? []) {
    await admin.query(
      `INSERT INTO status_history (shop_id, work_order_id, from_status, to_status,
         changed_by_user_id, changed_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [shop.id, id, from, to, shop.ownerId, at],
    );
    from = to;
  }
  return id;
}

const payment = (
  shop: TestShop,
  workOrderId: string,
  amountSatang: number,
  receivedAt: string,
) =>
  admin.query(
    `INSERT INTO payments (shop_id, work_order_id, amount_satang, method,
       received_by_user_id, received_at)
     VALUES ($1, $2, $3, 'CASH', $4, $5)`,
    [shop.id, workOrderId, amountSatang, shop.ownerId, receivedAt],
  );

async function part(shop: TestShop): Promise<string> {
  const id = randomUUID();
  await admin.query(
    `INSERT INTO parts (shop_id, id, name, unit_cost_satang, unit_price_satang)
     VALUES ($1, $2, $3, 1, 2)`,
    [shop.id, id, `จอ ${id}`],
  );
  return id;
}

/**
 * A Stock Movement, written off the shelf whatever its reason so that it needs no
 * Work Order or Reservation. A report reads only its type, reason, cost and time. The
 * shape the app writes for Repair Damage is covered at the end of this file.
 */
const movement = (
  shop: TestShop,
  partId: string,
  {
    type = 'MARK_DEFECTIVE',
    reason = 'REPAIR_DAMAGE' as string | null,
    quantity = 1,
    unitCostSatang = 1,
    at,
  }: {
    type?: 'MARK_DEFECTIVE' | 'RECEIPT';
    reason?: string | null;
    quantity?: number;
    unitCostSatang?: number;
    at: string;
  },
) =>
  admin.query(
    `INSERT INTO stock_movements (shop_id, part_id, movement_type, from_bucket,
       to_bucket, quantity, unit_cost_satang, defect_reason, actor_user_id,
       created_at)
     VALUES ($1, $2, $3, $4, 'QUARANTINE', $5, $6, $7, $8, $9)`,
    [
      shop.id,
      partId,
      type,
      type === 'RECEIPT' ? 'EXTERNAL' : 'AVAILABLE',
      quantity,
      unitCostSatang,
      reason,
      shop.ownerId,
      at,
    ],
  );

const setTimezone = (shop: TestShop, timezone: string) =>
  admin.query('UPDATE shops SET timezone = $2 WHERE id = $1', [
    shop.id,
    timezone,
  ]);

async function dashboard(shop: TestShop, query = ''): Promise<Dashboard> {
  const response = await shop.owner.get(`${DASHBOARD}?${query}`);
  expect(response.status).toBe(200);
  return response.body as Dashboard;
}

const NO_WORK_ORDERS = {
  RECEIVED: 0,
  DIAGNOSING: 0,
  WAITING_FOR_APPROVAL: 0,
  WAITING_FOR_PARTS: 0,
  IN_PROGRESS: 0,
  COMPLETED: 0,
  DELIVERED: 0,
  CANCELLED: 0,
};

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

describe('the numbers of the Dashboard, against rows with a known answer', () => {
  let shop: TestShop;
  let other: TestShop;
  let krit: { id: string; browser: Browser };
  let mali: { id: string; browser: Browser };
  let kritName: string;
  let maliName: string;

  /** Another Shop with rows in the same months, which must change nothing above. */
  async function seedOtherShop() {
    other = await signUpShop(app);
    const order = await workOrder(other, {
      status: 'COMPLETED',
      promisedDate: '2000-01-01',
      history: [
        ['RECEIVED', '2026-03-01T00:00:00Z'],
        ['COMPLETED', '2026-03-02T00:00:00Z'],
      ],
    });
    await workOrder(other, {
      status: 'WAITING_FOR_PARTS',
      promisedDate: '2000-01-01',
    });
    await payment(other, order, 7_777, '2026-03-10T00:00:00Z');
    await movement(other, await part(other), {
      quantity: 3,
      unitCostSatang: 111,
      at: '2026-03-10T00:00:00Z',
    });
  }

  beforeAll(async () => {
    shop = await signUpShop(app);
    const first = await addStaff(app, shop, 'TECHNICIAN');
    const second = await addStaff(app, shop, 'TECHNICIAN');
    const idle = await addStaff(app, shop, 'TECHNICIAN');
    // Named so that the order of the rows is known.
    [krit, mali] = [first, second];
    [kritName, maliName] = ['Krit', 'Mali'];
    await admin.query('UPDATE users SET display_name = $2 WHERE id = $1', [
      krit.id,
      kritName,
    ]);
    await admin.query('UPDATE users SET display_name = $2 WHERE id = $1', [
      mali.id,
      maliName,
    ]);
    await seedOtherShop();

    const past = '2000-01-01';

    // RECEIVED: 2
    await workOrder(shop, {
      status: 'RECEIVED',
      technicianId: krit.id,
      promisedDate: past,
    });
    await workOrder(shop, { status: 'RECEIVED' });
    // DIAGNOSING: 1
    await workOrder(shop, { status: 'DIAGNOSING', technicianId: mali.id });
    // WAITING_FOR_APPROVAL: 1, and WAITING_FOR_PARTS: none at all
    await workOrder(shop, { status: 'WAITING_FOR_APPROVAL' });
    // IN_PROGRESS: 3, of which one is past its Promised Date
    await workOrder(shop, {
      status: 'IN_PROGRESS',
      technicianId: krit.id,
      promisedDate: past,
    });
    await workOrder(shop, {
      status: 'IN_PROGRESS',
      technicianId: krit.id,
      promisedDate: '2999-01-01',
    });
    await workOrder(shop, { status: 'IN_PROGRESS', technicianId: mali.id });
    // COMPLETED: 2. Repaired in 2 days, in March.
    const repaired = await workOrder(shop, {
      status: 'COMPLETED',
      technicianId: krit.id,
      promisedDate: past,
      history: [
        ['RECEIVED', '2026-03-01T10:00:00Z'],
        ['DIAGNOSING', '2026-03-01T11:00:00Z'],
        ['IN_PROGRESS', '2026-03-02T10:00:00Z'],
        ['COMPLETED', '2026-03-03T10:00:00Z'],
      ],
    });
    // Repaired in 40 days, in April.
    await workOrder(shop, {
      status: 'COMPLETED',
      technicianId: mali.id,
      history: [
        ['RECEIVED', '2026-03-01T00:00:00Z'],
        ['COMPLETED', '2026-04-10T00:00:00Z'],
      ],
    });
    // DELIVERED: 2. Repaired in 4 days, in March, and handed over in April.
    const delivered = await workOrder(shop, {
      status: 'DELIVERED',
      technicianId: krit.id,
      promisedDate: past,
      history: [
        ['RECEIVED', '2026-02-27T00:00:00Z'],
        ['COMPLETED', '2026-03-03T00:00:00Z'],
        ['DELIVERED', '2026-04-20T00:00:00Z'],
      ],
    });
    // Repaired in February.
    const february = await workOrder(shop, {
      status: 'DELIVERED',
      technicianId: idle.id,
      history: [
        ['RECEIVED', '2026-02-01T00:00:00Z'],
        ['COMPLETED', '2026-02-02T00:00:00Z'],
        ['DELIVERED', '2026-03-05T00:00:00Z'],
      ],
    });
    // CANCELLED: 1, in March
    const cancelled = await workOrder(shop, {
      status: 'CANCELLED',
      technicianId: krit.id,
      promisedDate: past,
      history: [
        ['RECEIVED', '2026-03-01T00:00:00Z'],
        ['DIAGNOSING', '2026-03-02T00:00:00Z'],
        ['CANCELLED', '2026-03-20T00:00:00Z'],
      ],
    });

    // A disabled User keeps the work it had.
    await admin.query(`UPDATE users SET status = 'DISABLED' WHERE id = $1`, [
      mali.id,
    ]);

    // Revenue of March: 100,000 + 25,050 + 30,000 = 155,050. A cancelled Work
    // Order's money was still received.
    await payment(shop, repaired, 100_000, '2026-03-04T00:00:00Z');
    await payment(shop, delivered, 25_050, '2026-03-15T00:00:00Z');
    await payment(shop, cancelled, 30_000, '2026-03-21T00:00:00Z');
    await payment(shop, february, 999_999, '2026-02-02T00:00:00Z');
    await payment(shop, delivered, 500, '2026-04-20T00:00:00Z');

    // Repair Damage of March: 2 x 1,500 + 1 x 700 = 3,700
    const screen = await part(shop);
    const at = '2026-03-10T00:00:00Z';
    await movement(shop, screen, { quantity: 2, unitCostSatang: 1_500, at });
    await movement(shop, screen, { unitCostSatang: 700, at });
    await movement(shop, screen, {
      reason: 'STORE_DAMAGE',
      unitCostSatang: 11_111,
      at,
    });
    await movement(shop, screen, {
      reason: 'DOA',
      unitCostSatang: 22_222,
      at,
    });
    await movement(shop, screen, {
      type: 'RECEIPT',
      reason: null,
      quantity: 10,
      unitCostSatang: 5_000,
      at,
    });
    await movement(shop, screen, {
      unitCostSatang: 9_999,
      at: '2026-02-10T00:00:00Z',
    });
  });

  it('gives all of them for a range, and the dates and timezone it used', async () => {
    expect(await dashboard(shop, MARCH)).toEqual({
      from: '2026-03-01',
      to: '2026-03-31',
      timezone: 'Asia/Bangkok',
      workOrdersByStatus: {
        RECEIVED: 2,
        DIAGNOSING: 1,
        WAITING_FOR_APPROVAL: 1,
        WAITING_FOR_PARTS: 0,
        IN_PROGRESS: 3,
        COMPLETED: 2,
        DELIVERED: 2,
        CANCELLED: 1,
      },
      // The RECEIVED and the IN_PROGRESS one. Not the finished or cancelled ones.
      overdue: 2,
      openByTechnician: [
        { technician: { id: krit.id, displayName: kritName }, open: 5 },
        { technician: { id: mali.id, displayName: maliName }, open: 3 },
        { technician: null, open: 2 },
      ],
      // (2 days + 4 days) / 2 = 3 days
      averageRepairSeconds: 259_200,
      revenueSatang: 155_050,
      repairDamageCostSatang: 3_700,
    });
  });

  it('counts as overdue what the Work Order list filters as overdue', async () => {
    const listed = await shop.owner.get('/api/work-orders?overdue=true');

    expect(listed.body.total).toBe(2);
  });

  it('changes only the numbers of the range with the range', async () => {
    const march = await dashboard(shop, MARCH);

    const april = await dashboard(shop, APRIL);

    expect(april).toEqual({
      ...march,
      from: '2026-04-01',
      to: '2026-04-30',
      averageRepairSeconds: 3_456_000,
      revenueSatang: 500,
      repairDamageCostSatang: 0,
    });
  });

  it('gives null for the average and zero for money in a range with nothing', async () => {
    const empty = await dashboard(shop, 'from=2025-01-01&to=2025-01-31');

    expect(empty).toMatchObject({
      averageRepairSeconds: null,
      revenueSatang: 0,
      repairDamageCostSatang: 0,
    });
  });

  it('leaves a CANCELLED Work Order, Store Damage and DOA out', async () => {
    // The day of the cancellation, and the day of the movements.
    const cancellation = await dashboard(shop, 'from=2026-03-20&to=2026-03-20');
    const movements = await dashboard(shop, 'from=2026-03-10&to=2026-03-10');

    expect(cancellation.averageRepairSeconds).toBeNull();
    expect(movements.repairDamageCostSatang).toBe(3_700);
  });

  it('adds up money past what one integer column holds', async () => {
    const order = await workOrder(shop, { status: 'DELIVERED' });
    await payment(shop, order, 2_000_000_000, '2024-01-10T00:00:00Z');
    await payment(shop, order, 2_000_000_000, '2024-01-11T00:00:00Z');
    await movement(shop, await part(shop), {
      quantity: 100_000,
      unitCostSatang: 100_000,
      at: '2024-01-10T00:00:00Z',
    });

    const january = await dashboard(shop, 'from=2024-01-01&to=2024-01-31');

    expect(january).toMatchObject({
      revenueSatang: 4_000_000_000,
      repairDamageCostSatang: 10_000_000_000,
    });
  });

  it('never counts the rows of another Shop', async () => {
    expect(await dashboard(other, MARCH)).toEqual({
      from: '2026-03-01',
      to: '2026-03-31',
      timezone: 'Asia/Bangkok',
      workOrdersByStatus: {
        ...NO_WORK_ORDERS,
        COMPLETED: 1,
        WAITING_FOR_PARTS: 1,
      },
      overdue: 1,
      openByTechnician: [{ technician: null, open: 2 }],
      averageRepairSeconds: 86_400,
      revenueSatang: 7_777,
      repairDamageCostSatang: 333,
    });
  });

  it.each([
    ['RECEPTIONIST', 403],
    ['TECHNICIAN', 403],
    ['CUSTOMER', 403],
    ['nobody signed in', 401],
  ])('refuses %s with %i', async (role, status) => {
    const callers: Record<string, () => Promise<Browser>> = {
      RECEPTIONIST: async () =>
        (await addStaff(app, shop, 'RECEPTIONIST')).browser,
      TECHNICIAN: async () => krit.browser,
      CUSTOMER: () => customerBrowser(app, admin, shop),
      'nobody signed in': async () => new Browser(app),
    };
    const browser = await callers[role]();

    const response = await browser.get(DASHBOARD);

    expect(response.status).toBe(status);
    expect(response.body).not.toHaveProperty('revenueSatang');
  });
});

describe('where the Shop’s day and month end', () => {
  let shop: TestShop;

  beforeAll(async () => {
    shop = await signUpShop(app);
    // Behind UTC, so an instant before midnight here is already the next day in UTC.
    // Daylight saving also ends on 1 November 2026, which makes that day 25 hours.
    await setTimezone(shop, 'America/New_York');
    const screen = await part(shop);

    const before = '2026-10-31T23:59:59-04:00';
    const after = '2026-11-01T00:00:01-04:00';
    const october = await workOrder(shop, {
      status: 'COMPLETED',
      history: [
        ['RECEIVED', '2026-10-31T23:58:59-04:00'],
        ['COMPLETED', before],
      ],
    });
    const november = await workOrder(shop, {
      status: 'COMPLETED',
      history: [
        ['RECEIVED', '2026-10-31T22:00:01-04:00'],
        ['COMPLETED', after],
      ],
    });
    await payment(shop, october, 100, before);
    await payment(shop, november, 20, after);
    // In the last hour of a day that is an hour longer than most.
    await payment(shop, november, 3, '2026-11-01T23:30:00-05:00');
    await movement(shop, screen, { unitCostSatang: 500, at: before });
    await movement(shop, screen, { unitCostSatang: 60, at: after });
  });

  it('puts what happened a second before midnight and a second after in two months', async () => {
    const october = await dashboard(shop, 'from=2026-10-01&to=2026-10-31');
    const november = await dashboard(shop, 'from=2026-11-01&to=2026-11-30');

    expect(october).toMatchObject({
      timezone: 'America/New_York',
      averageRepairSeconds: 60,
      revenueSatang: 100,
      repairDamageCostSatang: 500,
    });
    expect(november).toMatchObject({
      averageRepairSeconds: 7_200,
      revenueSatang: 23,
      repairDamageCostSatang: 60,
    });
  });

  it('takes in the whole of a day that has 25 hours', async () => {
    const day = await dashboard(shop, 'from=2026-11-01&to=2026-11-01');

    expect(day.revenueSatang).toBe(23);
  });
});

describe('this month and last month, in the Shop’s calendar', () => {
  // 14 hours ahead of UTC.
  const timezone = 'Pacific/Kiritimati';
  let shop: TestShop;

  /** First and last day of the month `back` months before the current one there. */
  function month(back: number) {
    const [year, now] = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
    })
      .format(new Date())
      .split('-')
      .map(Number);
    const day = (offset: number, date: number) =>
      new Date(Date.UTC(year, now - 1 - back + offset, date))
        .toISOString()
        .slice(0, 10);
    return { from: day(0, 1), to: day(1, 0) };
  }

  beforeAll(async () => {
    shop = await signUpShop(app);
    await setTimezone(shop, timezone);
    const order = await workOrder(shop, { status: 'DELIVERED' });
    const { rows } = await admin.query<{ start: Date }>(
      `SELECT date_trunc('month', now() AT TIME ZONE $1) AT TIME ZONE $1 AS start`,
      [timezone],
    );
    const start = rows[0].start.getTime();
    await payment(shop, order, 40, new Date(start - 1000).toISOString());
    await payment(shop, order, 5, new Date(start + 1000).toISOString());
  });

  it('is this month when no range is asked for', async () => {
    const expected = { ...month(0), timezone, revenueSatang: 5 };

    expect(await dashboard(shop)).toMatchObject(expected);
    expect(await dashboard(shop, 'range=THIS_MONTH')).toMatchObject(expected);
  });

  it('gives last month', async () => {
    expect(await dashboard(shop, 'range=LAST_MONTH')).toMatchObject({
      ...month(1),
      revenueSatang: 40,
    });
  });

  it.each([
    'from=2026-03-02&to=2026-03-01',
    'from=2026-03-01',
    'to=2026-03-01',
    'from=2026-02-30&to=2026-03-01',
    'from=yesterday&to=2026-03-01',
    'from=0000-01-01&to=2026-03-01',
    'range=NEXT_MONTH',
    'range=LAST_MONTH&from=2026-03-01&to=2026-03-31',
  ])('refuses %s with 400', async (query) => {
    const response = await shop.owner.get(`${DASHBOARD}?${query}`);

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION');
  });
});

describe('what the app itself writes', () => {
  it('is what the Dashboard counts', async () => {
    const shop = await signUpShop(app);
    const { owner } = shop;
    const screen = await owner.post('/api/parts', {
      name: 'จอ',
      unitCostSatang: 40_000,
      unitPriceSatang: 90_000,
    });
    await owner.post(`/api/parts/${screen.body.id}/receipts`, {
      quantity: 2,
      to: 'AVAILABLE',
      unitCostSatang: 40_000,
    });
    const opened = await owner.post('/api/work-orders', {
      customer: { name: 'สมชาย' },
      device: { model: 'iPhone 13' },
      problemDescription: 'จอแตก',
    });
    const order = `/api/work-orders/${opened.body.id}`;
    await owner.post(`${order}/status`, { to: 'DIAGNOSING' });
    const sent = await owner.post(`${order}/quotations`, {
      items: [
        {
          kind: 'PART',
          partId: screen.body.id,
          description: 'จอ',
          quantity: 1,
          unitPriceSatang: 90_000,
        },
      ],
      expiresOn: '2099-01-31',
    });
    await owner.post(`${order}/quotations/${sent.body[0].id}/approval`, {
      channel: 'PHONE',
    });
    const parts = await owner.get(`${order}/parts`);
    const reservationId: string = parts.body.reservations[0].id;
    await owner.post(`${order}/parts/issues`, {
      lines: [{ reservationId, quantity: 1 }],
    });
    const damaged = await owner.post(`${order}/parts/defects`, {
      reservationId,
      quantity: 1,
      reason: 'REPAIR_DAMAGE',
      note: 'สายแพขาด',
    });
    expect(damaged.status).toBe(201);
    const done = await owner.post(`${order}/status`, { to: 'COMPLETED' });
    expect(done.status).toBe(200);
    const paid = await owner.post(`${order}/payments`, {
      amountSatang: 90_000,
      method: 'CASH',
    });
    expect(paid.status).toBe(201);

    const now = await dashboard(shop);

    expect(now).toMatchObject({
      workOrdersByStatus: { ...NO_WORK_ORDERS, COMPLETED: 1 },
      revenueSatang: 90_000,
      repairDamageCostSatang: 40_000,
    });
    // Seconds at the most, from opening to finishing above.
    expect(now.averageRepairSeconds).toBeGreaterThanOrEqual(0);
    expect(now.averageRepairSeconds).toBeLessThan(120);
  });
});

describe('the indexes the report reads by', () => {
  it('has one on when a Payment was received', async () => {
    const { rows } = await admin.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'payments'`,
    );

    expect(rows.map((row) => row.indexdef)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('(shop_id, received_at)'),
      ]),
    );
  });
});
