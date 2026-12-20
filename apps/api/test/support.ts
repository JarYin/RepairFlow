import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request, { type Response } from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { DatabaseService } from '../src/database/database.service.js';
import type { ReservationLine } from '../src/inventory/inventory.service.js';
import { StockLedgerService } from '../src/inventory/stock-ledger.service.js';
import { hashPassword } from '../src/users/secrets.js';
import { ADMIN_URL } from './database-urls.js';

export const ORIGIN = 'http://web.test';
export const PASSWORD = 'correct horse battery';

/** For arranging what the API has no route for. A superuser, so it skips RLS. */
export async function adminClient(): Promise<Client> {
  const admin = new Client({
    connectionString: ADMIN_URL,
  });
  await admin.connect();
  return admin;
}

export async function createApp(): Promise<INestApplication<App>> {
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app: INestApplication<App> = moduleFixture.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

/**
 * Keeps cookies and sends them back, as a browser on the Web's origin would. Written
 * here because supertest's jar will not send Secure cookies over the test's http.
 */
export class Browser {
  readonly cookies = new Map<string, string>();

  constructor(private readonly app: INestApplication<App>) {}

  /** A header given as `undefined` is not sent at all. */
  async send(
    method: 'get' | 'post' | 'put' | 'patch',
    path: string,
    body?: object | Buffer,
    headers: Record<string, string | undefined> = {},
  ): Promise<Response> {
    const call = request(this.app.getHttpServer())[method](path);
    const defaults: Record<string, string> = {
      origin: ORIGIN,
      cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      'x-csrf-token': this.cookies.get('rf_csrf') ?? '',
      // A new thing to do each time, as a freshly opened form would be. Routes that
      // do not take the header ignore it.
      ...(method === 'post' && { 'idempotency-key': randomUUID() }),
    };
    for (const [name, value] of Object.entries({ ...defaults, ...headers })) {
      if (value !== undefined) call.set(name, value);
    }
    if (Buffer.isBuffer(body)) {
      // superagent would turn a Buffer into JSON for an unknown type.
      call.serialize((value) => value as never);
      call.send(body as never);
    } else if (body) {
      call.send(body);
    }
    const response = await call;
    const set = response.headers['set-cookie'] as unknown as
      string[] | undefined;
    for (const cookie of set ?? []) {
      const [pair] = cookie.split(';');
      const at = pair.indexOf('=');
      const value = pair.slice(at + 1);
      if (value) this.cookies.set(pair.slice(0, at), value);
      else this.cookies.delete(pair.slice(0, at));
    }
    return response;
  }

  get = (path: string): Promise<Response> => this.send('get', path);
  post = (path: string, body?: object): Promise<Response> =>
    this.send('post', path, body);
  put = (path: string, body: object): Promise<Response> =>
    this.send('put', path, body);
  patch = (path: string, body: object): Promise<Response> =>
    this.send('patch', path, body);
}

export const newSlug = () => `shop-${randomUUID().slice(0, 12)}`;

export interface TestShop {
  slug: string;
  id: string;
  owner: Browser;
  ownerId: string;
  recoveryCodes: string[];
}

export async function signUpShop(
  app: INestApplication<App>,
): Promise<TestShop> {
  const slug = newSlug();
  const owner = new Browser(app);
  const response = await owner.post('/api/auth/signup', {
    shopName: `ร้าน ${slug}`,
    shopSlug: slug,
    ownerName: 'Owner',
    loginId: 'owner',
    password: PASSWORD,
  });
  expect(response.status).toBe(201);
  return {
    slug,
    id: response.body.shop.id,
    owner,
    ownerId: response.body.user.id,
    recoveryCodes: response.body.recoveryCodes,
  };
}

/** Invites a staff User and accepts the link, giving back their signed-in browser. */
export async function addStaff(
  app: INestApplication<App>,
  shop: TestShop,
  role: 'RECEPTIONIST' | 'TECHNICIAN',
): Promise<{ browser: Browser; id: string; loginId: string }> {
  const loginId = `${role.toLowerCase()}-${randomUUID().slice(0, 6)}`;
  const invited = await shop.owner.post('/api/users', {
    displayName: loginId,
    loginId,
    role,
  });
  expect(invited.status).toBe(201);
  const browser = new Browser(app);
  const accepted = await browser.post('/api/auth/access-link', {
    shopSlug: shop.slug,
    token: invited.body.link.token,
    password: PASSWORD,
  });
  expect(accepted.status).toBe(200);
  return { browser, id: invited.body.user.id, loginId };
}

// Customer accounts arrive in Sprint 4, so there is no route that makes one yet.
export async function customerBrowser(
  app: INestApplication<App>,
  admin: Client,
  shop: TestShop,
): Promise<Browser> {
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

/**
 * An item of an approved Quotation, which every Reservation and Part Request comes
 * from unless it replaces a defective Part. Written straight to the database, for
 * tests that are not about Approval. A Part of another Shop gives a LABOR item, so
 * that the code under test is what refuses it.
 */
export async function quotationItem(
  admin: Client,
  shopId: string,
  workOrderId: string,
  partId: string,
): Promise<string> {
  const quotationId = randomUUID();
  const itemId = randomUUID();
  await admin.query(
    `INSERT INTO quotations (shop_id, id, work_order_id, status, total_satang,
       sent_at, expires_at, created_by_user_id)
     SELECT $1, $2, $3, 'APPROVED', 1, now(), now() + interval '1 day', id
       FROM users WHERE shop_id = $1 AND role = 'OWNER' LIMIT 1`,
    [shopId, quotationId, workOrderId],
  );
  await admin.query(
    `INSERT INTO quotation_items (shop_id, id, quotation_id, kind, part_id,
       description, quantity, unit_price_satang)
     SELECT $1, $2, $3,
            (CASE WHEN p.id IS NULL THEN 'LABOR' ELSE 'PART' END)::quotation_item_kind,
            p.id, 'item', 1, 1
       FROM (SELECT) AS one
       LEFT JOIN parts p ON p.shop_id = $1 AND p.id = $4`,
    [shopId, itemId, quotationId, partId],
  );
  return itemId;
}

/** These lines as an Approval would ask for them, each from its own item. */
export const quoted = (
  admin: Client,
  shopId: string,
  workOrderId: string,
  lines: { partId: string; quantity: number }[],
): Promise<ReservationLine[]> =>
  Promise.all(
    lines.map(async (line) => ({
      ...line,
      quotationItemId: await quotationItem(
        admin,
        shopId,
        workOrderId,
        line.partId,
      ),
    })),
  );

/** A Part with its levels and one Reservation. */
export async function seedStock(
  admin: Client,
  shopId: string,
  workOrderId: string,
): Promise<{
  partId: string;
  reservationId: string;
  quotationItemId: string;
}> {
  const partId = randomUUID();
  const reservationId = randomUUID();
  await admin.query(
    `INSERT INTO parts (shop_id, id, name, unit_cost_satang, unit_price_satang)
     VALUES ($1, $2, 'จอ', 1, 2)`,
    [shopId, partId],
  );
  await admin.query(
    'INSERT INTO stock_levels (shop_id, part_id) VALUES ($1, $2)',
    [shopId, partId],
  );
  const quotationItemId = await quotationItem(
    admin,
    shopId,
    workOrderId,
    partId,
  );
  await admin.query(
    `INSERT INTO reservations (shop_id, id, work_order_id, part_id,
       quotation_item_id, quantity)
     VALUES ($1, $2, $3, $4, $5, 1)`,
    [shopId, reservationId, workOrderId, partId, quotationItemId],
  );
  return { partId, reservationId, quotationItemId };
}

/** Where the Shop's stock levels disagree with its Stock Movements. */
export const stockMismatches = (app: INestApplication<App>, shopId: string) =>
  app
    .get(DatabaseService)
    .runInShopTransaction(shopId, () =>
      app.get(StockLedgerService).mismatches(),
    );

/** Call after anything that moves stock, whether it succeeded or not. */
export async function expectStockToBalance(
  app: INestApplication<App>,
  shopId: string,
): Promise<void> {
  expect(await stockMismatches(app, shopId)).toEqual([]);
}

/** Does `work` in a transaction that stays open, with its locks, until `commit`. */
export async function holdOpen<T>(
  app: INestApplication<App>,
  shopId: string,
  work: () => Promise<T>,
) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let report!: (result: T) => void;
  const worked = new Promise<T>((resolve) => (report = resolve));
  const done = app
    .get(DatabaseService)
    .runInShopTransaction(shopId, async () => {
      report(await work());
      await released;
    });
  const result = await Promise.race([worked, done.then(() => worked)]);
  return {
    result,
    commit: () => {
      release();
      return done;
    },
  };
}

/** Until some other transaction is waiting for a lock, in a query like this. */
const untilAwaited = (admin: Client, query: string) =>
  vi.waitFor(
    async () => {
      const { rowCount } = await admin.query(
        `SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND query LIKE $1`,
        [query],
      );
      expect(rowCount).toBeGreaterThan(0);
    },
    { timeout: 4000 },
  );

/** Until some other transaction is waiting for a lock on the stock levels. */
export const untilStockIsAwaited = (admin: Client) =>
  untilAwaited(admin, '%stock_levels%');

/** Until some other transaction is waiting to lock a Work Order. */
export const untilWorkOrderIsAwaited = (admin: Client) =>
  untilAwaited(admin, '%from "work_orders"%for no key update');

/**
 * A Customer's own Portal session, made the way a shop does it: the Owner issues the
 * invite link, and the Customer sets a password with it. Needs a phone on the Customer.
 */
export async function inviteCustomer(
  app: INestApplication<App>,
  shop: TestShop,
  customerId: string,
): Promise<Browser> {
  const invited = await shop.owner.post(
    `/api/customers/${customerId}/access-link`,
  );
  expect(invited.status).toBe(201);
  const browser = new Browser(app);
  const accepted = await browser.post('/api/auth/access-link', {
    shopSlug: shop.slug,
    token: invited.body.link.token,
    password: PASSWORD,
  });
  expect(accepted.status).toBe(200);
  return browser;
}
