import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SignJWT } from 'jose';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  newSlug,
  PASSWORD,
  signUpShop,
} from './support.js';

let app: INestApplication<App>;
let admin: Client;

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

const logIn = (slug: string, loginId: string, password = PASSWORD) =>
  new Browser(app).post('/api/auth/login', {
    shopSlug: slug,
    loginId,
    password,
  });

describe('signing up a Shop', () => {
  it('signs the Owner in with cookies the page cannot read or send elsewhere', async () => {
    const browser = new Browser(app);
    const slug = newSlug();
    const response = await browser.post('/api/auth/signup', {
      shopName: 'ร้านทดสอบ',
      shopSlug: slug,
      ownerName: 'สมศรี',
      loginId: 'Somsri',
      password: PASSWORD,
    });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      role: 'OWNER',
      loginId: 'somsri',
    });
    expect(response.body.recoveryCodes).toHaveLength(10);

    const cookies = response.headers['set-cookie'] as unknown as string[];
    const cookie = (name: string) =>
      cookies.find((line) => line.startsWith(`${name}=`))!;
    for (const name of ['rf_access', 'rf_refresh']) {
      expect(cookie(name)).toMatch(/HttpOnly/);
      expect(cookie(name)).toMatch(/Secure/);
      expect(cookie(name)).toMatch(/SameSite=Strict/);
    }
    expect(cookie('rf_refresh')).toMatch(/Path=\/api\/auth\/refresh/);
    expect(cookie('rf_csrf')).not.toMatch(/HttpOnly/);

    expect((await browser.get('/api/auth/me')).body.shop.slug).toBe(slug);
  });

  it('keeps only hashes of the password and recovery codes', async () => {
    const shop = await signUpShop(app);
    const { rows } = await admin.query(
      `SELECT password_hash AS secret FROM users WHERE shop_id = $1
        UNION ALL SELECT code_hash FROM recovery_codes WHERE shop_id = $1`,
      [shop.id],
    );

    const stored = rows.map((row) => row.secret).join(' ');
    expect(stored).not.toContain(PASSWORD);
    expect(stored).not.toContain(shop.recoveryCodes[0]);
  });

  it('refuses a slug that is taken, leaving nothing behind', async () => {
    const shop = await signUpShop(app);
    const response = await new Browser(app).post('/api/auth/signup', {
      shopName: 'copy',
      shopSlug: shop.slug,
      ownerName: 'x',
      loginId: 'owner',
      password: PASSWORD,
    });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('SLUG_TAKEN');
    const { rows } = await admin.query(
      'SELECT count(*)::int AS n FROM shops WHERE slug = $1',
      [shop.slug],
    );
    expect(rows[0].n).toBe(1);
  });

  it('limits signups per address', async () => {
    vi.stubEnv('SIGNUP_LIMIT_PER_IP', '1');
    const address = { 'x-real-ip': `test-${randomUUID()}` };
    const signUp = () =>
      new Browser(app).send(
        'post',
        '/api/auth/signup',
        {
          shopName: 'limit',
          shopSlug: newSlug(),
          ownerName: 'x',
          loginId: 'owner',
          password: PASSWORD,
        },
        address,
      );

    try {
      expect((await signUp()).status).toBe(201);
      const refused = await signUp();
      expect(refused.status).toBe(429);
      expect(refused.body.code).toBe('SIGNUP_LIMIT');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('requests that change data (ADR-0004)', () => {
  const change = { displayName: 'a', loginId: 'abc', role: 'TECHNICIAN' };

  it('are refused from another origin, even with valid cookies', async () => {
    const { owner } = await signUpShop(app);
    const response = await owner.send('post', '/api/users', change, {
      origin: 'https://attacker.example',
    });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('BAD_ORIGIN');
  });

  it('are refused without the CSRF token, or with another session’s', async () => {
    const { owner } = await signUpShop(app);
    const other = await signUpShop(app);

    for (const token of ['', other.owner.cookies.get('rf_csrf')!]) {
      const response = await owner.send('post', '/api/users', change, {
        'x-csrf-token': token,
      });
      expect(response.status).toBe(403);
      expect(response.body.code).toBe('BAD_CSRF');
    }
  });

  it('are refused from another origin on public routes too', async () => {
    const response = await new Browser(app).send(
      'post',
      '/api/auth/login',
      { shopSlug: 'any', loginId: 'owner', password: 'x' },
      { origin: 'https://attacker.example' },
    );

    expect(response.status).toBe(403);
  });
});

describe('access tokens', () => {
  it('are refused when signed for another audience or with another key', async () => {
    const shop = await signUpShop(app);
    const claims = JSON.parse(
      Buffer.from(
        shop.owner.cookies.get('rf_access')!.split('.')[1],
        'base64url',
      ).toString(),
    );
    const forge = (audience: string, secret: string) =>
      new SignJWT({ shop: claims.shop, sid: claims.sid })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(claims.sub)
        .setAudience(audience)
        .setExpirationTime('5m')
        .sign(new TextEncoder().encode(secret));

    for (const token of [
      await forge('repairflow:platform', process.env.JWT_SECRET!),
      await forge('repairflow:shop', 'some-other-secret-of-enough-length!!'),
    ]) {
      const browser = new Browser(app);
      browser.cookies.set('rf_access', token);
      expect((await browser.get('/api/auth/me')).status).toBe(401);
    }
  });
});

describe('logging in', () => {
  it('gives the same answer for a wrong password, name or Shop', async () => {
    const shop = await signUpShop(app);
    const answers = await Promise.all([
      logIn(shop.slug, 'owner', 'wrong password'),
      logIn(shop.slug, 'nobody'),
      logIn(newSlug(), 'owner'),
    ]);

    for (const answer of answers) {
      expect(answer.status).toBe(401);
      expect(answer.body).toEqual(answers[0].body);
    }
  });

  it('locks a name after five failures, even guesses sent at once', async () => {
    const shop = await signUpShop(app);
    const guesses = await Promise.all(
      Array.from({ length: 8 }, () => logIn(shop.slug, 'owner', 'nope')),
    );

    expect(guesses.filter((g) => g.status === 401)).toHaveLength(5);
    expect(guesses.filter((g) => g.status === 429)).toHaveLength(3);
    // The right password does not get through a lock.
    expect((await logIn(shop.slug, 'owner')).status).toBe(429);
  });
});

describe('refresh tokens', () => {
  it('rotate, and a reused one ends the whole session', async () => {
    const { owner } = await signUpShop(app);
    const first = owner.cookies.get('rf_refresh')!;

    expect((await owner.post('/api/auth/refresh')).status).toBe(204);
    expect(owner.cookies.get('rf_refresh')).not.toBe(first);

    const thief = new Browser(app);
    thief.cookies.set('rf_refresh', first);
    expect((await thief.post('/api/auth/refresh')).status).toBe(401);

    // The honest holder of the newest token is out as well.
    expect((await owner.get('/api/auth/me')).status).toBe(401);
    expect((await owner.post('/api/auth/refresh')).status).toBe(401);
  });

  it('stop working after logout, as does the access token', async () => {
    const { owner } = await signUpShop(app);
    const kept = new Map(owner.cookies);

    expect((await owner.post('/api/auth/logout')).status).toBe(204);
    expect(owner.cookies.size).toBe(0);

    const replay = new Browser(app);
    kept.forEach((value, name) => replay.cookies.set(name, value));
    expect((await replay.get('/api/auth/me')).status).toBe(401);
    expect((await replay.post('/api/auth/refresh')).status).toBe(401);
  });
});

describe('changes that take effect at once', () => {
  it('shuts a Suspended Shop out, signed in or not', async () => {
    const shop = await signUpShop(app);
    await admin.query('UPDATE shops SET suspended_at = now() WHERE id = $1', [
      shop.id,
    ]);

    const me = await shop.owner.get('/api/auth/me');
    expect(me.status).toBe(403);
    expect(me.body.code).toBe('SHOP_SUSPENDED');
    expect((await logIn(shop.slug, 'owner')).status).toBe(403);
    expect((await shop.owner.post('/api/auth/refresh')).status).toBe(403);
  });

  it('ends a disabled User’s sessions, which stay ended when enabled again', async () => {
    const shop = await signUpShop(app);
    const staff = await addStaff(app, shop, 'RECEPTIONIST');
    expect((await staff.browser.get('/api/auth/me')).status).toBe(200);

    await shop.owner.patch(`/api/users/${staff.id}`, { disabled: true });
    expect((await staff.browser.get('/api/auth/me')).status).toBe(401);
    expect((await logIn(shop.slug, staff.loginId)).status).toBe(401);

    await shop.owner.patch(`/api/users/${staff.id}`, { disabled: false });
    expect((await staff.browser.get('/api/auth/me')).status).toBe(401);
    expect((await logIn(shop.slug, staff.loginId)).status).toBe(200);
  });

  it('applies a new role to the next request', async () => {
    const shop = await signUpShop(app);
    const staff = await addStaff(app, shop, 'RECEPTIONIST');

    await shop.owner.patch(`/api/users/${staff.id}`, { role: 'TECHNICIAN' });

    expect((await staff.browser.get('/api/auth/me')).body.user.role).toBe(
      'TECHNICIAN',
    );
  });
});

describe('invite and reset links', () => {
  const use = (slug: string, token: string, password = PASSWORD) =>
    new Browser(app).post('/api/auth/access-link', {
      shopSlug: slug,
      token,
      password,
    });

  it('work once, and only the newest one', async () => {
    const shop = await signUpShop(app);
    const invited = await shop.owner.post('/api/users', {
      displayName: 'ช่าง',
      loginId: 'tech',
      role: 'TECHNICIAN',
    });
    const older = invited.body.link.token;
    const newer = (
      await shop.owner.post(`/api/users/${invited.body.user.id}/access-link`)
    ).body.token;

    expect((await use(shop.slug, older)).status).toBe(400);
    expect((await use(shop.slug, newer)).status).toBe(200);
    expect((await use(shop.slug, newer)).status).toBe(400);
  });

  it('expire', async () => {
    const shop = await signUpShop(app);
    const invited = await shop.owner.post('/api/users', {
      displayName: 'ช่าง',
      loginId: 'tech',
      role: 'TECHNICIAN',
    });
    await admin.query(
      `UPDATE access_links SET expires_at = now() - interval '1 second'
        WHERE shop_id = $1`,
      [shop.id],
    );

    expect((await use(shop.slug, invited.body.link.token)).status).toBe(400);
  });

  it('do not work at another Shop', async () => {
    const shop = await signUpShop(app);
    const other = await signUpShop(app);
    const invited = await shop.owner.post('/api/users', {
      displayName: 'ช่าง',
      loginId: 'tech',
      role: 'TECHNICIAN',
    });

    expect((await use(other.slug, invited.body.link.token)).status).toBe(400);
  });

  it('end earlier sessions when they reset a password', async () => {
    const shop = await signUpShop(app);
    const staff = await addStaff(app, shop, 'RECEPTIONIST');
    const reset = await shop.owner.post(`/api/users/${staff.id}/access-link`);
    expect(reset.body.purpose).toBe('RESET');

    await use(shop.slug, reset.body.token, 'another long password');

    expect((await staff.browser.get('/api/auth/me')).status).toBe(401);
    expect((await logIn(shop.slug, staff.loginId)).status).toBe(401);
  });
});

describe('recovering an Owner', () => {
  const recover = (slug: string, recoveryCode: string) =>
    new Browser(app).post('/api/auth/recover', {
      shopSlug: slug,
      loginId: 'owner',
      recoveryCode,
      password: 'a brand new password',
    });

  it('takes each code once, ignoring case and dashes', async () => {
    const shop = await signUpShop(app);
    const typed = shop.recoveryCodes[0].replaceAll('-', ' ').toUpperCase();

    expect((await recover(shop.slug, typed)).status).toBe(200);
    expect((await recover(shop.slug, shop.recoveryCodes[0])).status).toBe(401);
    expect((await shop.owner.get('/api/auth/me')).status).toBe(401);
    expect(
      (await logIn(shop.slug, 'owner', 'a brand new password')).status,
    ).toBe(200);
  });

  it('replaces codes only with the password, and the old ones stop working', async () => {
    const shop = await signUpShop(app);
    const refused = await shop.owner.post('/api/auth/recovery-codes', {
      password: 'wrong',
    });
    expect(refused.status).toBe(403);

    const replaced = await shop.owner.post('/api/auth/recovery-codes', {
      password: PASSWORD,
    });
    expect(replaced.body.recoveryCodes).toHaveLength(10);
    expect((await recover(shop.slug, shop.recoveryCodes[0])).status).toBe(401);
  });
});
