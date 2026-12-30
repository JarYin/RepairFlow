// Creates a Platform Admin. Accounts are made here and nowhere else (ADR-0009). Run by
// the operator, outside the app:
//
//   MIGRATION_DATABASE_URL=... node apps/api/scripts/create-platform-admin.mjs <login-id>
//
// It asks for the password twice and stores only its hash. The password is never an
// argument, which would stay in the shell history. It needs the Migration role, because
// app_platform cannot add accounts.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { loginIdSchema, passwordSchema } from '@repairflow/contracts';
import pg from 'pg';
// The function the API verifies against. Node 24 imports TypeScript directly.
import { hashPassword } from '../src/users/secrets.ts';

const fail = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};

const [loginArgument, ...extra] = process.argv.slice(2);
const url = process.env.MIGRATION_DATABASE_URL;
if (!loginArgument || extra.length || !url) {
  fail(
    'Usage: MIGRATION_DATABASE_URL=... node create-platform-admin.mjs <login-id>\n' +
      'The password is asked for. Never pass it as an argument.',
    2,
  );
}

// One line for each prompt, echoing nothing. The lines may also come from a pipe.
async function askHidden(prompts) {
  const muted = new Writable({ write: (_chunk, _encoding, done) => done() });
  const input = createInterface({
    input: process.stdin,
    output: muted,
    terminal: process.stdin.isTTY,
  });
  const lines = input[Symbol.asyncIterator]();
  const answers = [];
  for (const prompt of prompts) {
    process.stderr.write(prompt);
    const { value, done } = await lines.next();
    // Ctrl+C, or a pipe that ended early.
    if (done) fail('\nCancelled, nothing was created');
    answers.push(value);
    process.stderr.write('\n');
  }
  input.close();
  return answers;
}

// The same rules as a User of a Shop: compared without case, and the same lengths.
const loginId = loginIdSchema.safeParse(loginArgument);
if (!loginId.success) fail('The login id must be 3 to 64 characters');

const [password, again] = await askHidden(['Password: ', 'Password again: ']);
if (password !== again) fail('The two passwords differ');
if (!passwordSchema.safeParse(password).success) {
  fail('The password must be 10 to 128 characters');
}
const passwordHash = await hashPassword(password);

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('BEGIN');
  const { rows } = await client.query(
    `INSERT INTO platform_admins (login_id, password_hash) VALUES ($1, $2)
     RETURNING id`,
    [loginId.data, passwordHash],
  );
  // No actor: the operator did this, not a Platform Admin.
  await client.query(
    `INSERT INTO platform_audit_logs (action, details)
     VALUES ('platform_admin.created_by_operator', $1)`,
    [{ platformAdminId: rows[0].id, loginId: loginId.data }],
  );
  await client.query('COMMIT');
  console.log(`Created the Platform Admin ${loginId.data}`);
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(
    error.code === '23505'
      ? 'A Platform Admin with that login id already exists'
      : error.message,
  );
  process.exitCode = 1;
} finally {
  await client.end();
}
