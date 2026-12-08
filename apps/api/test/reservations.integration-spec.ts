import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { NotificationPage } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../src/database/database.service.js';
import {
  InventoryService,
  type ReservationLine,
} from '../src/inventory/inventory.service.js';
import {
  StockLedgerService,
  type StockMove,
} from '../src/inventory/stock-ledger.service.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { WorkOrdersService } from '../src/work-orders/work-orders.service.js';
import {
  addStaff,
  adminClient,
  type Browser,
  createApp,
  expectStockToBalance,
  signUpShop,
  type TestShop,
} from './support.js';

// No route reserves until Approval (Sprint 4), so these call the inventory service.

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let other: TestShop;

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shop = await signUpShop(app);
  other = await signUpShop(app);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

afterEach(async () => {
  await expectStockToBalance(app, shop.id);
  await expectStockToBalance(app, other.id);
});

const inShop = <T>(work: () => Promise<T>, shopId = shop.id) =>
  app.get(DatabaseService).runInShopTransaction(shopId, work);

async function createPart(owner = shop.owner) {
  const response = await owner.post('/api/parts', {
    name: `จอ ${randomUUID().slice(0, 8)}`,
    unitCostSatang: 120_000,
    unitPriceSatang: 250_000,
  });
  expect(response.status).toBe(201);
  return response.body as { id: string; name: string };
}

async function createWorkOrder(owner = shop.owner) {
  const response = await owner.post('/api/work-orders', {
    customer: { name: 'สมชาย' },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(response.status).toBe(201);
  return response.body as { id: string; number: number };
}

const receive = (partId: string, quantity: number, to = 'AVAILABLE') =>
  shop.owner.post(`/api/parts/${partId}/receipts`, {
    quantity,
    to,
    unitCostSatang: 130_000,
  });

async function received(partId: string, quantity: number, to = 'AVAILABLE') {
  const response = await receive(partId, quantity, to);
  expect(response.status).toBe(201);
  return response.body;
}

const reserve = (workOrderId: string, lines: ReservationLine[]) =>
  inShop(() =>
    app.get(InventoryService).reserve(shop.ownerId, workOrderId, lines),
  );

/** What the Part's levels, Reservations, queue and movements now say. */
async function stockOf(partId: string) {
  const level = await admin.query(
    'SELECT available, reserved FROM stock_levels WHERE part_id = $1',
    [partId],
  );
  const reservations = await admin.query(
    `SELECT w.number AS "workOrder", r.quantity,
            r.part_request_id IS NOT NULL AS "fromQueue"
       FROM reservations r
       JOIN work_orders w ON (w.shop_id, w.id) = (r.shop_id, r.work_order_id)
      WHERE r.part_id = $1
      ORDER BY w.number, r.quantity`,
    [partId],
  );
  const requests = await admin.query(
    `SELECT w.number AS "workOrder", p.quantity,
            p.allocated_quantity AS allocated, p.status
       FROM part_requests p
       JOIN work_orders w ON (w.shop_id, w.id) = (p.shop_id, p.work_order_id)
      WHERE p.part_id = $1
      ORDER BY p.queue_position`,
    [partId],
  );
  const reserves = await admin.query(
    `SELECT count(*)::int AS count FROM stock_movements
      WHERE part_id = $1 AND movement_type = 'RESERVE'`,
    [partId],
  );
  return {
    ...(level.rows[0] as { available: number; reserved: number }),
    reservations: reservations.rows,
    requests: requests.rows,
    reserveMovements: reserves.rows[0].count as number,
  };
}

describe('reserving for a Work Order', () => {
  it('takes what there is and queues only what is missing', async () => {
    const part = await createPart();
    await received(part.id, 3);
    const order = await createWorkOrder();

    const result = await reserve(order.id, [{ partId: part.id, quantity: 5 }]);

    expect(result).toEqual({ short: true });
    expect(await stockOf(part.id)).toEqual({
      available: 0,
      reserved: 3,
      reservations: [
        { workOrder: order.number, quantity: 3, fromQueue: false },
      ],
      requests: [
        {
          workOrder: order.number,
          quantity: 2,
          allocated: 0,
          status: 'QUEUED',
        },
      ],
      reserveMovements: 1,
    });
  });

  it('reserves several Parts, and says when nothing is missing', async () => {
    const screen = await createPart();
    const battery = await createPart();
    await received(screen.id, 2);
    await received(battery.id, 1);
    const order = await createWorkOrder();

    const result = await reserve(order.id, [
      { partId: screen.id, quantity: 1 },
      { partId: battery.id, quantity: 1 },
    ]);

    expect(result).toEqual({ short: false });
    expect(await stockOf(screen.id)).toMatchObject({
      available: 1,
      reserved: 1,
      requests: [],
    });
    expect(await stockOf(battery.id)).toMatchObject({
      available: 0,
      reserved: 1,
      requests: [],
    });
  });

  it('shares what there is between two lines of one Part', async () => {
    const part = await createPart();
    await received(part.id, 3);
    const order = await createWorkOrder();

    const result = await reserve(order.id, [
      { partId: part.id, quantity: 2 },
      { partId: part.id, quantity: 2 },
    ]);

    expect(result).toEqual({ short: true });
    expect(await stockOf(part.id)).toMatchObject({
      available: 0,
      reserved: 3,
      reservations: [{ quantity: 1 }, { quantity: 2 }],
      requests: [{ quantity: 1, status: 'QUEUED' }],
    });
  });

  it('queues everything when there is nothing', async () => {
    const part = await createPart();
    const first = await createWorkOrder();
    const second = await createWorkOrder();

    await reserve(first.id, [{ partId: part.id, quantity: 2 }]);
    const result = await reserve(second.id, [{ partId: part.id, quantity: 1 }]);

    expect(result).toEqual({ short: true });
    expect(await stockOf(part.id)).toMatchObject({
      reservations: [],
      requests: [
        { workOrder: first.number, quantity: 2 },
        { workOrder: second.number, quantity: 1 },
      ],
      reserveMovements: 0,
    });
  });

  it("does not reserve another Shop's Part, nor anything else with it", async () => {
    const mine = await createPart();
    await received(mine.id, 1);
    const theirs = await createPart(other.owner);
    const order = await createWorkOrder();

    await expect(
      reserve(order.id, [
        { partId: mine.id, quantity: 1 },
        { partId: theirs.id, quantity: 1 },
      ]),
    ).rejects.toMatchObject({ status: 404 });

    expect(await stockOf(mine.id)).toMatchObject({
      available: 1,
      reservations: [],
      requests: [],
    });
    expect(await stockOf(theirs.id)).toMatchObject({
      reservations: [],
      requests: [],
    });
  });

  it('keeps nothing when the caller then fails', async () => {
    const part = await createPart();
    await received(part.id, 1);
    const order = await createWorkOrder();

    await expect(
      inShop(async () => {
        await app
          .get(InventoryService)
          .reserve(shop.ownerId, order.id, [{ partId: part.id, quantity: 2 }]);
        throw new Error('the caller fails');
      }),
    ).rejects.toThrow('the caller fails');

    expect(await stockOf(part.id)).toMatchObject({
      available: 1,
      reserved: 0,
      reservations: [],
      requests: [],
    });
  });
});

const move = (movement: Omit<StockMove, 'actorUserId'>) =>
  inShop(() =>
    app
      .get(StockLedgerService)
      .move({ ...movement, actorUserId: shop.ownerId }),
  );

const reservationIdOf = async (workOrderId: string): Promise<string> =>
  (
    await admin.query('SELECT id FROM reservations WHERE work_order_id = $1', [
      workOrderId,
    ])
  ).rows[0].id;

describe('stock arriving for a queue', () => {
  it('goes to the head as far as it reaches, then to the next', async () => {
    const part = await createPart();
    const first = await createWorkOrder();
    const second = await createWorkOrder();
    await reserve(first.id, [{ partId: part.id, quantity: 3 }]);
    await reserve(second.id, [{ partId: part.id, quantity: 1 }]);

    await received(part.id, 2);

    expect(await stockOf(part.id)).toEqual({
      available: 0,
      reserved: 2,
      reservations: [{ workOrder: first.number, quantity: 2, fromQueue: true }],
      requests: [
        {
          workOrder: first.number,
          quantity: 3,
          allocated: 2,
          status: 'QUEUED',
        },
        {
          workOrder: second.number,
          quantity: 1,
          allocated: 0,
          status: 'QUEUED',
        },
      ],
      reserveMovements: 1,
    });

    const body = await received(part.id, 5);

    // The answer shows the levels as the queue left them.
    expect(body.stock).toMatchObject({ available: 3, reserved: 4 });
    expect(await stockOf(part.id)).toEqual({
      available: 3,
      reserved: 4,
      reservations: [
        { workOrder: first.number, quantity: 1, fromQueue: true },
        { workOrder: first.number, quantity: 2, fromQueue: true },
        { workOrder: second.number, quantity: 1, fromQueue: true },
      ],
      requests: [
        {
          workOrder: first.number,
          quantity: 3,
          allocated: 3,
          status: 'FULFILLED',
        },
        {
          workOrder: second.number,
          quantity: 1,
          allocated: 1,
          status: 'FULFILLED',
        },
      ],
      reserveMovements: 3,
    });
  });

  it('is left alone when it arrives in Quarantine', async () => {
    const part = await createPart();
    const order = await createWorkOrder();
    await reserve(order.id, [{ partId: part.id, quantity: 1 }]);

    await received(part.id, 1, 'QUARANTINE');

    expect(await stockOf(part.id)).toMatchObject({
      reservations: [],
      requests: [{ allocated: 0, status: 'QUEUED' }],
    });
  });

  // Each way into Available. `holder` has the one Part there is, wherever it is.
  type Arrival = (
    partId: string,
    holder: { workOrderId: string; reservationId: string },
  ) => Omit<StockMove, 'actorUserId' | 'partId' | 'quantity'>[];
  const ARRIVALS: [string, Arrival][] = [
    [
      'RELEASE',
      (_, holder) => [
        { type: 'RELEASE', from: 'RESERVED', to: 'AVAILABLE', ...holder },
      ],
    ],
    [
      'RETURN_UNUSED',
      (_, holder) => [
        {
          type: 'ISSUE',
          from: 'RESERVED',
          to: 'WORK_ORDER',
          unitCostSatang: 1,
          ...holder,
        },
        {
          type: 'RETURN_UNUSED',
          from: 'WORK_ORDER',
          to: 'AVAILABLE',
          ...holder,
        },
      ],
    ],
    [
      'INSPECT_PASS',
      () => [
        {
          type: 'MARK_DEFECTIVE',
          from: 'WORK_ORDER',
          to: 'QUARANTINE',
          defectReason: 'DOA',
          unitCostSatang: 1,
        },
        { type: 'INSPECT_PASS', from: 'QUARANTINE', to: 'AVAILABLE' },
      ],
    ],
    [
      'VENDOR_RESOLVE',
      () => [
        {
          type: 'RECEIPT',
          from: 'EXTERNAL',
          to: 'QUARANTINE',
          unitCostSatang: 1,
        },
        { type: 'INSPECT_FAIL', from: 'QUARANTINE', to: 'DEFECTIVE' },
        {
          type: 'VENDOR_SEND',
          from: 'DEFECTIVE',
          to: 'AT_VENDOR',
          vendorAction: 'REPAIR',
        },
        {
          type: 'VENDOR_RESOLVE',
          from: 'AT_VENDOR',
          to: 'AVAILABLE',
          vendorAction: 'REPAIRED',
        },
      ],
    ],
    [
      'COUNT_ADJUST',
      () => [
        {
          type: 'COUNT_ADJUST',
          from: 'EXTERNAL',
          to: 'AVAILABLE',
          reason: 'นับเจอ',
        },
      ],
    ],
  ];

  it.each(ARRIVALS)('goes to the queue on %s', async (type, arrival) => {
    const part = await createPart();
    await received(part.id, 1);
    const holder = await createWorkOrder();
    await reserve(holder.id, [{ partId: part.id, quantity: 1 }]);
    const waiting = await createWorkOrder();
    await reserve(waiting.id, [{ partId: part.id, quantity: 1 }]);
    const held = {
      workOrderId: holder.id,
      reservationId: await reservationIdOf(holder.id),
    };

    for (const step of arrival(part.id, held)) {
      // A defective Part from the Work Order also names it.
      await move({
        ...(step.from === 'WORK_ORDER' && held),
        ...step,
        partId: part.id,
        quantity: 1,
      });
    }

    expect(await stockOf(part.id)).toMatchObject({
      available: 0,
      requests: [{ workOrder: waiting.number, status: 'FULFILLED' }],
    });
  });
});

describe('telling who carries the repair on (AC-19)', () => {
  const noticesFor = async (browser: Browser, workOrderId: string) => {
    const response = await browser.get('/api/notifications');
    expect(response.status).toBe(200);
    return (response.body as NotificationPage).items.filter(
      (item) => item.workOrderId === workOrderId,
    );
  };

  async function queuedOrder(technicianUserId?: string) {
    const part = await createPart();
    const order = await createWorkOrder();
    if (technicianUserId) {
      const assigned = await shop.owner.put(
        `/api/work-orders/${order.id}/technician`,
        { technicianUserId },
      );
      expect(assigned.status).toBe(200);
    }
    await reserve(order.id, [{ partId: part.id, quantity: 3 }]);
    return { part, order };
  }

  it('is the assigned Technician, each time stock reaches them', async () => {
    const technician = await addStaff(app, shop, 'TECHNICIAN');
    const { part, order } = await queuedOrder(technician.id);

    await received(part.id, 2);
    await received(part.id, 1);

    expect(await noticesFor(technician.browser, order.id)).toMatchObject([
      {
        eventType: 'part.allocated',
        body: `WO-${order.number} ได้รับ ${part.name} จากคิว 1 ชิ้น`,
      },
      {
        body: `WO-${order.number} ได้รับ ${part.name} จากคิว 2 ชิ้น ยังรออีก 1 ชิ้น`,
      },
    ]);
    expect(await noticesFor(shop.owner, order.id)).toEqual([]);
  });

  it('is the Owner when no Technician is assigned', async () => {
    const { part, order } = await queuedOrder();

    await received(part.id, 3);

    expect(await noticesFor(shop.owner, order.id)).toHaveLength(1);
  });

  it('is the Owner when the assigned Technician has been disabled', async () => {
    const technician = await addStaff(app, shop, 'TECHNICIAN');
    const { part, order } = await queuedOrder(technician.id);
    const disabled = await shop.owner.patch(`/api/users/${technician.id}`, {
      disabled: true,
    });
    expect(disabled.status).toBe(200);

    await received(part.id, 3);

    expect(await noticesFor(shop.owner, order.id)).toHaveLength(1);
  });

  it('undoes the whole RECEIPT when it cannot be written', async () => {
    const { part } = await queuedOrder();
    const written = async () => ({
      stock: await stockOf(part.id),
      rows: (
        await admin.query(
          `SELECT unit_cost_satang,
                  (SELECT count(*) FROM stock_movements WHERE part_id = p.id)
                    AS movements,
                  (SELECT count(*) FROM audit_logs WHERE entity_id = p.id)
                    AS audit
             FROM parts p WHERE id = $1`,
          [part.id],
        )
      ).rows,
    });
    const before = await written();
    const spy = vi
      .spyOn(app.get(NotificationsService), 'notify')
      .mockRejectedValue(new Error('cannot write the Notification'));

    const response = await receive(part.id, 3);

    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
    expect(response.status).toBe(500);
    expect(await written()).toEqual(before);
  });
});

/** Does `work` in a transaction that stays open, with its locks, until `commit`. */
async function holdOpen<T>(work: () => Promise<T>) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let report!: (result: T) => void;
  const worked = new Promise<T>((resolve) => (report = resolve));
  const done = inShop(async () => {
    report(await work());
    await released;
  });
  const result = await Promise.race([worked, done.then(() => worked)]);
  return {
    result,
    commit: () => {
      release();
      return done;
    },
  };
}

/** Until some other transaction is waiting for a lock on the stock levels. */
const untilStockIsAwaited = () =>
  vi.waitFor(
    async () => {
      const { rowCount } = await admin.query(
        `SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND query LIKE '%stock_levels%'`,
      );
      expect(rowCount).toBeGreaterThan(0);
    },
    { timeout: 4000 },
  );

describe('requests at the same time', () => {
  const reserveOne = (workOrderId: string, partId: string) =>
    app
      .get(InventoryService)
      .reserve(shop.ownerId, workOrderId, [{ partId, quantity: 1 }]);

  it('gives the last Part to one of two Work Orders and queues the other', async () => {
    const part = await createPart();
    await received(part.id, 1);
    const first = await createWorkOrder();
    const second = await createWorkOrder();

    const holding = await holdOpen(() => reserveOne(first.id, part.id));
    const waiting = reserve(second.id, [{ partId: part.id, quantity: 1 }]);
    await untilStockIsAwaited();
    await holding.commit();

    expect(holding.result).toEqual({ short: false });
    expect(await waiting).toEqual({ short: true });
    expect(await stockOf(part.id)).toMatchObject({
      available: 0,
      reserved: 1,
      reservations: [{ workOrder: first.number, quantity: 1 }],
      requests: [{ workOrder: second.number, status: 'QUEUED' }],
    });
  });

  it('keeps the queue order between a RECEIPT and a new reservation', async () => {
    for (let round = 0; round < 5; round += 1) {
      const part = await createPart();
      const first = await createWorkOrder();
      const late = await createWorkOrder();
      await reserve(first.id, [{ partId: part.id, quantity: 1 }]);

      await Promise.all([
        received(part.id, 1),
        reserve(late.id, [{ partId: part.id, quantity: 1 }]),
      ]);

      expect(await stockOf(part.id)).toMatchObject({
        available: 0,
        reservations: [{ workOrder: first.number }],
        requests: [
          { workOrder: first.number, status: 'FULFILLED' },
          { workOrder: late.number, status: 'QUEUED' },
        ],
      });
    }
  });

  it('gives a RECEIPT to a request queued while it was waiting', async () => {
    const part = await createPart();
    const order = await createWorkOrder();

    const holding = await holdOpen(() => reserveOne(order.id, part.id));
    const arriving = received(part.id, 1);
    await untilStockIsAwaited();
    await holding.commit();
    await arriving;

    expect(await stockOf(part.id)).toMatchObject({
      available: 0,
      requests: [{ status: 'FULFILLED' }],
    });
  });

  it('does not deadlock two reservations naming the same Parts in opposite order', async () => {
    const one = await createPart();
    const two = await createPart();
    await received(one.id, 10);
    await received(two.id, 10);
    const lines = [
      { partId: one.id, quantity: 1 },
      { partId: two.id, quantity: 1 },
    ];
    const orders = [];
    for (let i = 0; i < 10; i += 1) orders.push(await createWorkOrder());

    await Promise.all(
      orders.map((order, index) =>
        reserve(order.id, index % 2 ? lines : lines.toReversed()),
      ),
    );

    expect(await stockOf(one.id)).toMatchObject({ reserved: 10 });
    expect(await stockOf(two.id)).toMatchObject({ reserved: 10 });
  });

  // Cancelling a Work Order will lock it and then its stock (ticket 08). A RECEIPT
  // locks them the other way round, so its allocation must not need that lock.
  it('allocates to a Work Order that another transaction holds locked', async () => {
    const part = await createPart();
    const order = await createWorkOrder();
    await reserve(order.id, [{ partId: part.id, quantity: 1 }]);

    const holding = await holdOpen(() =>
      app.get(WorkOrdersService).find(order.id, { lock: true }),
    );
    await received(part.id, 1);
    await holding.commit();

    expect(await stockOf(part.id)).toMatchObject({
      requests: [{ status: 'FULFILLED' }],
    });
  });
});
