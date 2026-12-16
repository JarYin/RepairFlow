import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { WorkOrderParts } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { AuditLogsService } from '../src/audit-logs/audit-logs.service.js';
import { WorkOrdersService } from '../src/work-orders/work-orders.service.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  expectStockToBalance,
  holdOpen,
  signUpShop,
  untilWorkOrderIsAwaited,
  type TestShop,
} from './support.js';

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;

const orderOf = (id: string) => `/api/work-orders/${id}`;
const paymentsOf = (id: string) => `${orderOf(id)}/payments`;
const quotationsOf = (id: string) => `${orderOf(id)}/quotations`;

/** A Work Order being diagnosed. */
async function diagnosing(): Promise<string> {
  const created = await shop.owner.post('/api/work-orders', {
    customer: { name: 'สมชาย', phone: '0812345678' },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(created.status).toBe(201);
  const id: string = created.body.id;
  expect((await changeStatus(id, 'DIAGNOSING')).status).toBe(200);
  return id;
}

const changeStatus = (id: string, to: string, browser: Browser = shop.owner) =>
  browser.post(`${orderOf(id)}/status`, { to, reason: 'test' });

const labor = (unitPriceSatang: number) => ({
  kind: 'LABOR',
  description: 'ค่าแรง',
  quantity: 1,
  unitPriceSatang,
});

/** Sends a Quotation of these items and records the Customer's Approval of it. */
async function approve(workOrderId: string, items: object[]) {
  const sent = await shop.owner.post(quotationsOf(workOrderId), {
    items,
    expiresOn: '2099-01-31',
  });
  expect(sent.status).toBe(201);
  const answered = await shop.owner.post(
    `${quotationsOf(workOrderId)}/${sent.body[0].id}/approval`,
    { channel: 'PHONE' },
  );
  expect(answered.status).toBe(201);
}

/** A Work Order whose repair of this price was approved and is finished. */
async function completed(priceSatang = 80_000): Promise<string> {
  const id = await diagnosing();
  await approve(id, [labor(priceSatang)]);
  expect((await changeStatus(id, 'COMPLETED')).status).toBe(200);
  return id;
}

const pay = (id: string, amountSatang: number, browser = shop.owner) =>
  browser.post(paymentsOf(id), { amountSatang, method: 'CASH' });

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shop = await signUpShop(app);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await expectStockToBalance(app, shop.id);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

describe('paying and taking the Device back (AC-29, AC-31)', () => {
  it('takes two partial Payments, and only then can be DELIVERED', async () => {
    const id = await completed(80_000);
    const { browser: receptionist, loginId } = await addStaff(
      app,
      shop,
      'RECEPTIONIST',
    );

    const first = await receptionist.post(paymentsOf(id), {
      amountSatang: 30_000,
      method: 'BANK_TRANSFER',
    });

    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      approvedTotalSatang: 80_000,
      chargedSatang: 80_000,
      outstandingBalanceSatang: 50_000,
      payments: [
        {
          id: expect.any(String),
          amountSatang: 30_000,
          method: 'BANK_TRANSFER',
          receivedBy: loginId,
          receivedAt: expect.any(String),
        },
      ],
      canRecordPayment: true,
    });
    const early = await changeStatus(id, 'DELIVERED', receptionist);
    expect(early.status).toBe(409);
    expect(early.body.code).toBe('BALANCE_OUTSTANDING');

    const second = await pay(id, 50_000);

    expect(second.body.outstandingBalanceSatang).toBe(0);
    expect(second.body.canRecordPayment).toBe(false);
    expect((await shop.owner.get(paymentsOf(id))).body).toEqual(second.body);
    const delivered = await changeStatus(id, 'DELIVERED', receptionist);
    expect(delivered.status).toBe(200);
    expect(delivered.body.status).toBe('DELIVERED');
  });
});

const balanceOf = async (id: string) =>
  (await shop.owner.get(paymentsOf(id))).body;

describe('what a Payment is refused for', () => {
  it('refuses more than is outstanding, and nothing', async () => {
    const id = await completed(80_000);
    await pay(id, 30_000);

    const over = await pay(id, 50_001);
    const nothing = await pay(id, 0);

    expect(over.status).toBe(409);
    expect(over.body.code).toBe('OVER_BALANCE');
    expect(nothing.status).toBe(400);
    expect((await balanceOf(id)).outstandingBalanceSatang).toBe(50_000);
  });

  it('refuses a Work Order with no approved Quotation', async () => {
    const id = await diagnosing();
    const sent = await shop.owner.post(quotationsOf(id), {
      items: [labor(80_000)],
      expiresOn: '2099-01-31',
    });
    expect(sent.status).toBe(201);

    const response = await pay(id, 1);

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('NOT_APPROVED');
    expect(await balanceOf(id)).toMatchObject({
      approvedTotalSatang: 0,
      outstandingBalanceSatang: 0,
      payments: [],
      canRecordPayment: false,
    });
  });

  it('takes one before the repair is finished, as a deposit', async () => {
    const id = await diagnosing();
    await approve(id, [labor(80_000)]);

    const response = await pay(id, 20_000);

    expect(response.status).toBe(201);
    expect(response.body.outstandingBalanceSatang).toBe(60_000);
  });

  it('refuses a DELIVERED Work Order, which moves no further (AC-32)', async () => {
    const id = await completed(80_000);
    await pay(id, 80_000);
    expect((await changeStatus(id, 'DELIVERED')).status).toBe(200);

    const payment = await pay(id, 1);
    const move = await changeStatus(id, 'CANCELLED');

    expect(payment.status).toBe(409);
    expect(payment.body.code).toBe('ALREADY_DELIVERED');
    expect(move.body.code).toBe('INVALID_TRANSITION');
  });
});

describe('two Payments at once', () => {
  it('never take more than is outstanding', async () => {
    const id = await completed(80_000);

    // Held so that the two overlap: both wait for the Work Order, then go in turn.
    const held = await holdOpen(app, shop.id, () =>
      app.get(WorkOrdersService).find(id, { lock: true }),
    );
    const both = Promise.all([pay(id, 50_000), pay(id, 50_000)]);
    await untilWorkOrderIsAwaited(admin);
    await held.commit();
    const responses = await both;

    expect(responses.map((one) => one.status).sort()).toEqual([201, 409]);
    const after = await balanceOf(id);
    expect(after.outstandingBalanceSatang).toBe(30_000);
    expect(after.payments).toHaveLength(1);
  });
});

const PRICE = 170_000;

/** A Part sold at PRICE, with this many Available. */
async function stocked(available: number): Promise<string> {
  const created = await shop.owner.post('/api/parts', {
    name: `อะไหล่ ${randomUUID()}`,
    unitCostSatang: 100_000,
    unitPriceSatang: PRICE,
  });
  expect(created.status).toBe(201);
  const id: string = created.body.id;
  if (available > 0) await receive(id, available);
  return id;
}

async function receive(partId: string, quantity: number) {
  const response = await shop.owner.post(`/api/parts/${partId}/receipts`, {
    quantity,
    to: 'AVAILABLE',
    unitCostSatang: 100_000,
  });
  expect(response.status).toBe(201);
}

const part = (partId: string, quantity = 1) => ({
  kind: 'PART',
  partId,
  quantity,
});

const partsOf = async (id: string) =>
  (await shop.owner.get(`${orderOf(id)}/parts`)).body as WorkOrderParts;

/** Issues everything the Work Order still holds. */
async function issueAll(id: string) {
  const { reservations } = await partsOf(id);
  const lines = reservations.flatMap((one) => {
    const held = one.quantity - one.issuedQuantity - one.releasedQuantity;
    return held > 0 ? [{ reservationId: one.id, quantity: held }] : [];
  });
  const response = await shop.owner.post(`${orderOf(id)}/parts/issues`, {
    lines,
  });
  expect(response.status).toBe(201);
}

async function giveBack(id: string, reservationId: string, quantity: number) {
  const response = await shop.owner.post(`${orderOf(id)}/parts/returns`, {
    reservationId,
    quantity,
  });
  expect(response.status).toBe(201);
}

async function cancel(id: string) {
  expect((await changeStatus(id, 'CANCELLED')).status).toBe(200);
}

describe('an additional Quotation (AC-30)', () => {
  it('is added to what the first one comes to', async () => {
    const id = await diagnosing();
    await approve(id, [labor(80_000)]);
    await pay(id, 30_000);

    await approve(id, [labor(45_000)]);

    expect(await balanceOf(id)).toMatchObject({
      approvedTotalSatang: 125_000,
      chargedSatang: 125_000,
      outstandingBalanceSatang: 95_000,
    });
  });

  it('that was rejected adds nothing', async () => {
    const id = await diagnosing();
    await approve(id, [labor(80_000)]);
    const sent = await shop.owner.post(quotationsOf(id), {
      items: [labor(45_000)],
      expiresOn: '2099-01-31',
    });
    const rejected = await shop.owner.post(
      `${quotationsOf(id)}/${sent.body[0].id}/rejection`,
      { channel: 'PHONE' },
    );
    expect(rejected.status).toBe(200);

    expect((await balanceOf(id)).approvedTotalSatang).toBe(80_000);
  });
});

describe('a CANCELLED Work Order (AC-35, Q1)', () => {
  it('is charged only for the Parts issued, not labour or what stayed on the shelf', async () => {
    const id = await diagnosing();
    const partId = await stocked(2);
    await approve(id, [labor(80_000), part(partId, 2)]);
    const [reservation] = (await partsOf(id)).reservations;
    const issued = await shop.owner.post(`${orderOf(id)}/parts/issues`, {
      lines: [{ reservationId: reservation.id, quantity: 1 }],
    });
    expect(issued.status).toBe(201);

    await cancel(id);

    expect(await balanceOf(id)).toMatchObject({
      approvedTotalSatang: 80_000 + 2 * PRICE,
      chargedSatang: PRICE,
      outstandingBalanceSatang: PRICE,
      canRecordPayment: true,
    });
    const early = await changeStatus(id, 'DELIVERED');
    expect(early.body.code).toBe('BALANCE_OUTSTANDING');
    expect((await pay(id, PRICE)).status).toBe(201);
    expect((await changeStatus(id, 'DELIVERED')).status).toBe(200);
  });

  it('is not charged for a Part returned unused, before or after cancelling', async () => {
    const id = await diagnosing();
    const partId = await stocked(2);
    await approve(id, [part(partId, 2)]);
    await issueAll(id);
    const [reservation] = (await partsOf(id)).reservations;
    await giveBack(id, reservation.id, 1);
    await cancel(id);
    expect((await balanceOf(id)).chargedSatang).toBe(PRICE);

    await giveBack(id, reservation.id, 1);

    expect((await balanceOf(id)).chargedSatang).toBe(0);
  });

  it('is charged once for a Part that had to be replaced (AC-24)', async () => {
    const id = await diagnosing();
    const partId = await stocked(2);
    await approve(id, [part(partId, 1)]);
    await issueAll(id);
    const [first] = (await partsOf(id)).reservations;
    const defective = await shop.owner.post(`${orderOf(id)}/parts/defects`, {
      reservationId: first.id,
      quantity: 1,
      reason: 'REPAIR_DAMAGE',
      note: 'ร้าวตอนประกอบ',
      needsReplacement: true,
    });
    expect(defective.status).toBe(201);
    await issueAll(id);

    await cancel(id);

    expect((await balanceOf(id)).chargedSatang).toBe(PRICE);
  });

  it('is still charged for a defective Part that was not replaced', async () => {
    const id = await diagnosing();
    const partId = await stocked(1);
    await approve(id, [part(partId, 1)]);
    await issueAll(id);
    const [reservation] = (await partsOf(id)).reservations;
    const defective = await shop.owner.post(`${orderOf(id)}/parts/defects`, {
      reservationId: reservation.id,
      quantity: 1,
      reason: 'DOA',
      note: 'เสียตั้งแต่แกะกล่อง',
      needsReplacement: false,
    });
    expect(defective.status).toBe(201);

    await cancel(id);

    expect((await balanceOf(id)).chargedSatang).toBe(PRICE);
  });

  it('counts the pieces that came from the queue', async () => {
    const id = await diagnosing();
    const partId = await stocked(1);
    await approve(id, [part(partId, 2)]);
    await receive(partId, 1);
    expect((await changeStatus(id, 'IN_PROGRESS')).status).toBe(200);
    await issueAll(id);

    await cancel(id);

    expect((await balanceOf(id)).chargedSatang).toBe(2 * PRICE);
  });

  it('may go back with a deposit larger than the charge, which shows as owed to the Customer', async () => {
    const id = await diagnosing();
    await approve(id, [labor(80_000)]);
    await pay(id, 50_000);

    await cancel(id);

    expect(await balanceOf(id)).toMatchObject({
      chargedSatang: 0,
      outstandingBalanceSatang: -50_000,
      canRecordPayment: false,
    });
    expect((await pay(id, 1)).body.code).toBe('OVER_BALANCE');
    expect((await changeStatus(id, 'DELIVERED')).status).toBe(200);
  });

  it('is still charged as cancelled after the Device has gone back', async () => {
    const id = await diagnosing();
    await approve(id, [labor(80_000)]);
    await pay(id, 50_000);
    await cancel(id);
    expect((await changeStatus(id, 'DELIVERED')).status).toBe(200);

    expect(await balanceOf(id)).toMatchObject({
      chargedSatang: 0,
      outstandingBalanceSatang: -50_000,
    });
  });
});

describe('Idempotency-Key (AC-06)', () => {
  const send = (id: string, key: string | undefined, amountSatang = 30_000) =>
    shop.owner.send(
      'post',
      paymentsOf(id),
      { amountSatang, method: 'CASH' },
      { 'idempotency-key': key },
    );

  it('records one Payment however often the same request arrives', async () => {
    const id = await completed(80_000);
    const key = randomUUID();

    const [first, again] = await Promise.all([send(id, key), send(id, key)]);
    const later = await send(id, key);

    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(later.body).toEqual(first.body);
    expect((await balanceOf(id)).payments).toHaveLength(1);
  });

  it('refuses the key with another amount, and a request without one', async () => {
    const id = await completed(80_000);
    const key = randomUUID();
    await send(id, key);

    const other = await send(id, key, 10_000);
    const without = await send(id, undefined);

    expect(other.status).toBe(422);
    expect(other.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(without.status).toBe(400);
    expect(without.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect((await balanceOf(id)).payments).toHaveLength(1);
  });

  it('can be sent again after a refusal', async () => {
    const id = await diagnosing();
    const key = randomUUID();
    expect((await send(id, key)).status).toBe(409);
    await approve(id, [labor(80_000)]);

    expect((await send(id, key)).status).toBe(201);
  });
});

it('writes the Payment to the Audit Log, or neither of them', async () => {
  const id = await completed(80_000);
  vi.spyOn(app.get(AuditLogsService), 'record').mockRejectedValueOnce(
    new Error('audit log down'),
  );

  expect((await pay(id, 30_000)).status).toBe(500);
  expect((await balanceOf(id)).payments).toEqual([]);

  await pay(id, 30_000);
  const { rows } = await admin.query(
    `SELECT details FROM audit_logs
      WHERE action = 'payment.recorded' AND details->>'workOrderId' = $1`,
    [id],
  );
  expect(rows).toEqual([
    { details: { workOrderId: id, amountSatang: 30_000, method: 'CASH' } },
  ]);
});

describe('who may', () => {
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
  let technicianId: string;

  beforeAll(async () => {
    const technician = await addStaff(app, shop, 'TECHNICIAN');
    technicianId = technician.id;
    Object.assign(browsers, {
      owner: shop.owner,
      receptionist: (await addStaff(app, shop, 'RECEPTIONIST')).browser,
      technician: technician.browser,
      otherTechnician: (await addStaff(app, shop, 'TECHNICIAN')).browser,
      customer: await customerBrowser(app, admin, shop),
      otherShop: (await signUpShop(app)).owner,
      anonymous: new Browser(app),
    });
  });

  async function assigned(priceSatang = 80_000) {
    const id = await completed(priceSatang);
    const response = await shop.owner.put(`${orderOf(id)}/technician`, {
      technicianUserId: technicianId,
    });
    expect(response.status).toBe(200);
    return id;
  }

  it.each([
    [
      'read the Payments',
      (b: Browser, id: string) => b.get(paymentsOf(id)),
      [200, 200, 200, 200, 403, 404, 401],
    ],
    [
      'record a Payment',
      (b: Browser, id: string) => pay(id, 1, b),
      [201, 201, 403, 403, 403, 404, 401],
    ],
  ])('%s', async (_name, call, expected) => {
    const id = await assigned();

    const statuses = [];
    for (const actor of ACTORS) {
      statuses.push((await call(browsers[actor], id)).status);
    }

    expect(statuses).toEqual(expected);
  });

  it('is offered DELIVERED only with nothing owed (AC-31)', async () => {
    const id = await assigned(80_000);
    const offered = async (actor: (typeof ACTORS)[number]) =>
      (await browsers[actor].get(orderOf(id))).body.allowed.statuses;

    expect(await offered('receptionist')).toEqual([]);
    await pay(id, 80_000);

    expect(await offered('receptionist')).toEqual(['DELIVERED']);
    expect(await offered('technician')).toEqual([]);
    expect(
      (await browsers.receptionist.get(paymentsOf(id))).body.canRecordPayment,
    ).toBe(false);
  });
});
