import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  expectStockToBalance,
  inviteCustomer,
  signUpShop,
  type TestShop,
} from './support.js';

// The Customer Portal's API (ticket 10): a Customer reads and answers their own Work
// Orders and nothing else. Customers A and B are of one Shop and C is of another.

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let elsewhere: TestShop;
let technician: { browser: Browser; id: string };

interface Side {
  customerId: string;
  browser: Browser;
}
let a: Side;
let b: Side;
let c: Side;
let staff: Browser; // the Owner, as a member of staff who is not a Customer
let anonymous: Browser;

const orderOf = (id: string) => `/api/work-orders/${id}`;
const portal = (id: string) => `/api/portal/work-orders/${id}`;
const quotationsOf = (id: string) => `${portal(id)}/quotations`;
const approvalOf = (id: string, quotationId: string) =>
  `${quotationsOf(id)}/${quotationId}/approval`;
const rejectionOf = (id: string, quotationId: string) =>
  `${quotationsOf(id)}/${quotationId}/rejection`;

const labor = {
  kind: 'LABOR',
  description: 'ค่าแรง',
  quantity: 1,
  unitPriceSatang: 80_000,
};

interface Made {
  id: string;
  customerId: string;
  deviceId: string;
}

/** A Work Order of this Shop for a Customer, new or by id, left at RECEIVED. */
async function opened(
  owner: Browser,
  customer: { id: string } | { name: string; phone: string },
  model = 'iPhone 13',
): Promise<Made> {
  const created = await owner.post('/api/work-orders', {
    customer,
    device: { model, serialNumber: `SN-${randomUUID().slice(0, 8)}` },
    problemDescription: 'จอไม่ติด',
    promisedDate: '2026-11-20',
  });
  expect(created.status).toBe(201);
  return {
    id: created.body.id,
    customerId: created.body.customer.id,
    deviceId: created.body.device.id,
  };
}

const move = async (owner: Browser, id: string, to: string) =>
  expect((await owner.post(`${orderOf(id)}/status`, { to })).status).toBe(200);

/** Sends a Quotation, which also moves the Work Order to WAITING_FOR_APPROVAL. */
async function send(
  owner: Browser,
  id: string,
  items: object[] = [labor],
): Promise<string> {
  const response = await owner.post(`${orderOf(id)}/quotations`, {
    items,
    expiresOn: '2099-01-31',
  });
  expect(response.status).toBe(201);
  return response.body[0].id;
}

/** A Work Order waiting for the Customer's answer to one Quotation. */
async function waiting(owner: Browser, customer: Side, items?: object[]) {
  const made = await opened(owner, { id: customer.customerId });
  await move(owner, made.id, 'DIAGNOSING');
  return { ...made, quotationId: await send(owner, made.id, items) };
}

const expire = (quotationId: string) =>
  admin.query(
    `UPDATE quotations SET expires_at = now() - interval '1 minute' WHERE id = $1`,
    [quotationId],
  );

/** A Part with this many Available. */
async function stocked(available: number): Promise<string> {
  const created = await shop.owner.post('/api/parts', {
    name: `อะไหล่ ${randomUUID()}`,
    unitCostSatang: 100,
    unitPriceSatang: 200,
  });
  expect(created.status).toBe(201);
  const received = await shop.owner.post(
    `/api/parts/${created.body.id}/receipts`,
    { quantity: available, to: 'AVAILABLE', unitCostSatang: 100 },
  );
  expect(received.status).toBe(201);
  return created.body.id;
}

/** Everything an answer could change, for the whole Shop. */
async function everything() {
  const { rows } = await admin.query(
    `SELECT (SELECT count(*)::int FROM reservations WHERE shop_id = $1) AS reservations,
            (SELECT count(*)::int FROM part_requests WHERE shop_id = $1) AS requests,
            (SELECT count(*)::int FROM stock_movements WHERE shop_id = $1) AS movements,
            (SELECT count(*)::int FROM approvals WHERE shop_id = $1) AS approvals,
            (SELECT count(*)::int FROM audit_logs WHERE shop_id = $1) AS audit,
            (SELECT count(*)::int FROM notifications WHERE shop_id = $1) AS notifications,
            (SELECT count(*)::int FROM idempotency_keys WHERE shop_id = $1) AS keys,
            (SELECT count(*)::int FROM status_history WHERE shop_id = $1) AS history,
            (SELECT string_agg(status::text, ',' ORDER BY id) FROM quotations WHERE shop_id = $1) AS quotations,
            (SELECT string_agg(status::text, ',' ORDER BY id) FROM work_orders WHERE shop_id = $1) AS orders`,
    [shop.id],
  );
  return rows[0];
}

/** Opens a Work Order for a new Customer and gives the Customer's Portal session. */
async function newSide(owner: Browser, theShop: TestShop, phone: string) {
  const made = await opened(owner, { name: `ลูกค้า ${phone}`, phone });
  return {
    customerId: made.customerId,
    browser: await inviteCustomer(app, theShop, made.customerId),
    first: made,
  };
}

let aFirst: Made;
let bFirst: Made;
let cFirst: Made;

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shop = await signUpShop(app);
  elsewhere = await signUpShop(app);
  technician = await addStaff(app, shop, 'TECHNICIAN');
  staff = shop.owner;
  anonymous = new Browser(app);

  const sideA = await newSide(shop.owner, shop, '0811111111');
  const sideB = await newSide(shop.owner, shop, '0822222222');
  const sideC = await newSide(elsewhere.owner, elsewhere, '0811111111');
  a = sideA;
  b = sideB;
  c = sideC;
  aFirst = sideA.first;
  bFirst = sideB.first;
  cFirst = sideC.first;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await expectStockToBalance(app, shop.id);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

describe('the list of a Customer own Work Orders (AC-09)', () => {
  it('shows the Device, status, Promised Date and Technician of theirs only', async () => {
    const second = await opened(shop.owner, { id: a.customerId }, 'iPad 9');
    await move(shop.owner, second.id, 'DIAGNOSING');
    expect(
      (
        await shop.owner.put(`${orderOf(second.id)}/technician`, {
          technicianUserId: technician.id,
        })
      ).status,
    ).toBe(200);

    const response = await a.browser.get('/api/portal/work-orders');

    expect(response.status).toBe(200);
    const ids = response.body.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(aFirst.id);
    expect(ids).toContain(second.id);
    expect(ids).not.toContain(bFirst.id);
    expect(ids).not.toContain(cFirst.id);
    expect(response.body.total).toBe(response.body.items.length);
    const item = response.body.items.find(
      (one: { id: string }) => one.id === second.id,
    );
    expect(item).toEqual({
      id: second.id,
      number: expect.any(Number),
      status: 'DIAGNOSING',
      technician: { displayName: expect.stringMatching(/^technician-/) },
      device: {
        id: second.deviceId,
        brand: null,
        model: 'iPad 9',
        serialNumber: expect.stringMatching(/^SN-/),
      },
      promisedDate: '2026-11-20',
      createdAt: expect.any(String),
    });
    // Newest first.
    expect(response.body.items[0].id).toBe(second.id);
  });

  it('shows another Shop Customer only their own, though the phone is the same', async () => {
    const response = await c.browser.get('/api/portal/work-orders');

    expect(response.status).toBe(200);
    expect(response.body.items.map((one: { id: string }) => one.id)).toEqual([
      cFirst.id,
    ]);
  });

  it('is empty for a Customer with no Work Order yet', async () => {
    const made = await opened(shop.owner, {
      name: 'ใหม่',
      phone: '0899999999',
    });
    const fresh = await inviteCustomer(app, shop, made.customerId);
    // No route makes a Customer without a Work Order, so this one has theirs taken away.
    await admin.query('DELETE FROM status_history WHERE work_order_id = $1', [
      made.id,
    ]);
    await admin.query('DELETE FROM work_orders WHERE id = $1', [made.id]);

    const response = await fresh.get('/api/portal/work-orders');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ items: [], total: 0 });
  });

  it('is not for staff, nor for someone not signed in', async () => {
    const forStaff = await staff.get('/api/portal/work-orders');
    expect(forStaff.status).toBe(403);
    expect(forStaff.body.code).toBe('FORBIDDEN');
    expect((await anonymous.get('/api/portal/work-orders')).status).toBe(401);
  });
});

describe('one Work Order of the Customer', () => {
  it('shows the problem, status and Status History, and nothing the staff keep', async () => {
    const own = await waiting(shop.owner, a);
    await shop.owner.put(`${orderOf(own.id)}/repair-notes`, {
      repairNotes: 'ภายใน',
    });
    await shop.owner.post(`${orderOf(own.id)}/images`, Buffer.from('x'));

    const response = await a.browser.get(portal(own.id));

    expect(response.status).toBe(200);
    // The whole shape, so a field added to the staff's view cannot slip in unseen.
    expect(response.body).toEqual({
      id: own.id,
      number: expect.any(Number),
      status: 'WAITING_FOR_APPROVAL',
      technician: null,
      device: expect.objectContaining({ id: own.deviceId, model: 'iPhone 13' }),
      promisedDate: '2026-11-20',
      createdAt: expect.any(String),
      problemDescription: 'จอไม่ติด',
      history: [
        {
          from: 'DIAGNOSING',
          to: 'WAITING_FOR_APPROVAL',
          changedAt: expect.any(String),
        },
        { from: 'RECEIVED', to: 'DIAGNOSING', changedAt: expect.any(String) },
        { from: null, to: 'RECEIVED', changedAt: expect.any(String) },
      ],
    });
  });

  it('keeps the whole Status History once it is DELIVERED (AC-32)', async () => {
    const own = await waiting(shop.owner, a);
    const approved = await a.browser.post(approvalOf(own.id, own.quotationId));
    expect(approved.status).toBe(201);
    await move(shop.owner, own.id, 'COMPLETED');
    const paid = await shop.owner.post(`${orderOf(own.id)}/payments`, {
      amountSatang: 80_000,
      method: 'CASH',
    });
    expect(paid.status).toBe(201);
    await move(shop.owner, own.id, 'DELIVERED');

    const response = await a.browser.get(portal(own.id));

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('DELIVERED');
    expect(
      response.body.history.map((entry: { to: string }) => entry.to),
    ).toEqual([
      'DELIVERED',
      'COMPLETED',
      'IN_PROGRESS',
      'WAITING_FOR_APPROVAL',
      'DIAGNOSING',
      'RECEIVED',
    ]);
    const listed = await a.browser.get('/api/portal/work-orders');
    expect(
      listed.body.items.find((one: { id: string }) => one.id === own.id).status,
    ).toBe('DELIVERED');
  });

  it('shows no image, Payment, Outstanding Balance, cost or Audit Log in any response', async () => {
    const own = await waiting(shop.owner, a, [
      labor,
      { kind: 'PART', partId: await stocked(2), quantity: 1 },
    ]);
    await a.browser.post(approvalOf(own.id, own.quotationId));
    await shop.owner.post(`${orderOf(own.id)}/payments`, {
      amountSatang: 100,
      method: 'CASH',
    });

    const responses = [
      await a.browser.get('/api/portal/work-orders'),
      await a.browser.get(portal(own.id)),
      await a.browser.get(quotationsOf(own.id)),
    ];

    const text = JSON.stringify(responses.map((r) => r.body)).toLowerCase();
    for (const secret of [
      'image',
      'payment',
      'outstanding',
      'balance',
      'cost',
      'audit',
      'repairnotes',
      'cancellationreason',
      'changedby',
      'recordedby',
      'partid',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('is the same 404 for another Customer Work Order as for one that does not exist (AC-04)', async () => {
    const unknown = await a.browser.get(portal(randomUUID()));
    const theirs = await a.browser.get(portal(bFirst.id));
    const another = await a.browser.get(portal(cFirst.id));

    expect(unknown.status).toBe(404);
    expect(theirs.status).toBe(404);
    expect(another.status).toBe(404);
    expect(theirs.body).toEqual(unknown.body);
    expect(another.body).toEqual(unknown.body);
  });

  it('is not found by the id of a Device either', async () => {
    const response = await a.browser.get(portal(bFirst.deviceId));

    expect(response.status).toBe(404);
  });
});

describe('the Quotations of the Customer', () => {
  it('shows them with the buttons they may press, and no Part id', async () => {
    const own = await waiting(shop.owner, a, [
      labor,
      {
        kind: 'PART',
        partId: await stocked(1),
        quantity: 2,
        description: 'จอ',
      },
    ]);
    // Replaced by a second one, so the first can no longer be answered.
    const second = await send(shop.owner, own.id, [labor]);

    const response = await a.browser.get(quotationsOf(own.id));

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      {
        id: second,
        status: 'SENT',
        totalSatang: 80_000,
        sentAt: expect.any(String),
        expiresOn: '2099-01-31',
        expired: false,
        canAnswer: true,
        items: [
          {
            kind: 'LABOR',
            description: 'ค่าแรง',
            quantity: 1,
            unitPriceSatang: 80_000,
          },
        ],
        decision: null,
      },
      expect.objectContaining({
        id: own.quotationId,
        status: 'SUPERSEDED',
        canAnswer: false,
        items: [
          expect.objectContaining({ kind: 'LABOR' }),
          expect.objectContaining({ kind: 'PART', description: 'จอ' }),
        ],
      }),
    ]);
  });

  it('cannot be answered once expired', async () => {
    const own = await waiting(shop.owner, a);
    await expire(own.quotationId);

    const response = await a.browser.get(quotationsOf(own.id));

    expect(response.body[0]).toMatchObject({
      status: 'SENT',
      expired: true,
      canAnswer: false,
    });
  });

  it('is found only under the Work Order of the Customer', async () => {
    const theirs = await waiting(shop.owner, b);

    const response = await a.browser.get(quotationsOf(theirs.id));

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });
});

describe("the Customer's own answer (AC-13, AC-06)", () => {
  it('approves with their own id, by the Portal, and the repair starts', async () => {
    const stock = await stocked(3);
    const own = await waiting(shop.owner, a, [
      labor,
      { kind: 'PART', partId: stock, quantity: 2 },
    ]);

    const response = await a.browser.post(approvalOf(own.id, own.quotationId));

    expect(response.status).toBe(201);
    expect(response.body).toEqual([
      expect.objectContaining({
        id: own.quotationId,
        status: 'APPROVED',
        canAnswer: false,
        decision: { channel: 'PORTAL', decidedAt: expect.any(String) },
      }),
    ]);
    const { rows } = await admin.query(
      `SELECT channel, decided_by_customer_id, recorded_by_user_id
         FROM approvals WHERE quotation_id = $1`,
      [own.quotationId],
    );
    expect(rows).toEqual([
      {
        channel: 'PORTAL',
        decided_by_customer_id: a.customerId,
        recorded_by_user_id: null,
      },
    ]);
    expect((await a.browser.get(portal(own.id))).body.status).toBe(
      'IN_PROGRESS',
    );
    const parts = (await shop.owner.get(`${orderOf(own.id)}/parts`)).body;
    expect(parts.reservations).toEqual([
      expect.objectContaining({ quantity: 2 }),
    ]);
    // The staff see who decided and how, and that nobody recorded it for them.
    const seen = (await shop.owner.get(`${orderOf(own.id)}/quotations`)).body;
    expect(seen[0].decision).toMatchObject({
      channel: 'PORTAL',
      recordedBy: null,
    });
  });

  it('waits for the Parts that are short, as a staff answer does (AC-16)', async () => {
    const own = await waiting(shop.owner, a, [
      { kind: 'PART', partId: await stocked(1), quantity: 3 },
    ]);

    const response = await a.browser.post(approvalOf(own.id, own.quotationId));

    expect(response.status).toBe(201);
    expect((await a.browser.get(portal(own.id))).body.status).toBe(
      'WAITING_FOR_PARTS',
    );
  });

  it('tells the Shop, in the Audit Log and by Notification', async () => {
    const own = await waiting(shop.owner, a);
    const before = await shop.owner.get('/api/notifications/unread-count');

    await a.browser.post(approvalOf(own.id, own.quotationId));

    const after = await shop.owner.get('/api/notifications/unread-count');
    expect(after.body.count).toBe(before.body.count + 1);
    const { rows } = await admin.query(
      `SELECT u.role FROM audit_logs l JOIN users u ON u.id = l.actor_user_id
        WHERE l.entity_id = $1 AND l.action = 'quotation.approved'`,
      [own.quotationId],
    );
    expect(rows).toEqual([{ role: 'CUSTOMER' }]);
  });

  it('gives the same answer for the same Idempotency-Key, reserving once', async () => {
    const stock = await stocked(3);
    const own = await waiting(shop.owner, a, [
      { kind: 'PART', partId: stock, quantity: 1 },
    ]);
    const key = randomUUID();
    const send = () =>
      a.browser.send('post', approvalOf(own.id, own.quotationId), undefined, {
        'idempotency-key': key,
      });

    const first = await send();
    const second = await send();

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body).toEqual(first.body);
    const parts = (await shop.owner.get(`${orderOf(own.id)}/parts`)).body;
    expect(parts.reservations).toHaveLength(1);
    const { rows } = await admin.query(
      'SELECT count(*)::int AS n FROM approvals WHERE quotation_id = $1',
      [own.quotationId],
    );
    expect(rows[0].n).toBe(1);
  });

  it('does the work afresh for a key whose first request was refused with a 4xx', async () => {
    const own = await waiting(shop.owner, a);
    const key = randomUUID();
    const send = () =>
      a.browser.send('post', approvalOf(own.id, own.quotationId), undefined, {
        'idempotency-key': key,
      });
    await expire(own.quotationId);
    const refused = await send();
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('QUOTATION_EXPIRED');
    await admin.query(
      `UPDATE quotations SET expires_at = now() + interval '1 day' WHERE id = $1`,
      [own.quotationId],
    );

    const again = await send();

    // Not the refusal again: a failed request leaves nothing under its key.
    expect(again.status).toBe(201);
    expect((await a.browser.get(portal(own.id))).body.status).toBe(
      'IN_PROGRESS',
    );
  });

  it('needs an Idempotency-Key to approve', async () => {
    const own = await waiting(shop.owner, a);
    const before = await everything();

    const response = await a.browser.send(
      'post',
      approvalOf(own.id, own.quotationId),
      undefined,
      { 'idempotency-key': undefined },
    );

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(await everything()).toEqual(before);
  });

  it('rejects, and the first Quotation goes back to be priced again (AC-18)', async () => {
    const own = await waiting(shop.owner, a);

    const response = await a.browser.post(rejectionOf(own.id, own.quotationId));

    expect(response.status).toBe(200);
    expect(response.body[0]).toMatchObject({
      status: 'REJECTED',
      canAnswer: false,
      decision: { channel: 'PORTAL' },
    });
    expect((await a.browser.get(portal(own.id))).body.status).toBe(
      'DIAGNOSING',
    );
    const { rows } = await admin.query(
      `SELECT rejection_channel, rejected_recorded_by_user_id
         FROM quotations WHERE id = $1`,
      [own.quotationId],
    );
    expect(rows).toEqual([
      { rejection_channel: 'PORTAL', rejected_recorded_by_user_id: null },
    ]);
  });

  it('cannot approve one that has expired, changing nothing', async () => {
    const own = await waiting(shop.owner, a);
    await expire(own.quotationId);
    const before = await everything();

    const response = await a.browser.post(approvalOf(own.id, own.quotationId));

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('QUOTATION_EXPIRED');
    expect(await everything()).toEqual(before);
  });

  it('cannot answer one twice, by either answer', async () => {
    const approved = await waiting(shop.owner, a);
    await a.browser.post(approvalOf(approved.id, approved.quotationId));
    const rejected = await waiting(shop.owner, a);
    await a.browser.post(rejectionOf(rejected.id, rejected.quotationId));
    const before = await everything();

    const answers = [
      await a.browser.post(approvalOf(approved.id, approved.quotationId)),
      await a.browser.post(rejectionOf(approved.id, approved.quotationId)),
      await a.browser.post(approvalOf(rejected.id, rejected.quotationId)),
      await a.browser.post(rejectionOf(rejected.id, rejected.quotationId)),
    ];

    expect(answers.map((r) => [r.status, r.body.code])).toEqual(
      Array(4).fill([409, 'QUOTATION_ALREADY_ANSWERED']),
    );
    // Each attempt with a new key still left one `idempotency_keys` row.
    expect({ ...(await everything()), keys: 0 }).toEqual({
      ...before,
      keys: 0,
    });
  });

  it('cannot answer one that a new one replaced', async () => {
    const own = await waiting(shop.owner, a);
    await send(shop.owner, own.id);

    const response = await a.browser.post(approvalOf(own.id, own.quotationId));

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('QUOTATION_SUPERSEDED');
  });

  it('gives the repair to one of two answers sent at once', async () => {
    const own = await waiting(shop.owner, a, [
      { kind: 'PART', partId: await stocked(2), quantity: 1 },
    ]);

    const responses = await Promise.all([
      a.browser.post(approvalOf(own.id, own.quotationId)),
      a.browser.post(approvalOf(own.id, own.quotationId)),
      a.browser.post(rejectionOf(own.id, own.quotationId)),
    ]);

    expect(responses.filter((r) => r.status < 300)).toHaveLength(1);
    expect(
      responses.filter((r) => r.status === 409).map((r) => r.body.code),
    ).toEqual(['QUOTATION_ALREADY_ANSWERED', 'QUOTATION_ALREADY_ANSWERED']);
  });
});

describe('what belongs to another Customer (AC-04, problem table 1)', () => {
  it.each([
    ['their Work Order', (t: Made) => t.id],
    ['their Device', (t: Made) => t.deviceId],
    ['their Customer', (t: Made) => t.customerId],
  ])(
    'answers 404 on every route, as if there were none, with %s',
    async (_n, idOf) => {
      const theirs = await waiting(shop.owner, b);
      const id = idOf(theirs);
      const before = await everything();
      const nothing = [
        await a.browser.get(portal(randomUUID())),
        await a.browser.get(quotationsOf(randomUUID())),
      ];

      const responses = [
        await a.browser.get(portal(id)),
        await a.browser.get(quotationsOf(id)),
        await a.browser.post(approvalOf(id, theirs.quotationId)),
        await a.browser.post(rejectionOf(id, theirs.quotationId)),
      ];

      for (const response of responses) {
        expect(response.status).toBe(404);
        expect(response.body.code).toBe('NOT_FOUND');
      }
      expect(responses[0].body).toEqual(nothing[0].body);
      expect(responses[1].body).toEqual(nothing[1].body);
      expect(await everything()).toEqual(before);
    },
  );

  it('is 404 for their Quotation under their own Work Order, and nothing changes', async () => {
    const mine = await waiting(shop.owner, a);
    const theirs = await waiting(shop.owner, b);
    const before = await everything();

    const responses = [
      await a.browser.post(approvalOf(mine.id, theirs.quotationId)),
      await a.browser.post(rejectionOf(mine.id, theirs.quotationId)),
    ];

    expect(responses.map((r) => r.status)).toEqual([404, 404]);
    expect(await everything()).toEqual(before);
    expect((await shop.owner.get(orderOf(theirs.id))).body.status).toBe(
      'WAITING_FOR_APPROVAL',
    );
  });

  it('is 404 for their Quotation under their Work Order, which is the other way round', async () => {
    const mine = await waiting(shop.owner, a);
    const theirs = await waiting(shop.owner, b);
    const before = await everything();

    const responses = [
      await a.browser.post(approvalOf(theirs.id, mine.quotationId)),
      await a.browser.post(rejectionOf(theirs.id, mine.quotationId)),
    ];

    expect(responses.map((r) => r.status)).toEqual([404, 404]);
    expect(await everything()).toEqual(before);
  });

  it('cannot be reached from another Shop with the same phone', async () => {
    const theirs = await waiting(shop.owner, a);

    const responses = [
      await c.browser.get(portal(theirs.id)),
      await c.browser.get(quotationsOf(theirs.id)),
      await c.browser.post(approvalOf(theirs.id, theirs.quotationId)),
      await c.browser.post(rejectionOf(theirs.id, theirs.quotationId)),
    ];

    expect(responses.map((r) => r.status)).toEqual([404, 404, 404, 404]);
  });

  it('refuses the Owner of another Shop too', async () => {
    const theirs = await waiting(shop.owner, a);

    for (const path of [portal(theirs.id), quotationsOf(theirs.id)]) {
      expect((await elsewhere.owner.get(path)).status).toBe(403);
    }
  });
});

describe('who may use the Portal routes', () => {
  it.each([
    ['get', (id: string) => portal(id)],
    ['get', (id: string) => quotationsOf(id)],
    ['post', (id: string, q: string) => approvalOf(id, q)],
    ['post', (id: string, q: string) => rejectionOf(id, q)],
  ] as const)(
    'refuses staff, which answer through the Work Order routes (%s)',
    async (method, path) => {
      const own = await waiting(shop.owner, a);
      const before = await everything();

      const owner = await shop.owner.send(
        method,
        path(own.id, own.quotationId),
        method === 'post' ? { channel: 'PHONE' } : undefined,
      );
      const tech = await technician.browser.send(
        method,
        path(own.id, own.quotationId),
        method === 'post' ? { channel: 'PHONE' } : undefined,
      );
      const nobody = await anonymous.send(
        method,
        path(own.id, own.quotationId),
      );

      expect([owner.status, tech.status]).toEqual([403, 403]);
      expect(owner.body.code).toBe('FORBIDDEN');
      expect(nobody.status).toBe(401);
      expect(await everything()).toEqual(before);
    },
  );

  it('keeps a Customer out of the staff routes of the same Work Order', async () => {
    const own = await waiting(shop.owner, a);

    for (const path of [
      orderOf(own.id),
      `${orderOf(own.id)}/quotations`,
      `${orderOf(own.id)}/payments`,
      `${orderOf(own.id)}/parts`,
    ]) {
      expect((await a.browser.get(path)).status).toBe(403);
    }
    expect(
      (
        await a.browser.post(
          `${orderOf(own.id)}/quotations/${own.quotationId}/approval`,
          {
            channel: 'PHONE',
          },
        )
      ).status,
    ).toBe(403);
  });
});
