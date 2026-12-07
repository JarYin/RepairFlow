import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Client, Pool } from 'pg';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../src/database/database.service.js';
import {
  adminClient,
  createApp,
  signUpShop,
  type TestShop,
} from './support.js';

// The rules for the real schema (docs/architecture.md, tenancy), checked as app_tenant
// against rows the API itself wrote. The rules of the transaction itself are in
// shop-transaction.integration-spec.ts.

const APP_TENANT_URL = 'postgres://app_tenant@127.0.0.1:5432/repairflow';

const SHOP_TABLES = [
  'access_links',
  'audit_logs',
  'customers',
  'devices',
  'login_attempts',
  'recovery_codes',
  'refresh_tokens',
  'sessions',
  'status_history',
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
  }
});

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
  const { rows } = await admin.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'shop_id'
        AND table_name NOT LIKE 'rls_test%' AND table_name NOT LIKE 'spike%'`,
  );

  expect(rows.map((row) => row.table_name).sort()).toEqual(SHOP_TABLES);
});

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
])('does not let the app run %s', async (statement) => {
  await expect(inShop(shopA, sql.raw(statement))).rejects.toMatchObject(
    refused(NO_PRIVILEGE),
  );
});

// A role that skips RLS would make every Shop see every other with no error at all.
it('does no Shop work when DATABASE_URL is a role that can bypass RLS', async () => {
  const superuser = new Pool({
    connectionString: 'postgres://postgres@127.0.0.1:5432/repairflow',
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
