import { Injectable } from '@nestjs/common';
import type {
  AccessLink,
  Customer,
  CustomerWithDevices,
  Device,
  User,
} from '@repairflow/contracts';
import { asc, eq, ilike, inArray, or } from 'drizzle-orm';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { apiError } from '../errors.js';
import { containing } from '../like.js';
import { UsersService } from '../users/users.service.js';
import {
  canCreateCustomers,
  canInviteCustomers,
  canViewCustomers,
} from './customers.policy.js';
import { customers, devices } from './customers.tables.js';

const toCustomer = (row: typeof customers.$inferSelect): Customer => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
});

const toDevice = (row: typeof devices.$inferSelect): Device => ({
  id: row.id,
  brand: row.brand,
  model: row.model,
  serialNumber: row.serialNumber,
});

export interface OwnedDevice {
  device: Device;
  customer: Customer;
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
    private readonly users: UsersService,
  ) {}

  private matching(term: string) {
    const pattern = containing(term);
    return or(ilike(customers.name, pattern), ilike(customers.phone, pattern));
  }

  async search(actor: Actor, term: string): Promise<CustomerWithDevices[]> {
    forbidUnless(canViewCustomers(actor.role));
    const found = await this.database.tx
      .select()
      .from(customers)
      .where(term ? this.matching(term) : undefined)
      .orderBy(asc(customers.name))
      .limit(20);
    if (found.length === 0) return [];
    const owned = await this.database.tx
      .select()
      .from(devices)
      .where(
        inArray(
          devices.customerId,
          found.map((customer) => customer.id),
        ),
      )
      .orderBy(asc(devices.model));
    return found.map((customer) => ({
      ...toCustomer(customer),
      devices: owned
        .filter((device) => device.customerId === customer.id)
        .map(toDevice),
    }));
  }

  /**
   * An invite link for a Customer with no User, or a new link for one who has: an
   * invite while the User is INVITED, a reset once the password is set. The User signs
   * in with the Customer's phone, which is why a Customer without one cannot be invited.
   */
  async issueAccessLink(
    actor: Actor,
    id: string,
  ): Promise<{ user: User; link: AccessLink }> {
    forbidUnless(canInviteCustomers(actor.role));
    // Locked until commit, so that two first invites for one Customer take turns: the
    // second finds the User the first made instead of failing on the unique index.
    const [customer] = await this.database.tx
      .select()
      .from(customers)
      .where(eq(customers.id, id))
      .for('no key update');
    if (!customer) throw apiError(404, 'NOT_FOUND', 'ไม่พบ Customer');
    const loginId = customer.phone?.replace(/[\s().-]/g, '') ?? '';
    if (!/^\+?\d{6,20}$/.test(loginId)) {
      throw apiError(
        409,
        'CUSTOMER_PHONE_INVALID',
        'Customer ไม่มีเบอร์โทรที่ใช้เป็นชื่อผู้ใช้ได้ เชิญไม่ได้',
      );
    }
    return this.users.issueCustomerLink(actor, customer, loginId);
  }

  /**
   * The Device a new Work Order is for: an existing one, or a new one for an existing or
   * new Customer. A Device of another Customer is refused.
   */
  async resolveDevice(
    actor: Actor,
    customer: { id: string } | { name: string; phone?: string },
    device:
      { id: string } | { brand?: string; model: string; serialNumber?: string },
  ): Promise<string> {
    forbidUnless(canCreateCustomers(actor.role));
    const customerId =
      'id' in customer
        ? await this.existingCustomer(customer.id)
        : await this.createCustomer(actor, customer.name, customer.phone);

    if ('id' in device) {
      const [row] = await this.database.tx
        .select()
        .from(devices)
        .where(eq(devices.id, device.id));
      if (row?.customerId !== customerId) {
        throw apiError(400, 'UNKNOWN_DEVICE', 'ไม่พบ Device ของ Customer นี้');
      }
      return row.id;
    }

    const [row] = await this.database.tx
      .insert(devices)
      .values({
        shopId: this.database.shopId,
        customerId,
        brand: device.brand || null,
        model: device.model,
        serialNumber: device.serialNumber || null,
      })
      .returning({ id: devices.id });
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action: 'device.created',
      entityType: 'device',
      entityId: row.id,
    });
    return row.id;
  }

  private async existingCustomer(id: string): Promise<string> {
    const [row] = await this.database.tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, id));
    if (!row) throw apiError(400, 'UNKNOWN_CUSTOMER', 'ไม่พบ Customer');
    return row.id;
  }

  private async createCustomer(
    actor: Actor,
    name: string,
    phone?: string,
  ): Promise<string> {
    const [row] = await this.database.tx
      .insert(customers)
      .values({ shopId: this.database.shopId, name, phone: phone || null })
      .returning({ id: customers.id });
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action: 'customer.created',
      entityType: 'customer',
      entityId: row.id,
    });
    return row.id;
  }

  /** Ids of Devices whose Customer matches by name or phone. */
  async deviceIdsByCustomer(term: string): Promise<string[]> {
    const rows = await this.database.tx
      .select({ id: devices.id })
      .from(devices)
      .innerJoin(customers, eq(customers.id, devices.customerId))
      .where(this.matching(term));
    return rows.map((row) => row.id);
  }

  /** Ids of the Devices this Customer owns. */
  async deviceIdsOfCustomer(customerId: string): Promise<string[]> {
    const rows = await this.database.tx
      .select({ id: devices.id })
      .from(devices)
      .where(eq(devices.customerId, customerId));
    return rows.map((row) => row.id);
  }

  async deviceIdsByModel(term: string): Promise<string[]> {
    const rows = await this.database.tx
      .select({ id: devices.id })
      .from(devices)
      .where(ilike(devices.model, containing(term)));
    return rows.map((row) => row.id);
  }

  async describeDevices(ids: string[]): Promise<Map<string, OwnedDevice>> {
    if (ids.length === 0) return new Map();
    const rows = await this.database.tx
      .select()
      .from(devices)
      .innerJoin(customers, eq(customers.id, devices.customerId))
      .where(inArray(devices.id, ids));
    return new Map(
      rows.map((row) => [
        row.devices.id,
        {
          device: toDevice(row.devices),
          customer: toCustomer(row.customers),
        },
      ]),
    );
  }
}
