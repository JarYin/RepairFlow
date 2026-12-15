import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  signUpShop,
  type TestShop,
} from './support.js';

const ACTORS = [
  'owner',
  'receptionist',
  'technician',
  'customer',
  'anonymous',
] as const;
type ActorName = (typeof ACTORS)[number];

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let other: TestShop;
const browsers = {} as Record<ActorName, Browser>;

const newPart = (name = `จอ ${randomUUID().slice(0, 8)}`) => ({
  name,
  unitCostSatang: 120_000,
  unitPriceSatang: 250_000,
});

async function createPart(name?: string) {
  const response = await shop.owner.post('/api/parts', newPart(name));
  expect(response.status).toBe(201);
  return response.body as { id: string; name: string };
}

const listed = async (browser: Browser, query = '') => {
  const response = await browser.get(`/api/parts${query}`);
  expect(response.status).toBe(200);
  return response.body as Record<string, unknown>[];
};

const auditOf = async (partId: string) => {
  const { rows } = await admin.query(
    `SELECT action, actor_user_id, details FROM audit_logs
      WHERE shop_id = $1 AND entity_type = 'part' AND entity_id = $2
      ORDER BY created_at`,
    [shop.id, partId],
  );
  return rows;
};

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shop = await signUpShop(app);
  other = await signUpShop(app);
  browsers.owner = shop.owner;
  browsers.receptionist = (await addStaff(app, shop, 'RECEPTIONIST')).browser;
  browsers.technician = (await addStaff(app, shop, 'TECHNICIAN')).browser;
  browsers.customer = await customerBrowser(app, admin, shop);
  browsers.anonymous = new Browser(app);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

describe('Parts', () => {
  it('starts a new Part with all five stock levels at zero', async () => {
    const response = await shop.owner.post('/api/parts', newPart('จอ i13'));

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      name: 'จอ i13',
      unitPriceSatang: 250_000,
      unitCostSatang: 120_000,
      stock: {
        available: 0,
        reserved: 0,
        quarantine: 0,
        defective: 0,
        atVendor: 0,
      },
    });
    expect(await listed(shop.owner)).toContainEqual(response.body);
  });

  it('shows each level in its own column', async () => {
    const part = await createPart();
    // Set directly: RECEIPT fills only two of the five levels.
    await admin.query(
      `UPDATE stock_levels
          SET available = 1, reserved = 2, quarantine = 3, defective = 4, at_vendor = 5
        WHERE shop_id = $1 AND part_id = $2`,
      [shop.id, part.id],
    );

    const [row] = await listed(
      shop.owner,
      `?q=${encodeURIComponent(part.name)}`,
    );

    expect(row.stock).toEqual({
      available: 1,
      reserved: 2,
      quarantine: 3,
      defective: 4,
      atVendor: 5,
    });
  });

  it('finds Parts by part of the name, ignoring case, with % taken literally', async () => {
    const tag = randomUUID().slice(0, 8);
    await createPart(`Battery ${tag} 100%`);
    await createPart(`Battery ${tag} 1000`);

    const names = async (q: string) =>
      (await listed(shop.owner, `?q=${encodeURIComponent(q)}`)).map(
        (part) => part.name,
      );

    // Sorting punctuation against digits depends on the server's collation.
    expect(await names(`battery ${tag}`)).toHaveLength(2);
    expect(await names(`battery ${tag}`)).toEqual(
      expect.arrayContaining([`Battery ${tag} 100%`, `Battery ${tag} 1000`]),
    );
    expect(await names(`${tag} 100%`)).toEqual([`Battery ${tag} 100%`]);
  });

  it('refuses a name already used in the Shop, in any case, but not in another', async () => {
    const part = await createPart(`LCD ${randomUUID().slice(0, 8)}`);

    const again = await shop.owner.post(
      '/api/parts',
      newPart(part.name.toLowerCase()),
    );
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('PART_NAME_TAKEN');
    expect(
      await listed(shop.owner, `?q=${encodeURIComponent(part.name)}`),
    ).toHaveLength(1);

    const elsewhere = await other.owner.post('/api/parts', newPart(part.name));
    expect(elsewhere.status).toBe(201);
  });

  it('changes the name and prices, and records who changed what', async () => {
    const part = await createPart();

    const response = await shop.owner.patch(`/api/parts/${part.id}`, {
      name: `${part.name} (ใหม่)`,
      unitPriceSatang: 300_000,
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: part.id,
      name: `${part.name} (ใหม่)`,
      unitPriceSatang: 300_000,
      unitCostSatang: 120_000,
    });
    expect(await auditOf(part.id)).toEqual([
      {
        action: 'part.created',
        actor_user_id: shop.ownerId,
        details: {
          name: part.name,
          unitCostSatang: 120_000,
          unitPriceSatang: 250_000,
        },
      },
      {
        action: 'part.updated',
        actor_user_id: shop.ownerId,
        details: {
          from: {
            name: part.name,
            unitCostSatang: 120_000,
            unitPriceSatang: 250_000,
          },
          to: {
            name: `${part.name} (ใหม่)`,
            unitCostSatang: 120_000,
            unitPriceSatang: 300_000,
          },
        },
      },
    ]);
  });

  it('refuses renaming a Part to another Part’s name', async () => {
    const first = await createPart();
    const second = await createPart();

    const response = await shop.owner.patch(`/api/parts/${second.id}`, {
      name: first.name,
    });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PART_NAME_TAKEN');
  });

  it.each([
    ['no name', { name: '   ' }],
    ['a negative price', { unitPriceSatang: -1 }],
    ['half a satang', { unitCostSatang: 0.5 }],
    ['more than the column holds', { unitPriceSatang: 2_147_483_648 }],
  ])('refuses %s', async (_case, change) => {
    const response = await shop.owner.post('/api/parts', {
      ...newPart(),
      ...change,
    });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION');
  });

  it("hides one Shop's Parts from another", async () => {
    const part = await createPart();

    expect((await listed(other.owner)).map((row) => row.id)).not.toContain(
      part.id,
    );
    const change = await other.owner.patch(`/api/parts/${part.id}`, {
      name: 'ของร้านอื่น',
    });
    expect(change.status).toBe(404);
    expect(change.body.code).toBe('NOT_FOUND');
    expect(
      await listed(shop.owner, `?q=${encodeURIComponent(part.name)}`),
    ).toMatchObject([{ id: part.id, name: part.name }]);
  });
});

describe('who may do what with Parts', () => {
  const REFUSED = { anonymous: 401, customer: 403 };
  const MATRIX: [string, Record<ActorName, number>][] = [
    ['view', { ...REFUSED, owner: 200, receptionist: 200, technician: 200 }],
    ['create', { ...REFUSED, owner: 201, receptionist: 403, technician: 403 }],
    ['change', { ...REFUSED, owner: 200, receptionist: 403, technician: 403 }],
  ];

  it.each(
    MATRIX.flatMap(([action, expected]) =>
      ACTORS.map((actor) => [action, actor, expected[actor]] as const),
    ),
  )('%s as %s → %i', async (action, actor, status) => {
    const part = await createPart();
    const browser = browsers[actor];

    const response =
      action === 'view'
        ? await browser.get('/api/parts')
        : action === 'create'
          ? await browser.post('/api/parts', newPart())
          : await browser.patch(`/api/parts/${part.id}`, {
              unitPriceSatang: 1,
            });

    expect(response.status).toBe(status);
  });

  it.each(['receptionist', 'technician'] as const)(
    'does not show a %s the cost',
    async (actor) => {
      const part = await createPart();

      const rows = await listed(
        browsers[actor],
        `?q=${encodeURIComponent(part.name)}`,
      );

      expect(rows).toHaveLength(1);
      expect(rows[0]).not.toHaveProperty('unitCostSatang');
      expect(rows[0]).toHaveProperty('stock.available', 0);
    },
  );
});
