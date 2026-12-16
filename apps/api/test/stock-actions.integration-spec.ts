import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Part, StockMovementPage } from '@repairflow/contracts';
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

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let other: TestShop;
const browsers = {} as Record<
  'owner' | 'receptionist' | 'technician' | 'customer' | 'anonymous',
  Browser
>;

beforeAll(async () => {
  app = await createApp();
  shop = await signUpShop(app);
  other = await signUpShop(app);
  admin = await adminClient();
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

afterEach(async () => {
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

async function received(partId: string, quantity: number, to = 'AVAILABLE') {
  const response = await shop.owner.post(`/api/parts/${partId}/receipts`, {
    quantity,
    to,
    unitCostSatang: 130_000,
  });
  expect(response.status).toBe(201);
}

const act = (partId: string, action: object, browser = shop.owner) =>
  browser.post(`/api/parts/${partId}/movements`, action);

async function history(partId: string) {
  const response = await shop.owner.get(
    `/api/stock-movements?partId=${partId}`,
  );
  expect(response.status).toBe(200);
  return response.body as StockMovementPage;
}

const levels = (change: Partial<Part['stock']>) => ({
  available: 0,
  reserved: 0,
  quarantine: 0,
  defective: 0,
  atVendor: 0,
  ...change,
});

describe('MARK_DEFECTIVE from the shelf', () => {
  it.each(['STORE_DAMAGE', 'DOA'])(
    'moves Available to Quarantine as %s, at the Part unit cost',
    async (defectReason) => {
      const part = await createPart();
      await received(part.id, 3);

      const response = await act(part.id, {
        type: 'MARK_DEFECTIVE',
        quantity: 2,
        defectReason,
      });

      expect(response.status).toBe(201);
      expect(response.body.stock).toEqual(
        levels({ available: 1, quarantine: 2 }),
      );
      expect((await history(part.id)).items[0]).toMatchObject({
        type: 'MARK_DEFECTIVE',
        from: 'AVAILABLE',
        to: 'QUARANTINE',
        quantity: 2,
        defectReason,
        // What the RECEIPT paid, not what the Part was added with.
        unitCostSatang: 130_000,
        workOrderId: null,
      });
    },
  );
});

async function stockOf(partId: string) {
  const response = await shop.owner.get('/api/parts');
  return (response.body as Part[]).find((part) => part.id === partId)!.stock;
}

/** A Part holding `quantity` in the level. */
async function stocked(
  level: 'AVAILABLE' | 'QUARANTINE' | 'DEFECTIVE' | 'AT_VENDOR',
  quantity: number,
) {
  const part = await createPart();
  await received(
    part.id,
    quantity,
    level === 'AVAILABLE' ? 'AVAILABLE' : 'QUARANTINE',
  );
  if (level === 'DEFECTIVE' || level === 'AT_VENDOR') {
    const failed = await act(part.id, { type: 'INSPECT_FAIL', quantity });
    expect(failed.status).toBe(201);
  }
  if (level === 'AT_VENDOR') {
    const sent = await act(part.id, { ...send, quantity });
    expect(sent.status).toBe(201);
  }
  return part;
}

const send = {
  type: 'VENDOR_SEND',
  vendorAction: 'REPAIR',
  reason: 'ร้านอะไหล่ A ใบส่ง 42',
} as const;
const resolve = {
  type: 'VENDOR_RESOLVE',
  vendorAction: 'REPAIRED',
  reason: 'ร้านอะไหล่ A ใบส่ง 42',
} as const;

// Each way through the Actions, from a level holding 3.
const WAYS = [
  {
    name: 'MARK_DEFECTIVE',
    action: { type: 'MARK_DEFECTIVE', defectReason: 'STORE_DAMAGE' },
    from: 'AVAILABLE',
    to: 'QUARANTINE',
    after: { available: 1, quarantine: 2 },
    reason: null,
  },
  {
    name: 'INSPECT_PASS',
    action: { type: 'INSPECT_PASS' },
    from: 'QUARANTINE',
    to: 'AVAILABLE',
    after: { quarantine: 1, available: 2 },
    reason: null,
  },
  {
    name: 'INSPECT_FAIL',
    action: { type: 'INSPECT_FAIL' },
    from: 'QUARANTINE',
    to: 'DEFECTIVE',
    after: { quarantine: 1, defective: 2 },
    reason: null,
  },
  {
    name: 'SCRAP from Quarantine',
    action: { type: 'SCRAP', from: 'QUARANTINE', reason: 'แตก' },
    from: 'QUARANTINE',
    to: 'EXTERNAL',
    after: { quarantine: 1 },
    reason: 'แตก',
  },
  {
    name: 'SCRAP from Defective',
    action: { type: 'SCRAP', from: 'DEFECTIVE', reason: 'ซ่อมไม่ได้' },
    from: 'DEFECTIVE',
    to: 'EXTERNAL',
    after: { defective: 1 },
    reason: 'ซ่อมไม่ได้',
  },
  {
    name: 'COUNT_ADJUST down',
    action: { type: 'COUNT_ADJUST', direction: 'DECREASE', reason: 'ของหาย' },
    from: 'AVAILABLE',
    to: 'EXTERNAL',
    after: { available: 1 },
    reason: 'ของหาย',
  },
  ...(['RETURN', 'REPAIR'] as const).map((vendorAction) => ({
    name: `VENDOR_SEND to ${vendorAction}`,
    action: { ...send, vendorAction },
    from: 'DEFECTIVE' as const,
    to: 'AT_VENDOR' as const,
    after: { defective: 1, atVendor: 2 },
    reason: send.reason,
  })),
  ...(['REPLACED', 'REPAIRED'] as const).map((vendorAction) => ({
    name: `VENDOR_RESOLVE as ${vendorAction}`,
    action: { ...resolve, vendorAction },
    from: 'AT_VENDOR' as const,
    to: 'AVAILABLE' as const,
    after: { atVendor: 1, available: 2 },
    reason: resolve.reason,
  })),
  {
    name: 'VENDOR_RESOLVE as CREDIT',
    action: { ...resolve, vendorAction: 'CREDIT' },
    from: 'AT_VENDOR',
    to: 'EXTERNAL',
    after: { atVendor: 1 },
    reason: resolve.reason,
  },
] as const;

describe.each(WAYS)('$name', ({ action, from, to, after, reason }) => {
  it(`moves ${from} to ${to} and records who did it`, async () => {
    const part = await stocked(from, 3);

    const response = await act(part.id, { ...action, quantity: 2 });

    expect(response.status).toBe(201);
    expect(response.body.stock).toEqual(levels(after));
    expect((await history(part.id)).items[0]).toMatchObject({
      type: action.type,
      from,
      to,
      quantity: 2,
      vendorAction: 'vendorAction' in action ? action.vendorAction : null,
      reason,
      actor: 'Owner',
    });
  });

  it(`refuses more than ${from} holds with 409, changing nothing`, async () => {
    const part = await stocked(from, 1);
    const before = await history(part.id);
    const levelsBefore = await stockOf(part.id);

    const response = await act(part.id, { ...action, quantity: 2 });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('INSUFFICIENT_STOCK');
    expect(await stockOf(part.id)).toEqual(levelsBefore);
    expect((await history(part.id)).total).toBe(before.total);
  });
});

describe('COUNT_ADJUST up', () => {
  it('adds to Available from outside the Shop', async () => {
    const part = await createPart();

    const response = await act(part.id, {
      type: 'COUNT_ADJUST',
      direction: 'INCREASE',
      quantity: 4,
      reason: 'นับเจอเพิ่ม',
    });

    expect(response.status).toBe(201);
    expect(response.body.stock).toEqual(levels({ available: 4 }));
    expect((await history(part.id)).items[0]).toMatchObject({
      type: 'COUNT_ADJUST',
      from: 'EXTERNAL',
      to: 'AVAILABLE',
      reason: 'นับเจอเพิ่ม',
    });
  });
});

describe('what an Action must say', () => {
  const adjust = { type: 'COUNT_ADJUST', quantity: 1, direction: 'INCREASE' };
  const scrap = { type: 'SCRAP', quantity: 1, from: 'QUARANTINE' };
  const defect = { type: 'MARK_DEFECTIVE', quantity: 1 };
  const sent = { ...send, quantity: 1 };
  const resolved = { ...resolve, quantity: 1 };

  it.each([
    ['a defect without its kind', defect],
    [
      'Repair Damage on the shelf',
      { ...defect, defectReason: 'REPAIR_DAMAGE' },
    ],
    ['Scrap without a reason', scrap],
    ['Scrap with a blank reason', { ...scrap, reason: '   ' }],
    ['Scrap of the shelf', { ...scrap, from: 'AVAILABLE', reason: 'แตก' }],
    ['an adjustment without a reason', adjust],
    [
      'an adjustment without a direction',
      { ...adjust, direction: undefined, reason: 'นับ' },
    ],
    ['a send without saying what for', { ...sent, vendorAction: undefined }],
    ['a send that is already resolved', { ...sent, vendorAction: 'REPAIRED' }],
    [
      'a resolution without an outcome',
      { ...resolved, vendorAction: undefined },
    ],
    ['a resolution that is a send', { ...resolved, vendorAction: 'RETURN' }],
    ['a send naming no Vendor', { ...sent, reason: undefined }],
    ['a resolution with a blank reference', { ...resolved, reason: '   ' }],
    ['no quantity', { type: 'INSPECT_PASS', quantity: 0 }],
    ['half a Part', { type: 'INSPECT_PASS', quantity: 0.5 }],
    ['a movement that is not an Action', { type: 'ISSUE', quantity: 1 }],
  ])('refuses %s', async (_case, action) => {
    const part = await createPart();

    const response = await act(part.id, action);

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION');
    expect((await history(part.id)).total).toBe(0);
  });
});

describe('the queue', () => {
  const inShop = <T>(work: () => Promise<T>) =>
    app.get(DatabaseService).runInShopTransaction(shop.id, work);

  /** A Work Order waiting for `quantity` of the Part. No route reserves yet. */
  async function waitingFor(partId: string, quantity: number) {
    const order = await shop.owner.post('/api/work-orders', {
      customer: { name: 'สมชาย' },
      device: { model: 'iPhone 13' },
      problemDescription: 'จอไม่ติด',
    });
    expect(order.status).toBe(201);
    const from = await quoted(admin, shop.id, order.body.id, [
      { partId, quantity },
    ]);
    await inShop(() =>
      app.get(InventoryService).reserve(shop.ownerId, order.body.id, from),
    );
  }

  it.each([
    ['INSPECT_PASS', 'QUARANTINE', { type: 'INSPECT_PASS' }],
    [
      'COUNT_ADJUST up',
      'QUARANTINE',
      { type: 'COUNT_ADJUST', direction: 'INCREASE', reason: 'นับเจอเพิ่ม' },
    ],
    ['a replacement', 'AT_VENDOR', { ...resolve, vendorAction: 'REPLACED' }],
    ['a repair', 'AT_VENDOR', resolve],
  ] as const)(
    'gets what %s puts on the shelf',
    async (_name, level, action) => {
      const part = await stocked(level, 3);
      await waitingFor(part.id, 2);

      const response = await act(part.id, { ...action, quantity: 3 });

      expect(response.status).toBe(201);
      expect(response.body.stock).toMatchObject({ available: 1, reserved: 2 });
      expect((await history(part.id)).items[0]).toMatchObject({
        type: 'RESERVE',
        quantity: 2,
      });
    },
  );

  it('keeps waiting when the Vendor gives only a credit', async () => {
    const part = await stocked('AT_VENDOR', 3);
    await waitingFor(part.id, 2);

    const response = await act(part.id, {
      ...resolve,
      vendorAction: 'CREDIT',
      quantity: 3,
    });

    expect(response.status).toBe(201);
    expect(response.body.stock).toEqual(levels({}));
  });
});

const ACTIONS = [
  { type: 'MARK_DEFECTIVE', quantity: 1, defectReason: 'DOA' },
  { type: 'INSPECT_PASS', quantity: 1 },
  { type: 'INSPECT_FAIL', quantity: 1 },
  { type: 'SCRAP', quantity: 1, from: 'QUARANTINE', reason: 'แตก' },
  { type: 'COUNT_ADJUST', quantity: 1, direction: 'DECREASE', reason: 'หาย' },
  { ...send, quantity: 1 },
  { ...resolve, quantity: 1 },
];

const READY = { available: 1, quarantine: 1, defective: 1, atVendor: 1 };
/** The movements `ready` takes to get there. */
const READY_MOVEMENTS = 6;

/** A Part with one in each level an Action takes from, so every Action can run. */
async function ready() {
  const part = await stocked('AT_VENDOR', 1);
  await received(part.id, 1);
  await received(part.id, 2, 'QUARANTINE');
  const failed = await act(part.id, { type: 'INSPECT_FAIL', quantity: 1 });
  expect(failed.status).toBe(201);
  expect(await stockOf(part.id)).toEqual(levels(READY));
  return part;
}

describe.each(ACTIONS)('who may $type', (action) => {
  it.each([
    ['owner', 201],
    ['receptionist', 403],
    ['technician', 403],
    ['customer', 403],
    ['anonymous', 401],
  ] as const)('as %s → %i', async (actor, status) => {
    const part = await ready();

    const response = await act(part.id, action, browsers[actor]);

    expect(response.status).toBe(status);
    expect((await history(part.id)).total).toBe(
      status === 201 ? READY_MOVEMENTS + 1 : READY_MOVEMENTS,
    );
  });

  it('is not open to another Shop, which finds no such Part', async () => {
    const part = await ready();

    const response = await act(part.id, action, other.owner);

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
    expect(await stockOf(part.id)).toEqual(levels(READY));
    expect((await history(part.id)).total).toBe(READY_MOVEMENTS);
  });
});
