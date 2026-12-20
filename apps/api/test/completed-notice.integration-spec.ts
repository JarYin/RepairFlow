import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { AuditLogsService } from '../src/audit-logs/audit-logs.service.js';
import { hashPassword } from '../src/users/secrets.js';
import {
  addStaff,
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  expectStockToBalance,
  PASSWORD,
  signUpShop,
  type TestShop,
} from './support.js';

let app: INestApplication<App>;
let admin: Client;
let shop: TestShop;

const orderOf = (id: string) => `/api/work-orders/${id}`;
const tasksOf = (id: string) => `${orderOf(id)}/contact-tasks`;
const quotationsOf = (id: string) => `${orderOf(id)}/quotations`;

const changeStatus = (id: string, to: string, browser: Browser = shop.owner) =>
  browser.post(`${orderOf(id)}/status`, { to, reason: 'test' });

/** A Work Order that is being repaired, for a Customer who has no User. */
async function inProgress(): Promise<string> {
  const created = await shop.owner.post('/api/work-orders', {
    customer: { name: 'สมชาย', phone: '0812345678' },
    device: { model: 'iPhone 13' },
    problemDescription: 'จอไม่ติด',
  });
  expect(created.status).toBe(201);
  const id: string = created.body.id;
  expect((await changeStatus(id, 'DIAGNOSING')).status).toBe(200);
  const sent = await shop.owner.post(quotationsOf(id), {
    items: [
      { kind: 'LABOR', description: 'ค่าแรง', quantity: 1, unitPriceSatang: 1 },
    ],
    expiresOn: '2099-01-31',
  });
  expect(sent.status).toBe(201);
  const answered = await shop.owner.post(
    `${quotationsOf(id)}/${sent.body[0].id}/approval`,
    { channel: 'PHONE' },
  );
  expect(answered.status).toBe(201);
  return id;
}

/** Gives the Work Order's Customer a User, and says which one. */
async function giveUser(
  workOrderId: string,
  status: 'ACTIVE' | 'INVITED' | 'DISABLED',
): Promise<{ userId: string; loginId: string }> {
  const { rows } = await admin.query<{ customer_id: string }>(
    `SELECT d.customer_id FROM work_orders w
       JOIN devices d ON d.shop_id = w.shop_id AND d.id = w.device_id
      WHERE w.id = $1`,
    [workOrderId],
  );
  const loginId = `0${Math.floor(Math.random() * 1e9)}`;
  const { rows: users } = await admin.query<{ id: string }>(
    `INSERT INTO users (shop_id, role, login_id, display_name, password_hash,
                        customer_id, status)
     VALUES ($1, 'CUSTOMER', $2, 'ลูกค้า', $3, $4, $5) RETURNING id`,
    [
      shop.id,
      loginId,
      status === 'INVITED' ? null : await hashPassword(PASSWORD),
      rows[0].customer_id,
      status,
    ],
  );
  return { userId: users[0].id, loginId };
}

const notificationsOf = async (userId: string) =>
  (
    await admin.query(
      `SELECT work_order_id, event_type, body FROM notifications
        WHERE recipient_user_id = $1`,
      [userId],
    )
  ).rows;

const completedNotices = async (workOrderId: string) =>
  (
    await admin.query(
      `SELECT recipient_user_id FROM notifications
        WHERE work_order_id = $1 AND event_type = 'work_order.completed'`,
      [workOrderId],
    )
  ).rows;

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  shop = await signUpShop(app);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await expectStockToBalance(app, shop.id);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

describe('telling the Customer that the repair is done (AC-27, Q6)', () => {
  it('opens a Customer Contact Task when the Customer has no User', async () => {
    const id = await inProgress();

    expect((await changeStatus(id, 'COMPLETED')).status).toBe(200);

    const tasks = await shop.owner.get(tasksOf(id));
    expect(tasks.status).toBe(200);
    expect(tasks.body.tasks).toEqual([
      {
        id: expect.any(String),
        eventType: 'work_order.completed',
        status: 'OPEN',
        contactChannel: null,
        contactedBy: null,
        contactedAt: null,
        createdAt: expect.any(String),
      },
    ]);
    expect(await completedNotices(id)).toEqual([]);
    // No Notification went out, so there is no time to show.
    expect(tasks.body.notificationSentAt).toBeNull();
  });

  it('sends a Notification, and no Task, when the Customer has a User', async () => {
    const id = await inProgress();
    const { userId, loginId } = await giveUser(id, 'ACTIVE');

    expect((await changeStatus(id, 'COMPLETED')).status).toBe(200);

    const tasks = await shop.owner.get(tasksOf(id));
    expect(tasks.body.tasks).toEqual([]);
    expect(await notificationsOf(userId)).toEqual([
      {
        work_order_id: id,
        event_type: 'work_order.completed',
        body: expect.stringContaining('WO-'),
      },
    ]);
    // The Work Order says when the Customer was told, for the Shop to see (AC-27).
    const { rows: sent } = await admin.query<{ created_at: Date }>(
      `SELECT created_at FROM notifications
        WHERE work_order_id = $1 AND event_type = 'work_order.completed'`,
      [id],
    );
    expect(tasks.body.notificationSentAt).toBe(
      sent[0].created_at.toISOString(),
    );
    // The Customer reads it as any other User does.
    const customer = new Browser(app);
    await customer.post('/api/auth/login', {
      shopSlug: shop.slug,
      loginId,
      password: PASSWORD,
    });
    const listed = await customer.get('/api/notifications');
    expect(
      listed.body.items.map((item: { eventType: string }) => item.eventType),
    ).toEqual(['work_order.completed']);
  });

  it.each(['INVITED', 'DISABLED'] as const)(
    'counts a User who is %s as no User, so there is a Task',
    async (status) => {
      const id = await inProgress();
      const { userId } = await giveUser(id, status);

      expect((await changeStatus(id, 'COMPLETED')).status).toBe(200);

      expect((await shop.owner.get(tasksOf(id))).body.tasks).toHaveLength(1);
      expect(await notificationsOf(userId)).toEqual([]);
    },
  );

  it.each(['with a User', 'without a User'])(
    'writes neither when the change to COMPLETED fails halfway, %s',
    async (kind) => {
      const id = await inProgress();
      const { userId } =
        kind === 'with a User'
          ? await giveUser(id, 'ACTIVE')
          : { userId: randomUUID() };
      const auditLogs = app.get(AuditLogsService);
      const record = auditLogs.record.bind(auditLogs);
      // The last thing the change writes, after the notice.
      vi.spyOn(auditLogs, 'record').mockImplementation((entry) => {
        if (entry.action === 'work_order.status_changed') {
          throw new Error('audit log down');
        }
        return record(entry);
      });

      expect((await changeStatus(id, 'COMPLETED')).status).toBe(500);

      vi.restoreAllMocks();
      expect((await shop.owner.get(orderOf(id))).body.status).toBe(
        'IN_PROGRESS',
      );
      expect((await shop.owner.get(tasksOf(id))).body.tasks).toEqual([]);
      expect(await notificationsOf(userId)).toEqual([]);
      // Nothing was left behind, so the same change works when tried again.
      expect((await changeStatus(id, 'COMPLETED')).status).toBe(200);
      expect(
        (await shop.owner.get(tasksOf(id))).body.tasks.length +
          (await completedNotices(id)).length,
      ).toBe(1);
    },
  );
});

describe('closing a Task (AC-28)', () => {
  async function withTask(): Promise<{ id: string; taskId: string }> {
    const id = await inProgress();
    expect((await changeStatus(id, 'COMPLETED')).status).toBe(200);
    const [task] = (await shop.owner.get(tasksOf(id))).body.tasks;
    return { id, taskId: task.id };
  }
  const close = (
    id: string,
    taskId: string,
    browser: Browser = shop.owner,
    contactChannel = 'PHONE',
  ) => browser.post(`${tasksOf(id)}/${taskId}/close`, { contactChannel });

  it('records the channel and who contacted, once', async () => {
    const { id, taskId } = await withTask();
    const { browser: receptionist, loginId } = await addStaff(
      app,
      shop,
      'RECEPTIONIST',
    );

    const closed = await close(id, taskId, receptionist, 'WALK_IN');

    expect(closed.status).toBe(200);
    expect(closed.body.tasks).toEqual([
      {
        id: taskId,
        eventType: 'work_order.completed',
        status: 'DONE',
        contactChannel: 'WALK_IN',
        contactedBy: loginId,
        contactedAt: expect.any(String),
        createdAt: expect.any(String),
      },
    ]);
    expect(closed.body.canClose).toBe(false);
    const again = await close(id, taskId, shop.owner, 'PHONE');
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ALREADY_CLOSED');
    const { rows } = await admin.query(
      `SELECT contact_channel FROM customer_contact_tasks WHERE id = $1`,
      [taskId],
    );
    expect(rows).toEqual([{ contact_channel: 'WALK_IN' }]);
  });

  it('writes the closing to the Audit Log, or does not close', async () => {
    const { id, taskId } = await withTask();
    vi.spyOn(app.get(AuditLogsService), 'record').mockRejectedValueOnce(
      new Error('audit log down'),
    );

    expect((await close(id, taskId)).status).toBe(500);
    expect((await shop.owner.get(tasksOf(id))).body.tasks[0].status).toBe(
      'OPEN',
    );

    expect((await close(id, taskId)).status).toBe(200);
    const { rows } = await admin.query(
      `SELECT actor_user_id, details FROM audit_logs
        WHERE action = 'contact_task.closed' AND entity_id = $1`,
      [taskId],
    );
    expect(rows).toEqual([
      {
        actor_user_id: shop.ownerId,
        details: { workOrderId: id, contactChannel: 'PHONE' },
      },
    ]);
  });

  it('is refused for the channel PORTAL, which is no contact by staff', async () => {
    const { id, taskId } = await withTask();

    expect((await close(id, taskId, shop.owner, 'PORTAL')).status).toBe(400);
  });

  it('does not find a Task under another Work Order', async () => {
    const { taskId } = await withTask();
    const other = await inProgress();

    expect((await close(other, taskId)).status).toBe(404);
  });

  describe('who may', () => {
    const ACTORS = [
      'owner',
      'receptionist',
      'technician', // assigned to the Work Order
      'otherTechnician',
      'customer',
      'otherShop', // the Owner of another Shop
      'anonymous',
    ] as const;
    const browsers = {} as Record<(typeof ACTORS)[number], Browser>;
    let technicianId: string;

    beforeAll(async () => {
      const technician = await addStaff(app, shop, 'TECHNICIAN');
      technicianId = technician.id;
      Object.assign(browsers, {
        owner: shop.owner,
        receptionist: (await addStaff(app, shop, 'RECEPTIONIST')).browser,
        technician: technician.browser,
        otherTechnician: (await addStaff(app, shop, 'TECHNICIAN')).browser,
        customer: await customerBrowser(app, admin, shop),
        otherShop: (await signUpShop(app)).owner,
        anonymous: new Browser(app),
      });
    });

    // Closing as the Owner first would use up the Task, so each actor gets their own.
    async function assigned() {
      const { id, taskId } = await withTask();
      const response = await shop.owner.put(`${orderOf(id)}/technician`, {
        technicianUserId: technicianId,
      });
      expect(response.status).toBe(200);
      return { id, taskId };
    }

    it('read the Tasks', async () => {
      const { id } = await assigned();

      const statuses = [];
      for (const actor of ACTORS) {
        statuses.push((await browsers[actor].get(tasksOf(id))).status);
      }

      expect(statuses).toEqual([200, 200, 200, 200, 403, 404, 401]);
    });

    it('close a Task', async () => {
      const statuses = [];
      for (const actor of ACTORS) {
        const { id, taskId } = await assigned();
        statuses.push((await close(id, taskId, browsers[actor])).status);
      }

      expect(statuses).toEqual([200, 200, 403, 403, 403, 404, 401]);
    }, 30_000);

    it('is offered closing only to those who may close', async () => {
      const { id } = await assigned();

      expect((await shop.owner.get(tasksOf(id))).body.canClose).toBe(true);
      expect((await browsers.technician.get(tasksOf(id))).body.canClose).toBe(
        false,
      );
    });
  });
});

describe('finding the Work Orders that still need a call (AC-28)', () => {
  it('lists only those with an open Task, and says which', async () => {
    const waiting = await inProgress();
    const called = await inProgress();
    const notified = await inProgress();
    await giveUser(notified, 'ACTIVE');
    const unfinished = await inProgress();
    for (const id of [waiting, called, notified]) {
      expect((await changeStatus(id, 'COMPLETED')).status).toBe(200);
    }
    const [task] = (await shop.owner.get(tasksOf(called))).body.tasks;
    expect(
      (
        await shop.owner.post(`${tasksOf(called)}/${task.id}/close`, {
          contactChannel: 'OTHER',
        })
      ).status,
    ).toBe(200);

    const filtered = await shop.owner.get(
      '/api/work-orders?openContactTask=true',
    );

    expect(filtered.status).toBe(200);
    // Other tests of this file leave their own open Tasks in the Shop.
    const ids = filtered.body.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(waiting);
    expect(ids).not.toContain(called);
    expect(ids).not.toContain(notified);
    expect(ids).not.toContain(unfinished);
    expect(
      filtered.body.items.every(
        (item: { openContactTask: boolean }) => item.openContactTask,
      ),
    ).toBe(true);
    const all = await shop.owner.get('/api/work-orders');
    const flags = Object.fromEntries(
      all.body.items.map((item: { id: string; openContactTask: boolean }) => [
        item.id,
        item.openContactTask,
      ]),
    );
    expect(flags).toMatchObject({
      [waiting]: true,
      [called]: false,
      [notified]: false,
      [unfinished]: false,
    });
    expect((await shop.owner.get(orderOf(waiting))).body.openContactTask).toBe(
      true,
    );
  });

  it('does not show another Shop its Work Orders', async () => {
    const id = await inProgress();
    await changeStatus(id, 'COMPLETED');
    const other = await signUpShop(app);

    const filtered = await other.owner.get(
      '/api/work-orders?openContactTask=true',
    );

    expect(filtered.body.items).toEqual([]);
  });
});
