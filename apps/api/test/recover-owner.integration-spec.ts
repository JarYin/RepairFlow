import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { adminClient, Browser, createApp, signUpShop } from './support.js';
import { ADMIN_URL } from './database-urls.js';

const script = fileURLToPath(
  new URL('../scripts/recover-owner.mjs', import.meta.url),
);

const run = (...args: string[]) =>
  spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      MIGRATION_DATABASE_URL: ADMIN_URL,
    },
  });

let app: INestApplication<App>;

beforeAll(async () => {
  app = await createApp();
});

afterAll(() => app.close());

it('gives a link that resets the Owner, and writes the Audit Log', async () => {
  const shop = await signUpShop(app);

  const result = run(shop.slug, 'owner');

  expect(result.status).toBe(0);
  const token = result.stdout.trim().split('#')[1];
  const used = await new Browser(app).post('/api/auth/access-link', {
    shopSlug: shop.slug,
    token,
    password: 'recovered by operator',
  });
  expect(used.body.user.role).toBe('OWNER');

  const admin = await adminClient();
  const { rows } = await admin.query(
    `SELECT actor_user_id FROM audit_logs
      WHERE shop_id = $1 AND action = 'user.recovered_by_operator'`,
    [shop.id],
  );
  await admin.end();
  expect(rows).toEqual([{ actor_user_id: null }]);
});

it('fails for a name that is not an Owner there', async () => {
  const shop = await signUpShop(app);

  const result = run(shop.slug, 'nobody');

  expect(result.status).toBe(1);
  expect(result.stdout).toBe('');
});
