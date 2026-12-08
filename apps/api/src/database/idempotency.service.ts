import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { apiError } from '../errors.js';
import { DatabaseService } from './database.service.js';
import { idempotencyKeys } from './idempotency.tables.js';

/** One request that must not be carried out twice. */
export interface IdempotentCall {
  /** What is being done, such as 'RECEIPT'. A key counts once for each. */
  operation: string;
  /** The Idempotency-Key the client sent. */
  key: string;
  actorUserId: string;
  /** All that decides what the work does: the ids in the path and the body. */
  input: object;
  /** The HTTP status the route answers with. */
  responseStatus: number;
}

// Object keys are sorted at every depth, so the same input always hashes alike.
const sortingKeys = (_key: string, value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)),
      )
    : value;

const hashOf = (value: object) =>
  createHash('sha256').update(JSON.stringify(value, sortingKeys)).digest('hex');

@Injectable()
export class IdempotencyService {
  constructor(private readonly database: DatabaseService) {}

  /**
   * Runs `work` once for this key and keeps what it returns, which must survive
   * JSON, in the caller's transaction. Later calls with the key get that answer and
   * do not run `work`. A call made while the first is still open waits for it.
   *
   * A transaction that rolls back takes its key with it, so the same key can be sent
   * again. An error from `work` must therefore leave the transaction, not be caught
   * inside it.
   *
   * 422 IDEMPOTENCY_KEY_REUSED when the key was used for other input, or by another
   * User, whose answer may hold what this one may not read.
   *
   * The caller checks permission before this, because a stored answer skips `work`,
   * and takes no row lock before it, so that the key is always locked first.
   */
  async run<T>(call: IdempotentCall, work: () => Promise<T>): Promise<T> {
    const { operation, key, actorUserId, input, responseStatus } = call;
    const requestHash = hashOf({ actorUserId, input });
    const { tx, shopId } = this.database;

    // The unique index decides between two requests at once: the second INSERT waits
    // here until the first transaction ends, then does nothing if it committed.
    const [claimed] = await tx
      .insert(idempotencyKeys)
      .values({ shopId, operation, key, requestHash })
      .onConflictDoNothing()
      .returning({ id: idempotencyKeys.id });

    if (!claimed) {
      // RLS limits this to the Shop. A new statement sees what the first committed.
      const [stored] = await tx
        .select()
        .from(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.operation, operation),
            eq(idempotencyKeys.key, key),
          ),
        );
      if (stored.requestHash !== requestHash) {
        throw apiError(
          422,
          'IDEMPOTENCY_KEY_REUSED',
          'คำขอนี้ถูกบันทึกไปแล้วด้วยข้อมูลอื่น กรุณาตรวจสอบรายการก่อนทำใหม่',
        );
      }
      return stored.responseBody as T;
    }

    const responseBody = await work();
    await tx
      .update(idempotencyKeys)
      .set({ responseStatus, responseBody })
      .where(eq(idempotencyKeys.id, claimed.id));
    return responseBody;
  }
}
