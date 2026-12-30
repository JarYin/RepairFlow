import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  LoginRequest,
  Me,
  RecoverRequest,
  SignupRequest,
  UseAccessLinkRequest,
} from '@repairflow/contracts';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { apiError, badCsrf } from '../errors.js';
import { ShopsService, type Shop } from '../shops/shops.service.js';
import {
  hashPassword,
  randomToken,
  sha256,
  verifyPassword,
} from '../users/secrets.js';
import { UsersService, type UserRecord } from '../users/users.service.js';
import { loginAttempts, refreshTokens, sessions } from './auth.tables.js';
import {
  REFRESH_MS,
  SESSION_MS,
  type AccessClaims,
  type SessionTokens,
} from './tokens.service.js';

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface SignedIn {
  me: Me;
  tokens: SessionTokens;
}

const badCredentials = () =>
  apiError(401, 'BAD_CREDENTIALS', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
const badRecoveryCode = () =>
  apiError(401, 'BAD_CREDENTIALS', 'ชื่อผู้ใช้หรือ recovery code ไม่ถูกต้อง');
const locked = () =>
  apiError(429, 'LOCKED', 'ลองผิดหลายครั้ง กรุณารอ 15 นาทีแล้วลองใหม่');
const badLink = () =>
  apiError(400, 'LINK_INVALID', 'ลิงก์นี้ใช้แล้ว หมดอายุ หรือไม่ถูกต้อง');

export function refuseSuspended(shop: Shop): void {
  if (shop.suspended) {
    throw apiError(403, 'SHOP_SUSPENDED', 'ร้านถูกระงับ ใช้งานไม่ได้');
  }
}

/** The refresh cookie is `<shop id>.<secret>`, and only a hash of the secret is kept. */
function readRefreshCookie(cookie: string | undefined) {
  const [shopId, secret] = (cookie ?? '').split('.');
  if (!UUID.test(shopId) || !secret) return null;
  return { shopId, tokenHash: sha256(secret) };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly database: DatabaseService,
    private readonly shops: ShopsService,
    private readonly users: UsersService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async signUp(
    request: SignupRequest,
    address: string,
  ): Promise<SignedIn & { recoveryCodes: string[] }> {
    // Hashing is slow on purpose, so it happens before any row is locked.
    const passwordHash = await hashPassword(request.password);
    return this.database.runInShopTransaction(randomUUID(), async () => {
      await this.shops.countSignup(address);
      await this.shops.create(request.shopName, request.shopSlug);
      const owner = await this.users.createOwner(
        request.ownerName,
        request.loginId,
        passwordHash,
      );
      const recoveryCodes = await this.users.replaceRecoveryCodes(owner.id);
      await this.auditLogs.record({
        actorUserId: owner.id,
        action: 'shop.created',
        entityType: 'shop',
        entityId: this.database.shopId,
      });
      return { ...(await this.startSession(owner)), recoveryCodes };
    });
  }

  async logIn({
    shopSlug,
    loginId,
    password,
  }: LoginRequest): Promise<SignedIn> {
    const shopId = await this.shops.idForSlug(shopSlug);
    if (!shopId) {
      await verifyPassword(password, null);
      throw badCredentials();
    }
    // The failure count must commit, so errors are thrown after the transaction.
    const outcome = await this.database.runInShopTransaction(shopId, () =>
      this.attempt(loginId, async () => {
        const user = await this.users.findByLoginId(loginId);
        const matches = await verifyPassword(password, user?.passwordHash);
        return matches && user?.status === 'ACTIVE' ? user : null;
      }),
    );
    if (outcome === 'locked') throw locked();
    if (outcome === 'failed') throw badCredentials();
    return outcome;
  }

  async recover(request: RecoverRequest): Promise<SignedIn> {
    const passwordHash = await hashPassword(request.password);
    const shopId = await this.shops.idForSlug(request.shopSlug);
    if (!shopId) throw badRecoveryCode();

    const outcome = await this.database.runInShopTransaction(shopId, () =>
      this.attempt(request.loginId, async () => {
        const user = await this.users.findByLoginId(request.loginId);
        if (user?.role !== 'OWNER' || user.status !== 'ACTIVE') return null;
        const used = await this.users.consumeRecoveryCode(
          user.id,
          request.recoveryCode,
        );
        if (!used) return null;
        await this.users.setPassword(user.id, passwordHash);
        await this.auditLogs.record({
          actorUserId: user.id,
          action: 'user.recovered',
          entityType: 'user',
          entityId: user.id,
        });
        return user;
      }),
    );
    if (outcome === 'locked') throw locked();
    if (outcome === 'failed') throw badRecoveryCode();
    return outcome;
  }

  /**
   * One guess at a login name, shared by passwords and recovery codes. Five failures
   * lock the name for fifteen minutes, whether or not such a User exists.
   */
  private async attempt(
    loginId: string,
    check: () => Promise<UserRecord | null>,
  ): Promise<SignedIn | 'locked' | 'failed'> {
    // The no-op update locks the row until commit, so guesses at one name queue up
    // instead of all reading the same count.
    const [attempt] = await this.database.tx
      .insert(loginAttempts)
      .values({ shopId: this.database.shopId, loginId })
      .onConflictDoUpdate({
        target: [loginAttempts.shopId, loginAttempts.loginId],
        set: { loginId },
      })
      .returning();
    const now = Date.now();
    const lockedUntil = attempt.lockedUntil?.getTime();
    if (lockedUntil && lockedUntil > now) return 'locked';

    const user = await check();
    const sameName = eq(loginAttempts.loginId, loginId);
    if (!user) {
      // A lock that has run out starts the count again.
      const failedCount = (lockedUntil ? 0 : attempt.failedCount) + 1;
      await this.database.tx
        .update(loginAttempts)
        .set({
          failedCount,
          lockedUntil:
            failedCount >= MAX_FAILURES ? new Date(now + LOCK_MS) : null,
        })
        .where(sameName);
      return 'failed';
    }
    await this.database.tx.delete(loginAttempts).where(sameName);
    return this.startSession(user);
  }

  async useAccessLink({
    shopSlug,
    token,
    password,
  }: UseAccessLinkRequest): Promise<SignedIn> {
    const passwordHash = await hashPassword(password);
    const shopId = await this.shops.idForSlug(shopSlug);
    if (!shopId) throw badLink();

    return this.database.runInShopTransaction(shopId, async () => {
      const user = await this.users.consumeAccessLink(token);
      if (!user) throw badLink();
      await this.users.setPassword(user.id, passwordHash);
      await this.auditLogs.record({
        actorUserId: user.id,
        action: 'user.password_set',
        entityType: 'user',
        entityId: user.id,
      });
      return this.startSession(user);
    });
  }

  /** Must run in the Shop's transaction. A Suspended Shop gets no session. */
  private async startSession(user: UserRecord): Promise<SignedIn> {
    const shop = await this.shops.current();
    refuseSuspended(shop);

    const expiresAt = new Date(Date.now() + SESSION_MS);
    const [session] = await this.database.tx
      .insert(sessions)
      .values({ shopId: shop.id, userId: user.id, expiresAt })
      .returning({ id: sessions.id });
    return {
      me: {
        user: {
          id: user.id,
          displayName: user.displayName,
          loginId: user.loginId,
          role: user.role,
        },
        shop: { id: shop.id, name: shop.name, slug: shop.slug },
      },
      tokens: {
        userId: user.id,
        shopId: shop.id,
        sessionId: session.id,
        refreshSecret: await this.addRefreshToken(session.id, expiresAt),
      },
    };
  }

  private async addRefreshToken(
    sessionId: string,
    sessionEnds: Date,
  ): Promise<string> {
    const secret = randomToken();
    await this.database.tx.insert(refreshTokens).values({
      shopId: this.database.shopId,
      sessionId,
      tokenHash: sha256(secret),
      expiresAt: new Date(
        Math.min(Date.now() + REFRESH_MS, sessionEnds.getTime()),
      ),
    });
    return secret;
  }

  /**
   * Trades a refresh token for the next one. A token seen twice means two holders, so
   * the whole session ends (ADR-0004). Null means the caller must log in again.
   */
  async refresh(cookie: string | undefined): Promise<SessionTokens | null> {
    const token = readRefreshCookie(cookie);
    if (!token) return null;
    const { shopId, tokenHash } = token;

    // The revocation must commit, so this returns null instead of throwing inside.
    return this.database.runInShopTransaction(shopId, async () => {
      const [claimed] = await this.database.tx
        .update(refreshTokens)
        .set({ usedAt: sql`now()` })
        .where(
          and(
            eq(refreshTokens.tokenHash, tokenHash),
            isNull(refreshTokens.usedAt),
            gt(refreshTokens.expiresAt, sql`now()`),
          ),
        )
        .returning({ sessionId: refreshTokens.sessionId });

      if (!claimed) {
        const [seen] = await this.database.tx
          .select()
          .from(refreshTokens)
          .where(eq(refreshTokens.tokenHash, tokenHash));
        if (seen?.usedAt) {
          await this.revoke(seen.sessionId);
          await this.auditLogs.record({
            actorUserId: null,
            action: 'auth.refresh_reuse_detected',
            entityType: 'session',
            entityId: seen.sessionId,
          });
        }
        return null;
      }

      const live = await this.liveSession(claimed.sessionId);
      if (!live) return null;
      // A public route, so the interceptor has not checked the Shop.
      refuseSuspended(live.shop);
      return {
        userId: live.user.id,
        shopId,
        sessionId: claimed.sessionId,
        refreshSecret: await this.addRefreshToken(
          claimed.sessionId,
          live.expiresAt,
        ),
      };
    });
  }

  /**
   * Ends the session a refresh token belongs to, whether or not the token has been
   * used or has run out. A Suspended Shop gets no new access token, so this is how its
   * Users log out once theirs has run out. Does nothing for a token nobody holds.
   */
  async revokeByRefreshToken(
    cookie: string | undefined,
    isCsrfTokenOf: (sessionId: string) => boolean,
  ): Promise<void> {
    const token = readRefreshCookie(cookie);
    if (!token) return;
    await this.database.runInShopTransaction(token.shopId, async () => {
      const [found] = await this.database.tx
        .select({ sessionId: refreshTokens.sessionId })
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, token.tokenHash));
      if (!found) return;
      if (!isCsrfTokenOf(found.sessionId)) throw badCsrf();
      await this.revoke(found.sessionId);
    });
  }

  /**
   * The session and its User, unless either has been ended. Whether the Shop may be
   * used is for the caller to check.
   */
  private async liveSession(sessionId: string) {
    const [session] = await this.database.tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId));
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      return null;
    }
    const user = await this.users.findById(session.userId);
    if (
      user?.status !== 'ACTIVE' ||
      session.createdAt < user.credentialsChangedAt
    ) {
      return null;
    }
    const shop = await this.shops.current();
    return { user, shop, expiresAt: session.expiresAt };
  }

  /**
   * The check every signed-in request goes through. Role and status are read now, not
   * taken from the token, so a change takes effect on the next request. The Shop comes
   * back with the Actor for ShopTransactionInterceptor to judge.
   */
  async sessionFor({
    userId,
    sessionId,
  }: AccessClaims): Promise<{ actor: Actor; shop: Shop }> {
    const live = await this.liveSession(sessionId);
    if (!live || live.user.id !== userId) {
      throw apiError(401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
    }
    return {
      actor: {
        userId,
        sessionId,
        role: live.user.role,
        customerId: live.user.customerId,
        shopTimezone: live.shop.timezone,
      },
      shop: live.shop,
    };
  }

  /** In the request's transaction. */
  async me(actor: Actor): Promise<Me> {
    const user = (await this.users.findById(actor.userId))!;
    const shop = await this.shops.current();
    return {
      user: {
        id: user.id,
        displayName: user.displayName,
        loginId: user.loginId,
        role: user.role,
      },
      shop: { id: shop.id, name: shop.name, slug: shop.slug },
    };
  }

  async revoke(sessionId: string): Promise<void> {
    await this.database.tx
      .update(sessions)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  }

  /** An Owner replaces their codes, proving the password again. */
  async regenerateRecoveryCodes(
    actor: Actor,
    password: string,
  ): Promise<string[]> {
    const user = (await this.users.findById(actor.userId))!;
    if (!(await verifyPassword(password, user.passwordHash))) {
      // 403, not 401: the session is fine, so the Web must not try to refresh it.
      throw apiError(403, 'BAD_PASSWORD', 'รหัสผ่านไม่ถูกต้อง');
    }
    const codes = await this.users.replaceRecoveryCodes(user.id);
    await this.auditLogs.record({
      actorUserId: user.id,
      action: 'user.recovery_codes_replaced',
      entityType: 'user',
      entityId: user.id,
    });
    return codes;
  }
}
