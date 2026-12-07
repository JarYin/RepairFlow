import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { WorkOrderStatus } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { hashPassword } from '../src/users/secrets.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  PASSWORD,
  signUpShop,
  type TestShop,
} from './support.js';

const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(64, 7),
]);

const ACTORS = [
  'owner',
  'receptionist',
  'technician', // assigned to the Work Order
  'otherTechnician',
  'customer',
  'otherShop', // the Owner of another Shop
  'anonymous',
] as const;
type ActorName = (typeof ACTORS)[number];

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let other: TestShop;
let technicianId: string;
const browsers = {} as Record<ActorName, Browser>;

// Customer accounts arrive in Sprint 4, so there is no route that makes one yet.
async function customerBrowser(shop: TestShop): Promise<Browser> {
  const customerId = randomUUID();
  await admin.query(
    `INSERT INTO customers (shop_id, id, name) VALUES ($1, $2, 'portal')`,
    [shop.id, customerId],
  );
  await admin.query(
    `INSERT INTO users (shop_id, role, login_id, display_name, password_hash, customer_id, status)
     VALUES ($1, 'CUSTOMER', '0800000000', 'ลูกค้า', $2, $3, 'ACTIVE')`,
    [shop.id, await hashPassword(PASSWORD), customerId],
  );
  const browser = new Browser(app);
  const response = await browser.post('/api/auth/login', {
    shopSlug: shop.slug,
    loginId: '0800000000',
    password: PASSWORD,
  });
  expect(response.status).toBe(200);
  return browser;
}

const newWorkOrder = () => ({
  customer: { name: 'สมชาย', phone: '0812345678' },
  device: { brand: 'Apple', model: 'iPhone 13' },
  problemDescription: 'จอไม่ติด',
});

/** A fresh Work Order at the given status, assigned to the technician. */
async function workOrderAt(status: WorkOrderStatus = 'RECEIVED') {
  const created = await shop.owner.post('/api/work-orders', newWorkOrder());
  expect(created.status).toBe(201);
  const id: string = created.body.id;
  // Some statuses are only reachable through Quotations (Sprint 4).
  await admin.query(
    `UPDATE work_orders SET status = $1::text::work_order_status, technician_user_id = $2,
            cancellation_reason = CASE WHEN $1::text = 'CANCELLED' THEN 'test' END
      WHERE shop_id = $3 AND id = $4`,
    [status, technicianId, shop.id, id],
  );
  return id;
}

const statusOf = async (id: string) =>
  (await shop.owner.get(`/api/work-orders/${id}`)).body.status;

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
    customer: await customerBrowser(shop),
    otherShop: other.owner,
    anonymous: new Browser(app),
  });
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

// AC-03 and AC-04: the permission table of docs/architecture.md, one row per action,
// in the order of ACTORS. 404 means another Shop cannot even tell the id exists.
// Another Shop's Owner opening a Work Order opens it in their own Shop.
describe('permission matrix', () => {
  type Row = [
    action: string,
    status: WorkOrderStatus,
    call: (browser: Browser, id: string) => Promise<{ status: number }>,
    expected: number[],
  ];

  const change =
    (to: WorkOrderStatus, reason?: string) => (b: Browser, id: string) =>
      b.post(`/api/work-orders/${id}/status`, { to, reason });

  //                          owner recep tech  other cust  shop  anon
  const MATRIX: Row[] = [
    [
      'view',
      'RECEIVED',
      (b, id) => b.get(`/api/work-orders/${id}`),
      [200, 200, 200, 200, 403, 404, 401],
    ],
    [
      'list',
      'RECEIVED',
      (b) => b.get('/api/work-orders'),
      [200, 200, 200, 200, 403, 200, 401],
    ],
    [
      'search Customers',
      'RECEIVED',
      (b) => b.get('/api/customers'),
      [200, 200, 200, 200, 403, 200, 401],
    ],
    [
      'open',
      'RECEIVED',
      (b) => b.post('/api/work-orders', newWorkOrder()),
      [201, 201, 403, 403, 403, 201, 401],
    ],
    [
      'start diagnosing',
      'RECEIVED',
      change('DIAGNOSING'),
      [200, 403, 200, 403, 403, 404, 401],
    ],
    [
      'pause for parts',
      'IN_PROGRESS',
      change('WAITING_FOR_PARTS'),
      [200, 403, 200, 403, 403, 404, 401],
    ],
    [
      'complete',
      'IN_PROGRESS',
      change('COMPLETED'),
      [200, 403, 200, 403, 403, 404, 401],
    ],
    [
      'cancel',
      'DIAGNOSING',
      change('CANCELLED', 'ไม่ซ่อม'),
      [200, 200, 403, 403, 403, 404, 401],
    ],
    [
      'deliver',
      'COMPLETED',
      change('DELIVERED'),
      [200, 200, 403, 403, 403, 404, 401],
    ],
    [
      'return unrepaired',
      'CANCELLED',
      change('DELIVERED'),
      [200, 200, 403, 403, 403, 404, 401],
    ],
    [
      'assign',
      'RECEIVED',
      (b, id) =>
        b.put(`/api/work-orders/${id}/technician`, { technicianUserId: null }),
      [200, 200, 403, 403, 403, 404, 401],
    ],
    [
      'record repair notes',
      'DIAGNOSING',
      (b, id) =>
        b.put(`/api/work-orders/${id}/repair-notes`, { repairNotes: 'x' }),
      [200, 403, 200, 403, 403, 404, 401],
    ],
    [
      'add a photo',
      'RECEIVED',
      (b, id) =>
        b.send('post', `/api/work-orders/${id}/images`, JPEG, {
          'content-type': 'image/jpeg',
        }),
      [201, 201, 201, 403, 403, 404, 401],
    ],
    [
      'manage staff',
      'RECEIVED',
      (b) => b.get('/api/users'),
      [200, 403, 403, 403, 403, 200, 401],
    ],
    [
      'invite staff',
      'RECEIVED',
      (b) =>
        b.post('/api/users', {
          displayName: 'x',
          loginId: `x-${randomUUID()}`,
          role: 'TECHNICIAN',
        }),
      [201, 403, 403, 403, 403, 201, 401],
    ],
    [
      'list Technicians',
      'RECEIVED',
      (b) => b.get('/api/users/technicians'),
      [200, 200, 200, 200, 403, 200, 401],
    ],
  ];

  describe.each(MATRIX)('%s', (_action, status, call, expected) => {
    it.each(ACTORS.map((actor, i) => [actor, expected[i]] as const))(
      '%s gets %i',
      async (actor, code) => {
        const id = await workOrderAt(status);
        const response = await call(browsers[actor], id);

        expect(response.status).toBe(code);
      },
    );
  });
});

describe('opening a Work Order (AC-07)', () => {
  it('starts at RECEIVED with the first Status History entry', async () => {
    const created = await browsers.receptionist.send(
      'post',
      '/api/work-orders',
      { ...newWorkOrder(), promisedDate: '2030-01-31' },
    );

    expect(created.body).toMatchObject({
      status: 'RECEIVED',
      promisedDate: '2030-01-31',
      technician: null,
      overdue: false,
      customer: { name: 'สมชาย' },
      device: { model: 'iPhone 13' },
    });
    expect(created.body.history).toEqual([
      expect.objectContaining({ from: null, to: 'RECEIVED' }),
    ]);
  });

  it('numbers Work Orders per Shop, also when opened at once', async () => {
    const fresh = await signUpShop(app);
    const opened = await Promise.all(
      Array.from({ length: 5 }, () =>
        fresh.owner.post('/api/work-orders', newWorkOrder()),
      ),
    );

    expect(opened.map((r) => r.body.number).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5,
    ]);
  });

  it('cannot use another Shop’s Customer or Device', async () => {
    const theirs = (await other.owner.post('/api/work-orders', newWorkOrder()))
      .body;
    const response = await shop.owner.post('/api/work-orders', {
      ...newWorkOrder(),
      customer: { id: theirs.customer.id },
      device: { id: theirs.device.id },
    });

    expect(response.status).toBe(400);
  });

  it('refuses a Device of a different Customer', async () => {
    const first = (await shop.owner.post('/api/work-orders', newWorkOrder()))
      .body;
    const second = (await shop.owner.post('/api/work-orders', newWorkOrder()))
      .body;

    const response = await shop.owner.post('/api/work-orders', {
      ...newWorkOrder(),
      customer: { id: first.customer.id },
      device: { id: second.device.id },
    });

    expect(response.body.code).toBe('UNKNOWN_DEVICE');
  });
});

describe('changing status', () => {
  it('AC-01 refuses a move that is not in the table and records nothing', async () => {
    const id = await workOrderAt('RECEIVED');

    const response = await shop.owner.post(`/api/work-orders/${id}/status`, {
      to: 'IN_PROGRESS',
    });

    expect(response.status).toBe(409);
    const detail = (await shop.owner.get(`/api/work-orders/${id}`)).body;
    expect(detail.status).toBe('RECEIVED');
    expect(detail.history).toHaveLength(1);
  });

  it.each([
    ['DIAGNOSING', 'WAITING_FOR_APPROVAL'],
    ['WAITING_FOR_APPROVAL', 'IN_PROGRESS'],
    ['WAITING_FOR_APPROVAL', 'DIAGNOSING'],
  ] as const)('refuses %s → %s without a Quotation', async (from, to) => {
    const id = await workOrderAt(from);

    const response = await shop.owner.post(`/api/work-orders/${id}/status`, {
      to,
    });

    expect(response.status).toBe(409);
    expect(await statusOf(id)).toBe(from);
  });

  it('AC-33 needs a reason to cancel', async () => {
    const id = await workOrderAt('RECEIVED');

    const response = await shop.owner.post(`/api/work-orders/${id}/status`, {
      to: 'CANCELLED',
      reason: '   ',
    });

    expect(response.body.code).toBe('REASON_REQUIRED');
    expect(await statusOf(id)).toBe('RECEIVED');
  });

  it('lets only one of two changes made at once through', async () => {
    const id = await workOrderAt('RECEIVED');
    const start = () =>
      shop.owner.post(`/api/work-orders/${id}/status`, { to: 'DIAGNOSING' });

    const results = await Promise.all([start(), start()]);

    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 409,
    ]);
  });

  it('AC-02 writes status, history and Audit Log together or not at all', async () => {
    const id = await workOrderAt('RECEIVED');
    const records = async () =>
      (
        await admin.query(
          `SELECT (SELECT count(*)::int FROM status_history WHERE work_order_id = $1) AS history,
                  (SELECT count(*)::int FROM audit_logs
                    WHERE entity_id = $1 AND action = 'work_order.status_changed') AS audit`,
          [id],
        )
      ).rows[0];
    // Make the last write of the request, the Audit Log, fail for this Work Order.
    await admin.query(`
      CREATE OR REPLACE FUNCTION fail_audit() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'forced failure'; END $$;
      CREATE TRIGGER fail_audit BEFORE INSERT ON audit_logs
        FOR EACH ROW WHEN (NEW.entity_id = '${id}') EXECUTE FUNCTION fail_audit()`);

    try {
      const response = await shop.owner.post(`/api/work-orders/${id}/status`, {
        to: 'DIAGNOSING',
      });

      expect(response.status).toBe(500);
      expect(await statusOf(id)).toBe('RECEIVED');
      // Only the history entry from opening it.
      expect(await records()).toEqual({ history: 1, audit: 0 });
    } finally {
      await admin.query('DROP TRIGGER fail_audit ON audit_logs');
    }
  });
});

describe('assigning a Technician (AC-09)', () => {
  it('shows who is responsible and records who changed it', async () => {
    const id = await workOrderAt('RECEIVED');

    const response = await browsers.receptionist.put(
      `/api/work-orders/${id}/technician`,
      { technicianUserId: technicianId },
    );

    expect(response.body.technician.id).toBe(technicianId);
    const { rows } = await admin.query(
      `SELECT actor_user_id IS NOT NULL AS has_actor, details->>'to' AS "to"
         FROM audit_logs WHERE entity_id = $1 AND action = 'work_order.assigned'`,
      [id],
    );
    expect(rows).toEqual([{ has_actor: true, to: technicianId }]);
  });

  it('accepts only an active Technician of the same Shop', async () => {
    const id = await workOrderAt('RECEIVED');
    const theirs = await addStaff(app, other, 'TECHNICIAN');

    for (const technicianUserId of [shop.ownerId, theirs.id, randomUUID()]) {
      const response = await shop.owner.put(
        `/api/work-orders/${id}/technician`,
        { technicianUserId },
      );
      expect(response.body.code).toBe('UNKNOWN_TECHNICIAN');
    }
  });
});

describe('searching and filtering', () => {
  let search: TestShop;
  let techId: string;
  const find = async (query: string) =>
    (await search.owner.get(`/api/work-orders?${query}`)).body.items.map(
      (item: { number: number }) => item.number,
    );

  beforeAll(async () => {
    search = await signUpShop(app);
    techId = (await addStaff(app, search, 'TECHNICIAN')).id;
    const open = (name: string, model: string, promisedDate?: string) =>
      search.owner.post('/api/work-orders', {
        customer: { name, phone: '0899999999' },
        device: { model },
        problemDescription: `${model} เปิดไม่ติด`,
        promisedDate,
      });
    const first = await open('Anan', 'MacBook', '2020-01-01');
    await open('Nida', 'iPad 9', '2099-01-01');
    await open('Pim', 'Switch');
    await search.owner.put(`/api/work-orders/${first.body.id}/technician`, {
      technicianUserId: techId,
    });
    await search.owner.post(`/api/work-orders/${first.body.id}/status`, {
      to: 'DIAGNOSING',
    });
    // 00:30 on 2 May in Bangkok, which is still 1 May in UTC.
    await admin.query(
      `UPDATE work_orders SET created_at = '2026-05-01T17:30:00Z'
        WHERE shop_id = $1 AND number = 3`,
      [search.id],
    );
  });

  it.each([
    ['', [3, 2, 1]],
    ['status=DIAGNOSING', [1]],
    ['overdue=true', [1]],
    ['customer=nid', [2]],
    ['customer=0899', [3, 2, 1]],
    ['customer=nobody', []],
    ['q=macbook', [1]],
    ['q=WO-2', [2]],
    ['q=%25', []],
    ['from=2026-05-02&to=2026-05-02', [3]],
    ['from=2026-05-01&to=2026-05-01', []],
  ])('%j finds %j', async (query, expected) => {
    expect(await find(query)).toEqual(expected);
  });

  it('filters by Technician', async () => {
    expect(await find(`technicianId=${techId}`)).toEqual([1]);
  });

  it('pages', async () => {
    const body = (await search.owner.get('/api/work-orders?page=2')).body;

    expect(body).toMatchObject({ items: [], total: 3, page: 2, pageSize: 20 });
  });

  it('refuses a filter it does not understand', async () => {
    const response = await search.owner.get('/api/work-orders?status=NOPE');

    expect(response.status).toBe(400);
  });
});

describe('photos (AC-08)', () => {
  const upload = (browser: Browser, id: string, bytes = JPEG) =>
    browser.send('post', `/api/work-orders/${id}/images`, bytes, {
      'content-type': 'image/jpeg',
    });

  it('reads back the same bytes, only for a signed-in User of the Shop', async () => {
    const id = await workOrderAt();
    const imageId = (await upload(shop.owner, id)).body.images[0].id;
    const path = `/api/work-orders/${id}/images/${imageId}`;

    const read = await shop.owner.get(path);

    expect(read.status).toBe(200);
    expect(Buffer.from(read.body)).toEqual(JPEG);
    expect(read.headers['content-type']).toBe('image/jpeg');
    expect(read.headers['cache-control']).toContain('private');
    expect((await browsers.anonymous.get(path)).status).toBe(401);
    expect((await browsers.otherShop.get(path)).status).toBe(404);
  });

  it('takes at most five, even sent at once', async () => {
    const id = await workOrderAt();

    const results = await Promise.all(
      Array.from({ length: 7 }, () => upload(shop.owner, id)),
    );

    expect(results.filter((r) => r.status === 201)).toHaveLength(5);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
  });

  it('refuses bytes that are not an image, whatever the header says', async () => {
    const id = await workOrderAt();

    const response = await upload(
      shop.owner,
      id,
      Buffer.from('<script>alert(1)</script>'),
    );

    expect(response.status).toBe(415);
  });

  it('refuses a file over the size limit', async () => {
    const id = await workOrderAt();

    const response = await upload(
      shop.owner,
      id,
      Buffer.concat([JPEG, Buffer.alloc(3 * 1024 * 1024)]),
    );

    expect(response.status).toBe(413);
  });
});
