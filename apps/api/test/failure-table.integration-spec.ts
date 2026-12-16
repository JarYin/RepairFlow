import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type {
  Part,
  StockMovementPage,
  WorkOrderParts,
  WorkOrderStatus,
} from '@repairflow/contracts';
import { sql } from 'drizzle-orm';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { AuditLogsService } from '../src/audit-logs/audit-logs.service.js';
import { DatabaseService } from '../src/database/database.service.js';
import { InventoryService } from '../src/inventory/inventory.service.js';
import { StockLedgerService } from '../src/inventory/stock-ledger.service.js';
import {
  addStaff,
  adminClient,
  createApp,
  expectStockToBalance,
  signUpShop,
  type TestShop,
  quoted,
} from './support.js';

// docs/architecture.md, "การรับมือความล้มเหลว": every row of the table, and the
// condition for closing Sprint 3, in one place. Each test name carries its row and
// the AC it proves. The tickets before this one proved the same rules next to their
// features; this file proves them together, against the one running API.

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

async function createPart() {
  const response = await shop.owner.post('/api/parts', {
    name: `จอ ${randomUUID().slice(0, 8)}`,
    unitCostSatang: 120_000,
    unitPriceSatang: 250_000,
  });
  expect(response.status).toBe(201);
  return response.body as Part;
}

const receive = (
  partId: string,
  quantity: number,
  to: 'AVAILABLE' | 'QUARANTINE' = 'AVAILABLE',
  key: string = randomUUID(),
) =>
  shop.owner.send(
    'post',
    `/api/parts/${partId}/receipts`,
    { quantity, to, unitCostSatang: 130_000 },
    { 'idempotency-key': key },
  );

async function received(
  partId: string,
  quantity: number,
  to: 'AVAILABLE' | 'QUARANTINE' = 'AVAILABLE',
) {
  const response = await receive(partId, quantity, to);
  expect(response.status).toBe(201);
}

const act = (partId: string, action: object) =>
  shop.owner.post(`/api/parts/${partId}/movements`, action);

/** Most statuses are only reachable through Quotations (Sprint 4). */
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

// No route reserves until Approval (Sprint 4), so the Reservations come from the
// inventory service.
const reserve = async (
  workOrderId: string,
  lines: { partId: string; quantity: number }[],
) => {
  const from = await quoted(admin, shop.id, workOrderId, lines);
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

/** A Work Order in repair holding one Reservation of `quantity` of a new Part. */
async function reserved(quantity: number) {
  const part = await createPart();
  await received(part.id, quantity);
  const workOrderId = await createWorkOrder();
  await reserve(workOrderId, [{ partId: part.id, quantity }]);
  const { reservations } = await partsOf(workOrderId);
  return { part, workOrderId, reservationId: reservations[0].id };
}

const issue = (
  workOrderId: string,
  lines: { reservationId: string; quantity: number }[],
  key: string = randomUUID(),
) =>
  shop.owner.send(
    'post',
    `/api/work-orders/${workOrderId}/parts/issues`,
    { lines },
    { 'idempotency-key': key },
  );

const history = async (partId: string): Promise<StockMovementPage> => {
  const response = await shop.owner.get(
    `/api/stock-movements?partId=${partId}`,
  );
  expect(response.status).toBe(200);
  return response.body;
};

/** What a Part's levels, movements and Audit Logs hold, straight from the table. */
async function written(partId: string) {
  const { rows } = await admin.query(
    `SELECT s.available, s.reserved, s.quarantine,
            (SELECT count(*)::int FROM stock_movements m
              WHERE m.part_id = s.part_id) AS movements,
            (SELECT count(*)::int FROM audit_logs a
              WHERE a.entity_id = s.part_id) AS audit
       FROM stock_levels s WHERE s.part_id = $1`,
    [partId],
  );
  return rows[0];
}

describe('row 1: an error in the middle of a transaction (AC-22)', () => {
  it('rolls back the level, the Stock Movement and the Audit Log of a RECEIPT', async () => {
    const part = await createPart();
    const before = await written(part.id);
    vi.spyOn(app.get(AuditLogsService), 'record').mockRejectedValueOnce(
      new Error('mid-transaction failure'),
    );

    const response = await receive(part.id, 3);

    expect(response.status).toBe(500);
    expect(await written(part.id)).toEqual(before);
  });

  it('issues none of the lines when the second one fails', async () => {
    const workOrderId = await createWorkOrder();
    const screen = await createPart();
    const battery = await createPart();
    await received(screen.id, 2);
    await received(battery.id, 2);
    await reserve(workOrderId, [
      { partId: screen.id, quantity: 2 },
      { partId: battery.id, quantity: 2 },
    ]);
    const { reservations } = await partsOf(workOrderId);
    const before = [await written(screen.id), await written(battery.id)];
    const ledger = app.get(StockLedgerService);
    const move = ledger.move.bind(ledger);
    vi.spyOn(ledger, 'move')
      .mockImplementationOnce(move)
      .mockRejectedValueOnce(new Error('the second line fails'));

    const response = await issue(
      workOrderId,
      reservations.map(({ id }) => ({ reservationId: id, quantity: 1 })),
    );

    expect(response.status).toBe(500);
    expect([await written(screen.id), await written(battery.id)]).toEqual(
      before,
    );
  });
});

describe('row 2: the process dies before the commit', () => {
  it('leaves a RECEIPT unwritten when its connection is killed mid-transaction', async () => {
    const part = await createPart();
    const before = await written(part.id);
    const ledger = app.get(StockLedgerService);
    const move = ledger.move.bind(ledger);
    vi.spyOn(ledger, 'move').mockImplementationOnce(async (movement) => {
      // The movement is written, inside the open transaction. Then the server
      // process of that connection is killed, as a crash would.
      const id = await move(movement);
      const database = app.get(DatabaseService);
      const { rows } = await database.tx.execute<{ pid: number }>(
        sql`SELECT pg_backend_pid() AS pid`,
      );
      await admin.query('SELECT pg_terminate_backend($1)', [rows[0].pid]);
      // No query is in flight while the connection dies, so pg can only report it as
      // an 'error' event; give it the time to arrive.
      await new Promise((resolve) => setTimeout(resolve, 200));
      return id;
    });

    const response = await receive(part.id, 3);

    expect(response.status).toBe(500);
    expect(await written(part.id)).toEqual(before);
    // The API still works for the next request.
    expect((await receive(part.id, 1)).status).toBe(201);
    expect(await written(part.id)).toMatchObject({
      available: 1,
      movements: 1,
    });
  });
});

describe('row 3: a request sent again after its commit (AC-06)', () => {
  it('gives a RECEIPT its first answer and receives nothing more', async () => {
    const part = await createPart();
    const key = randomUUID();
    const first = await receive(part.id, 3, 'AVAILABLE', key);
    const before = await written(part.id);

    const again = await receive(part.id, 3, 'AVAILABLE', key);

    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(await written(part.id)).toEqual(before);
    expect(before).toMatchObject({ available: 3, movements: 1 });
  });

  it('gives an Issue its first answer and issues nothing more', async () => {
    const { part, workOrderId, reservationId } = await reserved(3);
    const key = randomUUID();
    const lines = [{ reservationId, quantity: 2 }];
    const first = await issue(workOrderId, lines, key);
    const before = await written(part.id);

    const again = await issue(workOrderId, lines, key);

    expect(first.status).toBe(201);
    expect(again.status).toBe(first.status);
    expect(again.body).toEqual(first.body);
    expect(await written(part.id)).toEqual(before);
    const issues = (await history(part.id)).items.filter(
      ({ type }) => type === 'ISSUE',
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].quantity).toBe(2);
  });
});

describe('row 4: a deadlock between several-line Issues (AC-22)', () => {
  /** Two Work Orders, each holding one piece of the same two Parts. */
  async function twoOrdersOnTwoParts() {
    const screen = await createPart();
    const battery = await createPart();
    await received(screen.id, 2);
    await received(battery.id, 2);
    const orders = [];
    for (let i = 0; i < 2; i += 1) {
      const workOrderId = await createWorkOrder();
      await reserve(workOrderId, [
        { partId: screen.id, quantity: 1 },
        { partId: battery.id, quantity: 1 },
      ]);
      orders.push({
        workOrderId,
        reservations: (await partsOf(workOrderId)).reservations,
      });
    }
    return { screen, battery, orders };
  }

  it('takes the locks in Part order, so lines asked in opposite orders both succeed', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { orders } = await twoOrdersOnTwoParts();
      const [first, second] = orders;
      const lines = (reservations: WorkOrderParts['reservations']) =>
        reservations.map(({ id }) => ({ reservationId: id, quantity: 1 }));

      const results = await Promise.all([
        issue(first.workOrderId, lines(first.reservations)),
        issue(second.workOrderId, lines([...second.reservations].reverse())),
      ]);

      expect(results.map(({ status }) => status)).toEqual([201, 201]);
    }
  });

  it('runs the whole Issue again when Postgres picks it as a deadlock victim', async () => {
    const { part, workOrderId, reservationId } = await reserved(2);
    const deadlock = Object.assign(new Error('Failed query'), {
      cause: { code: '40P01' },
    });
    const ledger = app.get(StockLedgerService);
    const moves = vi.spyOn(ledger, 'move').mockRejectedValueOnce(deadlock);

    const response = await issue(workOrderId, [{ reservationId, quantity: 1 }]);

    expect(response.status).toBe(201);
    // Once refused by the deadlock, once for the retry.
    expect(moves).toHaveBeenCalledTimes(2);
    const issues = (await history(part.id)).items.filter(
      ({ type }) => type === 'ISSUE',
    );
    expect(issues).toHaveLength(1);
  });
});

describe('row 5: requests at the same moment for the last piece (AC-16, AC-21)', () => {
  it('reserves the last piece for one Work Order and queues the rest', async () => {
    const part = await createPart();
    await received(part.id, 1);
    const orders = await Promise.all(
      Array.from({ length: 6 }, () => createWorkOrder()),
    );

    await Promise.all(
      orders.map((workOrderId) =>
        reserve(workOrderId, [{ partId: part.id, quantity: 1 }]),
      ),
    );

    const { rows } = await admin.query(
      `SELECT (SELECT sum(quantity)::int FROM reservations WHERE part_id = $1) AS reserved,
              (SELECT count(*)::int FROM part_requests
                WHERE part_id = $1 AND status = 'QUEUED') AS queued,
              (SELECT available FROM stock_levels WHERE part_id = $1) AS available`,
      [part.id],
    );
    expect(rows[0]).toEqual({ reserved: 1, queued: 5, available: 0 });
  });

  it('lets one of many Issues of the same piece succeed', async () => {
    const { part, workOrderId, reservationId } = await reserved(1);

    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        issue(workOrderId, [{ reservationId, quantity: 1 }]),
      ),
    );

    expect(results.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(results.filter(({ status }) => status >= 500)).toEqual([]);
    const issues = (await history(part.id)).items.filter(
      ({ type }) => type === 'ISSUE',
    );
    expect(issues).toHaveLength(1);
  });

  it('lets one of many counts of the last piece out of Available succeed', async () => {
    const part = await createPart();
    await received(part.id, 1);

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        act(part.id, {
          type: 'COUNT_ADJUST',
          quantity: 1,
          direction: 'DECREASE',
          reason: 'นับสต็อกพร้อมกัน',
        }),
      ),
    );

    expect(results.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(results.filter(({ status }) => status >= 500)).toEqual([]);
    expect(await written(part.id)).toMatchObject({
      available: 0,
      movements: 2,
    });
  });
});

describe('every kind of Stock Movement in one story (AC-19 to AC-25, AC-34)', () => {
  it('leaves each level equal to the sum of its movements', async () => {
    const part = await createPart();
    const workOrderId = await createWorkOrder();

    // RECEIPT to both levels.
    await received(part.id, 12, 'AVAILABLE');
    await received(part.id, 2, 'QUARANTINE');
    // RESERVE, then ISSUE and RETURN_UNUSED against it.
    await reserve(workOrderId, [{ partId: part.id, quantity: 5 }]);
    const [{ id: reservationId }] = (await partsOf(workOrderId)).reservations;
    expect(
      (await issue(workOrderId, [{ reservationId, quantity: 3 }])).status,
    ).toBe(201);
    expect(
      (
        await shop.owner.post(`/api/work-orders/${workOrderId}/parts/returns`, {
          reservationId,
          quantity: 1,
        })
      ).status,
    ).toBe(201);
    // MARK_DEFECTIVE in the repair, with a replacement queued behind RESERVE.
    expect(
      (
        await shop.owner.post(`/api/work-orders/${workOrderId}/parts/defects`, {
          reservationId,
          quantity: 1,
          reason: 'REPAIR_DAMAGE',
          note: 'สายแพขาดตอนประกอบ',
        })
      ).status,
    ).toBe(201);
    // RELEASE: cancelling gives back the two still reserved.
    expect(
      (
        await shop.owner.post(`/api/work-orders/${workOrderId}/status`, {
          to: 'CANCELLED',
          reason: 'ลูกค้าไม่ซ่อม',
        })
      ).status,
    ).toBe(200);
    // The Owner's own actions on the shelf.
    expect(
      (
        await act(part.id, {
          type: 'MARK_DEFECTIVE',
          quantity: 2,
          defectReason: 'STORE_DAMAGE',
        })
      ).status,
    ).toBe(201);
    expect(
      (await act(part.id, { type: 'INSPECT_PASS', quantity: 1 })).status,
    ).toBe(201);
    expect(
      (await act(part.id, { type: 'INSPECT_FAIL', quantity: 3 })).status,
    ).toBe(201);
    expect(
      (
        await act(part.id, {
          type: 'VENDOR_SEND',
          quantity: 2,
          vendorAction: 'REPAIR',
          reason: 'ร้านอะไหล่ A ใบส่ง 42',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await act(part.id, {
          type: 'VENDOR_RESOLVE',
          quantity: 1,
          vendorAction: 'REPAIRED',
          reason: 'ใบรับ 42',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await act(part.id, {
          type: 'SCRAP',
          quantity: 1,
          from: 'DEFECTIVE',
          reason: 'เกินซ่อม',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await act(part.id, {
          type: 'COUNT_ADJUST',
          quantity: 1,
          direction: 'INCREASE',
          reason: 'นับเจอเพิ่ม',
        })
      ).status,
    ).toBe(201);

    const types = new Set<string>();
    for (let page = 1; ; page += 1) {
      const response = await shop.owner.get(
        `/api/stock-movements?partId=${part.id}&page=${page}`,
      );
      expect(response.status).toBe(200);
      const body = response.body as StockMovementPage;
      body.items.forEach(({ type }) => types.add(type));
      if (page * body.pageSize >= body.total) break;
    }
    expect([...types].sort()).toEqual(
      [
        'COUNT_ADJUST',
        'INSPECT_FAIL',
        'INSPECT_PASS',
        'ISSUE',
        'MARK_DEFECTIVE',
        'RECEIPT',
        'RELEASE',
        'RESERVE',
        'RETURN_UNUSED',
        'SCRAP',
        'VENDOR_RESOLVE',
        'VENDOR_SEND',
      ].sort(),
    );
    // afterEach holds the other half: the levels equal the sums of the movements.
  });
});

describe('many requests at once, chosen at random', () => {
  // A fixed seed, so a failure can be run again.
  function random(seed: number) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it('never answers 500 and keeps every level equal to its movements', async () => {
    const next = random(20261215);
    const parts = [await createPart(), await createPart(), await createPart()];
    for (const part of parts) await received(part.id, 20);
    const pick = <T>(items: T[]) => items[Math.floor(next() * items.length)];
    const quantity = () => 1 + Math.floor(next() * 3);

    const requests = Array.from({ length: 80 }, () => {
      const partId = pick(parts).id;
      return pick([
        () => receive(partId, quantity()),
        () => receive(partId, quantity(), 'QUARANTINE'),
        () =>
          act(partId, {
            type: 'MARK_DEFECTIVE',
            quantity: quantity(),
            defectReason: 'STORE_DAMAGE',
          }),
        () => act(partId, { type: 'INSPECT_PASS', quantity: quantity() }),
        () => act(partId, { type: 'INSPECT_FAIL', quantity: quantity() }),
        () =>
          act(partId, {
            type: 'SCRAP',
            quantity: quantity(),
            from: pick(['QUARANTINE', 'DEFECTIVE']),
            reason: 'เกินซ่อม',
          }),
        () =>
          act(partId, {
            type: 'COUNT_ADJUST',
            quantity: quantity(),
            direction: pick(['INCREASE', 'DECREASE']),
            reason: 'นับสต็อก',
          }),
      ])();
    });

    const results = await Promise.all(requests);

    expect(results.filter(({ status }) => status >= 500)).toEqual([]);
    // Some of the 80 must have worked, or the check above proves nothing.
    expect(
      results.filter(({ status }) => status === 201).length,
    ).toBeGreaterThan(20);
    // afterEach checks the balance.
  });
});

describe('the other Shop', () => {
  it('sees none of this Shop’s Parts or Stock Movements', async () => {
    const part = await createPart();
    await received(part.id, 2);

    const parts = await other.owner.get('/api/parts');
    const movements = await other.owner.get(
      `/api/stock-movements?partId=${part.id}`,
    );

    expect((parts.body as Part[]).map(({ id }) => id)).not.toContain(part.id);
    expect((movements.body as StockMovementPage).total).toBe(0);
  });
});
