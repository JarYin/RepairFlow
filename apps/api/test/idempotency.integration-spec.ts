import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { AuditLogsService } from '../src/audit-logs/audit-logs.service.js';
import { DatabaseService } from '../src/database/database.service.js';
import {
  IdempotencyService,
  type IdempotentCall,
} from '../src/database/idempotency.service.js';
import { StockLedgerService } from '../src/inventory/stock-ledger.service.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  expectStockToBalance,
  signUpShop,
  type TestShop,
} from './support.js';

// RECEIPT is the first route that takes the header, so the HTTP behaviour is proved
// through it. What later routes reuse is proved on IdempotencyService.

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

async function createPart(of = shop) {
  const response = await of.owner.post('/api/parts', {
    name: `จอ ${randomUUID().slice(0, 8)}`,
    unitCostSatang: 120_000,
    unitPriceSatang: 250_000,
  });
  expect(response.status).toBe(201);
  return response.body.id as string;
}

const receipt = (change: object = {}) => ({
  quantity: 3,
  to: 'AVAILABLE',
  unitCostSatang: 130_000,
  ...change,
});

const receive = (
  partId: string,
  key: string | undefined,
  body: object = receipt(),
  browser = shop.owner,
) =>
  browser.send('post', `/api/parts/${partId}/receipts`, body, {
    'idempotency-key': key,
  });

/** What receiving a Part writes: the level, its movements and its Audit Logs. */
async function written(partId: string) {
  const { rows } = await admin.query(
    `SELECT s.available, s.quarantine,
            (SELECT count(*)::int FROM stock_movements m
              WHERE m.part_id = s.part_id) AS movements,
            (SELECT count(*)::int FROM audit_logs a
              WHERE a.entity_id = s.part_id) AS audit
       FROM stock_levels s WHERE s.part_id = $1`,
    [partId],
  );
  return rows[0];
}

const keyRows = async (key: string) => {
  const { rows } = await admin.query(
    `SELECT shop_id, operation, response_status FROM idempotency_keys
      WHERE key = $1`,
    [key],
  );
  return rows;
};

describe('sending a RECEIPT again with its Idempotency-Key', () => {
  it('gives the first status and body, and receives nothing more', async () => {
    const partId = await createPart();
    const key = randomUUID();
    const first = await receive(partId, key);
    expect(first.status).toBe(201);
    // The Part has moved on since. The answer is still the one that was lost.
    await receive(partId, randomUUID(), receipt({ quantity: 1 }));
    const before = await written(partId);

    const again = await receive(partId, key);

    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(again.body.stock.available).toBe(3);
    expect(await written(partId)).toEqual(before);
    expect(await keyRows(key)).toEqual([
      { shop_id: shop.id, operation: 'RECEIPT', response_status: 201 },
    ]);
  });

  it('does the work after all when the first attempt failed', async () => {
    const partId = await createPart();
    const key = randomUUID();
    vi.spyOn(app.get(AuditLogsService), 'record').mockRejectedValueOnce(
      new Error('mid-transaction failure'),
    );

    const failed = await receive(partId, key);
    expect(failed.status).toBe(500);
    expect(await keyRows(key)).toEqual([]);
    const again = await receive(partId, key);

    expect(again.status).toBe(201);
    expect(await written(partId)).toMatchObject({
      available: 3,
      movements: 1,
    });
  });

  it.each([
    ['another quantity', { quantity: 4 }],
    ['another level', { to: 'QUARANTINE' }],
    ['another unit cost', { unitCostSatang: 1 }],
  ])('refuses %s with 422', async (_case, change) => {
    const partId = await createPart();
    const key = randomUUID();
    await receive(partId, key);
    const before = await written(partId);

    const response = await receive(partId, key, receipt(change));

    expect(response.status).toBe(422);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await written(partId)).toEqual(before);
  });

  it('refuses it for another Part with 422', async () => {
    const partId = await createPart();
    const another = await createPart();
    const key = randomUUID();
    await receive(partId, key);
    const before = await written(another);

    const response = await receive(another, key);

    expect(response.status).toBe(422);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await written(another)).toEqual(before);
  });
});

describe('two requests with one key at once', () => {
  /** Resolves once another connection of this database waits to claim a key. */
  const secondIsWaiting = () =>
    vi.waitFor(
      async () => {
        const { rows } = await admin.query(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query ILIKE 'insert into "idempotency_keys"%'`,
        );
        expect(rows).toHaveLength(1);
      },
      { timeout: 5_000 },
    );

  /**
   * Sends the same RECEIPT twice, holding the first one open mid-transaction until
   * the second is waiting for it.
   */
  async function overlapping(partId: string, firstFails = false) {
    const ledger = app.get(StockLedgerService);
    const move = ledger.move.bind(ledger);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const moves = vi
      .spyOn(ledger, 'move')
      .mockImplementationOnce(async (movement) => {
        const id = await move(movement);
        await held;
        if (firstFails) throw new Error('the first one fails');
        return id;
      });
    const key = randomUUID();

    const first = receive(partId, key);
    await vi.waitFor(() => expect(moves).toHaveBeenCalled());
    const second = receive(partId, key);
    await secondIsWaiting().finally(release);

    return { first: await first, second: await second, moves };
  }

  it('does the work once and gives the second the first answer', async () => {
    const partId = await createPart();

    const { first, second, moves } = await overlapping(partId);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body).toEqual(first.body);
    expect(moves).toHaveBeenCalledTimes(1);
    expect(await written(partId)).toMatchObject({
      available: 3,
      movements: 1,
    });
  });

  it('lets the second do the work when the first rolls back', async () => {
    const partId = await createPart();

    const { first, second } = await overlapping(partId, true);

    expect(first.status).toBe(500);
    expect(second.status).toBe(201);
    expect(await written(partId)).toMatchObject({
      available: 3,
      movements: 1,
    });
  });
});

describe('the Idempotency-Key header', () => {
  it.each([
    ['not sent', undefined],
    ['empty', ''],
    ['longer than 200 characters', 'k'.repeat(201)],
  ])('is refused with 400 when %s', async (_case, key) => {
    const partId = await createPart();
    const before = await written(partId);

    const response = await receive(partId, key);

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(await written(partId)).toEqual(before);
  });
});

describe('who is given a stored answer', () => {
  it('checks permission first', async () => {
    const partId = await createPart();
    const key = randomUUID();
    await receive(partId, key);
    const refused: [Browser, number][] = [
      [(await addStaff(app, shop, 'RECEPTIONIST')).browser, 403],
      [(await addStaff(app, shop, 'TECHNICIAN')).browser, 403],
      [await customerBrowser(app, admin, shop), 403],
      [new Browser(app), 401],
    ];

    for (const [browser, status] of refused) {
      const response = await receive(partId, key, receipt(), browser);

      expect(response.status).toBe(status);
      expect(response.body).not.toHaveProperty('stock');
    }
  });

  // The same key in another Shop is another key: neither waits for nor sees the other.
  it('keeps the keys of two Shops apart', async () => {
    const partId = await createPart();
    const theirs = await createPart(other);
    const key = randomUUID();
    await receive(partId, key);

    const response = await receive(theirs, key, receipt(), other.owner);

    expect(response.status).toBe(201);
    expect(response.body.id).toBe(theirs);
    expect(await written(theirs)).toMatchObject({ available: 3 });
    const shops = (await keyRows(key)).map((row) => row.shop_id);
    expect(shops).toHaveLength(2);
    expect(shops).toEqual(expect.arrayContaining([shop.id, other.id]));
    await expectStockToBalance(app, other.id);
  });
});

describe('IdempotencyService', () => {
  const run = (call: Partial<IdempotentCall>, work: () => Promise<unknown>) =>
    app.get(DatabaseService).runInShopTransaction(shop.id, () =>
      app.get(IdempotencyService).run(
        {
          operation: 'ISSUE',
          key: 'k',
          actorUserId: shop.ownerId,
          input: {},
          responseStatus: 201,
          ...call,
        },
        work,
      ),
    );

  it('gives the stored answer however the input was put together', async () => {
    const key = randomUUID();
    const lines = [{ partId: 'a', quantity: 1 }];
    await run({ key, input: { id: 'w', lines } }, async () => ({ done: 1 }));
    const work = vi.fn();

    const again = await run(
      { key, input: { lines: [{ quantity: 1, partId: 'a' }], id: 'w' } },
      work,
    );

    expect(again).toEqual({ done: 1 });
    expect(work).not.toHaveBeenCalled();
  });

  // A stored answer can hold what only its first caller may read, such as costs.
  it('does not hand it to another User', async () => {
    const key = randomUUID();
    await run({ key }, async () => ({ done: 1 }));
    const work = vi.fn();

    await expect(
      run({ key, actorUserId: randomUUID() }, work),
    ).rejects.toMatchObject({
      status: 422,
      response: { code: 'IDEMPOTENCY_KEY_REUSED' },
    });
    expect(work).not.toHaveBeenCalled();
  });

  it('counts a key once for each operation', async () => {
    const key = randomUUID();
    await run({ key, operation: 'ISSUE' }, async () => 'issued');

    const other = await run({ key, operation: 'RECEIPT' }, async () => 'in');

    expect(other).toBe('in');
  });

  // A deadlock retry runs the whole transaction again (ticket 07).
  it('forgets the key of a transaction that rolled back', async () => {
    const key = randomUUID();
    const database = app.get(DatabaseService);

    await expect(
      database.runInShopTransaction(shop.id, async () => {
        await run({ key }, async () => 'first');
        throw new Error('rolled back after the work');
      }),
    ).rejects.toThrow('rolled back after the work');

    await expect(run({ key }, async () => 'second')).resolves.toBe('second');
  });
});
