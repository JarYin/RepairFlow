import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Client, Pool } from 'pg';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../src/database/database.service.js';
import {
  adminClient,
  createApp,
  seedStock,
  signUpShop,
  type TestShop,
} from './support.js';
import { ADMIN_URL, APP_TENANT_URL } from './database-urls.js';

// The rules for the real schema (docs/architecture.md, tenancy), checked as app_tenant
// against rows the API itself wrote. The rules of the transaction itself are in
// shop-transaction.integration-spec.ts.

const SHOP_TABLES = [
  'access_links',
  'approvals',
  'audit_logs',
  'customer_contact_tasks',
  'customers',
  'devices',
  'idempotency_keys',
  'login_attempts',
  'notifications',
  'part_requests',
  'parts',
  'payments',
  'quotation_items',
  'quotations',
  'recovery_codes',
  'refresh_tokens',
  'reservations',
  'sessions',
  'status_history',
  'stock_levels',
  'stock_movements',
  'users',
  'work_order_counters',
  'work_order_images',
  'work_orders',
];

let app: INestApplication<App>;
let admin: Client;
let shopA: TestShop;
let shopB: TestShop;
const pool = new Pool({ connectionString: APP_TENANT_URL });
const database = new DatabaseService(pool);

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shopA = await signUpShop(app);
  shopB = await signUpShop(app);
  for (const shop of [shopA, shopB]) {
    const created = await shop.owner.post('/api/work-orders', {
      customer: { name: 'c' },
      device: { model: 'd' },
      problemDescription: 'p',
    });
    expect(created.status).toBe(201);
    await stockRows(shop, created.body.id);
  }
});

// One row in each inventory and Sprint 4 table. Most have no route until later
// tickets.
async function stockRows(shop: TestShop, workOrderId: string) {
  const { partId, quotationItemId } = await seedStock(
    admin,
    shop.id,
    workOrderId,
  );
  await admin.query(
    `INSERT INTO part_requests (shop_id, work_order_id, part_id,
       quotation_item_id, quantity, queue_position)
     VALUES ($1, $2, $3, $4, 1, 1)`,
    [shop.id, workOrderId, partId, quotationItemId],
  );
  await admin.query(
    `INSERT INTO stock_movements (shop_id, part_id, movement_type, from_bucket,
       to_bucket, quantity, unit_cost_satang, actor_user_id)
     VALUES ($1, $2, 'RECEIPT', 'EXTERNAL', 'AVAILABLE', 1, 1, $3)`,
    [shop.id, partId, shop.ownerId],
  );
  await admin.query(
    `INSERT INTO notifications (shop_id, recipient_user_id, work_order_id, event_type, body)
     VALUES ($1, $2, $3, 'e', 'b')`,
    [shop.id, shop.ownerId, workOrderId],
  );
  await admin.query(
    `INSERT INTO idempotency_keys (shop_id, operation, key, request_hash)
     VALUES ($1, 'RECEIPT', 'k', 'h')`,
    [shop.id],
  );
  // The Quotation and its item come with seedStock.
  const { rows: customers } = await admin.query<{ id: string }>(
    'SELECT id FROM customers WHERE shop_id = $1',
    [shop.id],
  );
  const customerId = customers[0].id;
  await admin.query(
    `INSERT INTO approvals (shop_id, quotation_id, decided_by_customer_id, channel)
     SELECT $1, quotation_id, $2, 'PORTAL' FROM quotation_items
      WHERE shop_id = $1 AND id = $3`,
    [shop.id, customerId, quotationItemId],
  );
  await admin.query(
    `INSERT INTO payments (shop_id, work_order_id, amount_satang, method, received_by_user_id)
     VALUES ($1, $2, 1, 'CASH', $3)`,
    [shop.id, workOrderId, shop.ownerId],
  );
  await admin.query(
    `INSERT INTO customer_contact_tasks (shop_id, customer_id, work_order_id, event_type)
     VALUES ($1, $2, $3, 'e')`,
    [shop.id, customerId, workOrderId],
  );
}

afterAll(async () => {
  await app.close();
  await admin.end();
  await pool.end();
});

const inShop = (shop: TestShop, query: ReturnType<typeof sql>) =>
  database.runInShopTransaction(shop.id, async () => {
    const result = await database.tx.execute(query);
    return result.rows;
  });

const refused = (code: string) => ({ cause: { code } });
const NO_PRIVILEGE = '42501';
const FOREIGN_KEY = '23503';

it.each(SHOP_TABLES)('%s: no Shop set, no rows', async (table) => {
  const { rows } = await pool.query(`SELECT 1 FROM ${table}`);

  expect(rows).toEqual([]);
});

it.each(SHOP_TABLES)('%s: a Shop sees no other Shop', async (table) => {
  const rows = await inShop(
    shopA,
    sql.raw(`SELECT DISTINCT shop_id FROM ${table}`),
  );

  for (const row of rows) expect(row.shop_id).toBe(shopA.id);
});

it('covers every table that has a shop_id', async () => {
  // platform_usage_stats has a shop_id but holds no Shop data, and app_tenant has
  // nothing on it (platform-schema.integration-spec.ts).
  const { rows } = await admin.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'shop_id'
        AND table_name NOT LIKE 'rls_test%' AND table_name NOT LIKE 'spike%'
        AND table_name <> 'platform_usage_stats'`,
  );

  expect(rows.map((row) => row.table_name).sort()).toEqual(SHOP_TABLES);
});

it('forces row level security on every one of them, with a key led by shop_id', async () => {
  const { rows } = await admin.query<{
    name: string;
    forced: boolean;
    key: string;
  }>(
    `SELECT c.relname AS name,
            c.relrowsecurity AND c.relforcerowsecurity AS forced,
            a.attname AS key
       FROM pg_class c
       JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = i.indkey[0]
      WHERE c.relname = ANY($1)
      ORDER BY c.relname`,
    [SHOP_TABLES],
  );

  expect(rows).toEqual(
    SHOP_TABLES.map((name) => ({ name, forced: true, key: 'shop_id' })),
  );
});

it('lets the app only add and read stock_movements', async () => {
  const { rows } = await admin.query<{ privilege: string }>(
    `SELECT privilege_type AS privilege FROM information_schema.role_table_grants
      WHERE grantee = 'app_tenant' AND table_name = 'stock_movements'
      ORDER BY privilege_type`,
  );

  expect(rows.map((row) => row.privilege)).toEqual(['INSERT', 'SELECT']);
});

it.each(['stock_levels', 'reservations', 'part_requests', 'stock_movements'])(
  "refuses a row in %s pointing at another Shop's Part",
  async (table) => {
    const { rows } = await admin.query<{ id: string }>(
      'SELECT id FROM parts WHERE shop_id = $1',
      [shopB.id],
    );
    const { rows: orders } = await admin.query<{ id: string }>(
      'SELECT id FROM work_orders WHERE shop_id = $1',
      [shopA.id],
    );
    const part = rows[0].id;
    const order = orders[0].id;
    // Their own, so that the Part is the only thing wrong.
    const { rows: items } = await admin.query<{ id: string }>(
      'SELECT id FROM quotation_items WHERE shop_id = $1',
      [shopA.id],
    );
    const item = items[0].id;
    const statements = {
      stock_levels: sql`INSERT INTO stock_levels (shop_id, part_id) VALUES (${shopA.id}, ${part})`,
      reservations: sql`INSERT INTO reservations (shop_id, work_order_id, part_id, quotation_item_id, quantity)
                        VALUES (${shopA.id}, ${order}, ${part}, ${item}, 1)`,
      part_requests: sql`INSERT INTO part_requests (shop_id, work_order_id, part_id, quotation_item_id, quantity, queue_position)
                         VALUES (${shopA.id}, ${order}, ${part}, ${item}, 1, 2)`,
      stock_movements: sql`INSERT INTO stock_movements (shop_id, part_id, movement_type,
                             from_bucket, to_bucket, quantity, actor_user_id)
                           VALUES (${shopA.id}, ${part}, 'INSPECT_PASS', 'QUARANTINE',
                             'AVAILABLE', 1, ${shopA.ownerId})`,
    };

    await expect(
      inShop(shopA, statements[table as keyof typeof statements]),
    ).rejects.toMatchObject(refused(FOREIGN_KEY));
  },
);

it('shows a Shop its own row in shops and nothing else', async () => {
  await expect(inShop(shopA, sql`SELECT id FROM shops`)).resolves.toEqual([
    { id: shopA.id },
  ]);
  await expect(pool.query('SELECT id FROM shops')).resolves.toMatchObject({
    rows: [],
  });
});

it('gives only an id for a slug, and nothing for one that does not exist', async () => {
  await expect(database.shopIdForSlug(shopB.slug)).resolves.toBe(shopB.id);
  await expect(database.shopIdForSlug('no-such-shop')).resolves.toBeNull();
});

// Each of the new tables points at rows of its own Shop only.
it.each<[string, (ids: Record<string, string>) => ReturnType<typeof sql>]>([
  [
    'a Quotation for another Work Order',
    ({ order }) => sql`INSERT INTO quotations (shop_id, work_order_id, status,
      total_satang, sent_at, expires_at, created_by_user_id)
      VALUES (${shopA.id}, ${order}, 'APPROVED', 1, now(), now(), ${shopA.ownerId})`,
  ],
  [
    'an item of another Quotation',
    ({
      quotation,
    }) => sql`INSERT INTO quotation_items (shop_id, quotation_id, kind,
      description, quantity, unit_price_satang)
      VALUES (${shopA.id}, ${quotation}, 'LABOR', 'x', 1, 1)`,
  ],
  [
    'an Approval of another Quotation',
    ({
      quotation,
      customer,
    }) => sql`INSERT INTO approvals (shop_id, quotation_id,
      decided_by_customer_id, channel)
      VALUES (${shopA.id}, ${quotation}, ${customer}, 'PORTAL')`,
  ],
  [
    'a Payment for another Work Order',
    ({
      order,
    }) => sql`INSERT INTO payments (shop_id, work_order_id, amount_satang,
      method, received_by_user_id)
      VALUES (${shopA.id}, ${order}, 1, 'CASH', ${shopA.ownerId})`,
  ],
  [
    'a Contact Task for another Customer',
    ({
      customer,
    }) => sql`INSERT INTO customer_contact_tasks (shop_id, customer_id,
      event_type) VALUES (${shopA.id}, ${customer}, 'e')`,
  ],
  [
    'a Reservation from another item',
    ({ ownOrder, ownPart, item }) => sql`INSERT INTO reservations (shop_id,
      work_order_id, part_id, quotation_item_id, quantity)
      VALUES (${shopA.id}, ${ownOrder}, ${ownPart}, ${item}, 1)`,
  ],
  [
    'a Part Request from another item',
    ({ ownOrder, ownPart, item }) => sql`INSERT INTO part_requests (shop_id,
      work_order_id, part_id, quotation_item_id, quantity, queue_position)
      VALUES (${shopA.id}, ${ownOrder}, ${ownPart}, ${item}, 1, 9)`,
  ],
])('refuses %s', async (_case, statement) => {
  const first = async (table: string, shopId: string) => {
    const { rows } = await admin.query<{ id: string }>(
      `SELECT id FROM ${table} WHERE shop_id = $1 LIMIT 1`,
      [shopId],
    );
    return rows[0].id;
  };
  const ids = {
    order: await first('work_orders', shopB.id),
    customer: await first('customers', shopB.id),
    quotation: await first('quotations', shopB.id),
    item: await first('quotation_items', shopB.id),
    ownOrder: await first('work_orders', shopA.id),
    ownPart: await first('parts', shopA.id),
  };

  await expect(inShop(shopA, statement(ids))).rejects.toMatchObject(
    refused(FOREIGN_KEY),
  );
});

it('refuses a reference into another Shop, which RLS alone would allow', async () => {
  const { rows } = await admin.query(
    'SELECT id FROM devices WHERE shop_id = $1',
    [shopB.id],
  );

  await expect(
    inShop(
      shopA,
      sql`INSERT INTO work_orders (shop_id, number, device_id, problem_description, created_by_user_id)
          VALUES (${shopA.id}, 99, ${rows[0].id}, 'p', ${shopA.ownerId})`,
    ),
  ).rejects.toMatchObject(refused(FOREIGN_KEY));
});

it.each([
  ['UPDATE shops SET suspended_at = NULL'],
  ['DELETE FROM shops'],
  ["UPDATE audit_logs SET action = 'x'"],
  ['DELETE FROM audit_logs'],
  ["UPDATE status_history SET reason = 'x'"],
  ['DELETE FROM status_history'],
  ['DELETE FROM work_orders'],
  ['DELETE FROM users'],
  ['UPDATE stock_movements SET quantity = 2'],
  ['DELETE FROM stock_movements'],
  ['TRUNCATE stock_movements'],
  ['DELETE FROM parts'],
  ['DELETE FROM stock_levels'],
  ['DELETE FROM reservations'],
  ['DELETE FROM part_requests'],
  ['DELETE FROM notifications'],
  ['DELETE FROM idempotency_keys'],
  // Only the stored answer can be filled in.
  ["UPDATE idempotency_keys SET request_hash = 'x'"],
  // Only read_at can change.
  ["UPDATE notifications SET body = 'x'"],
  ['UPDATE notifications SET recipient_user_id = id'],
  // What was sent, approved or received cannot be rewritten.
  ['UPDATE quotations SET total_satang = 2'],
  ['UPDATE quotations SET expires_at = now()'],
  ['DELETE FROM quotations'],
  ['UPDATE quotation_items SET unit_price_satang = 2'],
  ['DELETE FROM quotation_items'],
  ["UPDATE approvals SET channel = 'PHONE'"],
  ['DELETE FROM approvals'],
  ['UPDATE payments SET amount_satang = 2'],
  ['DELETE FROM payments'],
  ["UPDATE customer_contact_tasks SET event_type = 'x'"],
  ['DELETE FROM customer_contact_tasks'],
])('does not let the app run %s', async (statement) => {
  await expect(inShop(shopA, sql.raw(statement))).rejects.toMatchObject(
    refused(NO_PRIVILEGE),
  );
});

// A role that skips RLS would make every Shop see every other with no error at all.
it('does no Shop work when DATABASE_URL is a role that can bypass RLS', async () => {
  const superuser = new Pool({
    connectionString: ADMIN_URL,
  });
  const work = vi.fn(() => Promise.resolve());

  try {
    await expect(
      new DatabaseService(superuser).runInShopTransaction(randomUUID(), work),
    ).rejects.toThrow('without SUPERUSER or BYPASSRLS');
    expect(work).not.toHaveBeenCalled();
  } finally {
    await superuser.end();
  }
});
