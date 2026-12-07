// Recovers an Owner who has lost both the password and the recovery codes
// (docs/architecture.md). Run by the operator, outside the app:
//
//   MIGRATION_DATABASE_URL=... node apps/api/scripts/recover-owner.mjs <shop-slug> <login-id>
//
// It prints a one-time reset link and writes the Shop's Audit Log. It needs the
// Migration role, because app_tenant cannot look across Shops and the API has no route
// that does this. Check who is asking before sending them the link.
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';

const [slug, loginId] = process.argv.slice(2);
const url = process.env.MIGRATION_DATABASE_URL;
if (!slug || !loginId || !url) {
  console.error(
    'Usage: MIGRATION_DATABASE_URL=... node recover-owner.mjs <shop-slug> <login-id>',
  );
  process.exit(2);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('BEGIN');
  const { rows } = await client.query(
    `SELECT u.shop_id, u.id FROM users u JOIN shops s ON s.id = u.shop_id
      WHERE s.slug = $1 AND u.login_id = $2 AND u.role = 'OWNER'
        AND u.status = 'ACTIVE'`,
    [slug.toLowerCase(), loginId.toLowerCase()],
  );
  if (rows.length !== 1) {
    // Also what a role without BYPASSRLS sees, whatever exists.
    throw new Error('No active Owner with that name in that Shop');
  }
  const { shop_id: shopId, id: userId } = rows[0];
  const token = randomBytes(32).toString('base64url');

  await client.query(
    `UPDATE access_links SET expires_at = now()
      WHERE shop_id = $1 AND user_id = $2 AND used_at IS NULL`,
    [shopId, userId],
  );
  await client.query(
    `INSERT INTO access_links (shop_id, user_id, purpose, token_hash, expires_at)
     VALUES ($1, $2, 'RESET', $3, now() + interval '24 hours')`,
    [shopId, userId, createHash('sha256').update(token).digest('hex')],
  );
  await client.query(
    `INSERT INTO audit_logs (shop_id, action, entity_type, entity_id, details)
     VALUES ($1, 'user.recovered_by_operator', 'user', $2, '{}')`,
    [shopId, userId],
  );
  await client.query('COMMIT');
  // The part after # never reaches a server, so the token stays out of request logs.
  console.log(`/s/${slug.toLowerCase()}/access#${token}`);
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
