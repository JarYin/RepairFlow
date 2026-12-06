// The migrate step of the deploy workflow. It runs before the API or Web deploys, so
// its exit code is what stops a new version from reaching a database that is behind.
//
// It wraps `drizzle-kit migrate` for two reasons:
// - drizzle.config.ts falls back to the local Postgres when the URL is empty. That is
//   right for a laptop, and wrong in a pipeline, where an unset secret should fail
//   the run instead of quietly migrating a different database.
// - Migrations need a direct connection. Neon's pooler runs PgBouncer in transaction
//   mode, which is not safe for a tool that holds a session open while it migrates.
//
// Messages never include the URL: it holds the password, and a log keeps it.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const fail = (message) => {
  console.error(`::error::${message}`);
  process.exit(1);
};

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) {
  fail('MIGRATION_DATABASE_URL is not set, so there is no database to migrate');
}

let parsed;
try {
  parsed = new URL(url);
} catch {
  fail('MIGRATION_DATABASE_URL is not a valid connection URL');
}
if (
  !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
  !parsed.hostname
) {
  fail('MIGRATION_DATABASE_URL must be a postgres:// URL with a host');
}
const { hostname } = parsed;

// Neon puts "-pooler" in the host name of the pooled endpoint, and only there.
if (hostname.includes('-pooler')) {
  fail(
    'MIGRATION_DATABASE_URL points at the Neon pooler. Use the direct connection (the host without "-pooler") to migrate',
  );
}

const apiDir = fileURLToPath(new URL('..', import.meta.url));
const drizzleKit = fileURLToPath(
  new URL('../node_modules/drizzle-kit/bin.cjs', import.meta.url),
);

// Run from the API folder, where drizzle.config.ts and drizzle/ are. A failed
// migration makes drizzle-kit exit non-zero, and that code is passed on unchanged.
const result = spawnSync(process.execPath, [drizzleKit, 'migrate'], {
  cwd: apiDir,
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  fail(`could not run drizzle-kit: ${result.error.message}`);
}
process.exit(result.status ?? 1);
