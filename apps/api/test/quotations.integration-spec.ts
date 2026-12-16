import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Quotation, WorkOrderStatus } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  quotationItem,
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

/** A fresh Work Order at the given status, assigned to the technician. */
async function workOrderAt(status: WorkOrderStatus = 'DIAGNOSING') {
  const created = await shop.owner.post('/api/work-orders', {
    customer: { name: 'สมชาย', phone: '0812345678' },
    device: { brand: 'Apple', model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(created.status).toBe(201);
  const id: string = created.body.id;
  await admin.query(
    `UPDATE work_orders SET status = $1::text::work_order_status, technician_user_id = $2,
            cancellation_reason = CASE WHEN $1::text = 'CANCELLED' THEN 'test' END
      WHERE shop_id = $3 AND id = $4`,
    [status, technicianId, shop.id, id],
  );
  return id;
}

async function addPart(
  owner: Browser,
  name = `จอ ${Math.random()}`,
  unitPriceSatang = 170_000,
) {
  const response = await owner.post('/api/parts', {
    name,
    unitCostSatang: 100_000,
    unitPriceSatang,
  });
  expect(response.status).toBe(201);
  return response.body.id as string;
}

const labor = (unitPriceSatang = 80_000) => ({
  kind: 'LABOR',
  description: 'ค่าเปลี่ยนจอ',
  quantity: 1,
  unitPriceSatang,
});

const quotation = (items: object[] = [labor()], expiresOn = '2099-01-31') => ({
  items,
  expiresOn,
});

const detailOf = async (id: string) =>
  (await shop.owner.get(`/api/work-orders/${id}`)).body;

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

afterAll(async () => {
  await app.close();
  await admin.end();
});

describe('sending a Quotation (AC-11)', () => {
  it('is SENT at once, totalled by the server, and waits for Approval', async () => {
    const id = await workOrderAt('DIAGNOSING');
    const partId = await addPart(shop.owner, 'จอ iPhone 13');

    const response = await browsers.receptionist.post(quotationsOf(id), {
      ...quotation([labor(80_000), { kind: 'PART', partId, quantity: 2 }]),
      // A total from the client is not what gets recorded.
      totalSatang: 1,
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual([
      expect.objectContaining({
        status: 'SENT',
        totalSatang: 420_000,
        expiresOn: '2099-01-31',
        expired: false,
        supersededByQuotationId: null,
        items: [
          expect.objectContaining({
            kind: 'LABOR',
            partId: null,
            description: 'ค่าเปลี่ยนจอ',
            quantity: 1,
            unitPriceSatang: 80_000,
          }),
          expect.objectContaining({
            kind: 'PART',
            partId,
            description: 'จอ iPhone 13',
            quantity: 2,
            unitPriceSatang: 170_000,
          }),
        ],
      }),
    ]);
    expect((await detailOf(id)).status).toBe('WAITING_FOR_APPROVAL');
    expect((await browsers.technician.get(quotationsOf(id))).body).toEqual(
      response.body,
    );
  });
});

/** Sends one and gives back the list, newest first. */
async function send(id: string, body: object = quotation()) {
  const response = await shop.owner.post(quotationsOf(id), body);
  expect(response.status).toBe(201);
  return response.body as Quotation[];
}

const quotationsIn = async (id: string): Promise<Quotation[]> =>
  (await shop.owner.get(quotationsOf(id))).body;

/** What a send leaves behind, apart from what the Work Order shows. */
const sentRecords = async (id: string) =>
  (
    await admin.query(
      `SELECT (SELECT count(*)::int FROM quotation_items i JOIN quotations q ON q.id = i.quotation_id
                WHERE q.work_order_id = $1) AS items,
              (SELECT count(*)::int FROM audit_logs
                WHERE action = 'quotation.sent' AND details->>'workOrderId' = $1::text) AS audit`,
      [id],
    )
  ).rows[0];

/** Nothing of a refused or failed first send is left. */
async function expectUntouched(id: string, status: WorkOrderStatus) {
  expect(await quotationsIn(id)).toEqual([]);
  const detail = await detailOf(id);
  expect(detail.status).toBe(status);
  // Only the entry from opening it.
  expect(detail.history).toHaveLength(1);
  expect(await sentRecords(id)).toEqual({ items: 0, audit: 0 });
}

describe('a new version (AC-12)', () => {
  it('supersedes the one waiting, and the status stays', async () => {
    const id = await workOrderAt();
    const [first] = await send(id);

    const list = await send(id, quotation([labor(90_000)]));

    expect(list).toEqual([
      expect.objectContaining({ status: 'SENT', totalSatang: 90_000 }),
      { ...first, status: 'SUPERSEDED', supersededByQuotationId: list[0].id },
    ]);
    const detail = await detailOf(id);
    expect(detail.status).toBe('WAITING_FOR_APPROVAL');
    expect(
      detail.history.filter(
        (entry: { to: string }) => entry.to === 'WAITING_FOR_APPROVAL',
      ),
    ).toHaveLength(1);
  });

  it('also replaces one that has expired', async () => {
    const id = await workOrderAt();
    const [first] = await send(id);
    await admin.query(
      `UPDATE quotations SET expires_at = now() - interval '1 minute' WHERE id = $1`,
      [first.id],
    );
    expect((await quotationsIn(id))[0]).toMatchObject({
      status: 'SENT',
      expired: true,
    });

    const list = await send(id);

    expect(list.map((one) => one.status)).toEqual(['SENT', 'SUPERSEDED']);
  });

  it('leaves one SENT when two are sent at once', async () => {
    const id = await workOrderAt();

    const responses = await Promise.all(
      [1, 2].map(() => shop.owner.post(quotationsOf(id), quotation())),
    );

    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    expect((await quotationsIn(id)).map((one) => one.status)).toEqual([
      'SENT',
      'SUPERSEDED',
    ]);
    expect((await detailOf(id)).history).toHaveLength(2);
  });

  it('is added beside an approved one during the repair', async () => {
    const id = await workOrderAt('IN_PROGRESS');
    await quotationItem(admin, shop.id, id, randomUUID());

    const list = await send(id);

    expect(list.map((one) => one.status)).toEqual(['SENT', 'APPROVED']);
    expect((await detailOf(id)).status).toBe('WAITING_FOR_APPROVAL');
  });

  it.each(['put', 'patch'] as const)(
    'cannot be changed with %s',
    async (method) => {
      const id = await workOrderAt();
      const [sent] = await send(id);

      const response = await shop.owner.send(
        method,
        `${quotationsOf(id)}/${sent.id}`,
        quotation([labor(1)]),
      );

      expect(response.status).toBe(404);
      expect(await quotationsIn(id)).toEqual([sent]);
    },
  );
});

describe('what is kept of each line (AC-11)', () => {
  it('takes a price and description from staff over the Part’s', async () => {
    const id = await workOrderAt();
    const partId = await addPart(shop.owner);

    const [sent] = await send(
      id,
      quotation([
        {
          kind: 'PART',
          partId,
          description: 'จอแท้',
          quantity: 1,
          unitPriceSatang: 150_000,
        },
      ]),
    );

    expect(sent.items[0]).toMatchObject({
      description: 'จอแท้',
      unitPriceSatang: 150_000,
    });
  });

  it('does not change when the Part does', async () => {
    const id = await workOrderAt();
    const partId = await addPart(shop.owner, 'แบตเตอรี่', 50_000);
    const sent = await send(
      id,
      quotation([{ kind: 'PART', partId, quantity: 1 }]),
    );

    const changed = await shop.owner.patch(`/api/parts/${partId}`, {
      name: 'แบตเตอรี่รุ่นใหม่',
      unitPriceSatang: 90_000,
    });

    expect(changed.status).toBe(200);
    expect(await quotationsIn(id)).toEqual(sent);
  });

  it('knows its own Part by an id in any case', async () => {
    const id = await workOrderAt();
    const partId = await addPart(shop.owner);

    const [sent] = await send(
      id,
      quotation([{ kind: 'PART', partId: partId.toUpperCase(), quantity: 1 }]),
    );

    expect(sent.items[0].partId).toBe(partId);
  });

  it('cannot use another Shop’s Part', async () => {
    const id = await workOrderAt();
    const theirs = await addPart(other.owner);

    const response = await shop.owner.post(
      quotationsOf(id),
      quotation([labor(), { kind: 'PART', partId: theirs, quantity: 1 }]),
    );

    expect(response.body.code).toBe('UNKNOWN_PART');
    await expectUntouched(id, 'DIAGNOSING');
  });

  it.each([
    ['no lines', [], 'VALIDATION'],
    ['nothing to pay', [labor(0)], 'INVALID_TOTAL'],
    [
      'more than the column holds',
      [{ ...labor(2_000_000_000), quantity: 2 }],
      'INVALID_TOTAL',
    ],
    ['a quantity of 0', [{ ...labor(), quantity: 0 }], 'VALIDATION'],
  ])('refuses %s', async (_case, items, code) => {
    const id = await workOrderAt();

    const response = await shop.owner.post(quotationsOf(id), quotation(items));

    expect(response.status).toBe(400);
    expect(response.body.code).toBe(code);
    await expectUntouched(id, 'DIAGNOSING');
  });
});

describe('the expiry date', () => {
  /** Today in the Shop's calendar, moved by some days. */
  const day = async (offset: number): Promise<string> =>
    (
      await admin.query(
        `SELECT to_char((now() AT TIME ZONE timezone)::date + $2::int, 'YYYY-MM-DD') AS day
           FROM shops WHERE id = $1`,
        [shop.id, offset],
      )
    ).rows[0].day;

  it('ends where that day ends in the Shop’s timezone', async () => {
    const id = await workOrderAt();

    const [sent] = await send(id, quotation([labor()], '2099-01-31'));

    const { rows } = await admin.query(
      'SELECT expires_at FROM quotations WHERE id = $1',
      [sent.id],
    );
    // Asia/Bangkok is UTC+7.
    expect(rows[0].expires_at.toISOString()).toBe('2099-01-31T17:00:00.000Z');
  });

  it('may be today', async () => {
    const id = await workOrderAt();

    const [sent] = await send(id, quotation([labor()], await day(0)));

    expect(sent).toMatchObject({ expiresOn: await day(0), expired: false });
  });

  it('refuses a year the database has no date for', async () => {
    const id = await workOrderAt();

    const response = await shop.owner.post(
      quotationsOf(id),
      quotation([labor()], '0000-01-01'),
    );

    expect(response.status).toBe(400);
    await expectUntouched(id, 'DIAGNOSING');
  });

  it('may not be in the past', async () => {
    const id = await workOrderAt();

    const response = await shop.owner.post(
      quotationsOf(id),
      quotation([labor()], await day(-1)),
    );

    expect(response.body.code).toBe('EXPIRY_IN_PAST');
    await expectUntouched(id, 'DIAGNOSING');
  });
});

describe('atomicity (AC-01, AC-02)', () => {
  it.each([
    'RECEIVED',
    'WAITING_FOR_PARTS',
    'COMPLETED',
    'CANCELLED',
    'DELIVERED',
  ] as const)('refuses to send from %s, changing nothing', async (status) => {
    const id = await workOrderAt(status);

    const response = await shop.owner.post(quotationsOf(id), quotation());

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('INVALID_TRANSITION');
    await expectUntouched(id, status);
  });

  it('writes the Status History and Audit Logs with the send', async () => {
    const id = await workOrderAt();

    await send(id);

    expect((await detailOf(id)).history[0]).toMatchObject({
      from: 'DIAGNOSING',
      to: 'WAITING_FOR_APPROVAL',
    });
    const { rows } = await admin.query(
      `SELECT action FROM audit_logs
        WHERE entity_id = $1 OR details->>'workOrderId' = $1::text ORDER BY action`,
      [id],
    );
    expect(rows.map((row) => row.action)).toEqual([
      'quotation.sent',
      'work_order.created',
      'work_order.status_changed',
    ]);
  });

  /** Makes the last write of a send, its Audit Log, fail for this Work Order. */
  async function failingAudit(id: string, work: () => Promise<void>) {
    await admin.query(`
      CREATE OR REPLACE FUNCTION fail_quotation_audit() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'forced failure'; END $$;
      CREATE TRIGGER fail_quotation_audit BEFORE INSERT ON audit_logs
        FOR EACH ROW WHEN (NEW.action = 'quotation.sent' AND NEW.details->>'workOrderId' = '${id}')
        EXECUTE FUNCTION fail_quotation_audit()`);
    try {
      await work();
    } finally {
      await admin.query('DROP TRIGGER fail_quotation_audit ON audit_logs');
    }
  }

  it('leaves nothing behind when the first send fails part way', async () => {
    const id = await workOrderAt();

    await failingAudit(id, async () => {
      const response = await shop.owner.post(quotationsOf(id), quotation());

      expect(response.status).toBe(500);
      await expectUntouched(id, 'DIAGNOSING');
    });
  });

  it('keeps the one waiting when its replacement fails part way', async () => {
    const id = await workOrderAt();
    const sent = await send(id);

    await failingAudit(id, async () => {
      const response = await shop.owner.post(quotationsOf(id), quotation());

      expect(response.status).toBe(500);
      expect(await quotationsIn(id)).toEqual(sent);
    });
  });
});

// AC-03, AC-04 and AC-11, in the order of ACTORS.
describe('permission matrix', () => {
  it.each(
    ACTORS.map(
      (actor, i) => [actor, [201, 201, 403, 403, 403, 404, 401][i]] as const,
    ),
  )('send: %s gets %i', async (actor, code) => {
    const id = await workOrderAt();

    const response = await browsers[actor].post(quotationsOf(id), quotation());

    expect(response.status).toBe(code);
    expect(await quotationsIn(id)).toHaveLength(code === 201 ? 1 : 0);
  });

  it.each(
    ACTORS.map(
      (actor, i) => [actor, [200, 200, 200, 200, 403, 404, 401][i]] as const,
    ),
  )('read: %s gets %i', async (actor, code) => {
    const id = await workOrderAt();
    await send(id);

    const response = await browsers[actor].get(quotationsOf(id));

    expect(response.status).toBe(code);
  });
});
