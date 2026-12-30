import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';

// The script the deploy workflow runs before it deploys anything. These tests run
// it as a separate process, the way the workflow does, against throwaway databases
// on the Postgres from compose.yaml. The URLs are hard-coded and never read from the
// environment, so these tests cannot reach Neon by accident.
const SCRIPT = fileURLToPath(
  new URL('../scripts/migrate-production.mjs', import.meta.url),
);
const API_DIR = fileURLToPath(new URL('..', import.meta.url));

const SERVER = 'postgres://postgres@127.0.0.1:5432';

const migrationsDir = new URL('../drizzle/', import.meta.url);

// A table that the first migration creates, read from the file so no test names it. Only
// the failure test below uses it, by creating the table first so that migration fails.
// That still works after a newer migration drops the table, because the first migration
// stays in the history and still creates it.
const FIRST_MIGRATION_TABLE = (() => {
  const file = readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()[0];
  const match = /CREATE TABLE (\w+)/.exec(
    readFileSync(new URL(file, migrationsDir), 'utf8'),
  );
  if (!match) throw new Error(`${file} creates no table`);
  return match[1];
})();

const journal = JSON.parse(
  readFileSync(new URL('meta/_journal.json', migrationsDir), 'utf8'),
) as { entries: { tag: string }[] };

// How many migrations the deploy must record. Counted from the journal, so the test
// does not name any table and does not depend on what a migration leaves behind.
const MIGRATION_COUNT = journal.entries.length;

// Not a superuser, like the Migration role on Neon. It owns the throwaway database
// and may create roles, which the first migration needs for app_tenant.
const MIGRATION_ROLE = 'repairflow_test_migrator';

// The same, with the BYPASSRLS that the Migration role on Neon has. platform_usage_stats
// counts across Shops only because its owner has it (docs/erd.md).
const NEON_LIKE_ROLE = 'repairflow_test_neon_migrator';

// Each test creates a database and starts Node to migrate it, which can outlast the
// default timeouts on a loaded machine.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

type Result = { code: number | null; output: string };

// MIGRATION_DATABASE_URL is the only variable the script may use to find a database.
// Everything else from the parent environment is dropped so nothing leaks in.
const runScript = (env: Record<string, string>): Promise<Result> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT], {
      cwd: API_DIR,
      env: { PATH: process.env.PATH ?? '', ...env },
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });

describe('the migrate step of the deploy pipeline', () => {
  const admin = new Client({ connectionString: `${SERVER}/postgres` });
  const databases: string[] = [];

  beforeAll(async () => {
    await admin.connect();
    for (const [role, attributes] of [
      [MIGRATION_ROLE, 'LOGIN NOSUPERUSER CREATEROLE'],
      [NEON_LIKE_ROLE, 'LOGIN NOSUPERUSER CREATEROLE BYPASSRLS'],
    ]) {
      const { rowCount } = await admin.query(
        'SELECT 1 FROM pg_roles WHERE rolname = $1',
        [role],
      );
      if (!rowCount) await admin.query(`CREATE ROLE ${role} ${attributes}`);
    }
  });

  afterAll(async () => {
    for (const name of databases) {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    }
    await admin.end();
  });

  const createDatabase = async (owner = MIGRATION_ROLE) => {
    const name = `migrate_test_${randomUUID().replaceAll('-', '')}`;
    await admin.query(`CREATE DATABASE ${name} OWNER ${owner}`);
    databases.push(name);
    return name;
  };

  const urlFor = (database: string, role = MIGRATION_ROLE) =>
    `postgres://${role}@127.0.0.1:5432/${database}`;

  const inDatabase = async <T>(
    database: string,
    run: (c: Client) => Promise<T>,
  ) => {
    const client = new Client({ connectionString: `${SERVER}/${database}` });
    await client.connect();
    try {
      return await run(client);
    } finally {
      await client.end();
    }
  };

  const appliedMigrations = (database: string) =>
    inDatabase(database, async (client) => {
      const { rows } = await client.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations',
      );
      return rows[0].count;
    });

  it('applies the migrations with a role that is not a superuser', async () => {
    const database = await createDatabase();

    const { code, output } = await runScript({
      MIGRATION_DATABASE_URL: urlFor(database),
    });

    expect({ code, output }).toMatchObject({ code: 0 });
    expect(await appliedMigrations(database)).toBe(MIGRATION_COUNT);

    const { rows } = await admin.query(
      `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'app_tenant'`,
    );
    expect(rows).toEqual([{ rolsuper: false, rolbypassrls: false }]);
  });

  // Applies the migrations that came before `tag`, which is the schema production has
  // when the deploy of that migration starts.
  const migrateUpTo = async (url: string, tag: string) => {
    const folder = mkdtempSync(join(tmpdir(), 'repairflow-migrations-'));
    const client = new Client({ connectionString: url });
    try {
      cpSync(fileURLToPath(migrationsDir), folder, { recursive: true });
      const end = journal.entries.findIndex((entry) => entry.tag.endsWith(tag));
      expect(end).toBeGreaterThan(0);
      writeFileSync(
        join(folder, 'meta', '_journal.json'),
        JSON.stringify({ ...journal, entries: journal.entries.slice(0, end) }),
      );
      await client.connect();
      await migrate(drizzle({ client }), { migrationsFolder: folder });
    } finally {
      await client.end();
      rmSync(folder, { recursive: true, force: true });
    }
  };

  it('adds the platform schema to a database that already holds Shops', async () => {
    const database = await createDatabase(NEON_LIKE_ROLE);
    const url = urlFor(database, NEON_LIKE_ROLE);
    await migrateUpTo(url, 'platform_schema_and_role');
    const shopId = randomUUID();
    await inDatabase(database, (client) =>
      client.query(`
        INSERT INTO shops (id, slug, name) VALUES ('${shopId}', 'old-shop', 'Old');
        INSERT INTO users (shop_id, id, role, login_id, display_name, status)
          VALUES ('${shopId}', '${shopId}', 'OWNER', 'owner', 'O', 'ACTIVE');
        INSERT INTO customers (shop_id, id, name)
          VALUES ('${shopId}', '${shopId}', 'C');
        INSERT INTO devices (shop_id, id, customer_id, model)
          VALUES ('${shopId}', '${shopId}', '${shopId}', 'D');
        INSERT INTO work_orders (shop_id, number, device_id,
            problem_description, created_by_user_id)
          VALUES ('${shopId}', 1, '${shopId}', 'p', '${shopId}'),
                 ('${shopId}', 2, '${shopId}', 'p', '${shopId}');
      `),
    );

    const { code, output } = await runScript({ MIGRATION_DATABASE_URL: url });

    expect({ code, output }).toMatchObject({ code: 0 });
    expect(await appliedMigrations(database)).toBe(MIGRATION_COUNT);
    const platform = new Client({
      connectionString: urlFor(database, 'app_platform'),
    });
    await platform.connect();
    try {
      const { rows } = await platform.query(
        `SELECT s.slug, s.suspended_at, u.user_count, u.work_order_count
           FROM shops s JOIN platform_usage_stats u ON u.shop_id = s.id`,
      );
      expect(rows).toEqual([
        {
          slug: 'old-shop',
          suspended_at: null,
          user_count: 1,
          work_order_count: 2,
        },
      ]);
    } finally {
      await platform.end();
    }
  });

  it('succeeds when run again with nothing left to apply', async () => {
    const database = await createDatabase();
    const env = { MIGRATION_DATABASE_URL: urlFor(database) };

    const first = await runScript(env);
    const second = await runScript(env);

    expect(first.code).toBe(0);
    expect({ code: second.code, output: second.output }).toMatchObject({
      code: 0,
    });
  });

  it('fails, and keeps the failed migration out of the history, when a migration cannot be applied', async () => {
    const database = await createDatabase();
    // The state a half-applied or hand-edited database could be in: the table the
    // migration creates is already there.
    await inDatabase(database, (client) =>
      client.query(`CREATE TABLE ${FIRST_MIGRATION_TABLE} (already_here int)`),
    );

    const { code } = await runScript({
      MIGRATION_DATABASE_URL: urlFor(database),
    });

    expect(code).not.toBe(0);
    expect(await appliedMigrations(database)).toBe(0);
  });

  it('fails without a URL instead of falling back to the local database', async () => {
    const { code, output } = await runScript({});

    expect(code).not.toBe(0);
    expect(output).toContain('MIGRATION_DATABASE_URL');
  });

  it('fails on an empty URL, which is how an unset secret arrives', async () => {
    const { code, output } = await runScript({ MIGRATION_DATABASE_URL: '' });

    expect(code).not.toBe(0);
    expect(output).toContain('MIGRATION_DATABASE_URL');
  });

  it('refuses a pooler connection before connecting to anything', async () => {
    const { code, output } = await runScript({
      MIGRATION_DATABASE_URL:
        'postgres://migrator:secret-value@ep-cool-name-123456-pooler.us-east-2.aws.neon.tech/repairflow?sslmode=require',
    });

    expect(code).not.toBe(0);
    expect(output).toContain('pooler');
    // The URL carries the password, so it must never be echoed.
    expect(output).not.toContain('secret-value');
  });

  it('refuses a URL that is not a Postgres connection', async () => {
    const { code, output } = await runScript({
      MIGRATION_DATABASE_URL:
        'https://user:secret-value@example.com/repairflow',
    });

    expect(code).not.toBe(0);
    expect(output).toContain('MIGRATION_DATABASE_URL');
    expect(output).not.toContain('secret-value');
  });

  it('does not echo a URL it cannot parse', async () => {
    const { code, output } = await runScript({
      MIGRATION_DATABASE_URL: 'not-a-url-but-secret-value',
    });

    expect(code).not.toBe(0);
    expect(output).not.toContain('secret-value');
  });
});
