import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { QueuedPartRequest } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../src/database/database.service.js';
import { InventoryService } from '../src/inventory/inventory.service.js';
import { PartQueueService } from '../src/inventory/part-queue.service.js';
import { StockLedgerService } from '../src/inventory/stock-ledger.service.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  expectStockToBalance,
  holdOpen,
  signUpShop,
  type TestShop,
  untilStockIsAwaited,
  quoted,
} from './support.js';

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

async function createPart(
  name = `จอ ${randomUUID().slice(0, 8)}`,
  { owner }: TestShop = shop,
) {
  const response = await owner.post('/api/parts', {
    name,
    unitCostSatang: 120_000,
    unitPriceSatang: 250_000,
  });
  expect(response.status).toBe(201);
  return response.body as { id: string; name: string };
}

async function createWorkOrder({ owner }: TestShop = shop) {
  const response = await owner.post('/api/work-orders', {
    customer: { name: 'สมชาย' },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(response.status).toBe(201);
  return response.body as { id: string; number: number };
}

// No route reserves until Approval (Sprint 4), so the queue is filled by the service.
const reserve = async (
  workOrderId: string,
  partId: string,
  quantity: number,
  { id, ownerId }: TestShop = shop,
) => {
  const from = await quoted(admin, id, workOrderId, [{ partId, quantity }]);
  return app
    .get(DatabaseService)
    .runInShopTransaction(id, () =>
      app.get(InventoryService).reserve(ownerId, workOrderId, from),
    );
};

async function received(partId: string, quantity: number) {
  const response = await shop.owner.post(`/api/parts/${partId}/receipts`, {
    quantity,
    to: 'AVAILABLE',
    unitCostSatang: 130_000,
  });
  expect(response.status).toBe(201);
}

/** Queues one request per quantity, each for its own Work Order, in that order. */
async function queueFor(partId: string, quantities: number[]) {
  const orders = [];
  for (const quantity of quantities) {
    const order = await createWorkOrder();
    await reserve(order.id, partId, quantity);
    orders.push(order);
  }
  return orders;
}

async function queue(of: TestShop = shop): Promise<QueuedPartRequest[]> {
  const response = await of.owner.get('/api/part-requests');
  expect(response.status).toBe(200);
  return response.body;
}

const queueOf = async (partId: string) =>
  (await queue()).filter((request) => request.part.id === partId);

describe('reading the queue', () => {
  it('lists what each Part is still short, head first', async () => {
    const part = await createPart();
    await received(part.id, 1);
    const [first, second] = await queueFor(part.id, [3, 1]);

    expect(await queueOf(part.id)).toEqual([
      {
        id: expect.any(String),
        part: { id: part.id, name: part.name },
        workOrder: { id: first.id, number: first.number },
        quantity: 2,
        requestedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      },
      expect.objectContaining({
        workOrder: { id: second.id, number: second.number },
        quantity: 1,
      }),
    ]);

    await received(part.id, 1);

    expect(await queueOf(part.id)).toMatchObject([
      { workOrder: { number: first.number }, quantity: 1 },
      { workOrder: { number: second.number }, quantity: 1 },
    ]);

    await received(part.id, 1);

    expect(await queueOf(part.id)).toMatchObject([
      { workOrder: { number: second.number } },
    ]);
  });

  it('keeps each Part together, by name', async () => {
    const mark = randomUUID().slice(0, 8);
    const screen = await createPart(`screen ${mark}`);
    const battery = await createPart(`Battery ${mark}`);
    await queueFor(screen.id, [1]);
    await queueFor(battery.id, [1]);
    await queueFor(screen.id, [1]);

    const mine = (await queue()).filter((one) => one.part.name.endsWith(mark));

    expect(mine.map((one) => one.part.name)).toEqual([
      battery.name,
      screen.name,
      screen.name,
    ]);
  });
});

async function requestOf(partId: string, order: { number: number }) {
  const found = (await queueOf(partId)).find(
    (one) => one.workOrder.number === order.number,
  );
  return found!.id;
}

const move = (id: string, direction: string, browser = shop.owner) =>
  browser.post(`/api/part-requests/${id}/move`, { direction });

async function moved(id: string, direction: 'UP' | 'DOWN') {
  const response = await move(id, direction);
  expect(response.status).toBe(204);
}

const orderOf = async (partId: string) =>
  (await queueOf(partId)).map((one) => one.workOrder.number);

describe('ordering the queue', () => {
  it('gives the next RECEIPT to whoever was moved to the head', async () => {
    const part = await createPart();
    const [first, second, third] = await queueFor(part.id, [1, 1, 1]);

    await moved(await requestOf(part.id, third), 'UP');
    expect(await orderOf(part.id)).toEqual([
      first.number,
      third.number,
      second.number,
    ]);
    await moved(await requestOf(part.id, first), 'DOWN');
    expect(await orderOf(part.id)).toEqual([
      third.number,
      first.number,
      second.number,
    ]);

    await received(part.id, 2);

    expect(await orderOf(part.id)).toEqual([second.number]);
  });
});

const auditOf = async (requestId: string) => {
  const { rows } = await admin.query(
    `SELECT action, actor_user_id, details FROM audit_logs
      WHERE shop_id = $1 AND entity_type = 'part_request' AND entity_id = $2
      ORDER BY created_at`,
    [shop.id, requestId],
  );
  return rows;
};

describe('a move', () => {
  it('is written to the Audit Log', async () => {
    const part = await createPart();
    const [first, second] = await queueFor(part.id, [1, 1]);
    const ahead = await requestOf(part.id, first);
    const behind = await requestOf(part.id, second);

    await moved(behind, 'UP');

    expect(await auditOf(behind)).toEqual([
      {
        action: 'part_request.moved',
        actor_user_id: shop.ownerId,
        details: {
          partId: part.id,
          direction: 'UP',
          from: 2,
          to: 1,
          swappedWith: ahead,
        },
      },
    ]);
  });

  it('does nothing past either end of the queue', async () => {
    const part = await createPart();
    const [first, second] = await queueFor(part.id, [1, 1]);
    const head = await requestOf(part.id, first);
    const tail = await requestOf(part.id, second);

    await moved(head, 'UP');
    await moved(tail, 'DOWN');

    expect(await orderOf(part.id)).toEqual([first.number, second.number]);
    expect(await auditOf(head)).toEqual([]);
    expect(await auditOf(tail)).toEqual([]);
  });

  it("stays within its own Part's queue", async () => {
    const screen = await createPart();
    const battery = await createPart();
    const [waiting] = await queueFor(screen.id, [1]);
    const [only] = await queueFor(battery.id, [1]);

    await moved(await requestOf(battery.id, only), 'UP');

    expect(await orderOf(screen.id)).toEqual([waiting.number]);
    expect(await orderOf(battery.id)).toEqual([only.number]);
  });

  it('is refused for a request that has stopped waiting', async () => {
    const part = await createPart();
    const [first, second] = await queueFor(part.id, [1, 1]);
    const served = await requestOf(part.id, first);
    await received(part.id, 1);

    const response = await move(served, 'DOWN');

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PART_REQUEST_NOT_QUEUED');
    expect(await orderOf(part.id)).toEqual([second.number]);
  });

  it.each([
    ['an unknown request', () => randomUUID(), 'UP', 404],
    ['an id that is not one', () => 'first', 'UP', 400],
    ['no such direction', () => randomUUID(), 'TOP', 400],
  ])('is refused for %s', async (_, id, direction, status) => {
    expect((await move(id(), direction)).status).toBe(status);
  });
});

describe('the queue of another Shop', () => {
  it('is not listed, and cannot be moved', async () => {
    const part = await createPart();
    const [first, second] = await queueFor(part.id, [1, 1]);
    const tail = await requestOf(part.id, second);

    expect(await queue(other)).toEqual([]);
    expect((await move(tail, 'UP', other.owner)).status).toBe(404);

    expect(await orderOf(part.id)).toEqual([first.number, second.number]);
    expect(await auditOf(tail)).toEqual([]);
  });
});

describe('who may see and order the queue', () => {
  const browsers: Record<string, Browser> = {};
  let id: string;

  beforeAll(async () => {
    browsers.owner = shop.owner;
    browsers.receptionist = (await addStaff(app, shop, 'RECEPTIONIST')).browser;
    browsers.technician = (await addStaff(app, shop, 'TECHNICIAN')).browser;
    browsers.customer = await customerBrowser(app, admin, shop);
    browsers.anonymous = new Browser(app);
    const part = await createPart();
    const [order] = await queueFor(part.id, [1]);
    id = await requestOf(part.id, order);
  });

  const REFUSED = { receptionist: 403, technician: 403, customer: 403 };
  const MATRIX = [
    ['read', { ...REFUSED, owner: 200, anonymous: 401 }],
    ['move', { ...REFUSED, owner: 204, anonymous: 401 }],
  ] as const;

  it.each(
    MATRIX.flatMap(([action, allowed]) =>
      Object.entries(allowed).map(
        ([actor, status]) => [action, actor, status] as const,
      ),
    ),
  )('%s as %s: %i', async (action, actor, status) => {
    const response =
      action === 'read'
        ? await browsers[actor].get('/api/part-requests')
        : await move(id, 'UP', browsers[actor]);

    expect(response.status).toBe(status);
  });
});

describe('a move while stock arrives', () => {
  const moveUp = (id: string) =>
    app.get(PartQueueService).move(
      {
        userId: shop.ownerId,
        sessionId: randomUUID(),
        role: 'OWNER',
        customerId: null,
        shopTimezone: 'Asia/Bangkok',
      },
      id,
      { direction: 'UP' },
    );

  it('is what a RECEIPT arriving meanwhile allocates by', async () => {
    const part = await createPart();
    const [first, second] = await queueFor(part.id, [1, 1]);
    const tail = await requestOf(part.id, second);

    const holding = await holdOpen(app, shop.id, () => moveUp(tail));
    const arriving = received(part.id, 1);
    await untilStockIsAwaited(admin);
    await holding.commit();
    await arriving;

    expect(await orderOf(part.id)).toEqual([first.number]);
  });

  it('waits for a RECEIPT and moves in the queue it leaves', async () => {
    const part = await createPart();
    const [, second, third] = await queueFor(part.id, [1, 1, 1]);
    const middle = await requestOf(part.id, second);

    // The RECEIPT takes the head off, which puts the middle one at the head.
    const holding = await holdOpen(app, shop.id, () =>
      app.get(StockLedgerService).move({
        type: 'RECEIPT',
        partId: part.id,
        from: 'EXTERNAL',
        to: 'AVAILABLE',
        quantity: 1,
        unitCostSatang: 130_000,
        actorUserId: shop.ownerId,
      }),
    );
    const moving = app
      .get(DatabaseService)
      .runInShopTransaction(shop.id, () => moveUp(middle));
    await untilStockIsAwaited(admin);
    await holding.commit();
    await moving;

    expect(await orderOf(part.id)).toEqual([second.number, third.number]);
    expect(await auditOf(middle)).toEqual([]);
  });
});
