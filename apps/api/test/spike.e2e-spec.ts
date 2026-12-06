import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';

// The spike routes exist only when SPIKE_ENABLED is set when the app module loads, so
// each test sets its environment first and then loads a fresh copy of the module.
async function createApp(env: Record<string, string>) {
  vi.resetModules();
  // Blank both first, so a value exported in the shell that runs the tests cannot leak in.
  vi.stubEnv('SPIKE_ENABLED', '');
  vi.stubEnv('SPIKE_SECRET', '');
  // The spike module imports the database module, which needs a URL to build its pool.
  // This one points at a closed port: a Pool opens no connection until it is used, and
  // nothing in this file uses it, so these tests stay off any real database.
  vi.stubEnv('DATABASE_URL', 'postgres://nobody@127.0.0.1:1/none');
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);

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

const SECRET = 'a-long-random-test-secret';

describe('spike module', () => {
  let app: INestApplication<App> | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
  });

  describe('when SPIKE_ENABLED is not set', () => {
    it('has no spike routes at all, even for a caller with the secret', async () => {
      app = await createApp({ SPIKE_SECRET: SECRET });

      await request(app.getHttpServer())
        .get('/api/spike/ping')
        .set('x-spike-secret', SECRET)
        .expect(404);
    });

    it.each([
      [
        'post',
        '/api/spike/set-local/seed?shop=2f9c6a1e-6b0e-4d0a-9d55-0d0f4b7c1a11',
      ],
      [
        'get',
        '/api/spike/set-local/read?shop=2f9c6a1e-6b0e-4d0a-9d55-0d0f4b7c1a11',
      ],
      ['get', '/api/spike/set-local/unscoped'],
    ] as const)('has no %s %s either', async (method, path) => {
      app = await createApp({ SPIKE_SECRET: SECRET });

      await request(app.getHttpServer())
        [method](path)
        .set('x-spike-secret', SECRET)
        .expect(404);
    });
  });

  describe('when SPIKE_ENABLED is set', () => {
    it('refuses a call without the secret header', async () => {
      app = await createApp({ SPIKE_ENABLED: 'true', SPIKE_SECRET: SECRET });

      await request(app.getHttpServer()).get('/api/spike/ping').expect(401);
    });

    it.each([
      ['a wrong secret of the same length', 'b'.repeat(SECRET.length)],
      ['a wrong secret of a different length', 'short'],
      ['an empty secret', ''],
    ])('refuses %s', async (_name, secret) => {
      app = await createApp({ SPIKE_ENABLED: 'true', SPIKE_SECRET: SECRET });

      await request(app.getHttpServer())
        .get('/api/spike/ping')
        .set('x-spike-secret', secret)
        .expect(401);
    });

    it('answers a call with the right secret', async () => {
      app = await createApp({ SPIKE_ENABLED: 'true', SPIKE_SECRET: SECRET });

      await request(app.getHttpServer())
        .get('/api/spike/ping')
        .set('x-spike-secret', SECRET)
        .expect(200);
    });

    // A cold start is told apart from a warm call by how long the process has lived.
    it('reports how long the process has been running', async () => {
      app = await createApp({ SPIKE_ENABLED: 'true', SPIKE_SECRET: SECRET });

      const response = await request(app.getHttpServer())
        .get('/api/spike/ping')
        .set('x-spike-secret', SECRET)
        .expect(200);

      expect(response.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
      expect(response.body.uptimeSeconds).toBeLessThan(600);
    });

    it('refuses to start without a secret, rather than leaving the routes open', async () => {
      await expect(createApp({ SPIKE_ENABLED: 'true' })).rejects.toThrow(
        /SPIKE_SECRET/,
      );
    });

    describe('cookie experiment', () => {
      const cookieRoutes = ['/api/spike/cookie/set', '/api/spike/cookie/check'];

      it.each(cookieRoutes)('refuses %s without the secret', async (route) => {
        app = await createApp({ SPIKE_ENABLED: 'true', SPIKE_SECRET: SECRET });

        await request(app.getHttpServer()).get(route).expect(401);
      });

      it('sets a cookie that is httpOnly, Secure and SameSite=Strict', async () => {
        app = await createApp({ SPIKE_ENABLED: 'true', SPIKE_SECRET: SECRET });

        const response = await request(app.getHttpServer())
          .get('/api/spike/cookie/set')
          .set('x-spike-secret', SECRET)
          .expect(200);

        const [cookie] = response.get('Set-Cookie') ?? [];
        expect(cookie).toMatch(/^spike_probe=[^;]+/);
        expect(cookie).toMatch(/;\s*HttpOnly/i);
        expect(cookie).toMatch(/;\s*Secure/i);
        expect(cookie).toMatch(/;\s*SameSite=Strict/i);
      });

      it('sees the cookie again when the browser sends it back', async () => {
        app = await createApp({ SPIKE_ENABLED: 'true', SPIKE_SECRET: SECRET });
        const set = await request(app.getHttpServer())
          .get('/api/spike/cookie/set')
          .set('x-spike-secret', SECRET);
        const [cookie] = set.get('Set-Cookie') ?? [];
        const sentBack = cookie.split(';')[0];

        const check = await request(app.getHttpServer())
          .get('/api/spike/cookie/check')
          .set('x-spike-secret', SECRET)
          .set('Cookie', sentBack)
          .expect(200);

        expect(check.body).toEqual({ received: true });
      });

      it('reports no cookie when none was sent', async () => {
        app = await createApp({ SPIKE_ENABLED: 'true', SPIKE_SECRET: SECRET });

        const check = await request(app.getHttpServer())
          .get('/api/spike/cookie/check')
          .set('x-spike-secret', SECRET)
          .expect(200);

        expect(check.body).toEqual({ received: false });
      });
    });
  });
});
