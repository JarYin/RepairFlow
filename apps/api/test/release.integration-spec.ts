import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { WorkOrderDetail, WorkOrderStatus } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import type { Actor } from '../src/actor.js';
import { DatabaseService } from '../src/database/database.service.js';
import { InventoryService } from '../src/inventory/inventory.service.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { WorkOrderPartsService } from '../src/work-orders/work-order-parts.service.js';
import { WorkOrdersService } from '../src/work-orders/work-orders.service.js';
import {
  addStaff,
  adminClient,
  createApp,
  expectStockToBalance,
  holdOpen,
  signUpShop,
  type TestShop,
  untilStockIsAwaited,
  untilWorkOrderIsAwaited,
  quoted,
} from './support.js';

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let other: TestShop;

beforeAll(async () => {
  app = await createApp();
  // Listening once, so requests made at the same time share one server.
  await app.listen(0);
  admin = await adminClient();
  shop = await signUpShop(app);
  other = await signUpShop(app);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await expectStockToBalance(app, shop.id);
});

const inShop = <T>(work: () => Promise<T>) =>
  app.get(DatabaseService).runInShopTransaction(shop.id, work);

/** For calling a service as the Owner, where a test must hold its transaction. */
const owner = (): Actor => ({
  userId: shop.ownerId,
  sessionId: randomUUID(),
  role: 'OWNER',
  customerId: null,
  shopTimezone: 'Asia/Bangkok',
});

async function createPart() {
  const response = await shop.owner.post('/api/parts', {
    name: `จอ ${randomUUID().slice(0, 8)}`,
    unitCostSatang: 120_000,
    unitPriceSatang: 250_000,
  });
  expect(response.status).toBe(201);
  return response.body as { id: string };
}

/** Some statuses are only reachable through Quotations (Sprint 4). */
async function workOrderAt(
  status: WorkOrderStatus,
  technicianUserId: string | null = null,
) {
  const response = await shop.owner.post('/api/work-orders', {
    customer: { name: 'สมชาย' },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(response.status).toBe(201);
  const { id, number } = response.body as { id: string; number: number };
  await admin.query(
    `UPDATE work_orders SET status = $1::text::work_order_status,
            technician_user_id = $2
      WHERE id = $3`,
    [status, technicianUserId, id],
  );
  return { id, number };
}

async function receive(partId: string, quantity: number) {
  const response = await shop.owner.post(`/api/parts/${partId}/receipts`, {
    quantity,
    to: 'AVAILABLE',
    unitCostSatang: 130_000,
  });
  expect(response.status).toBe(201);
}

const reserve = async (
  workOrderId: string,
  partId: string,
  quantity: number,
) => {
  const from = await quoted(admin, shop.id, workOrderId, [
    { partId, quantity },
  ]);
  return inShop(() =>
    app.get(InventoryService).reserve(shop.ownerId, workOrderId, from),
  );
};

async function reservationOf(workOrderId: string, partId: string) {
  const { rows } = await admin.query(
    'SELECT id FROM reservations WHERE work_order_id = $1 AND part_id = $2',
    [workOrderId, partId],
  );
  return rows[0].id as string;
}

async function issue(workOrderId: string, partId: string, quantity: number) {
  const reservationId = await reservationOf(workOrderId, partId);
  await inShop(() =>
    app
      .get(InventoryService)
      .issue(shop.ownerId, workOrderId, [{ reservationId, quantity }]),
  );
}

const changeStatus = (
  workOrderId: string,
  to: WorkOrderStatus,
  browser = shop.owner,
) =>
  browser.post(`/api/work-orders/${workOrderId}/status`, {
    to,
    reason: 'ลูกค้าไม่ซ่อม',
  });

/** What the Part's levels, Reservations, queue and RELEASE movements now say. */
async function stockOf(partId: string) {
  const level = await admin.query(
    'SELECT available, reserved FROM stock_levels WHERE part_id = $1',
    [partId],
  );
  const reservations = await admin.query(
    `SELECT w.number AS "workOrder", r.quantity,
            r.issued_quantity AS issued, r.released_quantity AS released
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
  const releases = await admin.query(
    `SELECT w.number AS "workOrder", m.quantity
       FROM stock_movements m
       JOIN work_orders w ON (w.shop_id, w.id) = (m.shop_id, m.work_order_id)
      WHERE m.part_id = $1 AND m.movement_type = 'RELEASE'
      ORDER BY w.number, m.quantity`,
    [partId],
  );
  return {
    ...(level.rows[0] as { available: number; reserved: number }),
    reservations: reservations.rows,
    requests: requests.rows,
    releases: releases.rows,
  };
}

/** Nothing of this Work Order is still set aside or waiting. */
async function expectNothingHeldFor(workOrderId: string) {
  const { rows } = await admin.query(
    `SELECT
       (SELECT COALESCE(sum(quantity - issued_quantity - released_quantity), 0)::int
          FROM reservations WHERE work_order_id = $1) AS reserved,
       (SELECT count(*)::int FROM part_requests
         WHERE work_order_id = $1 AND status = 'QUEUED') AS queued`,
    [workOrderId],
  );
  expect(rows[0]).toEqual({ reserved: 0, queued: 0 });
}

describe.each(['CANCELLED', 'COMPLETED'] as const)(
  'AC-34 moving a Work Order to %s',
  (to) => {
    it('releases what was not issued and cancels what was still queued', async () => {
      const screen = await createPart();
      const battery = await createPart();
      await receive(screen.id, 3);
      await receive(battery.id, 1);
      const order = await workOrderAt('IN_PROGRESS');
      await reserve(order.id, screen.id, 3);
      await reserve(order.id, battery.id, 3);
      await issue(order.id, screen.id, 1);

      const response = await changeStatus(order.id, to);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe(to);
      const workOrder = order.number;
      expect(await stockOf(screen.id)).toEqual({
        available: 2,
        reserved: 0,
        // The issued one is not brought back.
        reservations: [{ workOrder, quantity: 3, issued: 1, released: 2 }],
        requests: [],
        releases: [{ workOrder, quantity: 2 }],
      });
      expect(await stockOf(battery.id)).toEqual({
        available: 1,
        reserved: 0,
        reservations: [{ workOrder, quantity: 1, issued: 0, released: 1 }],
        requests: [
          { workOrder, quantity: 2, allocated: 0, status: 'CANCELLED' },
        ],
        releases: [{ workOrder, quantity: 1 }],
      });
    });
  },
);

it('gives what is released to the next in the queue, not back to the same Work Order', async () => {
  const part = await createPart();
  await receive(part.id, 2);
  const leaving = await workOrderAt('WAITING_FOR_PARTS');
  const waiting = await workOrderAt('WAITING_FOR_PARTS');
  // `leaving` holds 2 and is also ahead of `waiting` in the queue.
  await reserve(leaving.id, part.id, 4);
  await reserve(waiting.id, part.id, 1);

  expect((await changeStatus(leaving.id, 'CANCELLED')).status).toBe(200);

  expect(await stockOf(part.id)).toMatchObject({
    available: 1,
    reserved: 1,
    reservations: [
      { workOrder: leaving.number, quantity: 2, released: 2 },
      { workOrder: waiting.number, quantity: 1, released: 0 },
    ],
    requests: [
      { workOrder: leaving.number, allocated: 0, status: 'CANCELLED' },
      { workOrder: waiting.number, allocated: 1, status: 'FULFILLED' },
    ],
  });
});

it('leaves the stock alone for any other change of status', async () => {
  const part = await createPart();
  await receive(part.id, 1);
  const order = await workOrderAt('IN_PROGRESS');
  await reserve(order.id, part.id, 2);

  expect((await changeStatus(order.id, 'WAITING_FOR_PARTS')).status).toBe(200);

  expect(await stockOf(part.id)).toMatchObject({
    reserved: 1,
    releases: [],
    requests: [{ status: 'QUEUED' }],
  });
});

it("does nothing for another Shop's Owner", async () => {
  const part = await createPart();
  await receive(part.id, 1);
  const order = await workOrderAt('IN_PROGRESS');
  await reserve(order.id, part.id, 2);
  const before = await stockOf(part.id);

  const response = await changeStatus(order.id, 'CANCELLED', other.owner);

  expect(response.status).toBe(404);
  expect(await stockOf(part.id)).toEqual(before);
});

describe('AC-20 carrying a repair on', () => {
  const detail = async (workOrderId: string, browser = shop.owner) => {
    const response = await browser.get(`/api/work-orders/${workOrderId}`);
    expect(response.status).toBe(200);
    return response.body as WorkOrderDetail;
  };

  it('waits until nothing is queued, and is then still a person’s choice', async () => {
    const technician = await addStaff(app, shop, 'TECHNICIAN');
    const part = await createPart();
    const order = await workOrderAt('WAITING_FOR_PARTS', technician.id);
    await reserve(order.id, part.id, 2);
    await receive(part.id, 1);

    for (const browser of [shop.owner, technician.browser]) {
      const queued = await detail(order.id, browser);
      expect(queued.waitingForParts).toBe(true);
      expect(queued.allowed.statuses).not.toContain('IN_PROGRESS');

      const refused = await changeStatus(order.id, 'IN_PROGRESS', browser);
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe('PARTS_QUEUED');
    }

    await receive(part.id, 1);

    const supplied = await detail(order.id, technician.browser);
    expect(supplied.status).toBe('WAITING_FOR_PARTS');
    expect(supplied.waitingForParts).toBe(false);
    expect(supplied.allowed.statuses).toEqual(['IN_PROGRESS']);

    const response = await changeStatus(
      order.id,
      'IN_PROGRESS',
      technician.browser,
    );
    expect(response.status).toBe(200);
  });

  it('is not held up by another Work Order’s queue', async () => {
    const part = await createPart();
    const queued = await workOrderAt('WAITING_FOR_PARTS');
    await reserve(queued.id, part.id, 1);
    const order = await workOrderAt('WAITING_FOR_PARTS');

    expect((await detail(order.id)).waitingForParts).toBe(false);
    expect((await changeStatus(order.id, 'IN_PROGRESS')).status).toBe(200);
  });

  it('says nothing of parts once the Work Order is not waiting for them', async () => {
    const part = await createPart();
    const order = await workOrderAt('IN_PROGRESS');
    await reserve(order.id, part.id, 1);

    expect((await detail(order.id)).waitingForParts).toBe(false);
  });
});

describe('cancelling at the same time as a RECEIPT', () => {
  /** A Work Order that holds one Part and waits for one more. */
  async function halfSupplied() {
    const part = await createPart();
    await receive(part.id, 1);
    const order = await workOrderAt('WAITING_FOR_PARTS');
    await reserve(order.id, part.id, 2);
    return { part, order };
  }

  it('also releases what the RECEIPT allocates while it waits', async () => {
    const { part, order } = await halfSupplied();

    const holding = await holdOpen(app, shop.id, () =>
      app
        .get(InventoryService)
        .receive(
          owner(),
          part.id,
          { quantity: 1, to: 'AVAILABLE', unitCostSatang: 130_000 },
          randomUUID(),
        ),
    );
    const cancelling = changeStatus(order.id, 'CANCELLED');
    await untilStockIsAwaited(admin);
    await holding.commit();

    expect((await cancelling).status).toBe(200);
    await expectNothingHeldFor(order.id);
    expect(await stockOf(part.id)).toMatchObject({
      available: 2,
      reserved: 0,
    });
  });

  it('keeps a RECEIPT that waits for it away from the cancelled Work Order', async () => {
    const { part, order } = await halfSupplied();

    const holding = await holdOpen(app, shop.id, () =>
      app
        .get(WorkOrdersService)
        .changeStatus(owner(), order.id, { to: 'CANCELLED', reason: 'x' }),
    );
    const arriving = receive(part.id, 1);
    await untilStockIsAwaited(admin);
    await holding.commit();
    await arriving;

    await expectNothingHeldFor(order.id);
    expect(await stockOf(part.id)).toMatchObject({
      available: 2,
      reserved: 0,
      requests: [{ status: 'CANCELLED', allocated: 0 }],
    });
  });

  it('leaves no Reservation behind however the two fall', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { part, order } = await halfSupplied();

      const [cancelled] = await Promise.all([
        changeStatus(order.id, 'CANCELLED'),
        receive(part.id, 1),
      ]);

      expect(cancelled.status).toBe(200);
      await expectNothingHeldFor(order.id);
      expect(await stockOf(part.id)).toMatchObject({
        available: 2,
        reserved: 0,
      });
    }
    // Five rounds of several requests, which passes the default 5s on a busy machine.
  }, 30_000);
});

describe('cancelling at the same time as an Issue', () => {
  /**
   * A Work Order being repaired that holds two screens and one battery, and waits
   * for one more battery. The Issue asks for one of each.
   */
  async function beingRepaired() {
    const screen = await createPart();
    const battery = await createPart();
    await receive(screen.id, 2);
    await receive(battery.id, 1);
    const order = await workOrderAt('IN_PROGRESS');
    await reserve(order.id, screen.id, 2);
    await reserve(order.id, battery.id, 2);
    const lines = [
      {
        reservationId: await reservationOf(order.id, screen.id),
        quantity: 1,
      },
      {
        reservationId: await reservationOf(order.id, battery.id),
        quantity: 1,
      },
    ];
    return { screen, battery, order, lines };
  }

  type Repair = Awaited<ReturnType<typeof beingRepaired>>;

  const sendIssue = ({ order, lines }: Repair) =>
    shop.owner.post(`/api/work-orders/${order.id}/parts/issues`, { lines });

  /** Cancelled, with the Issue done in full (`issued` 1) or not at all (0). */
  async function expectCancelled(
    { screen, battery, order }: Repair,
    issued: 0 | 1,
  ) {
    const workOrder = order.number;
    const released = (quantity: number) =>
      quantity > 0 ? [{ workOrder, quantity }] : [];
    expect(await stockOf(screen.id)).toEqual({
      available: 2 - issued,
      reserved: 0,
      reservations: [{ workOrder, quantity: 2, issued, released: 2 - issued }],
      requests: [],
      releases: released(2 - issued),
    });
    expect(await stockOf(battery.id)).toEqual({
      available: 1 - issued,
      reserved: 0,
      reservations: [{ workOrder, quantity: 1, issued, released: 1 - issued }],
      requests: [{ workOrder, quantity: 1, allocated: 0, status: 'CANCELLED' }],
      releases: released(1 - issued),
    });
    const { rows } = await admin.query(
      `SELECT status,
              (SELECT count(*)::int FROM stock_movements
                WHERE work_order_id = w.id AND movement_type = 'ISSUE') AS issues
         FROM work_orders w WHERE id = $1`,
      [order.id],
    );
    expect(rows).toEqual([{ status: 'CANCELLED', issues: 2 * issued }]);
  }

  it('releases only what an Issue ahead of it left', async () => {
    const repair = await beingRepaired();

    const holding = await holdOpen(app, shop.id, () =>
      app
        .get(WorkOrderPartsService)
        .issue(owner(), repair.order.id, { lines: repair.lines }, randomUUID()),
    );
    const cancelling = changeStatus(repair.order.id, 'CANCELLED');
    await untilWorkOrderIsAwaited(admin);
    await holding.commit();

    expect((await cancelling).status).toBe(200);
    await expectCancelled(repair, 1);
  });

  it('refuses an Issue that waits for it, which takes nothing', async () => {
    const repair = await beingRepaired();

    const holding = await holdOpen(app, shop.id, () =>
      app.get(WorkOrdersService).changeStatus(owner(), repair.order.id, {
        to: 'CANCELLED',
        reason: 'x',
      }),
    );
    const issuing = sendIssue(repair);
    // The Work Order, not the stock: the status is read again before any stock.
    await untilWorkOrderIsAwaited(admin);
    await holding.commit();

    const response = await issuing;
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('NOT_IN_PROGRESS');
    await expectCancelled(repair, 0);
  });

  it('does all of the Issue or none of it however the two fall', async () => {
    for (let round = 0; round < 5; round += 1) {
      const repair = await beingRepaired();

      const [cancelled, issued] = await Promise.all([
        changeStatus(repair.order.id, 'CANCELLED'),
        sendIssue(repair),
      ]);

      expect(cancelled.status).toBe(200);
      expect([201, 409]).toContain(issued.status);
      await expectCancelled(repair, issued.status === 201 ? 1 : 0);
    }
  }, 30_000);
});

it('AC-34 changes neither status nor stock when it fails part way', async () => {
  const screen = await createPart();
  const battery = await createPart();
  await receive(screen.id, 1);
  await receive(battery.id, 1);
  const order = await workOrderAt('IN_PROGRESS');
  await reserve(order.id, screen.id, 2);
  await reserve(order.id, battery.id, 2);
  for (const part of [screen, battery]) {
    const waiting = await workOrderAt('WAITING_FOR_PARTS');
    await reserve(waiting.id, part.id, 1);
  }
  const written = async () => ({
    screen: await stockOf(screen.id),
    battery: await stockOf(battery.id),
    order: (
      await admin.query(
        `SELECT status, cancellation_reason,
                (SELECT count(*)::int FROM status_history
                  WHERE work_order_id = w.id) AS history,
                (SELECT count(*)::int FROM audit_logs
                  WHERE entity_id = w.id) AS audit
           FROM work_orders w WHERE id = $1`,
        [order.id],
      )
    ).rows,
  });
  const before = await written();
  // The first Part is released and handed on, then telling about the second fails.
  const notify = vi
    .spyOn(app.get(NotificationsService), 'notify')
    .mockResolvedValueOnce()
    .mockRejectedValue(new Error('cannot write the Notification'));

  const response = await changeStatus(order.id, 'CANCELLED');

  expect(notify).toHaveBeenCalledTimes(2);
  expect(response.status).toBe(500);
  expect(await written()).toEqual(before);
});
