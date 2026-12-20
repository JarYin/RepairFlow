import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  PASSWORD,
  signUpShop,
  type TestShop,
} from './support.js';

// Inviting a Customer to the Portal: the Customer's User, its links, and the first
// sign-in (docs/adr/0003, 0004). The Portal's own routes are tested with the Portal.

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let other: TestShop;
const browsers = {} as Record<
  | 'owner'
  | 'receptionist'
  | 'technician'
  | 'customer'
  | 'otherShop'
  | 'anonymous',
  Browser
>;

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shop = await signUpShop(app);
  other = await signUpShop(app);
  Object.assign(browsers, {
    owner: shop.owner,
    receptionist: (await addStaff(app, shop, 'RECEPTIONIST')).browser,
    technician: (await addStaff(app, shop, 'TECHNICIAN')).browser,
    customer: await customerBrowser(app, admin, shop),
    otherShop: other.owner,
    anonymous: new Browser(app),
  });
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

/** A Customer opened by a new Work Order. */
async function newCustomer(
  phone: string | null = `08${Math.floor(Math.random() * 1e8)
    .toString()
    .padStart(8, '0')}`,
  inShop: TestShop = shop,
) {
  const created = await inShop.owner.post('/api/work-orders', {
    customer: { name: 'สมชาย', ...(phone !== null && { phone }) },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(created.status).toBe(201);
  return {
    id: created.body.customer.id as string,
    workOrderId: created.body.id as string,
    phone,
  };
}

const linkOf = (customerId: string) =>
  `/api/customers/${customerId}/access-link`;

const userOf = async (customerId: string) => {
  const { rows } = await admin.query(
    `SELECT id, role, login_id, status, password_hash, display_name
       FROM users WHERE shop_id = $1 AND customer_id = $2`,
    [shop.id, customerId],
  );
  return rows;
};

describe('inviting a Customer who has no User', () => {
  it.each([
    ['owner', '081-234 5678', '0812345678'],
    ['receptionist', '(082) 345.6789', '0823456789'],
  ] as const)(
    'lets %s create an INVITED CUSTOMER User whose login is the phone %s',
    async (who, phone, loginId) => {
      const customer = await newCustomer(phone);

      const response = await browsers[who].post(linkOf(customer.id));

      expect(response.status).toBe(201);
      expect(response.body.link).toEqual({
        token: expect.any(String),
        purpose: 'INVITE',
        expiresAt: expect.any(String),
      });
      expect(response.body.user).toEqual({
        id: expect.any(String),
        displayName: 'สมชาย',
        loginId,
        role: 'CUSTOMER',
        status: 'INVITED',
      });
      expect(await userOf(customer.id)).toEqual([
        expect.objectContaining({
          id: response.body.user.id,
          role: 'CUSTOMER',
          login_id: loginId,
          status: 'INVITED',
          password_hash: null,
        }),
      ]);
    },
  );
});

describe('a Customer who already has a User', () => {
  it('gets a new invite link while INVITED, and the old one stops working', async () => {
    const customer = await newCustomer();
    const first = await browsers.receptionist.post(linkOf(customer.id));
    const second = await browsers.owner.post(linkOf(customer.id));

    expect(second.status).toBe(201);
    expect(second.body.link.purpose).toBe('INVITE');
    expect(second.body.user.id).toBe(first.body.user.id);
    expect(second.body.link.token).not.toBe(first.body.link.token);
    expect(await userOf(customer.id)).toHaveLength(1);

    const old = await accept(first.body.link.token);
    expect(old.status).toBe(400);
    expect(old.body.code).toBe('LINK_INVALID');
    const current = await accept(second.body.link.token);
    expect(current.status).toBe(200);
  });

  it('gets a reset link once the password is set, and the old one stops working', async () => {
    const customer = await newCustomer();
    const invited = await browsers.receptionist.post(linkOf(customer.id));
    const first = await accept(invited.body.link.token);
    expect(first.status).toBe(200);

    const reset = await browsers.receptionist.post(linkOf(customer.id));
    const newer = await browsers.owner.post(linkOf(customer.id));

    expect(reset.status).toBe(201);
    expect(reset.body.user.status).toBe('ACTIVE');
    expect(reset.body.link.purpose).toBe('RESET');
    expect(newer.body.link.purpose).toBe('RESET');
    expect((await accept(reset.body.link.token)).status).toBe(400);
    expect(
      (await accept(newer.body.link.token, 'a brand new password')).status,
    ).toBe(200);
    // The reset ended the session the first link had started.
    expect((await first.browser.get('/api/auth/me')).status).toBe(401);
  });

  it('gives every first invite made at once the same User, and only the newest link works', async () => {
    // The race is a few milliseconds wide, so many Customers, each invited by many.
    for (let round = 0; round < 5; round += 1) {
      const customer = await newCustomer();

      const responses = await Promise.all(
        Array.from({ length: 6 }, (_, index) =>
          (index % 2 ? browsers.owner : browsers.receptionist).post(
            linkOf(customer.id),
          ),
        ),
      );

      // Not LOGIN_ID_TAKEN for the late ones: the phone is this Customer's own.
      expect(responses.map((response) => response.status)).toEqual(
        Array(6).fill(201),
      );
      expect(new Set(responses.map((one) => one.body.user.id)).size).toBe(1);
      expect(await userOf(customer.id)).toHaveLength(1);
      const accepted = await Promise.all(
        responses.map((one) => accept(one.body.link.token)),
      );
      expect(
        accepted.map((one) => one.status).sort((a, b) => a - b),
      ).toEqual([200, 400, 400, 400, 400, 400]);
    }
  });

  it('is refused a link while disabled', async () => {
    const customer = await newCustomer();
    await browsers.owner.post(linkOf(customer.id));
    await admin.query(
      `UPDATE users SET status = 'DISABLED' WHERE shop_id = $1 AND customer_id = $2`,
      [shop.id, customer.id],
    );

    const response = await browsers.owner.post(linkOf(customer.id));

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('USER_DISABLED');
  });
});

/** Accepts a link as a Customer would, from a browser that has nothing yet. */
async function accept(token: string, password = PASSWORD, inShop = shop) {
  const browser = new Browser(app);
  const response = await browser.post('/api/auth/access-link', {
    shopSlug: inShop.slug,
    token,
    password,
  });
  return Object.assign(response, { browser });
}

describe('the Customer accepting the link', () => {
  it('sets the password, signs in as a CUSTOMER and can log in with the phone', async () => {
    const customer = await newCustomer('0899999001');
    const { body } = await browsers.receptionist.post(linkOf(customer.id));

    const accepted = await accept(body.link.token);

    expect(accepted.status).toBe(200);
    expect(accepted.body.user).toEqual({
      id: body.user.id,
      displayName: 'สมชาย',
      loginId: '0899999001',
      role: 'CUSTOMER',
    });
    expect((await userOf(customer.id))[0].status).toBe('ACTIVE');
    expect((await accepted.browser.get('/api/auth/me')).status).toBe(200);

    const login = await new Browser(app).post('/api/auth/login', {
      shopSlug: shop.slug,
      loginId: '0899999001',
      password: PASSWORD,
    });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe('CUSTOMER');
  });

  it('works once only', async () => {
    const customer = await newCustomer();
    const { body } = await browsers.owner.post(linkOf(customer.id));

    const results = await Promise.all([
      accept(body.link.token),
      accept(body.link.token),
    ]);

    expect(
      results.map((result) => result.status).sort((a, b) => a - b),
    ).toEqual([200, 400]);
    expect((await accept(body.link.token)).body.code).toBe('LINK_INVALID');
  });

  it('does not work after it expires', async () => {
    const customer = await newCustomer();
    const { body } = await browsers.owner.post(linkOf(customer.id));
    await admin.query(
      `UPDATE access_links SET expires_at = now() - interval '1 second'
        WHERE shop_id = $1 AND user_id = $2`,
      [shop.id, body.user.id],
    );

    const response = await accept(body.link.token);

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('LINK_INVALID');
    expect((await userOf(customer.id))[0].status).toBe('INVITED');
  });

  it('expires an invite after 72 hours', async () => {
    const customer = await newCustomer();
    const { body } = await browsers.owner.post(linkOf(customer.id));

    const hours =
      (Date.parse(body.link.expiresAt) - Date.now()) / (60 * 60 * 1000);

    expect(hours).toBeGreaterThan(71.9);
    expect(hours).toBeLessThanOrEqual(72);
  });

  it('cannot log in before the password is set', async () => {
    const customer = await newCustomer('0899999002');
    await browsers.owner.post(linkOf(customer.id));

    const login = await new Browser(app).post('/api/auth/login', {
      shopSlug: shop.slug,
      loginId: '0899999002',
      password: PASSWORD,
    });

    expect(login.status).toBe(401);
  });
});

describe('who may be invited', () => {
  it('refuses a phone that another User of the Shop already signs in with', async () => {
    const first = await newCustomer('0877777001');
    const second = await newCustomer('0877777001');
    expect((await browsers.owner.post(linkOf(first.id))).status).toBe(201);

    const response = await browsers.owner.post(linkOf(second.id));

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('LOGIN_ID_TAKEN');
    expect(await userOf(second.id)).toEqual([]);
  });

  it('refuses a phone that is a staff login', async () => {
    const customer = await newCustomer('0877777002');
    await admin.query(
      `INSERT INTO users (shop_id, role, login_id, display_name, status)
       VALUES ($1, 'TECHNICIAN', '0877777002', 'ช่าง', 'INVITED')`,
      [shop.id],
    );

    const response = await browsers.owner.post(linkOf(customer.id));

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('LOGIN_ID_TAKEN');
  });

  it('lets another Shop use the same phone', async () => {
    const mine = await newCustomer('0877777003');
    const theirs = await newCustomer('0877777003', other);

    expect((await browsers.owner.post(linkOf(mine.id))).status).toBe(201);
    expect((await other.owner.post(linkOf(theirs.id))).status).toBe(201);
  });

  it.each([null, 'โทรหาที่ร้าน', '12'])(
    'refuses a Customer whose phone is %s',
    async (phone) => {
      const customer = await newCustomer(phone);

      const response = await browsers.owner.post(linkOf(customer.id));

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('CUSTOMER_PHONE_INVALID');
      expect(await userOf(customer.id)).toEqual([]);
    },
  );

  it('is not found for an unknown Customer', async () => {
    const response = await browsers.owner.post(linkOf(randomUUID()));

    expect(response.status).toBe(404);
  });
});

describe('another Shop', () => {
  it('cannot invite or reset our Customer', async () => {
    const customer = await newCustomer();
    await browsers.owner.post(linkOf(customer.id));

    const response = await other.owner.post(linkOf(customer.id));

    expect(response.status).toBe(404);
  });

  it('cannot use our link at its own address', async () => {
    const customer = await newCustomer();
    const { body } = await browsers.owner.post(linkOf(customer.id));

    const response = await accept(body.link.token, PASSWORD, other);

    expect(response.status).toBe(400);
    expect((await userOf(customer.id))[0].status).toBe('INVITED');
  });
});

describe('who may issue the link', () => {
  it.each([
    ['owner', 201],
    ['receptionist', 201],
    ['technician', 403],
    ['customer', 403],
    ['anonymous', 401],
  ] as const)('%s gets %i', async (who, status) => {
    const customer = await newCustomer();

    const response = await browsers[who].post(linkOf(customer.id));

    expect(response.status).toBe(status);
    expect((await userOf(customer.id)).length).toBe(status === 201 ? 1 : 0);
  });
});

describe('the staff side of Users', () => {
  it('does not list Customers', async () => {
    const customer = await newCustomer('0866666001');
    await browsers.owner.post(linkOf(customer.id));
    await admin.query(
      `UPDATE users SET status = 'ACTIVE' WHERE shop_id = $1 AND customer_id = $2`,
      [shop.id, customer.id],
    );

    const list = await browsers.owner.get('/api/users');

    expect(list.status).toBe(200);
    expect(list.body.map((user: { role: string }) => user.role)).not.toContain(
      'CUSTOMER',
    );
    expect(JSON.stringify(list.body)).not.toContain('0866666001');
  });

  it("cannot change a Customer's User or issue its link as a staff User", async () => {
    const customer = await newCustomer();
    const { body } = await browsers.owner.post(linkOf(customer.id));

    const patch = await browsers.owner.patch(`/api/users/${body.user.id}`, {
      disabled: true,
    });
    const link = await browsers.owner.post(
      `/api/users/${body.user.id}/access-link`,
    );

    expect(patch.status).toBe(404);
    expect(link.status).toBe(404);
    expect((await userOf(customer.id))[0].status).toBe('INVITED');
  });
});

describe('the Audit Log', () => {
  it('records who issued each link, without the token', async () => {
    const customer = await newCustomer('0855555001');
    const invite = await browsers.receptionist.post(linkOf(customer.id));
    const reissue = await browsers.owner.post(linkOf(customer.id));
    await accept(reissue.body.link.token);
    const reset = await browsers.receptionist.post(linkOf(customer.id));
    const receptionistId = (
      await admin.query(
        `SELECT id FROM users WHERE shop_id = $1 AND role = 'RECEPTIONIST' LIMIT 1`,
        [shop.id],
      )
    ).rows[0].id;

    const { rows } = await admin.query(
      `SELECT actor_user_id, action, details FROM audit_logs
        WHERE shop_id = $1 AND entity_type = 'user' AND entity_id = $2
        ORDER BY created_at, id`,
      [shop.id, invite.body.user.id],
    );

    expect(rows.map((row) => [row.action, row.details.purpose])).toEqual([
      ['user.invited', undefined],
      ['user.access_link_issued', 'INVITE'],
      ['user.access_link_issued', 'INVITE'],
      ['user.password_set', undefined],
      ['user.access_link_issued', 'RESET'],
    ]);
    expect(rows[0]).toMatchObject({
      actor_user_id: receptionistId,
      details: {
        role: 'CUSTOMER',
        loginId: '0855555001',
        customerId: customer.id,
      },
    });
    expect(rows[1].actor_user_id).toBe(receptionistId);
    expect(rows[2].actor_user_id).toBe(shop.ownerId);
    expect(rows[4].actor_user_id).toBe(receptionistId);
    const text = JSON.stringify(rows);
    for (const { body } of [invite, reissue, reset]) {
      expect(text).not.toContain(body.link.token);
    }
  });
});

describe('the Work Order of a Customer', () => {
  it('shows whether the Customer has a User, and who may invite', async () => {
    const customer = await newCustomer();
    const detail = (who: keyof typeof browsers) =>
      browsers[who].get(`/api/work-orders/${customer.workOrderId}`);

    const before = await detail('receptionist');
    expect(before.body.customerUser).toBeNull();
    expect(before.body.allowed.inviteCustomer).toBe(true);
    expect((await detail('owner')).body.allowed.inviteCustomer).toBe(true);
    expect((await detail('technician')).body.allowed.inviteCustomer).toBe(
      false,
    );
    expect((await detail('technician')).body.customerUser).toBeNull();

    const { body } = await browsers.receptionist.post(linkOf(customer.id));
    expect((await detail('owner')).body.customerUser).toEqual({
      status: 'INVITED',
    });
    await accept(body.link.token);
    const after = await detail('owner');
    expect(after.body.customerUser).toEqual({ status: 'ACTIVE' });
    expect(after.body.allowed.inviteCustomer).toBe(true);
    expect((await detail('technician')).body.customerUser).toEqual({
      status: 'ACTIVE',
    });
  });
});
