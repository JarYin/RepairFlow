import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { WorkOrderParts, WorkOrderStatus } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../src/database/database.service.js';
import { InventoryService } from '../src/inventory/inventory.service.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  expectStockToBalance,
  signUpShop,
  type TestShop,
  quoted,
} from './support.js';

// No route reserves until Approval (Sprint 4), so the Reservations come from the
// inventory service.

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let other: TestShop;
let technician: Awaited<ReturnType<typeof addStaff>>;

beforeAll(async () => {
  app = await createApp();
  // Listening once, so requests made at the same time share one server.
  await app.listen(0);
  admin = await adminClient();
  shop = await signUpShop(app);
  other = await signUpShop(app);
  technician = await addStaff(app, shop, 'TECHNICIAN');
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await expectStockToBalance(app, shop.id);
  await expectStockToBalance(app, other.id);
});

async function createPart(of = shop) {
  const response = await of.owner.post('/api/parts', {
    name: `จอ ${randomUUID().slice(0, 8)}`,
    unitCostSatang: 120_000,
    unitPriceSatang: 250_000,
  });
  expect(response.status).toBe(201);
  return response.body as { id: string; name: string };
}

async function received(
  partId: string,
  quantity: number,
  unitCostSatang = 130_000,
  of = shop,
) {
  const response = await of.owner.post(`/api/parts/${partId}/receipts`, {
    quantity,
    to: 'AVAILABLE',
    unitCostSatang,
  });
  expect(response.status).toBe(201);
}

// Most statuses are only reachable through Quotations (Sprint 4).
const setStatus = (workOrderId: string, status: WorkOrderStatus) =>
  admin.query(
    `UPDATE work_orders SET status = $2::text::work_order_status,
            cancellation_reason = CASE WHEN $2::text = 'CANCELLED' THEN 'test' END
      WHERE id = $1`,
    [workOrderId, status],
  );

/** A Work Order being repaired by the technician. */
async function createWorkOrder(of = shop) {
  const response = await of.owner.post('/api/work-orders', {
    customer: { name: 'สมชาย' },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(response.status).toBe(201);
  const id = response.body.id as string;
  await setStatus(id, 'IN_PROGRESS');
  if (of === shop) {
    const assigned = await shop.owner.put(`/api/work-orders/${id}/technician`, {
      technicianUserId: technician.id,
    });
    expect(assigned.status).toBe(200);
  }
  return id;
}

const reserve = async (
  workOrderId: string,
  lines: { partId: string; quantity: number }[],
  of = shop,
) => {
  const from = await quoted(admin, of.id, workOrderId, lines);
  return app
    .get(DatabaseService)
    .runInShopTransaction(of.id, () =>
      app.get(InventoryService).reserve(of.ownerId, workOrderId, from),
    );
};

const partsOf = async (
  workOrderId: string,
  browser = shop.owner,
): Promise<WorkOrderParts> => {
  const response = await browser.get(`/api/work-orders/${workOrderId}/parts`);
  expect(response.status).toBe(200);
  return response.body;
};

/**
 * A Work Order holding a Reservation of each quantity, one new Part for each. The
 * Reservations come back in the order asked.
 */
async function reserved(...quantities: number[]) {
  const workOrderId = await createWorkOrder();
  const parts = [];
  for (const quantity of quantities) {
    const part = await createPart();
    await received(part.id, quantity);
    parts.push({ part, quantity });
  }
  await reserve(
    workOrderId,
    parts.map(({ part, quantity }) => ({ partId: part.id, quantity })),
  );
  const { reservations } = await partsOf(workOrderId);
  return {
    workOrderId,
    lines: parts.map(({ part }) => ({
      partId: part.id,
      reservationId: reservations.find((one) => one.part.id === part.id)!.id,
    })),
  };
}

const issue = (
  workOrderId: string,
  lines: { reservationId: string; quantity: number }[],
  // A null key sends no header.
  { browser = shop.owner, key = randomUUID() as string | null } = {},
) =>
  browser.send(
    'post',
    `/api/work-orders/${workOrderId}/parts/issues`,
    {
      lines: lines.map(({ reservationId, quantity }) => ({
        reservationId,
        quantity,
      })),
    },
    { 'idempotency-key': key ?? undefined },
  );

/** What issuing changes: levels, Reservations, movements and Audit Logs. */
async function written(workOrderId: string) {
  const { rows } = await admin.query(
    `SELECT s.available, s.reserved, r.issued_quantity AS issued,
            (SELECT count(*)::int FROM stock_movements m
              WHERE m.reservation_id = r.id AND m.movement_type = 'ISSUE')
              AS issues,
            (SELECT count(*)::int FROM audit_logs a
              WHERE a.entity_id = r.part_id AND a.action = 'stock.issue')
              AS audit
       FROM reservations r
       JOIN stock_levels s ON (s.shop_id, s.part_id) = (r.shop_id, r.part_id)
      WHERE r.work_order_id = $1
      ORDER BY r.quantity, r.id`,
    [workOrderId],
  );
  return rows as {
    available: number;
    reserved: number;
    issued: number;
    issues: number;
    audit: number;
  }[];
}

describe('reading what a Work Order holds and waits for', () => {
  it('shows its Reservations and Part Requests, and no other Work Order’s', async () => {
    const part = await createPart();
    await received(part.id, 3);
    const workOrderId = await createWorkOrder();
    await reserve(workOrderId, [{ partId: part.id, quantity: 5 }]);
    const later = await createWorkOrder();
    await reserve(later, [{ partId: part.id, quantity: 1 }]);

    expect(await partsOf(workOrderId)).toEqual({
      reservations: [
        {
          id: expect.any(String),
          part: { id: part.id, name: part.name },
          quantity: 3,
          issuedQuantity: 0,
          releasedQuantity: 0,
          returnedQuantity: 0,
        },
      ],
      partRequests: [
        {
          id: expect.any(String),
          part: { id: part.id, name: part.name },
          quantity: 2,
          allocatedQuantity: 0,
          status: 'QUEUED',
        },
      ],
    });
  });
});

describe('issuing Parts (AC-21, AC-22)', () => {
  it('moves every line out of the Work Order’s Reservations at the Part’s cost', async () => {
    const { workOrderId, lines } = await reserved(1, 3);
    const [screen, battery] = lines;
    // A later RECEIPT sets the cost that the ISSUE then records.
    await received(battery.partId, 1, 145_000);

    const response = await issue(workOrderId, [
      { ...screen, quantity: 1 },
      { ...battery, quantity: 2 },
    ]);

    expect(response.status).toBe(201);
    expect(response.body).toEqual(await partsOf(workOrderId));
    expect(await written(workOrderId)).toEqual([
      { available: 0, reserved: 0, issued: 1, issues: 1, audit: 1 },
      { available: 1, reserved: 1, issued: 2, issues: 1, audit: 1 },
    ]);
    const { rows } = await admin.query(
      `SELECT part_id, quantity, from_bucket, to_bucket, unit_cost_satang,
              reservation_id, actor_user_id
         FROM stock_movements
        WHERE work_order_id = $1 AND movement_type = 'ISSUE'
        ORDER BY quantity`,
      [workOrderId],
    );
    expect(rows).toEqual(
      [
        [screen, 1, 130_000],
        [battery, 2, 145_000],
      ].map(([line, quantity, cost]) => ({
        part_id: (line as typeof screen).partId,
        quantity,
        from_bucket: 'RESERVED',
        to_bucket: 'WORK_ORDER',
        unit_cost_satang: cost,
        reservation_id: (line as typeof screen).reservationId,
        actor_user_id: shop.ownerId,
      })),
    );
  });

  it('changes nothing when one line asks for more than is still reserved', async () => {
    const { workOrderId, lines } = await reserved(1, 3);
    const [screen, battery] = lines;
    expect(
      (await issue(workOrderId, [{ ...battery, quantity: 2 }])).status,
    ).toBe(201);
    const before = await written(workOrderId);

    const response = await issue(workOrderId, [
      { ...screen, quantity: 1 },
      { ...battery, quantity: 2 },
    ]);

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('INSUFFICIENT_RESERVATION');
    expect(await written(workOrderId)).toEqual(before);
  });

  it('adds up two lines naming the same Reservation', async () => {
    const { workOrderId, lines } = await reserved(3);
    const before = await written(workOrderId);

    const tooMuch = await issue(workOrderId, [
      { ...lines[0], quantity: 2 },
      { ...lines[0], quantity: 2 },
    ]);
    expect(tooMuch.status).toBe(409);
    expect(await written(workOrderId)).toEqual(before);

    const response = await issue(workOrderId, [
      { ...lines[0], quantity: 2 },
      { ...lines[0], quantity: 1 },
    ]);
    expect(response.status).toBe(201);
    expect(await written(workOrderId)).toMatchObject([{ issued: 3 }]);
  });

  it('takes nothing from another Work Order’s Reservation', async () => {
    const mine = await reserved(1);
    const theirs = await reserved(1);
    const before = await written(theirs.workOrderId);

    const response = await issue(mine.workOrderId, [
      { ...mine.lines[0], quantity: 1 },
      { ...theirs.lines[0], quantity: 1 },
    ]);

    expect(response.status).toBe(404);
    expect(await written(theirs.workOrderId)).toEqual(before);
    expect(await written(mine.workOrderId)).toMatchObject([{ issued: 0 }]);
  });

  it('refuses a Reservation of another Shop', async () => {
    const part = await createPart(other);
    await received(part.id, 1, 1, other);
    const theirWorkOrder = await createWorkOrder(other);
    await reserve(theirWorkOrder, [{ partId: part.id, quantity: 1 }], other);
    const [theirs] = (await partsOf(theirWorkOrder, other.owner)).reservations;
    const workOrderId = await createWorkOrder();

    const response = await issue(workOrderId, [
      { reservationId: theirs.id, quantity: 1 },
    ]);

    expect(response.status).toBe(404);
    expect(await written(theirWorkOrder)).toMatchObject([{ issued: 0 }]);
  });

  it.each([
    'RECEIVED',
    'DIAGNOSING',
    'WAITING_FOR_APPROVAL',
    'WAITING_FOR_PARTS',
    'COMPLETED',
    'CANCELLED',
    'DELIVERED',
  ] as const)('refuses while the Work Order is %s', async (status) => {
    const { workOrderId, lines } = await reserved(1);
    await setStatus(workOrderId, status);

    const response = await issue(workOrderId, [{ ...lines[0], quantity: 1 }]);

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('NOT_IN_PROGRESS');
    expect(await written(workOrderId)).toMatchObject([{ issued: 0 }]);
  });

  it.each([
    ['no lines', []],
    ['nothing of a line', [{ reservationId: randomUUID(), quantity: 0 }]],
    ['a part of a piece', [{ reservationId: randomUUID(), quantity: 0.5 }]],
    ['no Reservation id', [{ reservationId: 'x', quantity: 1 }]],
  ])('refuses %s with 400', async (_case, lines) => {
    const response = await issue(await createWorkOrder(), lines);

    expect(response.status).toBe(400);
  });
});

describe('sending an Issue again (AC-06)', () => {
  it('gives the first answer and issues nothing more, even once the Work Order has moved on', async () => {
    const { workOrderId, lines } = await reserved(3);
    const key = randomUUID();
    const body = [{ ...lines[0], quantity: 1 }];
    const first = await issue(workOrderId, body, { key });
    expect(first.status).toBe(201);
    const before = await written(workOrderId);
    await setStatus(workOrderId, 'COMPLETED');

    const again = await issue(workOrderId, body, { key });

    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(await written(workOrderId)).toEqual(before);
  });

  it('does the work afresh for a key whose first request was refused with a 4xx', async () => {
    const { workOrderId, lines } = await reserved(3);
    const key = randomUUID();
    const body = [{ ...lines[0], quantity: 1 }];
    await setStatus(workOrderId, 'DIAGNOSING');
    const refused = await issue(workOrderId, body, { key });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('NOT_IN_PROGRESS');
    await setStatus(workOrderId, 'IN_PROGRESS');

    const again = await issue(workOrderId, body, { key });

    // Not the refusal again: a failed request leaves nothing under its key.
    expect(again.status).toBe(201);
    expect(await written(workOrderId)).toMatchObject([
      { issued: 1, issues: 1 },
    ]);
  });

  it('issues once for two requests with one key at the same time', async () => {
    const { workOrderId, lines } = await reserved(3);
    const key = randomUUID();
    const body = [{ ...lines[0], quantity: 1 }];

    const [one, two] = await Promise.all([
      issue(workOrderId, body, { key }),
      issue(workOrderId, body, { key }),
    ]);

    expect([one.status, two.status]).toEqual([201, 201]);
    expect(one.body).toEqual(two.body);
    expect(await written(workOrderId)).toMatchObject([
      { issued: 1, issues: 1 },
    ]);
  });

  it('refuses the key for other lines or another Work Order with 422', async () => {
    const { workOrderId, lines } = await reserved(3);
    const key = randomUUID();
    await issue(workOrderId, [{ ...lines[0], quantity: 1 }], { key });

    const others = await issue(workOrderId, [{ ...lines[0], quantity: 2 }], {
      key,
    });
    const elsewhere = await issue(
      await createWorkOrder(),
      [{ ...lines[0], quantity: 1 }],
      { key },
    );

    expect(others.status).toBe(422);
    expect(elsewhere.status).toBe(422);
    expect(await written(workOrderId)).toMatchObject([{ issued: 1 }]);
  });

  it('needs the header', async () => {
    const { workOrderId, lines } = await reserved(1);

    const response = await issue(workOrderId, [{ ...lines[0], quantity: 1 }], {
      key: null,
    });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('checks permission before giving back a stored answer', async () => {
    const { workOrderId, lines } = await reserved(1);
    const key = randomUUID();
    const body = [{ ...lines[0], quantity: 1 }];
    const first = await issue(workOrderId, body, {
      key,
      browser: technician.browser,
    });
    expect(first.status).toBe(201);
    await shop.owner.put(`/api/work-orders/${workOrderId}/technician`, {
      technicianUserId: null,
    });

    const again = await issue(workOrderId, body, {
      key,
      browser: technician.browser,
    });

    expect(again.status).toBe(403);
  });
});

describe('Issues at the same time', () => {
  it('gives the one reserved piece to one of two requests', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { workOrderId, lines } = await reserved(1);
      const body = [{ ...lines[0], quantity: 1 }];

      const responses = await Promise.all([
        issue(workOrderId, body),
        issue(workOrderId, body),
      ]);

      expect(responses.map((one) => one.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect(await written(workOrderId)).toEqual([
        { available: 0, reserved: 0, issued: 1, issues: 1, audit: 1 },
      ]);
    }
  }, 30_000);
});

describe('permission matrix', () => {
  type ActorName =
    | 'owner'
    | 'receptionist'
    | 'assignedTechnician'
    | 'otherTechnician'
    | 'customer'
    | 'otherShop'
    | 'anonymous';
  const browsers = {} as Record<ActorName, Browser>;
  let workOrderId: string;
  let reservationId: string;

  beforeAll(async () => {
    browsers.owner = shop.owner;
    browsers.receptionist = (await addStaff(app, shop, 'RECEPTIONIST')).browser;
    browsers.assignedTechnician = technician.browser;
    browsers.otherTechnician = (
      await addStaff(app, shop, 'TECHNICIAN')
    ).browser;
    browsers.customer = await customerBrowser(app, admin, shop);
    browsers.otherShop = other.owner;
    browsers.anonymous = new Browser(app);
    const held = await reserved(10);
    workOrderId = held.workOrderId;
    reservationId = held.lines[0].reservationId;
  });

  it.each([
    ['owner', 200, 201],
    ['receptionist', 200, 403],
    ['assignedTechnician', 200, 201],
    ['otherTechnician', 200, 403],
    ['customer', 403, 403],
    ['otherShop', 404, 404],
    ['anonymous', 401, 401],
  ] as const)('%s: reading %i, issuing %i', async (name, read, write) => {
    const browser = browsers[name];
    const before = await written(workOrderId);

    const reading = await browser.get(`/api/work-orders/${workOrderId}/parts`);
    const writing = await issue(workOrderId, [{ reservationId, quantity: 1 }], {
      browser,
    });

    expect([reading.status, writing.status]).toEqual([read, write]);
    expect((await written(workOrderId))[0].issued).toBe(
      before[0].issued + (write === 201 ? 1 : 0),
    );
  });
});
