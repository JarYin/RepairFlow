import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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

// How many migrations the deploy must record. Counted from the journal, so the test
// does not name any table and does not depend on what a migration leaves behind.
const MIGRATION_COUNT = (
  JSON.parse(
    readFileSync(new URL('meta/_journal.json', migrationsDir), 'utf8'),
  ) as { entries: unknown[] }
).entries.length;

// Not a superuser, like the Migration role on Neon. It owns the throwaway database
// and may create roles, which the first migration needs for app_tenant.
const MIGRATION_ROLE = 'repairflow_test_migrator';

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
    const { rowCount } = await admin.query(
      'SELECT 1 FROM pg_roles WHERE rolname = $1',
      [MIGRATION_ROLE],
    );
    if (!rowCount) {
      await admin.query(
        `CREATE ROLE ${MIGRATION_ROLE} LOGIN NOSUPERUSER CREATEROLE`,
      );
    }
  });

  afterAll(async () => {
    for (const name of databases) {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    }
    await admin.end();
  });

  const createDatabase = async () => {
    const name = `migrate_test_${randomUUID().replaceAll('-', '')}`;
    await admin.query(`CREATE DATABASE ${name} OWNER ${MIGRATION_ROLE}`);
    databases.push(name);
    return name;
  };

  const urlFor = (database: string) =>
    `postgres://${MIGRATION_ROLE}@127.0.0.1:5432/${database}`;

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
