import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';

const SECRET = 'a-long-random-test-secret';
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8]);

// Stands in for Vercel Blob so these tests check the routes, not the network. That
// the real adapter asks for a private blob is checked in vercel-spike-blob-store.spec.ts.
class FakeBlobStore {
  readonly files = new Map<string, { bytes: Buffer; contentType: string }>();

  async put(pathname: string, bytes: Buffer, contentType: string) {
    this.files.set(pathname, { bytes, contentType });
    return { pathname, url: `https://store.example/${pathname}` };
  }

  async read(pathname: string) {
    return this.files.get(pathname) ?? null;
  }

  async remove(pathname: string) {
    this.files.delete(pathname);
  }
}

async function createApp(store: FakeBlobStore) {
  vi.resetModules();
  vi.stubEnv('SPIKE_ENABLED', 'true');
  vi.stubEnv('SPIKE_SECRET', SECRET);
  // Other spike experiments need the database module, which wants a URL at start. The
  // pool opens no connection until a query runs, and none of these routes runs one.
  vi.stubEnv('DATABASE_URL', 'postgres://unused@127.0.0.1:1/unused');

  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/configure-app.js');
  const { SpikeBlobStore } = await import('../src/spike/spike-blob-store.js');
  const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SpikeBlobStore)
    .useValue(store)
    .compile();
  const app: INestApplication<App> = moduleFixture.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

describe('spike private blob experiment', () => {
  let app: INestApplication<App> | undefined;
  let store: FakeBlobStore;

  beforeEach(async () => {
    store = new FakeBlobStore();
    app = await createApp(store);
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
  });

  const upload = (bytes: Buffer = PNG_BYTES, contentType = 'image/png') =>
    request(app!.getHttpServer())
      .post('/api/spike/blob')
      .set('x-spike-secret', SECRET)
      .set('Content-Type', contentType)
      .send(bytes);

  describe('without the secret', () => {
    it('refuses an upload and stores nothing', async () => {
      await request(app!.getHttpServer())
        .post('/api/spike/blob')
        .set('Content-Type', 'image/png')
        .send(PNG_BYTES)
        .expect(401);

      expect(store.files.size).toBe(0);
    });

    it('refuses a read', async () => {
      await store.put('spike/a.png', PNG_BYTES, 'image/png');

      await request(app!.getHttpServer())
        .get('/api/spike/blob?pathname=spike/a.png')
        .expect(401);
    });

    it('refuses a delete and keeps the file', async () => {
      await store.put('spike/a.png', PNG_BYTES, 'image/png');

      await request(app!.getHttpServer())
        .delete('/api/spike/blob?pathname=spike/a.png')
        .expect(401);

      expect(store.files.has('spike/a.png')).toBe(true);
    });
  });

  describe('upload', () => {
    it('stores the exact bytes under the spike/ prefix and returns where', async () => {
      const response = await upload().expect(201);

      expect(response.body.pathname).toMatch(/^spike\/[\w-]+\.png$/);
      expect(response.body.url).toBe(
        `https://store.example/${response.body.pathname}`,
      );
      expect(response.body.size).toBe(PNG_BYTES.length);
      expect(store.files.get(response.body.pathname)).toEqual({
        bytes: PNG_BYTES,
        contentType: 'image/png',
      });
    });

    it('uses a new pathname each time, so a test never overwrites another', async () => {
      const first = await upload().expect(201);
      const second = await upload().expect(201);

      expect(first.body.pathname).not.toBe(second.body.pathname);
    });

    it('refuses a body that is not an image', async () => {
      await upload(Buffer.from('hello'), 'text/plain').expect(415);

      expect(store.files.size).toBe(0);
    });

    it('refuses an empty body', async () => {
      await upload(Buffer.alloc(0)).expect(400);

      expect(store.files.size).toBe(0);
    });

    it('refuses a body over 1 MiB', async () => {
      await upload(Buffer.alloc(1024 * 1024 + 1, 1)).expect(413);

      expect(store.files.size).toBe(0);
    });
  });

  describe('read', () => {
    it('returns the uploaded bytes with their content type', async () => {
      const { body } = await upload().expect(201);

      const response = await request(app!.getHttpServer())
        .get('/api/spike/blob')
        .query({ pathname: body.pathname })
        .set('x-spike-secret', SECRET)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(response.get('Content-Type')).toBe('image/png');
      expect(response.body).toEqual(PNG_BYTES);
    });

    it('answers 404 for a file that does not exist', async () => {
      await request(app!.getHttpServer())
        .get('/api/spike/blob?pathname=spike/missing.png')
        .set('x-spike-secret', SECRET)
        .expect(404);
    });

    it.each(['other/a.png', 'spike/../other/a.png', '', 'spike'])(
      'refuses the pathname %j, which is outside spike/',
      async (pathname) => {
        store.files.set('other/a.png', {
          bytes: PNG_BYTES,
          contentType: 'image/png',
        });

        await request(app!.getHttpServer())
          .get('/api/spike/blob')
          .query({ pathname })
          .set('x-spike-secret', SECRET)
          .expect(400);
      },
    );
  });

  describe('delete', () => {
    it('removes the file, so a later read finds nothing', async () => {
      const { body } = await upload().expect(201);

      await request(app!.getHttpServer())
        .delete('/api/spike/blob')
        .query({ pathname: body.pathname })
        .set('x-spike-secret', SECRET)
        .expect(200);

      expect(store.files.size).toBe(0);
      await request(app!.getHttpServer())
        .get('/api/spike/blob')
        .query({ pathname: body.pathname })
        .set('x-spike-secret', SECRET)
        .expect(404);
    });

    it('refuses a pathname outside spike/ and keeps the file', async () => {
      store.files.set('other/a.png', {
        bytes: PNG_BYTES,
        contentType: 'image/png',
      });

      await request(app!.getHttpServer())
        .delete('/api/spike/blob')
        .query({ pathname: 'other/a.png' })
        .set('x-spike-secret', SECRET)
        .expect(400);

      expect(store.files.has('other/a.png')).toBe(true);
    });
  });
});
