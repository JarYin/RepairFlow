import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Notification } from '@repairflow/contracts';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../src/database/database.service.js';
import {
  NotificationsService,
  type NewNotification,
} from '../src/notifications/notifications.service.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  signUpShop,
  type TestShop,
} from './support.js';

let app: INestApplication<App>;
let admin: Client;
let database: DatabaseService;
let notifications: NotificationsService;
let shop: TestShop;
let workOrderId: string;

type Staff = Awaited<ReturnType<typeof addStaff>>;

async function openWorkOrder(of: TestShop): Promise<string> {
  const response = await of.owner.post('/api/work-orders', {
    customer: { name: 'c' },
    device: { model: 'd' },
    problemDescription: 'p',
  });
  expect(response.status).toBe(201);
  return response.body.id;
}

// No route writes a Notification: another module's event does, in its own transaction.
const notify = (of: TestShop, notification: NewNotification) =>
  database.runInShopTransaction(of.id, () =>
    notifications.notify(notification),
  );

const message = (body: string, ...recipientUserIds: string[]) => ({
  recipientUserIds,
  eventType: 'test.happened',
  body,
});

const newTechnician = (): Promise<Staff> => addStaff(app, shop, 'TECHNICIAN');

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  database = app.get(DatabaseService);
  notifications = app.get(NotificationsService);
  shop = await signUpShop(app);
  workOrderId = await openWorkOrder(shop);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

describe('reading Notifications', () => {
  it('lists what was written for the User, newest first', async () => {
    const technician = await newTechnician();
    await notify(shop, {
      ...message('อะไหล่มาแล้ว', technician.id),
      workOrderId,
    });
    await notify(shop, message('เรื่องที่สอง', technician.id));

    const response = await technician.browser.get('/api/notifications');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [
        {
          id: expect.any(String),
          workOrderId: null,
          eventType: 'test.happened',
          body: 'เรื่องที่สอง',
          readAt: null,
          createdAt: expect.any(String),
        },
        expect.objectContaining({ body: 'อะไหล่มาแล้ว', workOrderId }),
      ],
      total: 2,
      page: 1,
      pageSize: 20,
    });
  });
});

const unreadCount = async (browser: Browser): Promise<number> => {
  const response = await browser.get('/api/notifications/unread-count');
  expect(response.status).toBe(200);
  return response.body.count;
};

const listed = async (browser: Browser, query = '') => {
  const response = await browser.get(`/api/notifications${query}`);
  expect(response.status).toBe(200);
  return response.body.items as Notification[];
};

const markRead = (browser: Browser, id: string) =>
  browser.post(`/api/notifications/${id}/read`);

describe('marking as read', () => {
  it('counts the unread, and marking one takes it off the count', async () => {
    const technician = await newTechnician();
    await notify(shop, message('หนึ่ง', technician.id));
    await notify(shop, message('สอง', technician.id));
    await expect(unreadCount(technician.browser)).resolves.toBe(2);
    const [newest] = await listed(technician.browser);

    const response = await markRead(technician.browser, newest.id);

    expect(response.status).toBe(204);
    await expect(unreadCount(technician.browser)).resolves.toBe(1);
    const [read, unread] = await listed(technician.browser);
    expect(read.readAt).toEqual(expect.any(String));
    expect(unread.readAt).toBeNull();
  });

  it('keeps the first time when marked again', async () => {
    const technician = await newTechnician();
    await notify(shop, message('หนึ่ง', technician.id));
    const [{ id }] = await listed(technician.browser);
    await markRead(technician.browser, id);
    const [first] = await listed(technician.browser);

    const again = await markRead(technician.browser, id);

    expect(again.status).toBe(204);
    await expect(listed(technician.browser)).resolves.toEqual([first]);
  });

  it('answers 404 for an id that is no Notification', async () => {
    const technician = await newTechnician();

    const response = await markRead(technician.browser, randomUUID());

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });
});

// The Definition of Done asks for proof that no one else gets in.
describe("another User's Notifications", () => {
  let recipient: Staff;
  let id: string;

  beforeAll(async () => {
    recipient = await newTechnician();
    await notify(shop, message('ของช่างคนนี้', recipient.id));
    [{ id }] = await listed(recipient.browser);
  });

  const cannotSeeOrMark = async (outsider: Browser) => {
    await expect(listed(outsider)).resolves.toEqual([]);
    await expect(unreadCount(outsider)).resolves.toBe(0);

    const response = await markRead(outsider, id);

    expect(response.status).toBe(404);
    await expect(unreadCount(recipient.browser)).resolves.toBe(1);
  };

  it('are hidden from a User of the same Shop', async () => {
    await cannotSeeOrMark((await newTechnician()).browser);
  });

  // The Owner manages the Shop, and still reads only what was written to them.
  it('are hidden from the Owner', async () => {
    await cannotSeeOrMark(shop.owner);
  });

  it('are hidden from another Shop', async () => {
    await cannotSeeOrMark((await signUpShop(app)).owner);
  });

  it('are hidden from a Customer', async () => {
    await cannotSeeOrMark(await customerBrowser(app, admin, shop));
  });

  it('need a session', async () => {
    const stranger = new Browser(app);

    for (const response of [
      await stranger.get('/api/notifications'),
      await stranger.get('/api/notifications/unread-count'),
      await markRead(stranger, id),
    ]) {
      expect(response.status).toBe(401);
    }
  });
});

describe('writing', () => {
  it('gives each recipient their own copy', async () => {
    const [first, second] = [await newTechnician(), await newTechnician()];
    await notify(shop, message('ถึงสองคน', first.id, second.id));
    const [{ id }] = await listed(first.browser);

    await markRead(first.browser, id);

    await expect(unreadCount(first.browser)).resolves.toBe(0);
    await expect(unreadCount(second.browser)).resolves.toBe(1);
  });

  it('writes nothing when there is no one to tell', async () => {
    await expect(notify(shop, message('ไม่มีผู้รับ'))).resolves.toBeUndefined();
  });

  it("rolls back with the caller's transaction", async () => {
    const technician = await newTechnician();
    const failure = new Error('the event failed');

    await expect(
      database.runInShopTransaction(shop.id, async () => {
        await notifications.notify(message('ไม่ได้เกิดขึ้น', technician.id));
        throw failure;
      }),
    ).rejects.toBe(failure);

    await expect(listed(technician.browser)).resolves.toEqual([]);
  });

  it("refuses another Shop's User or Work Order", async () => {
    const other = await signUpShop(app);
    const theirWorkOrderId = await openWorkOrder(other);
    const foreignKey = { cause: { code: '23503' } };

    await expect(
      notify(shop, message('ข้ามร้าน', other.ownerId)),
    ).rejects.toMatchObject(foreignKey);
    await expect(
      notify(shop, {
        ...message('ข้ามร้าน', shop.ownerId),
        workOrderId: theirWorkOrderId,
      }),
    ).rejects.toMatchObject(foreignKey);
  });
});

it('gives 20 at a time, and the rest on later pages', async () => {
  const technician = await newTechnician();
  for (let number = 1; number <= 21; number++) {
    await notify(shop, message(`${number}`, technician.id));
  }

  await expect(listed(technician.browser)).resolves.toHaveLength(20);
  await expect(listed(technician.browser, '?page=2')).resolves.toMatchObject([
    { body: '1' },
  ]);
  await expect(unreadCount(technician.browser)).resolves.toBe(21);
});
