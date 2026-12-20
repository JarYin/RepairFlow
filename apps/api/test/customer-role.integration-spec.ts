import { randomUUID } from 'node:crypto';
import { RequestMethod, type INestApplication } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer } from '@nestjs/core';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { PUBLIC_ROUTE } from '../src/actor.js';
import {
  adminClient,
  Browser,
  createApp,
  customerBrowser,
  signUpShop,
} from './support.js';

// A Customer is a User of the Shop, so every route that is not the Customer's own must
// turn it away (docs/architecture.md, Authentication และ Authorization). The routes
// are read from the controllers, so one added later is in this matrix without anyone
// remembering to add it, and fails here until it refuses a Customer too.

let app: INestApplication<App>;
let admin: Client;
let customer: Browser;
let owner: Browser;

beforeAll(async () => {
  app = await createApp();
  admin = await adminClient();
  const shop = await signUpShop(app);
  owner = shop.owner;
  customer = await customerBrowser(app, admin, shop);
});

afterAll(async () => {
  await app.close();
  await admin.end();
});

interface Route {
  method: 'get' | 'post' | 'put' | 'patch';
  path: string;
  open: boolean;
}

const METHODS = new Map([
  [RequestMethod.GET, 'get'],
  [RequestMethod.POST, 'post'],
  [RequestMethod.PUT, 'put'],
  [RequestMethod.PATCH, 'patch'],
] as const);

const join = (...parts: string[]) =>
  '/' +
  parts
    .flatMap((part) => part.split('/'))
    .filter(Boolean)
    .join('/');

/** Every route of every controller, with its path parameters filled in. */
function routes(): Route[] {
  const found: Route[] = [];
  for (const module of app.get(ModulesContainer).values()) {
    for (const { metatype } of module.controllers.values()) {
      if (!metatype) continue;
      const prefix = Reflect.getMetadata(PATH_METADATA, metatype) as string;
      for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
        const handler = metatype.prototype[name] as object;
        const method = METHODS.get(
          Reflect.getMetadata(METHOD_METADATA, handler),
        );
        if (!method) continue;
        const path = Reflect.getMetadata(PATH_METADATA, handler) as string;
        found.push({
          method,
          path: join('api', prefix, path).replace(/:\w+/g, () => randomUUID()),
          open:
            Reflect.hasMetadata(PUBLIC_ROUTE, handler) ||
            Reflect.hasMetadata(PUBLIC_ROUTE, metatype),
        });
      }
    }
  }
  return found;
}

const ANY_ID = randomUUID();

// What a Customer's own session may do. Each is read for the caller alone: the Portal
// shows a Customer their Notifications, and what is theirs is tested with those. The
// routes under /api/portal answer only for a Customer and only for what is theirs,
// which portal.integration-spec.ts tests, with another Customer's id on every route.
const OWN = new Set([
  'get /api/auth/me',
  'post /api/auth/logout',
  'get /api/notifications',
  'get /api/notifications/unread-count',
  'post /api/notifications/:id/read',
  'get /api/portal/work-orders',
  'get /api/portal/work-orders/:id',
  'get /api/portal/work-orders/:id/quotations',
  'post /api/portal/work-orders/:id/quotations/:id/approval',
  'post /api/portal/work-orders/:id/quotations/:id/rejection',
]);

// A body that passes validation, for the routes that read it before they ask who is
// calling. Without one, such a route answers 400 and the matrix would prove nothing.
const BODIES: Record<string, object> = {
  'post /api/auth/recovery-codes': { password: 'x' },
  'post /api/users': { displayName: 'x', loginId: 'xxx', role: 'TECHNICIAN' },
  'post /api/parts': { name: 'x', unitCostSatang: 1, unitPriceSatang: 1 },
  'post /api/parts/:id/receipts': {
    quantity: 1,
    to: 'AVAILABLE',
    unitCostSatang: 1,
  },
  'post /api/parts/:id/movements': { type: 'INSPECT_PASS', quantity: 1 },
  'post /api/part-requests/:id/move': { direction: 'UP' },
  'post /api/work-orders': {
    customer: { name: 'x' },
    device: { model: 'x' },
    problemDescription: 'x',
  },
  'post /api/work-orders/:id/status': { to: 'DIAGNOSING' },
  'put /api/work-orders/:id/technician': { technicianUserId: null },
  'put /api/work-orders/:id/repair-notes': { repairNotes: 'x' },
  'post /api/work-orders/:id/quotations': {
    items: [
      { kind: 'LABOR', description: 'x', quantity: 1, unitPriceSatang: 1 },
    ],
    expiresOn: '2099-01-01',
  },
  'post /api/work-orders/:id/quotations/:id/approval': { channel: 'PHONE' },
  'post /api/work-orders/:id/quotations/:id/rejection': { channel: 'PHONE' },
  'post /api/work-orders/:id/contact-tasks/:id/close': {
    contactChannel: 'PHONE',
  },
  'post /api/work-orders/:id/payments': { amountSatang: 1, method: 'CASH' },
  'post /api/work-orders/:id/parts/issues': {
    lines: [{ reservationId: ANY_ID, quantity: 1 }],
  },
  'post /api/work-orders/:id/parts/returns': {
    reservationId: ANY_ID,
    quantity: 1,
  },
  'post /api/work-orders/:id/parts/defects': {
    reservationId: ANY_ID,
    quantity: 1,
    reason: 'DOA',
    note: 'x',
  },
};

const shape = (path: string) => path.replace(/[0-9a-f-]{36}/g, ':id');

const isPortal = (route: Route) => route.path.startsWith('/api/portal/');

describe('routes of the staff', () => {
  it('are found, so the matrix is not empty', () => {
    expect(routes().length).toBeGreaterThan(40);
  });

  it('refuse a Customer, all of them', async () => {
    const refused: Record<string, number> = {};
    const staff = routes().filter(
      (route) =>
        !route.open && !OWN.has(`${route.method} ${shape(route.path)}`),
    );
    expect(staff.length).toBeGreaterThan(30);

    for (const route of staff) {
      const key = `${route.method} ${shape(route.path)}`;
      const response = await customer.send(
        route.method,
        route.path,
        BODIES[key] ?? (route.method === 'get' ? undefined : {}),
      );
      refused[key] =
        response.status === 403 && response.body.code === 'FORBIDDEN'
          ? 403
          : response.status;
    }

    // Anything but 403 is a route that looked at the request, or did something, before
    // it asked who was calling.
    expect(
      Object.fromEntries(
        Object.entries(refused).filter(([, status]) => status !== 403),
      ),
    ).toEqual({});
  });
});

describe('routes of the Portal', () => {
  it('are found, and each one is in the list of what a Customer may do', () => {
    const portal = routes().filter(isPortal);
    expect(portal.length).toBeGreaterThanOrEqual(5);
    expect(
      portal.filter(
        (route) => !OWN.has(`${route.method} ${shape(route.path)}`),
      ),
    ).toEqual([]);
  });

  it('refuse staff, all of them', async () => {
    const answered: Record<string, number> = {};
    for (const route of routes().filter(isPortal)) {
      const key = `${route.method} ${shape(route.path)}`;
      const response = await owner.send(
        route.method,
        route.path,
        route.method === 'get' ? undefined : {},
      );
      answered[key] =
        response.status === 403 && response.body.code === 'FORBIDDEN'
          ? 403
          : response.status;
    }

    expect(
      Object.fromEntries(
        Object.entries(answered).filter(([, status]) => status !== 403),
      ),
    ).toEqual({});
  });
});
