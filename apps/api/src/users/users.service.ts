import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  AccessLink,
  InviteUserRequest,
  Technician,
  UpdateUserRequest,
  User,
} from '@repairflow/contracts';
import { and, asc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { isUniqueViolation } from '../database/errors.js';
import { apiError } from '../errors.js';
import { randomToken, sha256 } from './secrets.js';
import { canManageStaff } from './users.policy.js';
import { accessLinks, recoveryCodes, users } from './users.tables.js';

export type UserRecord = typeof users.$inferSelect;

const HOUR = 60 * 60 * 1000;
const LINK_LIFETIME = { INVITE: 72 * HOUR, RESET: 24 * HOUR };
const RECOVERY_CODE_COUNT = 10;

// Typed back by hand, so case, spaces and dashes do not matter.
const normalizeCode = (code: string) =>
  code.replace(/[\s-]/g, '').toLowerCase();

const toUser = (row: UserRecord): User => ({
  id: row.id,
  displayName: row.displayName,
  loginId: row.loginId,
  role: row.role,
  status: row.status,
});

@Injectable()
export class UsersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async findById(id: string): Promise<UserRecord | undefined> {
    const [row] = await this.database.tx
      .select()
      .from(users)
      .where(eq(users.id, id));
    return row;
  }

  async findByLoginId(loginId: string): Promise<UserRecord | undefined> {
    const [row] = await this.database.tx
      .select()
      .from(users)
      .where(eq(users.loginId, loginId));
    return row;
  }

  async createOwner(
    displayName: string,
    loginId: string,
    passwordHash: string,
  ): Promise<UserRecord> {
    return this.insert({
      role: 'OWNER',
      status: 'ACTIVE',
      displayName,
      loginId,
      passwordHash,
    });
  }

  private async insert(
    values: Omit<typeof users.$inferInsert, 'shopId' | 'id'>,
    taken = 'ชื่อผู้ใช้นี้มีในร้านแล้ว',
  ): Promise<UserRecord> {
    try {
      const [row] = await this.database.tx
        .insert(users)
        .values({ shopId: this.database.shopId, ...values })
        .returning();
      return row;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw apiError(409, 'LOGIN_ID_TAKEN', taken);
      }
      throw error;
    }
  }

  async listStaff(actor: Actor): Promise<User[]> {
    forbidUnless(canManageStaff(actor.role));
    const rows = await this.database.tx
      .select()
      .from(users)
      .where(ne(users.role, 'CUSTOMER'))
      .orderBy(asc(users.displayName));
    return rows.map(toUser);
  }

  async invite(
    actor: Actor,
    { displayName, loginId, role }: InviteUserRequest,
  ): Promise<{ user: User; link: AccessLink }> {
    forbidUnless(canManageStaff(actor.role));
    const row = await this.insert({
      role,
      status: 'INVITED',
      displayName,
      loginId,
    });
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action: 'user.invited',
      entityType: 'user',
      entityId: row.id,
      details: { role, loginId },
    });
    return { user: toUser(row), link: await this.writeLink(actor.userId, row) };
  }

  /**
   * A link for the Customer's User, which is created, still INVITED, if there is none:
   * an invite until the password is set, a reset after. Only the newest link works.
   * The caller says what the User signs in with, which is the Customer's phone. It has
   * checked who may invite, and has locked the Customer, so that two first invites
   * cannot both find no User and both create one.
   */
  async issueCustomerLink(
    actor: Actor,
    customer: { id: string; name: string },
    loginId: string,
  ): Promise<{ user: User; link: AccessLink }> {
    const [existing] = await this.database.tx
      .select()
      .from(users)
      .where(eq(users.customerId, customer.id));
    if (existing?.status === 'DISABLED') {
      throw apiError(409, 'USER_DISABLED', 'บัญชีนี้ถูกปิดอยู่');
    }
    let row = existing;
    if (!row) {
      row = await this.insert(
        {
          role: 'CUSTOMER',
          status: 'INVITED',
          displayName: customer.name,
          loginId,
          customerId: customer.id,
        },
        'เบอร์โทรนี้เป็นชื่อผู้ใช้ของบัญชีอื่นในร้านแล้ว',
      );
      await this.auditLogs.record({
        actorUserId: actor.userId,
        action: 'user.invited',
        entityType: 'user',
        entityId: row.id,
        details: { role: 'CUSTOMER', loginId, customerId: customer.id },
      });
    }
    return { user: toUser(row), link: await this.writeLink(actor.userId, row) };
  }

  /** Whether each of these Customers has a User, and in what state. */
  async customerStatuses(
    customerIds: string[],
  ): Promise<Map<string, User['status']>> {
    if (customerIds.length === 0) return new Map();
    const rows = await this.database.tx
      .select({ customerId: users.customerId, status: users.status })
      .from(users)
      .where(inArray(users.customerId, customerIds));
    return new Map(rows.map((row) => [row.customerId!, row.status]));
  }

  /** A Receptionist or Technician. An Owner is not managed from the app. */
  private async managedUser(actor: Actor, id: string): Promise<UserRecord> {
    forbidUnless(canManageStaff(actor.role));
    const row = await this.findById(id);
    if (!row || row.role === 'CUSTOMER') {
      throw apiError(404, 'NOT_FOUND', 'ไม่พบผู้ใช้');
    }
    forbidUnless(row.role !== 'OWNER');
    return row;
  }

  async update(
    actor: Actor,
    id: string,
    { displayName, role, disabled }: UpdateUserRequest,
  ): Promise<User> {
    const before = await this.managedUser(actor, id);

    let status = before.status;
    if (disabled === true) status = 'DISABLED';
    if (disabled === false && before.status === 'DISABLED') {
      status = before.passwordHash ? 'ACTIVE' : 'INVITED';
    }

    const [row] = await this.database.tx
      .update(users)
      .set({
        displayName: displayName ?? before.displayName,
        role: role ?? before.role,
        status,
        // Ends every session of a disabled User for good (see the migration).
        ...(status === 'DISABLED' && {
          credentialsChangedAt: sql`now()`,
        }),
      })
      .where(eq(users.id, id))
      .returning();
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action: 'user.updated',
      entityType: 'user',
      entityId: id,
      details: {
        from: { role: before.role, status: before.status },
        to: { role: row.role, status: row.status },
      },
    });
    return toUser(row);
  }

  async issueLink(actor: Actor, id: string): Promise<AccessLink> {
    const row = await this.managedUser(actor, id);
    if (row.status === 'DISABLED') {
      throw apiError(409, 'USER_DISABLED', 'บัญชีนี้ถูกปิดอยู่');
    }
    return this.writeLink(actor.userId, row);
  }

  private async writeLink(
    issuedByUserId: string,
    user: UserRecord,
  ): Promise<AccessLink> {
    const purpose = user.status === 'INVITED' ? 'INVITE' : 'RESET';
    const token = randomToken();
    const expiresAt = new Date(Date.now() + LINK_LIFETIME[purpose]);

    // Only the newest link works.
    await this.database.tx
      .update(accessLinks)
      .set({ expiresAt: sql`now()` })
      .where(and(eq(accessLinks.userId, user.id), isNull(accessLinks.usedAt)));
    await this.database.tx.insert(accessLinks).values({
      shopId: this.database.shopId,
      userId: user.id,
      purpose,
      tokenHash: sha256(token),
      issuedByUserId,
      expiresAt,
    });
    await this.auditLogs.record({
      actorUserId: issuedByUserId,
      action: 'user.access_link_issued',
      entityType: 'user',
      entityId: user.id,
      details: { purpose },
    });
    return { token, purpose, expiresAt: expiresAt.toISOString() };
  }

  /** Marks the link used and returns its User, or null if it cannot be used. */
  async consumeAccessLink(token: string): Promise<UserRecord | null> {
    // One statement decides, so the same link cannot be used twice at once.
    const [link] = await this.database.tx
      .update(accessLinks)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          eq(accessLinks.tokenHash, sha256(token)),
          isNull(accessLinks.usedAt),
          gt(accessLinks.expiresAt, sql`now()`),
        ),
      )
      .returning({ userId: accessLinks.userId });
    if (!link) return null;
    const user = await this.findById(link.userId);
    return user && user.status !== 'DISABLED' ? user : null;
  }

  /** Also ends every earlier session of the User. */
  async setPassword(userId: string, passwordHash: string): Promise<void> {
    await this.database.tx
      .update(users)
      .set({
        passwordHash,
        status: 'ACTIVE',
        credentialsChangedAt: sql`now()`,
      })
      .where(eq(users.id, userId));
  }

  /** The old codes stop working. The new ones are returned once and only hashes kept. */
  async replaceRecoveryCodes(userId: string): Promise<string[]> {
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
      randomBytes(10).toString('hex').match(/.{5}/g)!.join('-'),
    );
    await this.database.tx
      .delete(recoveryCodes)
      .where(eq(recoveryCodes.userId, userId));
    await this.database.tx.insert(recoveryCodes).values(
      codes.map((code) => ({
        shopId: this.database.shopId,
        userId,
        codeHash: sha256(normalizeCode(code)),
      })),
    );
    return codes;
  }

  async consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
    const used = await this.database.tx
      .update(recoveryCodes)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          eq(recoveryCodes.userId, userId),
          eq(recoveryCodes.codeHash, sha256(normalizeCode(code))),
          isNull(recoveryCodes.usedAt),
        ),
      )
      .returning({ userId: recoveryCodes.userId });
    return used.length > 0;
  }

  async activeTechnicians(): Promise<Technician[]> {
    return this.database.tx
      .select({ id: users.id, displayName: users.displayName })
      .from(users)
      .where(and(eq(users.role, 'TECHNICIAN'), eq(users.status, 'ACTIVE')))
      .orderBy(asc(users.displayName));
  }

  async activeOwnerIds(): Promise<string[]> {
    const rows = await this.database.tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'OWNER'), eq(users.status, 'ACTIVE')));
    return rows.map((row) => row.id);
  }

  /** The Owners and Receptionists who can sign in. */
  async activeFrontDeskIds(): Promise<string[]> {
    const rows = await this.database.tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          inArray(users.role, ['OWNER', 'RECEPTIONIST']),
          eq(users.status, 'ACTIVE'),
        ),
      );
    return rows.map((row) => row.id);
  }

  /**
   * The Customer's User, when they can read what they are told: one who has set a
   * password and is not disabled. An invited or disabled one is as good as none.
   */
  async activeUserIdOfCustomer(
    customerId: string,
  ): Promise<string | undefined> {
    const [row] = await this.database.tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.customerId, customerId), eq(users.status, 'ACTIVE')));
    return row?.id;
  }

  async displayNames(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.database.tx
      .select({ id: users.id, displayName: users.displayName })
      .from(users)
      .where(inArray(users.id, ids));
    return new Map(rows.map((row) => [row.id, row.displayName]));
  }
}
