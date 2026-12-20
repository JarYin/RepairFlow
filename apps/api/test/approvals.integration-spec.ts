import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Quotation } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { InventoryService } from '../src/inventory/inventory.service.js';
import { StockLedgerService } from '../src/inventory/stock-ledger.service.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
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

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let other: TestShop;
let technicianId: string;
const ACTORS = [
  'owner',
  'receptionist',
  'technician', // assigned to the Work Order
  'otherTechnician',
  'customer',
  'otherShop', // the Owner of another Shop
  'anonymous',
] as const;
const browsers = {} as Record<(typeof ACTORS)[number], Browser>;

const quotationsOf = (id: string) => `/api/work-orders/${id}/quotations`;
const approvalOf = (workOrderId: string, quotationId: string) =>
  `${quotationsOf(workOrderId)}/${quotationId}/approval`;

/** A Work Order being diagnosed, assigned to the technician. */
async function diagnosing(): Promise<string> {
  const created = await shop.owner.post('/api/work-orders', {
    customer: { name: 'สมชาย', phone: '0812345678' },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(created.status).toBe(201);
  const id: string = created.body.id;
  await admin.query(
    `UPDATE work_orders SET status = 'DIAGNOSING', technician_user_id = $1
      WHERE shop_id = $2 AND id = $3`,
    [technicianId, shop.id, id],
  );
  return id;
}

/** A Part with this many Available. */
async function stocked(available: number): Promise<string> {
  const created = await shop.owner.post('/api/parts', {
    name: `อะไหล่ ${randomUUID()}`,
    unitCostSatang: 100,
    unitPriceSatang: 200,
  });
  expect(created.status).toBe(201);
  const id: string = created.body.id;
  if (available > 0) {
    const received = await shop.owner.post(`/api/parts/${id}/receipts`, {
      quantity: available,
      to: 'AVAILABLE',
      unitCostSatang: 100,
    });
    expect(received.status).toBe(201);
  }
  return id;
}

const labor = {
  kind: 'LABOR',
  description: 'ค่าแรง',
  quantity: 1,
  unitPriceSatang: 80_000,
};

const part = (partId: string, quantity = 1) => ({
  kind: 'PART',
  partId,
  quantity,
});

/** Sends a Quotation and gives back the new one. */
async function send(
  workOrderId: string,
  items: object[] = [labor],
): Promise<Quotation> {
  const response = await shop.owner.post(quotationsOf(workOrderId), {
    items,
    expiresOn: '2099-01-31',
  });
  expect(response.status).toBe(201);
  return response.body[0];
}

const detailOf = async (id: string) =>
  (await shop.owner.get(`/api/work-orders/${id}`)).body;
const quotationsIn = async (id: string): Promise<Quotation[]> =>
  (await shop.owner.get(quotationsOf(id))).body;
const partsOf = async (id: string) =>
  (await shop.owner.get(`/api/work-orders/${id}/parts`)).body;
const stockOf = async (partId: string) =>
  (await shop.owner.get('/api/parts')).body.find(
    (one: { id: string }) => one.id === partId,
  ).stock;

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shop = await signUpShop(app);
  other = await signUpShop(app);
  const technician = await addStaff(app, shop, 'TECHNICIAN');
  technicianId = technician.id;
  Object.assign(browsers, {
    owner: shop.owner,
    receptionist: (await addStaff(app, shop, 'RECEPTIONIST')).browser,
    technician: technician.browser,
    otherTechnician: (await addStaff(app, shop, 'TECHNICIAN')).browser,
    customer: await customerBrowser(app, admin, shop),
    otherShop: other.owner,
    anonymous: new Browser(app),
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await expectStockToBalance(app, shop.id);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

const rejectionOf = (workOrderId: string, quotationId: string) =>
  `${quotationsOf(workOrderId)}/${quotationId}/rejection`;

const byPhone = { channel: 'PHONE' };

const approve = (
  workOrderId: string,
  quotationId: string,
  key: string = randomUUID(),
) =>
  shop.owner.send('post', approvalOf(workOrderId, quotationId), byPhone, {
    'idempotency-key': key,
  });

const reject = (workOrderId: string, quotationId: string) =>
  shop.owner.post(rejectionOf(workOrderId, quotationId), byPhone);

/** Everything an answer could change, for one Work Order and the whole Shop. */
async function everything(workOrderId: string) {
  const detail = await detailOf(workOrderId);
  const { rows } = await admin.query(
    `SELECT (SELECT count(*)::int FROM reservations WHERE shop_id = $1) AS reservations,
            (SELECT count(*)::int FROM part_requests WHERE shop_id = $1) AS requests,
            (SELECT count(*)::int FROM stock_movements WHERE shop_id = $1) AS movements,
            (SELECT count(*)::int FROM approvals WHERE shop_id = $1) AS approvals,
            (SELECT count(*)::int FROM audit_logs WHERE shop_id = $1) AS audit,
            (SELECT count(*)::int FROM notifications WHERE shop_id = $1) AS notifications,
            (SELECT count(*)::int FROM idempotency_keys WHERE shop_id = $1) AS keys`,
    [shop.id],
  );
  return {
    status: detail.status,
    history: detail.history.length,
    quotations: await quotationsIn(workOrderId),
    ...rows[0],
  };
}

/** A Work Order waiting for the answer to one Quotation of this many Parts. */
async function waiting(available = 1, quantity = 1) {
  const id = await diagnosing();
  const partId = await stocked(available);
  const sent = await send(id, [labor, part(partId, quantity)]);
  return { id, partId, quotationId: sent.id };
}

const expire = (quotationId: string) =>
  admin.query(
    `UPDATE quotations SET expires_at = now() - interval '1 minute' WHERE id = $1`,
    [quotationId],
  );

describe('a Staff-recorded Approval (AC-13, AC-15)', () => {
  it('reserves every Part and starts the repair', async () => {
    const id = await diagnosing();
    const screen = await stocked(3);
    const sent = await send(id, [labor, part(screen, 2)]);

    const response = await browsers.receptionist.post(approvalOf(id, sent.id), {
      channel: 'PHONE',
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual([
      expect.objectContaining({
        id: sent.id,
        status: 'APPROVED',
        decision: {
          channel: 'PHONE',
          decidedBy: 'สมชาย',
          recordedBy: expect.stringMatching(/^receptionist-/),
          decidedAt: expect.any(String),
        },
      }),
    ]);
    expect(await quotationsIn(id)).toEqual(response.body);
    expect((await detailOf(id)).status).toBe('IN_PROGRESS');
    expect((await partsOf(id)).reservations).toEqual([
      expect.objectContaining({
        part: expect.objectContaining({ id: screen }),
        quantity: 2,
      }),
    ]);
    expect(await stockOf(screen)).toMatchObject({ available: 1, reserved: 2 });
  });

  it('starts the repair at once when there is no Part to reserve', async () => {
    const id = await diagnosing();
    const sent = await send(id);

    const response = await approve(id, sent.id);

    expect(response.status).toBe(201);
    expect((await detailOf(id)).status).toBe('IN_PROGRESS');
  });
});

describe('Parts that are short (AC-16)', () => {
  it('reserves what there is, queues the rest and waits for it', async () => {
    const { id, partId, quotationId } = await waiting(1, 3);

    const response = await approve(id, quotationId);

    expect(response.status).toBe(201);
    expect((await detailOf(id)).status).toBe('WAITING_FOR_PARTS');
    const parts = await partsOf(id);
    expect(parts.reservations).toEqual([
      expect.objectContaining({ quantity: 1 }),
    ]);
    expect(parts.partRequests).toEqual([
      expect.objectContaining({ quantity: 2, status: 'QUEUED' }),
    ]);
    expect(await stockOf(partId)).toMatchObject({ available: 0, reserved: 1 });
    // What ticket 04 charges a cancelled repair by.
    const [{ items }] = await quotationsIn(id);
    const itemId = items.find((item) => item.kind === 'PART')!.id;
    const { rows } = await admin.query(
      `SELECT quotation_item_id FROM reservations WHERE work_order_id = $1
       UNION ALL
       SELECT quotation_item_id FROM part_requests WHERE work_order_id = $1`,
      [id],
    );
    expect(rows).toEqual([
      { quotation_item_id: itemId },
      { quotation_item_id: itemId },
    ]);
  });

  it('gives the last piece to one of two Work Orders approved at once', async () => {
    const partId = await stocked(1);
    const waitingFor = async () => {
      const id = await diagnosing();
      return { id, quotationId: (await send(id, [part(partId)])).id };
    };
    const orders = [await waitingFor(), await waitingFor()];

    const responses = await Promise.all(
      orders.map((order) => approve(order.id, order.quotationId)),
    );

    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    const statuses = await Promise.all(
      orders.map(async (order) => (await detailOf(order.id)).status),
    );
    expect(statuses.sort()).toEqual(['IN_PROGRESS', 'WAITING_FOR_PARTS']);
    const parts = await Promise.all(orders.map((order) => partsOf(order.id)));
    expect(parts.flatMap((one) => one.reservations)).toHaveLength(1);
    expect(parts.flatMap((one) => one.partRequests)).toHaveLength(1);
    expect(await stockOf(partId)).toMatchObject({ available: 0, reserved: 1 });
  });
});

describe('a Quotation that cannot be answered (AC-12, AC-17)', () => {
  type Arrange = (id: string, quotationId: string) => Promise<unknown>;
  const CASES: [string, string, Arrange][] = [
    ['has expired', 'QUOTATION_EXPIRED', (_id, q) => expire(q)],
    ['was superseded', 'QUOTATION_SUPERSEDED', (id) => send(id)],
    ['was approved', 'QUOTATION_ALREADY_ANSWERED', (id, q) => approve(id, q)],
    ['was rejected', 'QUOTATION_ALREADY_ANSWERED', (id, q) => reject(id, q)],
    [
      'is of a cancelled Work Order',
      'NOT_WAITING_FOR_APPROVAL',
      (id) =>
        shop.owner.post(`/api/work-orders/${id}/status`, {
          to: 'CANCELLED',
          reason: 'ลูกค้ายกเลิก',
        }),
    ],
  ];

  describe.each(CASES)('%s', (_case, code, arrange) => {
    it.each([
      ['approve', approve],
      ['reject', reject],
    ] as const)('refuses to %s it, changing nothing', async (_name, answer) => {
      const { id, quotationId } = await waiting();
      await arrange(id, quotationId);
      const before = await everything(id);

      const response = await answer(id, quotationId);

      expect(response.status).toBe(409);
      expect(response.body.code).toBe(code);
      expect(await everything(id)).toEqual(before);
    });
  });

  it('is not found under another Work Order', async () => {
    const first = await waiting();
    const second = await waiting();

    const response = await approve(first.id, second.quotationId);

    expect(response.status).toBe(404);
  });

  it('is not found from another Shop, even under its own Work Order', async () => {
    const { quotationId } = await waiting();
    const theirs = await other.owner.post('/api/work-orders', {
      customer: { name: 'c' },
      device: { model: 'd' },
      problemDescription: 'p',
    });

    const response = await other.owner.post(
      approvalOf(theirs.body.id, quotationId),
      byPhone,
    );

    expect(response.status).toBe(404);
  });

  it('lets only one of two Approvals made at once through', async () => {
    const { id, partId, quotationId } = await waiting(2);

    const responses = await Promise.all(
      [1, 2].map(() => approve(id, quotationId)),
    );

    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await stockOf(partId)).toMatchObject({ available: 1, reserved: 1 });
  });
});

describe('the Idempotency-Key of an Approval (AC-06)', () => {
  it('answers the same key again without reserving again', async () => {
    const { id, partId, quotationId } = await waiting(2);
    const key = randomUUID();
    const first = await approve(id, quotationId, key);
    const before = await everything(id);

    const again = await approve(id, quotationId, key);

    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(await everything(id)).toEqual(before);
    expect(await stockOf(partId)).toMatchObject({ available: 1, reserved: 1 });
  });

  it('does the work afresh for a key whose first request was refused with a 4xx', async () => {
    const { id, partId, quotationId } = await waiting(2);
    const key = randomUUID();
    await expire(quotationId);
    const refused = await approve(id, quotationId, key);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('QUOTATION_EXPIRED');
    await admin.query(
      `UPDATE quotations SET expires_at = now() + interval '1 day' WHERE id = $1`,
      [quotationId],
    );

    const again = await approve(id, quotationId, key);

    // Not the refusal again: a failed request leaves nothing under its key.
    expect(again.status).toBe(201);
    expect((await detailOf(id)).status).toBe('IN_PROGRESS');
    expect(await stockOf(partId)).toMatchObject({ available: 1, reserved: 1 });
  });

  it('refuses a key used for another answer', async () => {
    const first = await waiting();
    const second = await waiting();
    const key = randomUUID();
    await approve(first.id, first.quotationId, key);
    const before = await everything(second.id);

    const response = await approve(second.id, second.quotationId, key);

    expect(response.status).toBe(422);
    expect(await everything(second.id)).toEqual(before);
  });

  it('is required', async () => {
    const { id, quotationId } = await waiting();

    const response = await shop.owner.send(
      'post',
      approvalOf(id, quotationId),
      byPhone,
      { 'idempotency-key': undefined },
    );

    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });
});

describe.each([
  ['an Approval', approvalOf],
  ['a rejection', rejectionOf],
] as const)('recording %s for the Customer', (_name, pathOf) => {
  it.each([{ channel: 'PORTAL' }, {}])('refuses %j', async (body) => {
    const { id, quotationId } = await waiting();
    const before = await everything(id);

    const response = await shop.owner.post(pathOf(id, quotationId), body);

    expect(response.status).toBe(400);
    expect(await everything(id)).toEqual(before);
  });
});

describe('a rejection (AC-18, AC-26)', () => {
  it('of the first Quotation goes back to diagnosing and reserves nothing', async () => {
    const { id, partId, quotationId } = await waiting();

    const response = await browsers.receptionist.post(
      rejectionOf(id, quotationId),
      { channel: 'WALK_IN' },
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      expect.objectContaining({
        status: 'REJECTED',
        decision: {
          channel: 'WALK_IN',
          decidedBy: 'สมชาย',
          recordedBy: expect.stringMatching(/^receptionist-/),
          decidedAt: expect.any(String),
        },
      }),
    ]);
    const detail = await detailOf(id);
    expect(detail.status).toBe('DIAGNOSING');
    expect(detail.history[0]).toMatchObject({
      from: 'WAITING_FOR_APPROVAL',
      to: 'DIAGNOSING',
    });
    expect((await partsOf(id)).reservations).toEqual([]);
    expect(await stockOf(partId)).toMatchObject({ available: 1, reserved: 0 });
  });

  it('can be followed by another Quotation', async () => {
    const { id, quotationId } = await waiting();
    await reject(id, quotationId);

    await send(id);

    expect((await quotationsIn(id)).map((one) => one.status)).toEqual([
      'SENT',
      'REJECTED',
    ]);
  });

  it('of an additional Quotation lets the approved repair go on', async () => {
    const { id, partId, quotationId } = await waiting(2);
    await approve(id, quotationId);
    const additional = await send(id, [part(partId)]);

    const response = await reject(id, additional.id);

    expect(response.status).toBe(200);
    expect((await detailOf(id)).status).toBe('IN_PROGRESS');
    expect((await partsOf(id)).reservations).toHaveLength(1);
  });

  it('of a new version with no Approval yet goes back to diagnosing', async () => {
    const { id } = await waiting();
    const replacement = await send(id);

    await reject(id, replacement.id);

    expect((await detailOf(id)).status).toBe('DIAGNOSING');
  });
});

describe('Notifications of an answer', () => {
  const unread = async (browser: Browser, workOrderId: string) =>
    (await browser.get('/api/notifications')).body.items
      .filter((one: { workOrderId: string }) => one.workOrderId === workOrderId)
      .map((one: { eventType: string }) => one.eventType);

  it.each([
    ['quotation.approved', approve],
    ['quotation.rejected', reject],
  ] as const)(
    'sends %s to the Owner, the Receptionist and the assigned Technician',
    async (eventType, answer) => {
      const { id, quotationId } = await waiting();

      await answer(id, quotationId);

      for (const name of ['owner', 'receptionist', 'technician'] as const) {
        expect(await unread(browsers[name], id)).toEqual([eventType]);
      }
      expect(await unread(browsers.otherTechnician, id)).toEqual([]);
    },
  );
});

describe('an error part way through (AC-14)', () => {
  const failures: [string, () => void][] = [
    [
      'reserving the second Part',
      () => {
        const ledger = app.get(StockLedgerService);
        const reserve = ledger.reserve.bind(ledger);
        vi.spyOn(ledger, 'reserve')
          .mockImplementationOnce(reserve)
          .mockRejectedValueOnce(new Error('forced'));
      },
    ],
    [
      'reserving',
      () => {
        vi.spyOn(app.get(InventoryService), 'reserve').mockRejectedValueOnce(
          new Error('forced'),
        );
      },
    ],
    [
      'writing the Notification',
      () => {
        vi.spyOn(app.get(NotificationsService), 'notify').mockRejectedValueOnce(
          new Error('forced'),
        );
      },
    ],
  ];

  it.each(failures)('in %s leaves nothing changed', async (_case, fail) => {
    const id = await diagnosing();
    const sent = await send(id, [
      part(await stocked(1)),
      part(await stocked(1)),
    ]);
    const before = await everything(id);
    fail();

    const response = await approve(id, sent.id);

    expect(response.status).toBe(500);
    expect(await everything(id)).toEqual(before);
  });

  it('leaves a rejection unwritten too', async () => {
    const { id, quotationId } = await waiting();
    const before = await everything(id);
    vi.spyOn(app.get(NotificationsService), 'notify').mockRejectedValueOnce(
      new Error('forced'),
    );

    const response = await reject(id, quotationId);

    expect(response.status).toBe(500);
    expect(await everything(id)).toEqual(before);
  });
});

// AC-03 and AC-04, in the order of ACTORS.
describe('permission matrix', () => {
  describe.each([
    ['approve', approvalOf, 201],
    ['reject', rejectionOf, 200],
  ] as const)('%s', (_name, pathOf, ok) => {
    const expected = [ok, ok, 403, 403, 403, 404, 401];

    it.each(ACTORS.map((actor, i) => [actor, expected[i]] as const))(
      '%s gets %i',
      async (actor, code) => {
        const { id, quotationId } = await waiting();

        const response = await browsers[actor].post(
          pathOf(id, quotationId),
          byPhone,
        );

        expect(response.status).toBe(code);
        expect((await quotationsIn(id))[0].status === 'SENT').toBe(code !== ok);
      },
    );
  });
});
