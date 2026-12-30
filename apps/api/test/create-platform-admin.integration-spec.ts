import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { verifyPassword } from '../src/users/secrets.js';
import { adminClient, PASSWORD } from './support.js';
import { ADMIN_URL } from './database-urls.js';

const script = fileURLToPath(
  new URL('../scripts/create-platform-admin.mjs', import.meta.url),
);

// The password and its confirmation arrive on stdin, one line each.
const run = (args: string[], ...typed: string[]) =>
  spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    input: typed.map((line) => `${line}\n`).join(''),
    env: { ...process.env, MIGRATION_DATABASE_URL: ADMIN_URL },
  });

const newLoginId = () => `ops-${randomUUID().slice(0, 12)}`;

let admin: Client;

beforeAll(async () => {
  admin = await adminClient();
});

afterAll(() => admin.end());

const accounts = async (loginId: string) =>
  (
    await admin.query<{ id: string; password_hash: string }>(
      'SELECT * FROM platform_admins WHERE login_id = $1',
      [loginId],
    )
  ).rows;

const auditRows = async (loginId: string) =>
  (
    await admin.query(
      `SELECT platform_admin_id, action, target_shop_id, details
         FROM platform_audit_logs WHERE details ->> 'loginId' = $1`,
      [loginId],
    )
  ).rows;

it('creates an account that keeps only a hash, and writes the Audit Log', async () => {
  const loginId = newLoginId();

  // Login names are compared without case, as the login will send them.
  const result = run([loginId.toUpperCase()], PASSWORD, PASSWORD);

  expect({ status: result.status, stderr: result.stderr }).toMatchObject({
    status: 0,
  });
  expect(result.stdout + result.stderr).not.toContain(PASSWORD);

  const [account, ...others] = await accounts(loginId);
  expect(others).toEqual([]);
  expect(account).toMatchObject({ is_read_only: false, failed_login_count: 0 });
  expect(JSON.stringify(account)).not.toContain(PASSWORD);
  await expect(verifyPassword(PASSWORD, account.password_hash)).resolves.toBe(
    true,
  );

  await expect(auditRows(loginId)).resolves.toEqual([
    {
      platform_admin_id: null,
      action: 'platform_admin.created_by_operator',
      target_shop_id: null,
      details: { platformAdminId: account.id, loginId },
    },
  ]);
});

it('does not take the password as an argument', async () => {
  const loginId = newLoginId();

  const result = run([loginId, PASSWORD]);

  expect(result.status).toBe(2);
  await expect(accounts(loginId)).resolves.toEqual([]);
});

it.each([
  ['two passwords that differ', [PASSWORD, `${PASSWORD}!`]],
  ['a short password', ['too short', 'too short']],
  ['no password at all', []],
])('creates nothing from %s', async (_case, typed) => {
  const loginId = newLoginId();

  const result = run([loginId], ...typed);

  expect(result.status).toBe(1);
  await expect(accounts(loginId)).resolves.toEqual([]);
  await expect(auditRows(loginId)).resolves.toEqual([]);
});

it('refuses a login name that is taken, and writes nothing', async () => {
  const loginId = newLoginId();
  expect(run([loginId], PASSWORD, PASSWORD).status).toBe(0);
  const before = await accounts(loginId);

  const result = run([loginId], 'another password', 'another password');

  expect(result.status).toBe(1);
  expect(result.stderr).toContain('already exists');
  await expect(accounts(loginId)).resolves.toEqual(before);
  await expect(auditRows(loginId)).resolves.toHaveLength(1);
});
