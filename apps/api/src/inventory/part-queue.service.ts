import { Injectable } from '@nestjs/common';
import type {
  MoveInQueueRequest,
  QueuedPartRequest,
} from '@repairflow/contracts';
import { asc, eq, sql } from 'drizzle-orm';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { apiError } from '../errors.js';
import { canReorderPartQueue, canViewPartQueue } from './inventory.policy.js';
import { partRequests, parts } from './inventory.tables.js';
import { queuedFor, StockLedgerService } from './stock-ledger.service.js';

/** A queue entry before its Work Order's number, which `inventory` does not hold. */
export type PartQueueEntry = Omit<QueuedPartRequest, 'workOrder'> & {
  workOrderId: string;
};

/**
 * The Part Request queue as the Owner sees and orders it. StockLedgerService fills
 * it and takes from it.
 */
@Injectable()
export class PartQueueService {
  constructor(
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
    private readonly ledger: StockLedgerService,
  ) {}

  /** Every request still waiting: by Part name, and each Part's head first. */
  async list(actor: Actor): Promise<PartQueueEntry[]> {
    forbidUnless(canViewPartQueue(actor.role));
    const rows = await this.database.tx
      .select({ request: partRequests, partName: parts.name })
      .from(partRequests)
      .innerJoin(parts, eq(parts.id, partRequests.partId))
      .where(eq(partRequests.status, 'QUEUED'))
      // Part names are unique in a Shop without regard to case.
      .orderBy(asc(sql`lower(${parts.name})`), asc(partRequests.queuePosition));
    return rows.map(({ request, partName }) => ({
      id: request.id,
      part: { id: request.partId, name: partName },
      workOrderId: request.workOrderId,
      quantity: request.quantity - request.allocatedQuantity,
      requestedAt: request.createdAt.toISOString(),
    }));
  }

  /**
   * Swaps the request with the one ahead of it or behind it in the same Part's
   * queue. At that end of the queue already, nothing changes.
   *
   * 404 for a request this Shop does not have, and 409 PART_REQUEST_NOT_QUEUED for
   * one that has stopped waiting.
   */
  async move(
    actor: Actor,
    id: string,
    { direction }: MoveInQueueRequest,
  ): Promise<void> {
    forbidUnless(canReorderPartQueue(actor.role));
    // A request never changes its Part, so this is safe to read before the lock.
    const [found] = await this.database.tx
      .select({ id: partRequests.id, partId: partRequests.partId })
      .from(partRequests)
      .where(eq(partRequests.id, id));
    if (!found) throw apiError(404, 'NOT_FOUND', 'ไม่พบ Part Request');

    // Allocations and new requests hold the Part's stock while they change its
    // queue, so with it locked the queue read next stays true until commit.
    await this.ledger.lockLevels([found.partId]);
    const queue = await this.database.tx
      .select()
      .from(partRequests)
      .where(queuedFor(found.partId))
      .orderBy(asc(partRequests.queuePosition))
      .for('no key update');
    const at = queue.findIndex((request) => request.id === found.id);
    if (at < 0) {
      throw apiError(
        409,
        'PART_REQUEST_NOT_QUEUED',
        'Part Request นี้ไม่ได้รอคิวแล้ว',
      );
    }
    const request = queue[at];
    const neighbour = queue[direction === 'UP' ? at - 1 : at + 1];
    if (!neighbour) return;

    await this.place(request.id, neighbour.queuePosition);
    await this.place(neighbour.id, request.queuePosition);
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action: 'part_request.moved',
      entityType: 'part_request',
      entityId: request.id,
      details: {
        partId: found.partId,
        direction,
        from: request.queuePosition,
        to: neighbour.queuePosition,
        swappedWith: neighbour.id,
      },
    });
  }

  private async place(id: string, queuePosition: number): Promise<void> {
    await this.database.tx
      .update(partRequests)
      .set({ queuePosition })
      .where(eq(partRequests.id, id));
  }
}
