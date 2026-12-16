import type { INestApplication } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Client, Pool } from 'pg';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../src/database/database.service.js';
import {
  adminClient,
  createApp,
  seedStock,
  signUpShop,
  type TestShop,
} from './support.js';
import { APP_TENANT_URL } from './database-urls.js';

// The rules the inventory tables hold on their own (docs/erd.md, Inventory), written
// to as app_tenant. Whatever the code above gets wrong, these rows cannot exist.

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;
let partId: string;
let workOrderId: string;
let reservationId: string;
let quotationItemId: string;
const pool = new Pool({
  connectionString: APP_TENANT_URL,
});
const database = new DatabaseService(pool);

type Row = Record<string, string | number | null>;

const insert = (table: string, row: Row) =>
  database.runInShopTransaction(shop.id, async () => {
    const columns = Object.keys(row);
    await database.tx.execute(
      sql`INSERT INTO ${sql.identifier(table)} (${sql.raw(columns.join(', '))})
          VALUES (${sql.join(
            columns.map((column) => sql`${row[column]}`),
            sql`, `,
          )})`,
    );
  });

/** The SQLSTATE the insert failed with, or null when the row went in. */
const refusal = (table: string, row: Row) =>
  insert(table, row).then(
    () => null,
    (error: { cause?: { code?: string } }) => error.cause?.code ?? 'unknown',
  );

const CHECK = '23514';

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shop = await signUpShop(app);
  const opened = await shop.owner.post('/api/work-orders', {
    customer: { name: 'c' },
    device: { model: 'd' },
    problemDescription: 'p',
  });
  expect(opened.status).toBe(201);
  workOrderId = opened.body.id;
  ({ partId, reservationId, quotationItemId } = await seedStock(
    admin,
    shop.id,
    workOrderId,
  ));
});

afterAll(async () => {
  await app.close();
  await admin.end();
  await pool.end();
});

const BUCKETS = [
  'AVAILABLE',
  'RESERVED',
  'QUARANTINE',
  'DEFECTIVE',
  'AT_VENDOR',
  'WORK_ORDER',
  'EXTERNAL',
];

// The Stock Movement table in docs/erd.md, copied by hand.
const FOR_WORK = ['work_order_id', 'reservation_id'];
const MOVEMENTS: {
  type: string;
  pairs: string[];
  required: string[];
  vendorAction?: string;
}[] = [
  {
    type: 'RECEIPT',
    pairs: ['EXTERNAL>AVAILABLE', 'EXTERNAL>QUARANTINE'],
    required: ['unit_cost_satang'],
  },
  { type: 'RESERVE', pairs: ['AVAILABLE>RESERVED'], required: FOR_WORK },
  { type: 'RELEASE', pairs: ['RESERVED>AVAILABLE'], required: FOR_WORK },
  {
    type: 'ISSUE',
    pairs: ['RESERVED>WORK_ORDER'],
    required: [...FOR_WORK, 'unit_cost_satang'],
  },
  {
    type: 'RETURN_UNUSED',
    pairs: ['WORK_ORDER>AVAILABLE'],
    required: FOR_WORK,
  },
  {
    type: 'MARK_DEFECTIVE',
    pairs: ['AVAILABLE>QUARANTINE', 'WORK_ORDER>QUARANTINE'],
    required: ['defect_reason', 'unit_cost_satang'],
  },
  { type: 'INSPECT_PASS', pairs: ['QUARANTINE>AVAILABLE'], required: [] },
  { type: 'INSPECT_FAIL', pairs: ['QUARANTINE>DEFECTIVE'], required: [] },
  {
    type: 'VENDOR_SEND',
    pairs: ['DEFECTIVE>AT_VENDOR'],
    required: ['vendor_action'],
    vendorAction: 'RETURN',
  },
  {
    type: 'VENDOR_RESOLVE',
    pairs: ['AT_VENDOR>AVAILABLE', 'AT_VENDOR>EXTERNAL'],
    required: ['vendor_action'],
    vendorAction: 'CREDIT',
  },
  {
    type: 'SCRAP',
    pairs: ['QUARANTINE>EXTERNAL', 'DEFECTIVE>EXTERNAL'],
    required: ['reason'],
  },
  {
    type: 'COUNT_ADJUST',
    pairs: ['EXTERNAL>AVAILABLE', 'AVAILABLE>EXTERNAL'],
    required: ['reason'],
  },
];

/** A movement with every column filled, so only what a test changes can be wrong. */
function movement(type: string, pair: string): Row {
  const [from, to] = pair.split('>');
  const known = MOVEMENTS.find((entry) => entry.type === type);
  return {
    shop_id: shop.id,
    part_id: partId,
    movement_type: type,
    from_bucket: from,
    to_bucket: to,
    quantity: 1,
    unit_cost_satang: 100,
    work_order_id: workOrderId,
    reservation_id: reservationId,
    defect_reason: 'DOA',
    vendor_action:
      type === 'VENDOR_RESOLVE' && to === 'AVAILABLE'
        ? 'REPAIRED'
        : (known?.vendorAction ?? null),
    reason: 'เหตุผล',
    actor_user_id: shop.ownerId,
  };
}

describe('stock_movements', () => {
  it.each(MOVEMENTS)(
    '$type moves only between its own buckets',
    async ({ type, pairs }) => {
      const accepted: string[] = [];
      for (const from of BUCKETS) {
        for (const to of BUCKETS) {
          const pair = `${from}>${to}`;
          const code = await refusal('stock_movements', movement(type, pair));
          if (code === null) accepted.push(pair);
          else expect(code).toBe(CHECK);
        }
      }

      expect(accepted.sort()).toEqual([...pairs].sort());
    },
  );

  it.each(
    MOVEMENTS.flatMap(({ type, pairs, required }) =>
      required.map((column) => [type, pairs[0], column] as const),
    ),
  )('%s (%s) needs %s', async (type, pair, column) => {
    await expect(
      refusal('stock_movements', { ...movement(type, pair), [column]: null }),
    ).resolves.toBe(CHECK);
  });

  it.each(['work_order_id', 'reservation_id'])(
    'MARK_DEFECTIVE of a Part in a Work Order needs %s, one on the shelf does not',
    async (column) => {
      await expect(
        refusal('stock_movements', {
          ...movement('MARK_DEFECTIVE', 'WORK_ORDER>QUARANTINE'),
          [column]: null,
        }),
      ).resolves.toBe(CHECK);
      await expect(
        refusal('stock_movements', {
          ...movement('MARK_DEFECTIVE', 'AVAILABLE>QUARANTINE'),
          work_order_id: null,
          reservation_id: null,
        }),
      ).resolves.toBeNull();
    },
  );

  // What came back goes on the shelf. A credit brings nothing back (ticket 11).
  it.each([
    ['VENDOR_SEND', 'DEFECTIVE>AT_VENDOR', ['RETURN', 'REPAIR']],
    ['VENDOR_RESOLVE', 'AT_VENDOR>AVAILABLE', ['REPLACED', 'REPAIRED']],
    ['VENDOR_RESOLVE', 'AT_VENDOR>EXTERNAL', ['CREDIT']],
  ] as const)(
    '%s (%s) takes only its own vendor actions',
    async (type, pair, own) => {
      const accepted: string[] = [];
      for (const action of [
        'RETURN',
        'REPAIR',
        'REPLACED',
        'REPAIRED',
        'CREDIT',
      ]) {
        const row = { ...movement(type, pair), vendor_action: action };
        if ((await refusal('stock_movements', row)) === null) {
          accepted.push(action);
        }
      }

      expect(accepted).toEqual(own);
    },
  );

  it.each([0, -1])('refuses a quantity of %i', async (quantity) => {
    await expect(
      refusal('stock_movements', {
        ...movement('INSPECT_PASS', 'QUARANTINE>AVAILABLE'),
        quantity,
      }),
    ).resolves.toBe(CHECK);
  });
});

describe('stock_levels', () => {
  it.each(['available', 'reserved', 'quarantine', 'defective', 'at_vendor'])(
    '%s cannot go below zero',
    async (column) => {
      await expect(
        database.runInShopTransaction(shop.id, () =>
          database.tx.execute(
            sql.raw(`UPDATE stock_levels SET ${column} = ${column} - 1`),
          ),
        ),
      ).rejects.toMatchObject({ cause: { code: CHECK } });
    },
  );
});

describe('reservations and part_requests', () => {
  const reservation = (change: Row): Row => ({
    shop_id: shop.id,
    work_order_id: workOrderId,
    part_id: partId,
    quotation_item_id: quotationItemId,
    quantity: 3,
    ...change,
  });

  it('accepts a Reservation fully issued, released and returned', async () => {
    await expect(
      refusal(
        'reservations',
        reservation({
          issued_quantity: 2,
          released_quantity: 1,
          returned_quantity: 2,
        }),
      ),
    ).resolves.toBeNull();
  });

  it.each<[string, Row]>([
    ['nothing reserved', { quantity: 0 }],
    [
      'more issued and released than reserved',
      { issued_quantity: 2, released_quantity: 2 },
    ],
    ['more returned than issued', { issued_quantity: 1, returned_quantity: 2 }],
    ['a negative issued quantity', { issued_quantity: -1 }],
    ['a negative released quantity', { released_quantity: -1 }],
    ['a negative returned quantity', { returned_quantity: -1 }],
  ])('refuses %s', async (_case, change) => {
    await expect(refusal('reservations', reservation(change))).resolves.toBe(
      CHECK,
    );
  });

  it.each<[string, Row]>([
    ['for nothing', { quantity: 0 }],
    ['given more than it asked for', { allocated_quantity: 4 }],
    ['given less than nothing', { allocated_quantity: -1 }],
  ])('refuses a Part Request %s', async (_case, change) => {
    await expect(
      refusal('part_requests', {
        shop_id: shop.id,
        work_order_id: workOrderId,
        part_id: partId,
        quotation_item_id: quotationItemId,
        quantity: 3,
        queue_position: 1,
        ...change,
      }),
    ).resolves.toBe(CHECK);
  });

  // From an approved Quotation item, or replacing a defective Part: never both.
  it.each(['reservations', 'part_requests'])(
    '%s come from a Quotation item or replace a Part, never neither nor both',
    async (table) => {
      const row = {
        ...reservation({}),
        ...(table === 'part_requests' && { queue_position: 1 }),
      };
      const { rows } = await admin.query<{ id: string }>(
        `INSERT INTO stock_movements (shop_id, part_id, movement_type, from_bucket,
           to_bucket, quantity, defect_reason, unit_cost_satang, actor_user_id)
         VALUES ($1, $2, 'MARK_DEFECTIVE', 'AVAILABLE', 'QUARANTINE', 1, 'DOA', 1, $3)
         RETURNING id`,
        [shop.id, partId, shop.ownerId],
      );
      const movementId = rows[0].id;

      await expect(
        refusal(table, { ...row, quotation_item_id: null }),
      ).resolves.toBe(CHECK);
      await expect(
        refusal(table, { ...row, replaces_movement_id: movementId }),
      ).resolves.toBe(CHECK);
      await expect(
        refusal(table, {
          ...row,
          quotation_item_id: null,
          replaces_movement_id: movementId,
        }),
      ).resolves.toBeNull();
    },
  );
});
