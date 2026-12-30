import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Client } from 'pg';
import type { App } from 'supertest/types.js';
import {
  adminClient,
  createApp,
  signUpShop,
  type TestShop,
} from './support.js';
import { APP_PLATFORM_URL } from './database-urls.js';

// The boundary of the Platform Admin, held by the database before any route exists
// (ADR-0009). The platform module will connect as app_platform, as these tests do.

// Every privilege app_platform holds. A table or view that is not named here, including
// one a later migration adds, must give it nothing.
const ALLOWED: Record<string, string[]> = {
  platform_admins: ['SELECT', 'UPDATE(failed_login_count, locked_until)'],
  platform_audit_logs: ['SELECT', 'INSERT'],
  platform_refresh_tokens: ['SELECT', 'INSERT', 'UPDATE(used_at)'],
  platform_sessions: ['SELECT', 'INSERT', 'UPDATE(revoked_at)'],
  platform_usage_stats: ['SELECT'],
  shops: ['SELECT', 'UPDATE(suspended_at)'],
};

const NO_PRIVILEGE = '42501';

let app: INestApplication<App>;
let admin: Client;
let shopA: TestShop;
let shopB: TestShop;
const platform = new Client({ connectionString: APP_PLATFORM_URL });

async function openWorkOrder(shop: TestShop) {
  const created = await shop.owner.post('/api/work-orders', {
    customer: { name: 'c' },
    device: { model: 'd' },
    problemDescription: 'p',
  });
  expect(created.status).toBe(201);
}

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  await platform.connect();
  shopA = await signUpShop(app);
  shopB = await signUpShop(app);
  // Shop A: 3 Users and 3 Work Orders. Shop B: 1 and 1.
  await admin.query(
    `INSERT INTO users (shop_id, role, login_id, display_name, status)
     VALUES ($1, 'TECHNICIAN', 'tech', 'T', 'INVITED'),
            ($1, 'RECEPTIONIST', 'desk', 'R', 'DISABLED')`,
    [shopA.id],
  );
  for (const shop of [shopA, shopA, shopA, shopB]) await openWorkOrder(shop);
});

afterAll(async () => {
  await app.close();
  await admin.end();
  await platform.end();
});

// Every table and view outside Postgres's own schemas, except the scratch tables that
// shop-transaction.integration-spec.ts creates and drops while this file runs.
async function relations(): Promise<string[]> {
  const { rows } = await admin.query<{ name: string }>(
    `SELECT c.oid::regclass::text AS name
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
        AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\\_%'
        AND c.relname NOT LIKE 'rls\\_test%'
      ORDER BY 1`,
  );
  return rows.map((row) => row.name);
}

/** What `role` may do on each of them, on the whole relation or on some columns. */
async function privilegesOf(role: string) {
  const held: Record<string, string[]> = {};
  for (const relation of await relations()) {
    const { rows } = await admin.query<{
      privilege: string;
      whole: boolean;
      columns: string[];
    }>(
      `SELECT p.privilege,
              has_table_privilege($1, $2::regclass, p.privilege) AS whole,
              ARRAY(SELECT a.attname::text FROM pg_attribute a
                     WHERE a.attrelid = $2::regclass AND a.attnum > 0
                       AND NOT a.attisdropped
                       -- CASE, because the other privileges have no column form.
                       AND CASE WHEN p.privilege IN
                             ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
                           THEN has_column_privilege($1, a.attrelid, a.attnum, p.privilege)
                           END
                     ORDER BY a.attnum) AS columns
         FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE',
                'REFERENCES', 'TRIGGER', 'MAINTAIN'])
              WITH ORDINALITY AS p (privilege, at)
        ORDER BY p.at`,
      [role, relation],
    );
    const granted = rows.flatMap(({ privilege, whole, columns }) => {
      if (whole) return [privilege];
      return columns.length ? [`${privilege}(${columns.join(', ')})`] : [];
    });
    if (granted.length) held[relation] = granted;
  }
  return held;
}

it('cannot bypass RLS, and is a member of no other role', async () => {
  const { rows } = await admin.query(
    `SELECT rolsuper, rolbypassrls,
            (SELECT count(*)::int FROM pg_auth_members m WHERE m.member = r.oid)
              AS memberships
       FROM pg_roles r WHERE rolname = 'app_platform'`,
  );

  expect(rows).toEqual([
    { rolsuper: false, rolbypassrls: false, memberships: 0 },
  ]);
});

it('refuses app_platform on every table outside its list', async () => {
  const outside = (await relations()).filter((name) => !(name in ALLOWED));
  expect(outside).toEqual(
    expect.arrayContaining(['customers', 'users', 'work_orders']),
  );

  for (const relation of outside) {
    await expect(
      platform.query(`SELECT 1 FROM ${relation} LIMIT 1`),
      relation,
    ).rejects.toMatchObject({ code: NO_PRIVILEGE });
  }
});

it('holds exactly the listed privileges and no others', async () => {
  await expect(privilegesOf('app_platform')).resolves.toEqual(ALLOWED);
});

it('leaves app_tenant with nothing on the platform tables and view', async () => {
  const held = await privilegesOf('app_tenant');

  expect(
    Object.keys(held).filter((name) => name.startsWith('platform_')),
  ).toEqual([]);
});

// A function that runs as its owner would be a way around every grant above, and
// Postgres lets everyone execute a new function unless that is revoked.
it('can execute no SECURITY DEFINER function', async () => {
  const { rows } = await admin.query(
    `SELECT p.oid::regprocedure::text AS name
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog', 'information_schema')
        AND has_function_privilege('app_platform', p.oid, 'EXECUTE')`,
  );

  expect(rows).toEqual([]);
});

it('reads every Shop and can suspend one', async () => {
  const both = [shopA.id, shopB.id];
  const read = await platform.query('SELECT * FROM shops WHERE id = ANY($1)', [
    both,
  ]);
  expect(read.rows).toHaveLength(2);

  const suspended = await platform.query(
    'UPDATE shops SET suspended_at = now() WHERE id = $1',
    [shopB.id],
  );
  expect(suspended.rowCount).toBe(1);
  const { rows } = await admin.query(
    `SELECT id, suspended_at IS NOT NULL AS suspended FROM shops
      WHERE id = ANY($1) ORDER BY id = $2`,
    [both, shopB.id],
  );
  expect(rows).toEqual([
    { id: shopA.id, suspended: false },
    { id: shopB.id, suspended: true },
  ]);
});

it('can change no other column of shops', async () => {
  const { rows } = await admin.query<{ column: string }>(
    `SELECT column_name AS column FROM information_schema.columns
      WHERE table_name = 'shops' AND column_name <> 'suspended_at'`,
  );
  expect(rows.length).toBeGreaterThan(0);

  for (const { column } of rows) {
    await expect(
      platform.query(`UPDATE shops SET ${column} = ${column} WHERE id = $1`, [
        shopA.id,
      ]),
      column,
    ).rejects.toMatchObject({ code: NO_PRIVILEGE });
  }
});

it('adds to its Audit Log, for a Shop that may be gone, and can never change it', async () => {
  const goneShop = randomUUID();
  const { rows } = await platform.query<{ id: string }>(
    `INSERT INTO platform_audit_logs (action, target_shop_id)
     VALUES ('test', $1) RETURNING id`,
    [goneShop],
  );

  for (const statement of [
    `UPDATE platform_audit_logs SET action = 'changed' WHERE id = $1`,
    'DELETE FROM platform_audit_logs WHERE id = $1',
  ]) {
    await expect(
      platform.query(statement, [rows[0].id]),
      statement,
    ).rejects.toMatchObject({ code: NO_PRIVILEGE });
  }
});

it('counts the Users and Work Orders of each Shop, and nothing more', async () => {
  const { rows } = await platform.query(
    `SELECT * FROM platform_usage_stats
      WHERE shop_id = ANY($1) ORDER BY shop_id = $2`,
    [[shopA.id, shopB.id], shopB.id],
  );

  expect(rows).toEqual([
    { shop_id: shopA.id, user_count: 3, work_order_count: 3 },
    { shop_id: shopB.id, user_count: 1, work_order_count: 1 },
  ]);
});
