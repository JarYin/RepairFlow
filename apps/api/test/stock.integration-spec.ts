import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { StockMovementPage } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { AuditLogsService } from '../src/audit-logs/audit-logs.service.js';
import { DatabaseService } from '../src/database/database.service.js';
import {
  StockLedgerService,
  type StockMove,
} from '../src/inventory/stock-ledger.service.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  expectStockToBalance,
  signUpShop,
  stockMismatches,
  type TestShop,
} from './support.js';

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let other: TestShop;

const ACTORS = [
  'owner',
  'receptionist',
  'technician',
  'customer',
  'anonymous',
] as const;
type ActorName = (typeof ACTORS)[number];
const browsers = {} as Record<ActorName, Browser>;

async function createPart() {
  const response = await shop.owner.post('/api/parts', {
    name: `จอ ${randomUUID().slice(0, 8)}`,
    unitCostSatang: 120_000,
    unitPriceSatang: 250_000,
  });
  expect(response.status).toBe(201);
  return response.body as { id: string; name: string };
}

const receipt = (change: object = {}) => ({
  quantity: 3,
  to: 'AVAILABLE',
  unitCostSatang: 130_000,
  ...change,
});

const auditOf = async (partId: string) => {
  const { rows } = await admin.query(
    `SELECT action, actor_user_id, details FROM audit_logs
      WHERE shop_id = $1 AND entity_type = 'part' AND entity_id = $2
      ORDER BY created_at, action`,
    [shop.id, partId],
  );
  return rows;
};

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shop = await signUpShop(app);
  other = await signUpShop(app);
  browsers.owner = shop.owner;
  browsers.receptionist = (await addStaff(app, shop, 'RECEPTIONIST')).browser;
  browsers.technician = (await addStaff(app, shop, 'TECHNICIAN')).browser;
  browsers.customer = await customerBrowser(app, admin, shop);
  browsers.anonymous = new Browser(app);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

async function receive(partId: string, change: object = {}) {
  const response = await shop.owner.post(
    `/api/parts/${partId}/receipts`,
    receipt(change),
  );
  expect(response.status).toBe(201);
}

async function history(query: string, browser = shop.owner) {
  const response = await browser.get(`/api/stock-movements${query}`);
  expect(response.status).toBe(200);
  return response.body as StockMovementPage;
}

/** Everything a movement of this Part writes. */
async function written(partId: string) {
  const level = await admin.query(
    `SELECT available, reserved, quarantine, defective, at_vendor
       FROM stock_levels WHERE shop_id = $1 AND part_id = $2`,
    [shop.id, partId],
  );
  const part = await admin.query(
    'SELECT unit_cost_satang FROM parts WHERE shop_id = $1 AND id = $2',
    [shop.id, partId],
  );
  return {
    level: level.rows[0],
    cost: part.rows[0].unit_cost_satang,
    movements: (await history(`?partId=${partId}`)).total,
    audit: (await auditOf(partId)).length,
  };
}

describe('RECEIPT', () => {
  afterEach(() => expectStockToBalance(app, shop.id));

  it('adds to Available, overwrites the unit cost, and records both', async () => {
    const part = await createPart();

    const response = await shop.owner.post(
      `/api/parts/${part.id}/receipts`,
      receipt(),
    );

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      id: part.id,
      unitCostSatang: 130_000,
      stock: {
        available: 3,
        reserved: 0,
        quarantine: 0,
        defective: 0,
        atVendor: 0,
      },
    });
    expect((await auditOf(part.id)).slice(1)).toEqual(
      expect.arrayContaining([
        {
          action: 'stock.receipt',
          actor_user_id: shop.ownerId,
          details: {
            movementId: expect.any(String),
            from: 'EXTERNAL',
            to: 'AVAILABLE',
            quantity: 3,
            unitCostSatang: 130_000,
          },
        },
        expect.objectContaining({ action: 'part.updated' }),
      ]),
    );
  });

  it('can put the stock in Quarantine to be inspected first', async () => {
    const part = await createPart();

    await receive(part.id, { to: 'QUARANTINE', quantity: 2 });
    await receive(part.id, { to: 'AVAILABLE', quantity: 1 });

    expect((await written(part.id)).level).toMatchObject({
      available: 1,
      quarantine: 2,
    });
  });

  it.each([
    ['no quantity', { quantity: 0 }],
    ['a negative quantity', { quantity: -1 }],
    ['half a Part', { quantity: 1.5 }],
    ['an unbelievable quantity', { quantity: 100_001 }],
    ['a level RECEIPT cannot fill', { to: 'RESERVED' }],
    ['no unit cost', { unitCostSatang: undefined }],
  ])('refuses %s', async (_case, change) => {
    const part = await createPart();
    const before = await written(part.id);

    const response = await shop.owner.post(
      `/api/parts/${part.id}/receipts`,
      receipt(change),
    );

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION');
    expect(await written(part.id)).toEqual(before);
  });

  it('refuses a Part that does not exist', async () => {
    const response = await shop.owner.post(
      `/api/parts/${randomUUID()}/receipts`,
      receipt(),
    );

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  // The second Audit Log of a RECEIPT is the last thing it writes.
  it.each([1, 2])(
    'leaves nothing behind when writing Audit Log %i fails',
    async (failing) => {
      const part = await createPart();
      const before = await written(part.id);
      const auditLogs = app.get(AuditLogsService);
      const record = auditLogs.record.bind(auditLogs);
      let calls = 0;
      const spy = vi
        .spyOn(auditLogs, 'record')
        .mockImplementation(async (entry) => {
          calls += 1;
          if (calls === failing) throw new Error('mid-transaction failure');
          return record(entry);
        });

      const response = await shop.owner.post(
        `/api/parts/${part.id}/receipts`,
        receipt(),
      );
      spy.mockRestore();

      expect(response.status).toBe(500);
      expect(calls).toBe(failing);
      expect(await written(part.id)).toEqual(before);
    },
  );
});

// RECEIPT only adds, so the rest of the entry point is tested where later movement
// types call it.
describe('moving stock between levels', () => {
  afterEach(() => expectStockToBalance(app, shop.id));

  const inShop = <T>(work: () => Promise<T>) =>
    app.get(DatabaseService).runInShopTransaction(shop.id, work);

  const move = (movement: Omit<StockMove, 'actorUserId'>) =>
    inShop(() =>
      app
        .get(StockLedgerService)
        .move({ ...movement, actorUserId: shop.ownerId }),
    );

  const inspectPass = (partId: string, quantity: number) =>
    move({
      type: 'INSPECT_PASS',
      partId,
      from: 'QUARANTINE',
      to: 'AVAILABLE',
      quantity,
    });

  it('takes from one level and adds to the other', async () => {
    const part = await createPart();
    await receive(part.id, { to: 'QUARANTINE', quantity: 3 });

    await inspectPass(part.id, 2);

    expect((await written(part.id)).level).toMatchObject({
      available: 2,
      quarantine: 1,
    });
    expect((await history(`?partId=${part.id}`)).items[0]).toMatchObject({
      type: 'INSPECT_PASS',
      from: 'QUARANTINE',
      to: 'AVAILABLE',
      quantity: 2,
    });
  });

  it('refuses more than the source level holds with 409, changing nothing', async () => {
    const part = await createPart();
    await receive(part.id, { to: 'QUARANTINE', quantity: 1 });
    const before = await written(part.id);

    await expect(inspectPass(part.id, 2)).rejects.toMatchObject({
      status: 409,
      response: { code: 'INSUFFICIENT_STOCK' },
    });

    expect(await written(part.id)).toEqual(before);
  });

  it('gives the last unit to one of two requests at once', async () => {
    const part = await createPart();
    await receive(part.id, { to: 'QUARANTINE', quantity: 1 });

    const results = await Promise.allSettled([
      inspectPass(part.id, 1),
      inspectPass(part.id, 1),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect((await written(part.id)).level).toMatchObject({
      available: 1,
      quarantine: 0,
    });
  });

  it('undoes every move when the caller fails afterwards', async () => {
    const part = await createPart();
    await receive(part.id, { to: 'QUARANTINE', quantity: 1 });
    const before = await written(part.id);
    const ledger = app.get(StockLedgerService);

    await expect(
      inShop(async () => {
        await ledger.move({
          type: 'SCRAP',
          partId: part.id,
          from: 'QUARANTINE',
          to: 'EXTERNAL',
          quantity: 1,
          reason: 'แตก',
          actorUserId: shop.ownerId,
        });
        throw new Error('the caller fails');
      }),
    ).rejects.toThrow('the caller fails');

    expect(await written(part.id)).toEqual(before);
  });

  it("does not move another Shop's stock", async () => {
    const part = await createPart();
    await receive(part.id, { to: 'QUARANTINE', quantity: 1 });
    const before = await written(part.id);

    await expect(
      app.get(DatabaseService).runInShopTransaction(other.id, () =>
        app.get(StockLedgerService).move({
          type: 'INSPECT_PASS',
          partId: part.id,
          from: 'QUARANTINE',
          to: 'AVAILABLE',
          quantity: 1,
          actorUserId: other.ownerId,
        }),
      ),
    ).rejects.toMatchObject({ status: 404 });

    expect(await written(part.id)).toEqual(before);
  });
});

describe('Stock Movement history', () => {
  it('lists the newest first, with the Part and who did it', async () => {
    const part = await createPart();
    await receive(part.id, { quantity: 1, unitCostSatang: 100 });
    await receive(part.id, { quantity: 2, unitCostSatang: 200 });

    const page = await history(`?partId=${part.id}`);

    expect(page).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    expect(page.items[0]).toEqual({
      id: expect.any(String),
      part: { id: part.id, name: part.name },
      type: 'RECEIPT',
      from: 'EXTERNAL',
      to: 'AVAILABLE',
      quantity: 2,
      unitCostSatang: 200,
      workOrderId: null,
      defectReason: null,
      vendorAction: null,
      reason: null,
      actor: 'Owner',
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    });
    expect(page.items[1]).toMatchObject({ quantity: 1, unitCostSatang: 100 });
  });

  it('comes a page at a time, and holds every Part unless one is asked for', async () => {
    const part = await createPart();
    const another = await createPart();
    for (let quantity = 1; quantity <= 21; quantity += 1) {
      await receive(part.id, { quantity });
    }
    await receive(another.id);

    const second = await history(`?partId=${part.id}&page=2`);
    expect(second.total).toBe(21);
    expect(second.items.map((item) => item.quantity)).toEqual([1]);

    const everything = await history('');
    expect(everything.total).toBeGreaterThanOrEqual(22);
    expect(everything.items).toHaveLength(20);
    expect(everything.items[0].part.id).toBe(another.id);
  });

  it.each(['?page=0', '?partId=screen'])('refuses %s', async (query) => {
    const response = await shop.owner.get(`/api/stock-movements${query}`);

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION');
  });
});

describe('stock of another Shop', () => {
  it('can be neither received nor read', async () => {
    const part = await createPart();
    await receive(part.id);
    const before = await written(part.id);

    const response = await other.owner.post(
      `/api/parts/${part.id}/receipts`,
      receipt(),
    );

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
    expect(await written(part.id)).toEqual(before);
    expect((await history(`?partId=${part.id}`, other.owner)).total).toBe(0);
    expect((await history('', other.owner)).total).toBe(0);
    await expectStockToBalance(app, other.id);
  });
});

describe('who may receive stock and read its history', () => {
  const REFUSED = { anonymous: 401, customer: 403 };
  const MATRIX: [string, Record<ActorName, number>][] = [
    ['receive', { ...REFUSED, owner: 201, receptionist: 403, technician: 403 }],
    [
      'read history',
      { ...REFUSED, owner: 200, receptionist: 403, technician: 403 },
    ],
  ];

  it.each(
    MATRIX.flatMap(([action, expected]) =>
      ACTORS.map((actor) => [action, actor, expected[actor]] as const),
    ),
  )('%s as %s → %i', async (action, actor, status) => {
    const part = await createPart();

    const response =
      action === 'receive'
        ? await browsers[actor].post(
            `/api/parts/${part.id}/receipts`,
            receipt(),
          )
        : await browsers[actor].get('/api/stock-movements');

    expect(response.status).toBe(status);
  });
});

describe('checking levels against Stock Movements', () => {
  it('names each Part and bucket that disagrees, and nothing else', async () => {
    const elsewhere = await signUpShop(app);
    const added = await elsewhere.owner.post('/api/parts', {
      name: 'จอ',
      unitCostSatang: 1,
      unitPriceSatang: 2,
    });
    const partId = added.body.id as string;
    await elsewhere.owner.post(`/api/parts/${partId}/receipts`, receipt());
    await expectStockToBalance(app, elsewhere.id);

    await admin.query(
      `UPDATE stock_levels SET available = 5, at_vendor = 1
        WHERE shop_id = $1 AND part_id = $2`,
      [elsewhere.id, partId],
    );

    expect(await stockMismatches(app, elsewhere.id)).toEqual([
      { partId, bucket: 'AT_VENDOR', level: 1, movements: 0 },
      { partId, bucket: 'AVAILABLE', level: 5, movements: 3 },
    ]);
    await expectStockToBalance(app, shop.id);
  });
});
