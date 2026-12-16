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
let technician: Awaited<ReturnType<typeof addStaff>>;

beforeAll(async () => {
  app = await createApp();
  // Listening once, so requests made at the same time share one server.
  await app.listen(0);
  admin = await adminClient();
  shop = await signUpShop(app);
  technician = await addStaff(app, shop, 'TECHNICIAN');
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await expectStockToBalance(app, shop.id);
});

async function createPart() {
  const response = await shop.owner.post('/api/parts', {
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
) {
  const response = await shop.owner.post(`/api/parts/${partId}/receipts`, {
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
async function createWorkOrder() {
  const response = await shop.owner.post('/api/work-orders', {
    customer: { name: 'สมชาย' },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(response.status).toBe(201);
  const id = response.body.id as string;
  await setStatus(id, 'IN_PROGRESS');
  const assigned = await shop.owner.put(`/api/work-orders/${id}/technician`, {
    technicianUserId: technician.id,
  });
  expect(assigned.status).toBe(200);
  return id;
}

const reserve = async (
  workOrderId: string,
  partId: string,
  quantity: number,
) => {
  const from = await quoted(admin, shop.id, workOrderId, [
    { partId, quantity },
  ]);
  return app
    .get(DatabaseService)
    .runInShopTransaction(shop.id, () =>
      app.get(InventoryService).reserve(shop.ownerId, workOrderId, from),
    );
};

const partsOf = async (workOrderId: string): Promise<WorkOrderParts> => {
  const response = await shop.owner.get(
    `/api/work-orders/${workOrderId}/parts`,
  );
  expect(response.status).toBe(200);
  return response.body;
};

const issue = async (
  workOrderId: string,
  reservationId: string,
  quantity: number,
) => {
  const response = await shop.owner.send(
    'post',
    `/api/work-orders/${workOrderId}/parts/issues`,
    { lines: [{ reservationId, quantity }] },
    { 'idempotency-key': randomUUID() },
  );
  expect(response.status).toBe(201);
};

/** A Work Order that has been issued this many pieces of a new Part. */
async function issued(quantity: number, { spare = 0 } = {}) {
  const workOrderId = await createWorkOrder();
  const part = await createPart();
  await received(part.id, quantity + spare);
  await reserve(workOrderId, part.id, quantity);
  const [{ id: reservationId }] = (await partsOf(workOrderId)).reservations;
  await issue(workOrderId, reservationId, quantity);
  return { workOrderId, partId: part.id, reservationId };
}

const giveBack = (
  workOrderId: string,
  body: { reservationId: string; quantity: number },
  browser = shop.owner,
) => browser.post(`/api/work-orders/${workOrderId}/parts/returns`, body);

const levels = async (partId: string) => {
  const { rows } = await admin.query(
    `SELECT available, reserved, quarantine FROM stock_levels
      WHERE part_id = $1`,
    [partId],
  );
  return rows[0] as {
    available: number;
    reserved: number;
    quarantine: number;
  };
};

/** The movements that took pieces out of a Work Order, oldest first. */
const takenOut = async (workOrderId: string) => {
  const { rows } = await admin.query(
    `SELECT id, movement_type AS type, from_bucket AS "from", to_bucket AS "to",
            quantity, reservation_id AS "reservationId",
            unit_cost_satang AS "unitCostSatang", defect_reason AS "defectReason",
            reason, actor_user_id AS "actorUserId"
       FROM stock_movements
      WHERE work_order_id = $1 AND from_bucket = 'WORK_ORDER'
      ORDER BY created_at`,
    [workOrderId],
  );
  return rows;
};

describe('returning unused Parts (AC-23)', () => {
  it('puts them back on the shelf and counts them on the Reservation', async () => {
    const { workOrderId, partId, reservationId } = await issued(3);

    const response = await giveBack(
      workOrderId,
      { reservationId, quantity: 2 },
      technician.browser,
    );

    expect(response.status).toBe(201);
    expect(response.body).toEqual(await partsOf(workOrderId));
    expect(response.body.reservations).toMatchObject([
      { issuedQuantity: 3, returnedQuantity: 2 },
    ]);
    expect(await levels(partId)).toEqual({
      available: 2,
      reserved: 0,
      quarantine: 0,
    });
    expect(await takenOut(workOrderId)).toMatchObject([
      {
        type: 'RETURN_UNUSED',
        to: 'AVAILABLE',
        quantity: 2,
        reservationId,
        actorUserId: technician.id,
      },
    ]);
  });
});

describe('which Work Orders give Parts back', () => {
  it.each(['IN_PROGRESS', 'WAITING_FOR_PARTS', 'CANCELLED'] as const)(
    'takes them while the Work Order is %s',
    async (status) => {
      const { workOrderId, reservationId } = await issued(1);
      await setStatus(workOrderId, status);

      const response = await giveBack(workOrderId, {
        reservationId,
        quantity: 1,
      });

      expect(response.status).toBe(201);
    },
  );

  it.each([
    'RECEIVED',
    'DIAGNOSING',
    'WAITING_FOR_APPROVAL',
    'COMPLETED',
    'DELIVERED',
  ] as const)('refuses while the Work Order is %s', async (status) => {
    const { workOrderId, reservationId } = await issued(1);
    await setStatus(workOrderId, status);

    const response = await giveBack(workOrderId, {
      reservationId,
      quantity: 1,
    });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PARTS_NOT_RETURNABLE');
    expect(await takenOut(workOrderId)).toEqual([]);
  });
});

describe('no more comes back than was issued', () => {
  it('refuses more than the Reservation still has out', async () => {
    const { workOrderId, partId, reservationId } = await issued(3);
    expect(
      (await giveBack(workOrderId, { reservationId, quantity: 2 })).status,
    ).toBe(201);

    const response = await giveBack(workOrderId, {
      reservationId,
      quantity: 2,
    });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('INSUFFICIENT_ISSUED');
    expect((await partsOf(workOrderId)).reservations).toMatchObject([
      { returnedQuantity: 2 },
    ]);
    expect(await levels(partId)).toMatchObject({ available: 2 });
  });

  it('takes the one issued piece from one of two requests at the same time', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { workOrderId, partId, reservationId } = await issued(1);
      const body = { reservationId, quantity: 1 };

      const responses = await Promise.all([
        giveBack(workOrderId, body),
        giveBack(workOrderId, body),
      ]);

      expect(responses.map((one) => one.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect(await levels(partId)).toMatchObject({ available: 1 });
      expect(await takenOut(workOrderId)).toHaveLength(1);
    }
  });

  it('takes nothing back through another Work Order’s Reservation', async () => {
    const mine = await issued(1);
    const theirs = await issued(1);

    const response = await giveBack(mine.workOrderId, {
      reservationId: theirs.reservationId,
      quantity: 1,
    });

    expect(response.status).toBe(404);
    expect(await levels(theirs.partId)).toMatchObject({ available: 0 });
  });

  it.each([
    ['nothing', 0],
    ['a part of a piece', 0.5],
  ])('refuses %s with 400', async (_case, quantity) => {
    const { workOrderId, reservationId } = await issued(1);

    const response = await giveBack(workOrderId, { reservationId, quantity });

    expect(response.status).toBe(400);
  });
});

describe('returned Parts and the queue', () => {
  it('go to the Work Order at the head of the queue', async () => {
    const { workOrderId, partId, reservationId } = await issued(2);
    const waiting = await createWorkOrder();
    await reserve(waiting, partId, 1);

    const response = await giveBack(workOrderId, {
      reservationId,
      quantity: 2,
    });

    expect(response.status).toBe(201);
    expect(await partsOf(waiting)).toMatchObject({
      reservations: [{ quantity: 1 }],
      partRequests: [{ status: 'FULFILLED', allocatedQuantity: 1 }],
    });
    expect(await levels(partId)).toEqual({
      available: 1,
      reserved: 1,
      quarantine: 0,
    });
  });
});

const markDefective = (
  workOrderId: string,
  body: {
    reservationId: string;
    quantity?: number;
    reason?: string;
    note?: string;
    needsReplacement?: boolean;
  },
  browser = shop.owner,
) =>
  browser.post(`/api/work-orders/${workOrderId}/parts/defects`, {
    quantity: 1,
    reason: 'REPAIR_DAMAGE',
    note: 'สายแพขาดตอนประกอบ',
    ...body,
  });

describe('a Part found defective in the repair (AC-24, AC-25)', () => {
  it.each(['REPAIR_DAMAGE', 'DOA'] as const)(
    'goes to Quarantine as %s with its note',
    async (reason) => {
      const { workOrderId, partId, reservationId } = await issued(2);

      const response = await markDefective(
        workOrderId,
        { reservationId, reason, note: 'ภาพเป็นเส้น' },
        technician.browser,
      );

      expect(response.status).toBe(201);
      expect(response.body).toEqual(await partsOf(workOrderId));
      expect(response.body.reservations).toMatchObject([
        { issuedQuantity: 2, returnedQuantity: 1 },
      ]);
      // No replacement was asked for, so nothing new is reserved or queued.
      expect(response.body.reservations).toHaveLength(1);
      expect(response.body.partRequests).toEqual([]);
      expect(await levels(partId)).toEqual({
        available: 0,
        reserved: 0,
        quarantine: 1,
      });
      expect(await takenOut(workOrderId)).toMatchObject([
        {
          type: 'MARK_DEFECTIVE',
          to: 'QUARANTINE',
          quantity: 1,
          reservationId,
          defectReason: reason,
          reason: 'ภาพเป็นเส้น',
          actorUserId: technician.id,
        },
      ]);
    },
  );

  it('records the cost it was issued at, not what the Part costs now', async () => {
    const workOrderId = await createWorkOrder();
    const part = await createPart();
    await received(part.id, 2, 130_000);
    await reserve(workOrderId, part.id, 2);
    const [{ id: reservationId }] = (await partsOf(workOrderId)).reservations;
    await issue(workOrderId, reservationId, 1);
    // The second Issue of this Reservation is the latest.
    await received(part.id, 1, 145_000);
    await issue(workOrderId, reservationId, 1);
    await received(part.id, 1, 160_000);

    await markDefective(workOrderId, { reservationId });

    expect(await takenOut(workOrderId)).toMatchObject([
      { unitCostSatang: 145_000 },
    ]);
  });

  it.each([
    [
      'STORE_DAMAGE, which is not damage in a repair',
      { reason: 'STORE_DAMAGE' },
    ],
    ['a reason that does not exist', { reason: 'BROKEN' }],
    ['a blank note', { note: '   ' }],
    ['nothing of it', { quantity: 0 }],
  ])('refuses %s with 400', async (_case, wrong) => {
    const { workOrderId, reservationId } = await issued(1);

    const response = await markDefective(workOrderId, {
      reservationId,
      ...wrong,
    });

    expect(response.status).toBe(400);
    expect(await takenOut(workOrderId)).toEqual([]);
  });

  it('counts against the same issued pieces as a return', async () => {
    const { workOrderId, reservationId } = await issued(2);
    await giveBack(workOrderId, { reservationId, quantity: 1 });

    const response = await markDefective(workOrderId, {
      reservationId,
      quantity: 2,
    });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('INSUFFICIENT_ISSUED');
    expect(await takenOut(workOrderId)).toHaveLength(1);
  });

  it.each(['RECEIVED', 'COMPLETED', 'DELIVERED'] as const)(
    'is refused while the Work Order is %s',
    async (status) => {
      const { workOrderId, reservationId } = await issued(1);
      await setStatus(workOrderId, status);

      const response = await markDefective(workOrderId, { reservationId });

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PARTS_NOT_RETURNABLE');
    },
  );
});

/** The Reservations and Part Requests that replace a defective Part. */
const replacementsOf = async (workOrderId: string) => {
  const { rows } = await admin.query(
    `SELECT 'reservation' AS kind, quantity, replaces_movement_id AS replaces
       FROM reservations
      WHERE work_order_id = $1 AND replaces_movement_id IS NOT NULL
      UNION ALL
     SELECT 'request', quantity, replaces_movement_id
       FROM part_requests
      WHERE work_order_id = $1 AND replaces_movement_id IS NOT NULL
      ORDER BY kind, quantity`,
    [workOrderId],
  );
  return rows;
};

describe('the replacement (AC-24)', () => {
  it('is reserved with the defect, pointing at its movement', async () => {
    const { workOrderId, partId, reservationId } = await issued(1, {
      spare: 1,
    });

    const response = await markDefective(workOrderId, {
      reservationId,
      needsReplacement: true,
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual(await partsOf(workOrderId));
    const [defect] = await takenOut(workOrderId);
    expect(await replacementsOf(workOrderId)).toEqual([
      { kind: 'reservation', quantity: 1, replaces: defect.id },
    ]);
    expect(await levels(partId)).toEqual({
      available: 0,
      reserved: 1,
      quarantine: 1,
    });
  });

  it('queues what stock cannot cover, and the queue keeps pointing at the defect', async () => {
    const { workOrderId, partId, reservationId } = await issued(3, {
      spare: 1,
    });

    const response = await markDefective(workOrderId, {
      reservationId,
      quantity: 3,
      needsReplacement: true,
    });

    expect(response.status).toBe(201);
    expect(response.body.partRequests).toMatchObject([
      { quantity: 2, status: 'QUEUED' },
    ]);
    const [defect] = await takenOut(workOrderId);
    expect(await replacementsOf(workOrderId)).toEqual([
      { kind: 'request', quantity: 2, replaces: defect.id },
      { kind: 'reservation', quantity: 1, replaces: defect.id },
    ]);

    await received(partId, 2);

    expect(await replacementsOf(workOrderId)).toEqual([
      { kind: 'request', quantity: 2, replaces: defect.id },
      { kind: 'reservation', quantity: 1, replaces: defect.id },
      { kind: 'reservation', quantity: 2, replaces: defect.id },
    ]);
  });

  it('cannot be asked for a CANCELLED Work Order, whose defect can still be recorded', async () => {
    const { workOrderId, partId, reservationId } = await issued(1, {
      spare: 1,
    });
    await setStatus(workOrderId, 'CANCELLED');

    const refused = await markDefective(workOrderId, {
      reservationId,
      needsReplacement: true,
    });

    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('NO_REPLACEMENT_WHEN_CANCELLED');
    expect(await takenOut(workOrderId)).toEqual([]);
    expect(await levels(partId)).toMatchObject({ available: 1, quarantine: 0 });

    const recorded = await markDefective(workOrderId, { reservationId });
    expect(recorded.status).toBe(201);
    expect(await replacementsOf(workOrderId)).toEqual([]);
  });

  it('undoes the defect too when it cannot be reserved', async () => {
    const { workOrderId, partId, reservationId } = await issued(1);
    const failing = vi
      .spyOn(app.get(InventoryService), 'reserve')
      .mockRejectedValueOnce(new Error('boom'));

    const response = await markDefective(workOrderId, {
      reservationId,
      needsReplacement: true,
    });

    expect(response.status).toBe(500);
    expect(failing).toHaveBeenCalledOnce();
    expect((await partsOf(workOrderId)).reservations).toMatchObject([
      { returnedQuantity: 0 },
    ]);
    expect(await levels(partId)).toMatchObject({ quarantine: 0 });
    expect(await takenOut(workOrderId)).toEqual([]);
  });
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
    browsers.otherShop = (await signUpShop(app)).owner;
    browsers.anonymous = new Browser(app);
    ({ workOrderId, reservationId } = await issued(10));
  });

  it.each([
    ['owner', 201],
    ['receptionist', 403],
    ['assignedTechnician', 201],
    ['otherTechnician', 403],
    ['customer', 403],
    ['otherShop', 404],
    ['anonymous', 401],
  ] as const)(
    '%s: returning and marking defective %i',
    async (name, status) => {
      const browser = browsers[name];
      const before = await takenOut(workOrderId);

      const returned = await giveBack(
        workOrderId,
        { reservationId, quantity: 1 },
        browser,
      );
      const defective = await markDefective(
        workOrderId,
        { reservationId },
        browser,
      );

      expect([returned.status, defective.status]).toEqual([status, status]);
      expect(await takenOut(workOrderId)).toHaveLength(
        before.length + (status === 201 ? 2 : 0),
      );
    },
  );

  it('keeps another Shop’s Reservation out of reach through its own Work Order', async () => {
    const theirs = await signUpShop(app);
    const response = await theirs.owner.post('/api/work-orders', {
      customer: { name: 'สมหญิง' },
      device: { model: 'iPhone 12' },
      problemDescription: 'แบตเสื่อม',
    });
    const theirWorkOrder = response.body.id as string;
    await setStatus(theirWorkOrder, 'IN_PROGRESS');
    const before = await takenOut(workOrderId);

    const returned = await giveBack(
      theirWorkOrder,
      { reservationId, quantity: 1 },
      theirs.owner,
    );
    const defective = await markDefective(
      theirWorkOrder,
      { reservationId },
      theirs.owner,
    );

    expect([returned.status, defective.status]).toEqual([404, 404]);
    expect(await takenOut(workOrderId)).toEqual(before);
  });
});
