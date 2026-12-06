import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';

// Hard-coded to the Postgres in compose.yaml, and never read from the environment, so
// these tests cannot reach Neon by accident. app_tenant, because a superuser skips RLS.
const APP_TENANT_URL = 'postgres://app_tenant@127.0.0.1:5432/repairflow';
const SECRET = 'a-long-random-test-secret';

async function createApp() {
  vi.resetModules();
  vi.stubEnv('SPIKE_ENABLED', 'true');
  vi.stubEnv('SPIKE_SECRET', SECRET);
  vi.stubEnv('DATABASE_URL', APP_TENANT_URL);

  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/configure-app.js');
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app: INestApplication<App> = moduleFixture.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

describe('SET LOCAL experiment routes', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  const call = (method: 'get' | 'post', path: string) =>
    request(app.getHttpServer())[method](path).set('x-spike-secret', SECRET);

  const seed = (shopId: string) =>
    call('post', `/api/spike/set-local/seed?shop=${shopId}`).expect(201);

  const read = async (shopId: string) =>
    (await call('get', `/api/spike/set-local/read?shop=${shopId}`).expect(200))
      .body;

  const unscoped = async () =>
    (await call('get', '/api/spike/set-local/unscoped').expect(200)).body;

  it.each([
    ['post', '/api/spike/set-local/seed?shop=' + randomUUID()],
    ['get', '/api/spike/set-local/read?shop=' + randomUUID()],
    ['get', '/api/spike/set-local/unscoped'],
  ] as const)('refuses %s %s without the secret', async (method, path) => {
    await request(app.getHttpServer())[method](path).expect(401);
  });

  it.each(['', 'not-a-uuid'])(
    'refuses %j as a Shop id before touching the database',
    async (shop) => {
      await call('get', `/api/spike/set-local/read?shop=${shop}`).expect(400);
    },
  );

  it('shows each Shop only its own rows', async () => {
    const shopA = randomUUID();
    const shopB = randomUUID();
    await seed(shopA);
    await seed(shopB);

    expect(await read(shopA)).toEqual({ shopIds: [shopA], count: 1 });
    expect(await read(shopB)).toEqual({ shopIds: [shopB], count: 1 });
  });

  it('shows a Shop with no rows nothing, even when other Shops have rows', async () => {
    await seed(randomUUID());

    expect(await read(randomUUID())).toEqual({ shopIds: [], count: 0 });
  });

  it('shows zero rows to a transaction that sets no Shop, and reports the role', async () => {
    await seed(randomUUID());

    expect(await unscoped()).toEqual({
      count: 0,
      shopSetting: null,
      role: 'app_tenant',
      rolsuper: false,
      rolbypassrls: false,
      // The local URL is a direct one, so this also shows the flag can say no.
      viaPooler: false,
    });
  });

  it('keeps Shops apart across requests that overlap', async () => {
    const shops = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await Promise.all(shops.map(seed));

    for (let round = 0; round < 20; round++) {
      // Reads for every Shop and for no Shop at all, all in flight together, so the
      // pool serves them from reused connections.
      const [reads, unscopedReads] = await Promise.all([
        Promise.all(shops.map(read)),
        Promise.all([unscoped(), unscoped()]),
      ]);

      expect(reads).toEqual(
        shops.map((shopId) => ({ shopIds: [shopId], count: 1 })),
      );
      for (const result of unscopedReads) {
        expect(result).toMatchObject({ count: 0, shopSetting: null });
      }
    }
  });
});
