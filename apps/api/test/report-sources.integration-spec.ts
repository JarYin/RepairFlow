import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type {
  Dashboard,
  RepairTimePage,
  RevenuePage,
  StockMovementPage,
  WorkOrderPage,
  WorkOrderStatus,
} from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { reportSeed } from './report-seed.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  signUpShop,
  type TestShop,
} from './support.js';

// The rows behind each number of the Dashboard: walking every page of a list and adding
// it up by hand gives the number. The expected numbers are written out next to the rows.

let app: INestApplication<App>;
let admin: Client;

const { workOrder, payment, part, movement, setTimezone } = reportSeed(
  () => admin,
);

const MARCH = 'from=2026-03-01&to=2026-03-31';
const PAGE_SIZE = 20;

const STATUSES: WorkOrderStatus[] = [
  'RECEIVED',
  'DIAGNOSING',
  'WAITING_FOR_APPROVAL',
  'WAITING_FOR_PARTS',
  'IN_PROGRESS',
  'COMPLETED',
  'DELIVERED',
  'CANCELLED',
];

async function read<T>(browser: Browser, path: string): Promise<T> {
  const response = await browser.get(path);
  expect(response.status).toBe(200);
  return response.body as T;
}

const dashboard = (shop: TestShop, query: string) =>
  read<Dashboard>(shop.owner, `/api/reports/dashboard?${query}`);

interface Page {
  items: { id?: string; workOrder?: { id: string } | null }[];
  total: number;
  page: number;
  pageSize: number;
}

/** Every page of a list, one after another, as someone clicking "next" would see it. */
async function everyPage<T extends Page>(
  browser: Browser,
  path: string,
): Promise<{ items: T['items']; pages: T[] }> {
  const pages: T[] = [];
  const items: T['items'] = [];
  const join = path.includes('?') ? '&' : '?';
  do {
    const next = await read<T>(
      browser,
      `${path}${join}page=${pages.length + 1}`,
    );
    expect(next.page).toBe(pages.length + 1);
    expect(next.pageSize).toBe(PAGE_SIZE);
    pages.push(next);
    items.push(...next.items);
    if (next.items.length === 0) break;
  } while (items.length < pages[0].total);

  expect(items).toHaveLength(pages[0].total);
  return { items, pages };
}

const distinct = (values: unknown[]) => new Set(values).size;

/** A day in March 2026, `minute` minutes after 05:00 UTC, which is noon in the Shop. */
const march = (day: number, minute = 0) =>
  new Date(Date.UTC(2026, 2, day, 5, minute)).toISOString();

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

describe('the rows behind each number, more than a page of every one', () => {
  let shop: TestShop;
  let other: TestShop;
  let krit: { id: string; browser: Browser };
  let mali: { id: string; browser: Browser };
  let numbers: Dashboard;

  async function seedOtherShop() {
    other = await signUpShop(app);
    const order = await workOrder(other, {
      status: 'COMPLETED',
      promisedDate: '2000-01-01',
      history: [
        ['RECEIVED', march(1)],
        ['COMPLETED', march(2)],
      ],
    });
    await payment(other, order, 7_777, march(10));
    await movement(other, await part(other), {
      quantity: 3,
      unitCostSatang: 111,
      at: march(10),
    });
  }

  beforeAll(async () => {
    shop = await signUpShop(app);
    krit = await addStaff(app, shop, 'TECHNICIAN');
    mali = await addStaff(app, shop, 'TECHNICIAN');
    await admin.query(`UPDATE users SET display_name = 'Krit' WHERE id = $1`, [
      krit.id,
    ]);
    await admin.query(`UPDATE users SET display_name = 'Mali' WHERE id = $1`, [
      mali.id,
    ]);
    await seedOtherShop();

    // 21 Work Orders of each status. In each status 7 are Krit's, 7 are Mali's and 7
    // nobody's, and the first two are not yet past their Promised Date.
    const technicians = [krit.id, mali.id, undefined];
    for (const status of STATUSES) {
      for (let i = 0; i < 21; i += 1) {
        // Repaired in March: a COMPLETED one in 1 hour, a DELIVERED one in 3.
        const hours = { COMPLETED: 1, DELIVERED: 3 }[status as string];
        const id = await workOrder(shop, {
          status,
          technicianId: technicians[i % 3],
          promisedDate: i < 2 ? '2999-01-01' : '2000-01-01',
          history: hours
            ? [
                ['RECEIVED', march(3, i)],
                ['COMPLETED', march(3, i + hours * 60)],
              ]
            : undefined,
        });
        // Revenue of March: 100 + 200 + ... + 2,100 = 23,100
        if (status === 'DELIVERED') {
          await payment(shop, id, (i + 1) * 100, march(5, i));
        }
        // Not March
        if (status === 'CANCELLED' && i === 0) {
          await payment(shop, id, 999_999, '2026-02-10T00:00:00Z');
          await payment(shop, id, 500, '2026-04-10T00:00:00Z');
        }
      }
    }

    // Repair Damage of March: 25 x 2 x 150 = 7,500
    const screen = await part(shop);
    for (let i = 0; i < 25; i += 1) {
      await movement(shop, screen, {
        quantity: 2,
        unitCostSatang: 150,
        at: march(10, i),
      });
    }
    const at = march(10);
    await movement(shop, screen, {
      reason: 'STORE_DAMAGE',
      unitCostSatang: 11_111,
      at,
    });
    await movement(shop, screen, { reason: 'DOA', unitCostSatang: 22_222, at });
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

    numbers = await dashboard(shop, MARCH);
  }, 120_000);

  it('has these numbers on the Dashboard', () => {
    expect(numbers).toMatchObject({
      workOrdersByStatus: Object.fromEntries(STATUSES.map((s) => [s, 21])),
      // 19 of each of the 5 statuses whose repair is not finished
      overdue: 95,
      // 7 of each of the 7 statuses that are not DELIVERED
      openByTechnician: [
        {
          technician: { id: expect.any(String), displayName: 'Krit' },
          open: 49,
        },
        {
          technician: { id: expect.any(String), displayName: 'Mali' },
          open: 49,
        },
        { technician: null, open: 49 },
      ],
      // 21 of 1 hour and 21 of 3 hours
      averageRepairSeconds: 7_200,
      revenueSatang: 23_100,
      repairDamageCostSatang: 7_500,
    });
  });

  it.each(STATUSES)('lists the Work Orders of status %s', async (status) => {
    const { items, pages } = await everyPage<WorkOrderPage>(
      shop.owner,
      `/api/work-orders?status=${status}`,
    );

    expect(pages.length).toBeGreaterThan(1);
    expect(items).toHaveLength(numbers.workOrdersByStatus[status]);
    expect(distinct(items.map((item) => item.id))).toBe(21);
    expect(distinct(items.map((item) => item.status))).toBe(1);
  });

  it('lists the overdue Work Orders', async () => {
    const { items, pages } = await everyPage<WorkOrderPage>(
      shop.owner,
      '/api/work-orders?overdue=true',
    );

    expect(pages.length).toBeGreaterThan(1);
    expect(items).toHaveLength(numbers.overdue);
    expect(distinct(items.map((item) => item.id))).toBe(95);
  });

  it('lists the open Work Orders of each Technician, and of nobody', async () => {
    expect(numbers.openByTechnician).toHaveLength(3);
    for (const { technician, open } of numbers.openByTechnician) {
      const filter = technician
        ? `technicianId=${technician.id}`
        : 'unassigned=true';

      const { items, pages } = await everyPage<WorkOrderPage>(
        shop.owner,
        `/api/work-orders?open=true&${filter}`,
      );

      expect(pages.length).toBeGreaterThan(1);
      expect(items).toHaveLength(open);
      expect(distinct(items.map((item) => item.id))).toBe(49);
      for (const item of items) {
        expect(item.status).not.toBe('DELIVERED');
        expect(item.technician?.id ?? null).toBe(technician?.id ?? null);
      }
    }
  });

  it('lists the Payments that add up to the revenue', async () => {
    const { items, pages } = await everyPage<RevenuePage>(
      shop.owner,
      `/api/reports/revenue?${MARCH}`,
    );

    expect(pages.length).toBeGreaterThan(1);
    const sum = items.reduce((total, item) => total + item.amountSatang, 0);
    expect(sum).toBe(numbers.revenueSatang);
    expect(distinct(items.map((item) => item.id))).toBe(21);
    for (const page of pages) {
      expect(page).toMatchObject({
        from: '2026-03-01',
        to: '2026-03-31',
        timezone: 'Asia/Bangkok',
        revenueSatang: 23_100,
        total: 21,
      });
    }
  });

  it('gives each Payment its day, Work Order, amount, method and receiver', async () => {
    const { items } = await everyPage<RevenuePage>(
      shop.owner,
      `/api/reports/revenue?${MARCH}`,
    );
    const listed = await read<WorkOrderPage>(
      shop.owner,
      '/api/work-orders?status=DELIVERED',
    );

    // Newest first: the last one seeded, on the newest DELIVERED Work Order.
    expect(items[0]).toEqual({
      id: expect.any(String),
      receivedAt: march(5, 20),
      workOrder: {
        id: listed.items[0].id,
        number: listed.items[0].number,
      },
      amountSatang: 2_100,
      method: 'CASH',
      receivedBy: 'Owner',
    });
    const times = items.map((item) => item.receivedAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it('lists the repairs that the average is of', async () => {
    const { items, pages } = await everyPage<RepairTimePage>(
      shop.owner,
      `/api/reports/repair-times?${MARCH}`,
    );

    expect(pages).toHaveLength(3);
    const sum = items.reduce((total, item) => total + item.repairSeconds, 0);
    expect(Math.round(sum / items.length)).toBe(numbers.averageRepairSeconds);
    expect(distinct(items.map((item) => item.workOrder.id))).toBe(42);
    for (const page of pages) {
      expect(page).toMatchObject({
        from: '2026-03-01',
        to: '2026-03-31',
        timezone: 'Asia/Bangkok',
        averageRepairSeconds: 7_200,
        total: 42,
      });
    }
    // The newest COMPLETED first: a DELIVERED one, repaired in 3 hours.
    expect(items[0]).toEqual({
      workOrder: { id: expect.any(String), number: expect.any(Number) },
      receivedAt: march(3, 20),
      completedAt: march(3, 200),
      repairSeconds: 10_800,
    });
    const times = items.map((item) => item.completedAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it('lists the Stock Movements that add up to the Repair Damage cost', async () => {
    const { items, pages } = await everyPage<StockMovementPage>(
      shop.owner,
      `/api/stock-movements?defectReason=REPAIR_DAMAGE&${MARCH}`,
    );

    expect(pages.length).toBeGreaterThan(1);
    const sum = items.reduce(
      (total, item) => total + item.quantity * item.unitCostSatang!,
      0,
    );
    expect(sum).toBe(numbers.repairDamageCostSatang);
    expect(distinct(items.map((item) => item.id))).toBe(25);
    for (const page of pages) {
      expect(page.totalCostSatang).toBe(7_500);
      expect(page.total).toBe(25);
    }
  });

  it('gives an empty list, no average and no money for days with nothing', async () => {
    const january = 'from=2025-01-01&to=2025-01-31';

    expect(
      await read(shop.owner, `/api/reports/revenue?${january}`),
    ).toMatchObject({ items: [], total: 0, revenueSatang: 0 });
    expect(
      await read(shop.owner, `/api/reports/repair-times?${january}`),
    ).toMatchObject({ items: [], total: 0, averageRepairSeconds: null });
    expect(
      await read(shop.owner, `/api/stock-movements?${january}`),
    ).toMatchObject({ items: [], total: 0, totalCostSatang: 0 });
  });

  it('gives the figure of the whole list on a page past its end', async () => {
    expect(
      await read(shop.owner, `/api/reports/revenue?${MARCH}&page=9`),
    ).toMatchObject({ items: [], total: 21, revenueSatang: 23_100 });
  });

  describe('the new filters of the Work Order list', () => {
    const count = async (query: string) =>
      (await read<WorkOrderPage>(shop.owner, `/api/work-orders?${query}`))
        .total;

    it.each([
      ['open=true', 147],
      // Nobody's, DELIVERED ones included
      ['unassigned=true', 56],
      ['open=true&unassigned=true', 49],
      ['open=true&status=DELIVERED', 0],
      ['open=true&status=RECEIVED', 21],
      ['unassigned=true&status=DELIVERED', 7],
      // Nobody's are the 3rd, 6th, ... of each, so all 7 of each unfinished status
      ['unassigned=true&overdue=true', 35],
      ['open=true&overdue=true', 95],
      // Only 'true' filters, as with the other switches
      ['open=false', 168],
      ['unassigned=false', 168],
    ])('%s matches %i', async (query, expected) => {
      expect(await count(query)).toBe(expected);
    });

    it('matches nothing assigned to somebody and to nobody at once', async () => {
      expect(await count(`unassigned=true&technicianId=${krit.id}`)).toBe(0);
    });

    it.each(['open=yes', 'unassigned=1'])('refuses %s', async (query) => {
      const response = await shop.owner.get(`/api/work-orders?${query}`);

      expect(response.status).toBe(400);
      expect(response.body.code).toBe('VALIDATION');
    });
  });

  describe('the new filters of Stock Movements', () => {
    const history = (query: string) =>
      read<StockMovementPage>(shop.owner, `/api/stock-movements?${query}`);

    it.each([
      // All of March: the Repair Damage, 11,111 + 22,222 and 10 x 5,000
      [MARCH, 28, 90_833],
      // Any time, so February's Repair Damage too
      ['defectReason=REPAIR_DAMAGE', 26, 17_499],
      ['defectReason=STORE_DAMAGE', 1, 11_111],
      [`defectReason=DOA&${MARCH}`, 1, 22_222],
      ['', 29, 100_832],
      [`partId=${randomUUID()}`, 0, 0],
    ])('%s gives %i movements costing %i', async (query, total, cost) => {
      expect(await history(query)).toMatchObject({
        total,
        totalCostSatang: cost,
      });
    });

    it.each([
      'defectReason=DROPPED',
      'from=2026-03-01',
      'to=2026-03-01',
      'from=2026-03-02&to=2026-03-01',
      'from=2026-02-30&to=2026-03-01',
      'from=0000-01-01&to=2026-03-01',
    ])('refuses %s with 400', async (query) => {
      const response = await shop.owner.get(`/api/stock-movements?${query}`);

      expect(response.status).toBe(400);
      expect(response.body.code).toBe('VALIDATION');
    });
  });

  describe.each(['/api/reports/revenue', '/api/reports/repair-times'])(
    'the range and page of %s',
    (path) => {
      it('takes this month and last month as the Dashboard does', async () => {
        for (const query of ['', 'range=THIS_MONTH', 'range=LAST_MONTH']) {
          const { from, to } = await dashboard(shop, query);

          expect(await read(shop.owner, `${path}?${query}`)).toMatchObject({
            from,
            to,
            page: 1,
          });
        }
      });

      it.each([
        'page=0',
        'page=x',
        'from=2026-03-01',
        'from=2026-03-02&to=2026-03-01',
        'range=LAST_MONTH&from=2026-03-01&to=2026-03-31',
      ])('refuses %s with 400', async (query) => {
        const response = await shop.owner.get(`${path}?${query}`);

        expect(response.status).toBe(400);
        expect(response.body.code).toBe('VALIDATION');
      });
    },
  );

  describe('another Shop', () => {
    it('gets only its own rows', async () => {
      expect(
        await read(other.owner, `/api/reports/revenue?${MARCH}`),
      ).toMatchObject({
        total: 1,
        revenueSatang: 7_777,
        items: [{ amountSatang: 7_777 }],
      });
      expect(
        await read(other.owner, `/api/reports/repair-times?${MARCH}`),
      ).toMatchObject({
        total: 1,
        averageRepairSeconds: 86_400,
        items: [{ repairSeconds: 86_400 }],
      });
      expect(
        await read(other.owner, `/api/stock-movements?${MARCH}`),
      ).toMatchObject({ total: 1, totalCostSatang: 333 });
      expect(
        await read(other.owner, '/api/work-orders?open=true&unassigned=true'),
      ).toMatchObject({ total: 1 });
    });

    it('cannot ask for the work of this Shop’s Technician', async () => {
      const listed = await read(
        other.owner,
        `/api/work-orders?open=true&technicianId=${krit.id}`,
      );

      expect(listed).toMatchObject({ items: [], total: 0 });
    });
  });

  const OWNER_ONLY = {
    owner: 200,
    receptionist: 403,
    technician: 403,
    customer: 403,
    anonymous: 401,
  };
  const STAFF = { ...OWNER_ONLY, receptionist: 200, technician: 200 };
  type Caller = keyof typeof OWNER_ONLY;

  describe('who may read the rows', () => {
    let callers: Record<Caller, Browser>;

    beforeAll(async () => {
      callers = {
        owner: shop.owner,
        receptionist: (await addStaff(app, shop, 'RECEPTIONIST')).browser,
        technician: krit.browser,
        customer: await customerBrowser(app, admin, shop),
        anonymous: new Browser(app),
      };
    });

    it.each(
      (
        [
          ['/api/reports/revenue', OWNER_ONLY],
          ['/api/reports/repair-times', OWNER_ONLY],
          [
            `/api/stock-movements?defectReason=REPAIR_DAMAGE&${MARCH}`,
            OWNER_ONLY,
          ],
          ['/api/work-orders?open=true&unassigned=true', STAFF],
        ] as const
      ).flatMap(([path, expected]) =>
        (Object.keys(expected) as Caller[]).map(
          (caller) => [path, caller, expected[caller]] as const,
        ),
      ),
    )('%s as %s → %i', async (path, caller, status) => {
      const response = await callers[caller].get(path);

      expect(response.status).toBe(status);
      if (status !== 200) expect(response.body).not.toHaveProperty('items');
    });
  });
});

describe('the lists where the Shop’s day and month end', () => {
  let shop: TestShop;

  beforeAll(async () => {
    shop = await signUpShop(app);
    // Behind UTC, and 1 November 2026 is 25 hours long there.
    await setTimezone(shop, 'America/New_York');
    const screen = await part(shop);
    const before = '2026-10-31T23:59:59-04:00';
    const after = '2026-11-01T00:00:01-04:00';
    const late = '2026-11-01T23:30:00-05:00';
    for (const [at, amount] of [
      [before, 100],
      [after, 20],
      [late, 3],
    ] as const) {
      const id = await workOrder(shop, {
        status: 'COMPLETED',
        history: [
          ['RECEIVED', '2026-10-31T20:00:00-04:00'],
          ['COMPLETED', at],
        ],
      });
      await payment(shop, id, amount, at);
      await movement(shop, screen, { unitCostSatang: amount, at });
    }
  });

  it.each([
    ['from=2026-10-01&to=2026-10-31', [100]],
    ['from=2026-11-01&to=2026-11-01', [3, 20]],
  ])('splits the rows of %s as the Dashboard does', async (range, amounts) => {
    const numbers = await dashboard(shop, range);
    const revenue = await read<RevenuePage>(
      shop.owner,
      `/api/reports/revenue?${range}`,
    );
    const repairs = await read<RepairTimePage>(
      shop.owner,
      `/api/reports/repair-times?${range}`,
    );
    const damage = await read<StockMovementPage>(
      shop.owner,
      `/api/stock-movements?defectReason=REPAIR_DAMAGE&${range}`,
    );

    expect(revenue.items.map((item) => item.amountSatang)).toEqual(amounts);
    expect(revenue.revenueSatang).toBe(numbers.revenueSatang);
    expect(repairs.total).toBe(amounts.length);
    expect(repairs.averageRepairSeconds).toBe(numbers.averageRepairSeconds);
    expect(damage.items.map((item) => item.unitCostSatang)).toEqual(amounts);
    expect(damage.totalCostSatang).toBe(numbers.repairDamageCostSatang);
  });
});

describe('figures at the edges', () => {
  it('adds up money past what one integer column holds', async () => {
    const shop = await signUpShop(app);
    const id = await workOrder(shop, { status: 'DELIVERED' });
    await payment(shop, id, 2_000_000_000, march(10));
    await payment(shop, id, 2_000_000_000, march(11));
    await movement(shop, await part(shop), {
      quantity: 100_000,
      unitCostSatang: 100_000,
      at: march(10),
    });

    expect(
      await read(shop.owner, `/api/reports/revenue?${MARCH}`),
    ).toMatchObject({ revenueSatang: 4_000_000_000 });
    expect(
      await read(shop.owner, `/api/stock-movements?${MARCH}`),
    ).toMatchObject({ totalCostSatang: 10_000_000_000 });
  });

  // Times are stored to the microsecond, so the average is taken of the whole seconds
  // the list shows, not of times it does not.
  it('averages the repair times as the list shows them', async () => {
    const shop = await signUpShop(app);
    for (const completedAt of ['10.4', '10.4', '11.4']) {
      await workOrder(shop, {
        status: 'COMPLETED',
        history: [
          ['RECEIVED', '2026-03-10T05:00:00Z'],
          ['COMPLETED', `2026-03-10T05:00:${completedAt}Z`],
        ],
      });
    }

    const list = await read<RepairTimePage>(
      shop.owner,
      `/api/reports/repair-times?${MARCH}`,
    );

    const seconds = list.items.map((item) => item.repairSeconds);
    expect(seconds.sort((a, b) => a - b)).toEqual([10, 10, 11]);
    // 31 / 3, not (10.4 + 10.4 + 11.4) / 3
    expect(list.averageRepairSeconds).toBe(10);
    expect((await dashboard(shop, MARCH)).averageRepairSeconds).toBe(10);
  });
});
