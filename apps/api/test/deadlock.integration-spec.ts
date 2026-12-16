import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../src/database/database.service.js';
import { InventoryService } from '../src/inventory/inventory.service.js';
import { BlobStore } from '../src/work-orders/blob-store.js';
import { WorkOrdersService } from '../src/work-orders/work-orders.service.js';
import {
  adminClient,
  createApp,
  expectStockToBalance,
  signUpShop,
  type TestShop,
  quoted,
} from './support.js';

// A deadlock (40P01) runs the whole transaction again, on the routes that ask for it.

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;

beforeAll(async () => {
  app = await createApp();
  await app.listen(0);
  admin = await adminClient();
  shop = await signUpShop(app);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await expectStockToBalance(app, shop.id);
});

/** What Drizzle throws when Postgres picks a transaction as the deadlock's victim. */
const deadlock = () =>
  Object.assign(new Error('Failed query'), { cause: { code: '40P01' } });

async function createWorkOrder() {
  const response = await shop.owner.post('/api/work-orders', {
    customer: { name: 'สมชาย' },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(response.status).toBe(201);
  return response.body.id as string;
}

/** A Work Order in repair, with one piece of each of two Parts reserved. */
async function reservedPair() {
  const workOrderId = await createWorkOrder();
  const partIds: string[] = [];
  for (let i = 0; i < 2; i += 1) {
    const part = await shop.owner.post('/api/parts', {
      name: `จอ ${randomUUID().slice(0, 8)}`,
      unitCostSatang: 120_000,
      unitPriceSatang: 250_000,
    });
    const received = await shop.owner.post(
      `/api/parts/${part.body.id}/receipts`,
      { quantity: 1, to: 'AVAILABLE', unitCostSatang: 130_000 },
    );
    expect(received.status).toBe(201);
    partIds.push(part.body.id);
  }
  const from = await quoted(
    admin,
    shop.id,
    workOrderId,
    partIds.map((partId) => ({ partId, quantity: 1 })),
  );
  await app
    .get(DatabaseService)
    .runInShopTransaction(shop.id, () =>
      app.get(InventoryService).reserve(shop.ownerId, workOrderId, from),
    );
  await admin.query(
    `UPDATE work_orders SET status = 'IN_PROGRESS' WHERE id = $1`,
    [workOrderId],
  );
  const { body } = await shop.owner.get(
    `/api/work-orders/${workOrderId}/parts`,
  );
  const lines = (body.reservations as { id: string }[]).map(({ id }) => ({
    reservationId: id,
    quantity: 1,
  }));
  // Lowest first, which is the order they are locked in.
  return { workOrderId, lines, partIds: partIds.sort() };
}

const issue = (
  workOrderId: string,
  lines: object[],
  key: string = randomUUID(),
) =>
  shop.owner.send(
    'post',
    `/api/work-orders/${workOrderId}/parts/issues`,
    { lines },
    { 'idempotency-key': key },
  );

async function written(workOrderId: string) {
  const { rows } = await admin.query(
    `SELECT (SELECT sum(issued_quantity)::int FROM reservations
              WHERE work_order_id = $1) AS issued,
            (SELECT count(*)::int FROM stock_movements
              WHERE work_order_id = $1 AND movement_type = 'ISSUE') AS issues`,
    [workOrderId],
  );
  return rows[0] as { issued: number; issues: number };
}

describe('an Issue that meets a deadlock', () => {
  it('succeeds on a second run after a real one in Postgres', async () => {
    const { workOrderId, lines, partIds } = await reservedPair();
    const [low, high] = partIds;
    const lockLevel =
      'SELECT 1 FROM stock_levels WHERE part_id = $1 FOR UPDATE';
    const spy = vi.spyOn(app.get(InventoryService), 'issue');
    const rival = await adminClient();
    try {
      await rival.query('BEGIN');
      // Only the request's backend then looks for the deadlock in time, so Postgres
      // aborts the request and not this transaction.
      await rival.query(`SET LOCAL deadlock_timeout = '30s'`);
      await rival.query(lockLevel, [high]);

      const sent = issue(workOrderId, lines);
      await vi.waitFor(async () => {
        const { rowCount } = await admin.query(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE '%stock_levels%'`,
        );
        expect(rowCount).toBeGreaterThan(0);
      });
      // The request holds `low` and waits for `high`. This closes the circle.
      await rival.query(lockLevel, [low]);
      await rival.query('COMMIT');

      expect((await sent).status).toBe(201);
    } finally {
      await rival.end();
    }

    expect(spy).toHaveBeenCalledTimes(2);
    await expect(spy.mock.results[0].value).rejects.toMatchObject({
      cause: { code: '40P01' },
    });
    expect(await written(workOrderId)).toEqual({ issued: 2, issues: 2 });
  });

  it('keeps nothing of the runs that failed', async () => {
    const { workOrderId, lines } = await reservedPair();
    const inventory = app.get(InventoryService);
    const real = inventory.issue.bind(inventory);
    const failAfterWriting = async (...args: Parameters<typeof real>) => {
      await real(...args);
      throw deadlock();
    };
    const spy = vi
      .spyOn(inventory, 'issue')
      .mockImplementationOnce(failAfterWriting)
      .mockImplementationOnce(failAfterWriting)
      .mockImplementationOnce(failAfterWriting);

    const response = await issue(workOrderId, lines);

    expect(response.status).toBe(201);
    expect(spy).toHaveBeenCalledTimes(4);
    expect(await written(workOrderId)).toEqual({ issued: 2, issues: 2 });
  });

  it('gives up after three retries and leaves its key unused', async () => {
    const { workOrderId, lines } = await reservedPair();
    const key = randomUUID();
    const spy = vi
      .spyOn(app.get(InventoryService), 'issue')
      .mockRejectedValue(deadlock());

    const response = await issue(workOrderId, lines, key);

    expect(response.status).toBe(500);
    expect(spy).toHaveBeenCalledTimes(4);
    spy.mockRestore();
    expect(await written(workOrderId)).toEqual({ issued: 0, issues: 0 });
    expect((await issue(workOrderId, lines, key)).status).toBe(201);
  });

  it('does not run again for any other error', async () => {
    const { workOrderId, lines } = await reservedPair();
    const spy = vi
      .spyOn(app.get(InventoryService), 'issue')
      .mockRejectedValue(new Error('not a deadlock'));

    const response = await issue(workOrderId, lines);

    expect(response.status).toBe(500);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('a route that did not ask for a retry', () => {
  // Running it again would store the photo twice: the store does not roll back.
  it('uploads a photo once even when the transaction then deadlocks', async () => {
    const workOrderId = await createWorkOrder();
    const put = vi.spyOn(app.get(BlobStore), 'put');
    // The last step of the upload, after the photo is stored.
    vi.spyOn(app.get(WorkOrdersService), 'detail').mockRejectedValue(
      deadlock(),
    );

    const response = await shop.owner.send(
      'post',
      `/api/work-orders/${workOrderId}/images`,
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 7, 7, 7, 7]),
      { 'content-type': 'image/jpeg' },
    );

    expect(response.status).toBe(500);
    expect(put).toHaveBeenCalledTimes(1);
  });
});
