import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service.js';
import { isUniqueViolation } from '../database/errors.js';
import { apiError } from '../errors.js';
import { shops, signupCounters } from './shops.tables.js';

export interface Shop {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  suspended: boolean;
}

const limit = (name: string, fallback: number) =>
  Number(process.env[name] || fallback);

@Injectable()
export class ShopsService {
  constructor(private readonly database: DatabaseService) {}

  idForSlug(slug: string): Promise<string | null> {
    return this.database.shopIdForSlug(slug);
  }

  /** Creates the Shop whose transaction is open. */
  async create(name: string, slug: string): Promise<void> {
    try {
      await this.database.tx
        .insert(shops)
        .values({ id: this.database.shopId, name, slug });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw apiError(409, 'SLUG_TAKEN', 'ชื่อ URL ของร้านนี้มีคนใช้แล้ว');
      }
      throw error;
    }
  }

  async current(): Promise<Shop> {
    const [row] = await this.database.tx
      .select()
      .from(shops)
      .where(eq(shops.id, this.database.shopId));
    if (!row) throw apiError(401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      timezone: row.timezone,
      suspended: row.suspendedAt !== null,
    };
  }

  /**
   * Counts one signup against the caller's address and against the day, and refuses
   * past either limit. Call it in the transaction that creates the Shop: a refused or
   * failed signup then rolls its own count back.
   */
  async countSignup(address: string): Promise<void> {
    const day = new Date().toISOString().slice(0, 10);
    const addressHash = createHash('sha256').update(address).digest('hex');
    const checks = [
      ['IP', addressHash, limit('SIGNUP_LIMIT_PER_IP', 3)],
      ['DAY', 'all', limit('SIGNUP_LIMIT_PER_DAY', 30)],
    ] as const;

    for (const [scope, scopeKeyHash, max] of checks) {
      // One statement, so two signups at once cannot both read the same count.
      const [row] = await this.database.tx
        .insert(signupCounters)
        .values({ scope, scopeKeyHash, windowDate: day, count: 1 })
        .onConflictDoUpdate({
          target: [
            signupCounters.scope,
            signupCounters.scopeKeyHash,
            signupCounters.windowDate,
          ],
          set: { count: sql`${signupCounters.count} + 1` },
        })
        .returning({ count: signupCounters.count });
      if (row.count > max) {
        throw apiError(
          429,
          'SIGNUP_LIMIT',
          'สมัครร้านเกินจำนวนที่กำหนดของวันนี้',
        );
      }
    }
  }
}
