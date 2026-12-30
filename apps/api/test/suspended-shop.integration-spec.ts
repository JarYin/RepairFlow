import type { INestApplication } from '@nestjs/common';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { keyOf, routes } from './routes.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  PASSWORD,
  signUpShop,
  type TestShop,
} from './support.js';

// The Suspended Shop half of AC-05: nobody of the Shop, staff or Customer, gets
// anywhere, except out. There is no route that suspends a Shop until ticket 08, so
// these set `suspended_at` directly.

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

const ROLES = ['OWNER', 'RECEPTIONIST', 'TECHNICIAN', 'CUSTOMER'] as const;
type Role = (typeof ROLES)[number];

const LOGOUT = 'post /api/auth/logout';

interface Signed {
  browser: Browser;
  loginId: string;
  id: string;
}

/** A Shop with somebody of each role signed in. */
async function shopWithEveryRole() {
  const shop = await signUpShop(app);
  const receptionist = await addStaff(app, shop, 'RECEPTIONIST');
  const technician = await addStaff(app, shop, 'TECHNICIAN');
  const customer = await customerBrowser(app, admin, shop);
  const customerUser = (await customer.get('/api/auth/me')).body.user;
  const people: Record<Role, Signed> = {
    OWNER: { browser: shop.owner, loginId: 'owner', id: shop.ownerId },
    RECEPTIONIST: receptionist,
    TECHNICIAN: technician,
    CUSTOMER: { browser: customer, loginId: '0800000000', id: customerUser.id },
  };
  return { shop, people };
}

const suspend = (shop: TestShop) =>
  admin.query('UPDATE shops SET suspended_at = now() WHERE id = $1', [shop.id]);

const reopen = (shop: TestShop) =>
  admin.query('UPDATE shops SET suspended_at = NULL WHERE id = $1', [shop.id]);

const logIn = (shop: TestShop, loginId: string, password = PASSWORD) =>
  new Browser(app).post('/api/auth/login', {
    shopSlug: shop.slug,
    loginId,
    password,
  });

/** The same cookies in another browser, to see whether the session itself is over. */
function copyOf(cookies: Map<string, string>): Browser {
  const browser = new Browser(app);
  cookies.forEach((value, name) => browser.cookies.set(name, value));
  return browser;
}

/** What a browser has left ten minutes after the last request: no access token. */
function withoutAccessToken(browser: Browser): Browser {
  browser.cookies.delete('rf_access');
  return browser;
}

const answer = (response: { status: number; body: { code?: string } }) =>
  `${response.status} ${response.body?.code ?? ''}`.trim();

const SUSPENDED = '403 SHOP_SUSPENDED';

describe('every route that needs a session, at a Suspended Shop (AC-05)', () => {
  let shop: TestShop;
  let people: Record<Role, Signed>;

  beforeAll(async () => {
    ({ shop, people } = await shopWithEveryRole());
    await suspend(shop);
  });

  const signedIn = () => routes(app).filter((route) => !route.open);

  it('is found, so the matrix is not empty, and logging out is one of them', () => {
    expect(signedIn().length).toBeGreaterThan(30);
    expect(signedIn().map(keyOf)).toContain(LOGOUT);
  });

  it.each(ROLES)('AC-05: refuses %s, all but logging out', async (role) => {
    const answered: Record<string, string> = {};
    for (const route of signedIn()) {
      if (keyOf(route) === LOGOUT) continue;
      const response = await people[role].browser.send(
        route.method,
        route.path,
        route.method === 'get' ? undefined : {},
      );
      answered[keyOf(route)] = answer(response);
    }

    // Anything else is a route that looked at the request, or did something, before
    // it asked whether the Shop may be used.
    expect(
      Object.entries(answered).filter(([, got]) => got !== SUSPENDED),
    ).toEqual([]);
  });
});

describe('logging out of a Suspended Shop (AC-05)', () => {
  it.each(ROLES)('AC-05: ends the session of %s for good', async (role) => {
    const { shop, people } = await shopWithEveryRole();
    const { browser } = people[role];
    const kept = new Map(browser.cookies);
    await suspend(shop);

    expect(answer(await browser.post('/api/auth/logout'))).toBe('204');
    expect(browser.cookies.size).toBe(0);

    // Opening the Shop again does not bring a logged-out session back.
    await reopen(shop);
    expect((await copyOf(kept).get('/api/auth/me')).status).toBe(401);
    expect((await copyOf(kept).post('/api/auth/refresh')).status).toBe(401);
  });

  // The access token lasts ten minutes and a Suspended Shop gets no new one, so the
  // refresh token has to be enough to end its own session.
  it.each(ROLES)(
    'AC-05: ends the session of %s after the access token has run out',
    async (role) => {
      const { shop, people } = await shopWithEveryRole();
      const browser = withoutAccessToken(people[role].browser);
      const kept = new Map(browser.cookies);
      await suspend(shop);

      expect(answer(await browser.post('/api/auth/logout'))).toBe(
        '401 UNAUTHENTICATED',
      );
      expect(answer(await browser.post('/api/auth/refresh'))).toBe(SUSPENDED);

      expect(answer(await browser.post('/api/auth/refresh/revoke'))).toBe(
        '204',
      );
      expect(browser.cookies.size).toBe(0);
      await reopen(shop);
      expect((await copyOf(kept).post('/api/auth/refresh')).status).toBe(401);
    },
  );

  it('ends only that session, and takes the CSRF token to do it', async () => {
    const { shop, people } = await shopWithEveryRole();
    const browser = withoutAccessToken(people.OWNER.browser);
    await suspend(shop);

    const without = await browser.send(
      'post',
      '/api/auth/refresh/revoke',
      undefined,
      { 'x-csrf-token': people.TECHNICIAN.browser.cookies.get('rf_csrf') },
    );
    expect(answer(without)).toBe('403 BAD_CSRF');
    expect(browser.cookies.has('rf_refresh')).toBe(true);

    expect((await browser.post('/api/auth/refresh/revoke')).status).toBe(204);
    await reopen(shop);
    expect((await people.TECHNICIAN.browser.get('/api/auth/me')).status).toBe(
      200,
    );
  });

  it('answers the same when there is no session to end', async () => {
    const nobody = new Browser(app);

    expect((await nobody.post('/api/auth/refresh/revoke')).status).toBe(204);
    nobody.cookies.set('rf_refresh', 'not-a-token');
    expect((await nobody.post('/api/auth/refresh/revoke')).status).toBe(204);
  });
});

describe('getting in to a Suspended Shop (AC-05)', () => {
  /** Everything about the Shop's Users that getting in could change. */
  const credentials = async (shop: TestShop) => {
    const of = async (columns: string, table: string) =>
      (
        await admin.query(
          `SELECT ${columns} FROM ${table} WHERE shop_id = $1 ORDER BY 1, 2`,
          [shop.id],
        )
      ).rows;
    return {
      users: await of(
        'id, password_hash, status, credentials_changed_at',
        'users',
      ),
      links: await of('token_hash, used_at', 'access_links'),
      codes: await of('code_hash, used_at', 'recovery_codes'),
      sessions: await of('id, revoked_at', 'sessions'),
    };
  };

  it('AC-05: refuses login, refresh, invite, reset and recovery, and changes no password', async () => {
    const { shop, people } = await shopWithEveryRole();
    const invited = await shop.owner.post('/api/users', {
      displayName: 'ช่างใหม่',
      loginId: 'newcomer',
      role: 'TECHNICIAN',
    });
    const reset = await shop.owner.post(
      `/api/users/${people.RECEPTIONIST.id}/access-link`,
    );
    expect(reset.body.purpose).toBe('RESET');
    await suspend(shop);
    const before = await credentials(shop);

    const useLink = (token: string) =>
      new Browser(app).post('/api/auth/access-link', {
        shopSlug: shop.slug,
        token,
        password: 'another long password',
      });
    const recover = () =>
      new Browser(app).post('/api/auth/recover', {
        shopSlug: shop.slug,
        loginId: 'owner',
        recoveryCode: shop.recoveryCodes[0],
        password: 'a brand new password',
      });

    for (const role of ROLES) {
      expect(answer(await logIn(shop, people[role].loginId))).toBe(SUSPENDED);
      expect(answer(await people[role].browser.post('/api/auth/refresh'))).toBe(
        SUSPENDED,
      );
    }
    expect(answer(await useLink(invited.body.link.token))).toBe(SUSPENDED);
    expect(answer(await useLink(reset.body.token))).toBe(SUSPENDED);
    expect(answer(await recover())).toBe(SUSPENDED);

    expect(await credentials(shop)).toEqual(before);

    // Nothing was used up: the same password, links and code work once it is open.
    await reopen(shop);
    expect((await logIn(shop, people.RECEPTIONIST.loginId)).status).toBe(200);
    expect((await useLink(invited.body.link.token)).status).toBe(200);
    expect((await useLink(reset.body.token)).status).toBe(200);
    expect((await recover()).status).toBe(200);
  });
});

describe('opening a Suspended Shop again (AC-05)', () => {
  it('AC-05: lets everyone carry on at once, with the same data', async () => {
    const { shop, people } = await shopWithEveryRole();
    const opened = await people.RECEPTIONIST.browser.post('/api/work-orders', {
      customer: { name: 'สมชาย' },
      device: { model: 'iPhone 13' },
      problemDescription: 'จอแตก',
    });
    expect(opened.status).toBe(201);
    const path = `/api/work-orders/${opened.body.id}`;
    const before = (await shop.owner.get(path)).body;

    await suspend(shop);
    expect(answer(await shop.owner.get(path))).toBe(SUSPENDED);
    await reopen(shop);

    expect((await shop.owner.get(path)).body).toEqual(before);
    for (const role of ROLES) {
      expect(
        (await people[role].browser.get('/api/auth/me')).status,
        role,
      ).toBe(200);
      expect(
        (await people[role].browser.post('/api/auth/refresh')).status,
        role,
      ).toBe(204);
    }
  });
});
