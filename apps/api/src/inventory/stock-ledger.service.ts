import { Injectable } from '@nestjs/common';
import type {
  DefectReason,
  MovementType,
  StockBucket,
  VendorAction,
} from '@repairflow/contracts';
import { and, asc, eq, gte, inArray, max, sql, type SQL } from 'drizzle-orm';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { apiError } from '../errors.js';
import { AllocationListener } from './allocation-listener.js';
import {
  partRequests,
  parts,
  reservations,
  stockLevels,
  stockMovements,
} from './inventory.tables.js';

/**
 * One change of stock. Which buckets and which of the optional fields each type
 * takes is the table in docs/erd.md, enforced by the `movement_shape` CHECK.
 */
export interface StockMove {
  type: MovementType;
  partId: string;
  from: StockBucket;
  to: StockBucket;
  quantity: number;
  actorUserId: string;
  unitCostSatang?: number;
  workOrderId?: string;
  reservationId?: string;
  defectReason?: DefectReason;
  vendorAction?: VendorAction;
  reason?: string;
}

/** A quantity of one Part that a Work Order needs. */
export interface Demand {
  partId: string;
  workOrderId: string;
  quantity: number;
  /**
   * Where it comes from, exactly one of the two (the database refuses otherwise):
   * the approved Quotation item, or for a replacement the MARK_DEFECTIVE of the
   * Part it replaces.
   */
  quotationItemId?: string | null;
  replacesMovementId?: string | null;
  actorUserId: string;
}

/** A level that is not what its Stock Movements add up to. */
export interface StockMismatch extends Record<string, unknown> {
  partId: string;
  bucket: StockBucket;
  level: number;
  movements: number;
}

const partNotFound = () => apiError(404, 'NOT_FOUND', 'ไม่พบ Part');

/** The queue of one Part. */
export const queuedFor = (partId: string) =>
  and(eq(partRequests.partId, partId), eq(partRequests.status, 'QUEUED'));

// WORK_ORDER and EXTERNAL have no level of their own.
const LEVEL_OF = {
  AVAILABLE: 'available',
  RESERVED: 'reserved',
  QUARANTINE: 'quarantine',
  DEFECTIVE: 'defective',
  AT_VENDOR: 'atVendor',
  WORK_ORDER: null,
  EXTERNAL: null,
} as const satisfies Record<StockBucket, keyof typeof stockLevels | null>;

/**
 * The only writer of `stock_levels` quantities and of `stock_movements`.
 *
 * It also keeps the queue: no Part ever has Available stock and a `QUEUED` Part
 * Request at once, so a new Reservation cannot get ahead of one that is waiting.
 */
@Injectable()
export class StockLedgerService {
  constructor(
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
    private readonly allocations: AllocationListener,
  ) {}

  /**
   * Moves the quantity, and writes its Stock Movement and Audit Log, in the caller's
   * transaction. Gives back the movement's id.
   *
   * A movement into Available then gives the Part's queue what it can, before this
   * returns. So a caller that no longer wants a Part (a cancelled Work Order) cancels
   * its Part Requests before releasing, or the stock comes straight back to it.
   *
   * The level row stays locked until commit. A caller moving several Parts takes
   * them all with `lockLevels` first.
   *
   * 409 INSUFFICIENT_STOCK when the source level holds less than the quantity, and
   * 404 for a Part this Shop does not have. Nothing is changed in either case.
   */
  async move(movement: StockMove): Promise<string> {
    const { id, available } = await this.apply(movement);
    if (movement.to === 'AVAILABLE') {
      await this.allocate(movement.partId, available, movement.actorUserId);
    }
    return id;
  }

  /**
   * Locks the levels of these Parts until commit, always in `partId` order, so that
   * two transactions wanting the same Parts cannot deadlock. Take it after the Work
   * Order and before any Reservation or Part Request. 404 for a Part this Shop does
   * not have.
   */
  async lockLevels(partIds: string[]): Promise<void> {
    const wanted = [...new Set(partIds.map((id) => id.toLowerCase()))];
    const locked = await this.database.tx
      .select({ partId: stockLevels.partId })
      .from(stockLevels)
      .where(inArray(stockLevels.partId, wanted))
      .orderBy(asc(stockLevels.partId))
      .for('no key update');
    if (locked.length < wanted.length) throw partNotFound();
  }

  /**
   * Reserves as much as is Available and queues the rest as a Part Request. Gives
   * back the quantity that was queued.
   */
  async reserve(demand: Demand): Promise<number> {
    // Locked before the quantity is chosen, so it is still there to be moved.
    const [level] = await this.database.tx
      .select({ available: stockLevels.available })
      .from(stockLevels)
      .where(eq(stockLevels.partId, demand.partId))
      .for('no key update');
    if (!level) throw partNotFound();

    const taken = Math.min(demand.quantity, level.available);
    if (taken > 0) await this.setAside({ ...demand, quantity: taken });

    const short = demand.quantity - taken;
    if (short > 0) await this.enqueue({ ...demand, quantity: short });
    return short;
  }

  /**
   * Gives up all that a Work Order holds or waits for: its queued Part Requests are
   * cancelled, then what it has not issued is released. What was issued stays so.
   *
   * The caller holds the Work Order's lock, so nothing new is reserved for it
   * meanwhile.
   */
  async release(workOrderId: string, actorUserId: string): Promise<void> {
    const ofRequests = eq(partRequests.workOrderId, workOrderId);
    const ofReservations = eq(reservations.workOrderId, workOrderId);
    // Only to learn which Parts to lock. A RECEIPT may be allocating to this Work
    // Order right now, but only a Part it has queued for, so none is missed.
    const wanted = await this.database.tx
      .select({ partId: partRequests.partId })
      .from(partRequests)
      .where(ofRequests)
      .union(
        this.database.tx
          .select({ partId: reservations.partId })
          .from(reservations)
          .where(ofReservations),
      );
    await this.lockLevels(wanted.map((row) => row.partId));

    // Read under the lock, so what such a RECEIPT allocated is here too.
    const held = await this.database.tx
      .select()
      .from(reservations)
      .where(ofReservations)
      .orderBy(asc(reservations.partId), asc(reservations.id))
      .for('no key update');
    // Before any RELEASE, which would otherwise hand the stock straight back.
    await this.database.tx
      .update(partRequests)
      .set({ status: 'CANCELLED' })
      .where(and(ofRequests, eq(partRequests.status, 'QUEUED')));

    for (const reservation of held) {
      const { id, partId, issuedQuantity, releasedQuantity } = reservation;
      const quantity = reservation.quantity - issuedQuantity - releasedQuantity;
      if (quantity === 0) continue;
      await this.database.tx
        .update(reservations)
        .set({ releasedQuantity: releasedQuantity + quantity })
        .where(eq(reservations.id, id));
      await this.move({
        type: 'RELEASE',
        partId,
        from: 'RESERVED',
        to: 'AVAILABLE',
        quantity,
        workOrderId,
        reservationId: id,
        actorUserId,
      });
    }
  }

  async hasQueuedRequest(workOrderId: string): Promise<boolean> {
    const rows = await this.database.tx
      .select({ id: partRequests.id })
      .from(partRequests)
      .where(
        and(
          eq(partRequests.workOrderId, workOrderId),
          eq(partRequests.status, 'QUEUED'),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  private async enqueue(demand: Demand): Promise<void> {
    const { actorUserId: _, ...request } = demand;
    // The level is locked, so no one else is taking a place in this Part's queue.
    const [{ last }] = await this.database.tx
      .select({ last: max(partRequests.queuePosition) })
      .from(partRequests)
      .where(queuedFor(request.partId));
    await this.database.tx.insert(partRequests).values({
      shopId: this.database.shopId,
      queuePosition: (last ?? 0) + 1,
      ...request,
    });
  }

  /** Gives the Part's queue what is Available, first come first served. */
  private async allocate(
    partId: string,
    available: number,
    actorUserId: string,
  ): Promise<void> {
    if (available === 0) return;
    const queue = await this.database.tx
      .select()
      .from(partRequests)
      .where(queuedFor(partId))
      .orderBy(asc(partRequests.queuePosition))
      .for('no key update');
    if (queue.length === 0) return;
    const [{ name }] = await this.database.tx
      .select({ name: parts.name })
      .from(parts)
      .where(eq(parts.id, partId));

    // The head takes all it can get, even if that is not all it needs (Q7).
    let left = available;
    for (const request of queue) {
      if (left === 0) break;
      const { workOrderId, quotationItemId, replacesMovementId } = request;
      const waiting = request.quantity - request.allocatedQuantity;
      const quantity = Math.min(waiting, left);
      left -= quantity;

      await this.setAside({
        partId,
        workOrderId,
        quotationItemId,
        replacesMovementId,
        partRequestId: request.id,
        quantity,
        actorUserId,
      });
      await this.database.tx
        .update(partRequests)
        .set({
          allocatedQuantity: request.allocatedQuantity + quantity,
          status: quantity === waiting ? 'FULFILLED' : 'QUEUED',
        })
        .where(eq(partRequests.id, request.id));
      await this.allocations.partAllocated({
        workOrderId,
        partName: name,
        quantity,
        stillQueued: waiting - quantity,
      });
    }
  }

  /** A Reservation and its RESERVE. The level is locked and holds the quantity. */
  private async setAside({
    actorUserId,
    ...reservation
  }: Demand & { partRequestId?: string }): Promise<void> {
    // The Reservation first: its movement points at it.
    const [{ id }] = await this.database.tx
      .insert(reservations)
      .values({ shopId: this.database.shopId, ...reservation })
      .returning({ id: reservations.id });
    await this.apply({
      type: 'RESERVE',
      partId: reservation.partId,
      from: 'AVAILABLE',
      to: 'RESERVED',
      quantity: reservation.quantity,
      workOrderId: reservation.workOrderId,
      reservationId: id,
      actorUserId,
    });
  }

  private async apply(
    movement: StockMove,
  ): Promise<{ id: string; available: number }> {
    const { actorUserId, ...recorded } = movement;
    const { partId, quantity } = movement;
    const from = LEVEL_OF[movement.from];
    const to = LEVEL_OF[movement.to];

    const change: Partial<Record<NonNullable<typeof from>, SQL>> = {};
    if (from) change[from] = sql`${stockLevels[from]} - ${quantity}`;
    if (to) change[to] = sql`${stockLevels[to]} + ${quantity}`;

    // The condition is part of the UPDATE, so Postgres decides between two requests
    // for the same stock (ADR-0005).
    const moved = await this.database.tx
      .update(stockLevels)
      .set(change)
      .where(
        and(
          eq(stockLevels.partId, partId),
          from ? gte(stockLevels[from], quantity) : undefined,
        ),
      )
      .returning({ available: stockLevels.available });
    if (moved.length === 0) await this.refuse(partId);

    const [{ id }] = await this.database.tx
      .insert(stockMovements)
      .values({ shopId: this.database.shopId, actorUserId, ...recorded })
      .returning({ id: stockMovements.id });

    const { type, partId: _, ...details } = recorded;
    await this.auditLogs.record({
      actorUserId,
      action: `stock.${type.toLowerCase()}`,
      entityType: 'part',
      entityId: partId,
      details: { movementId: id, ...details },
    });
    return { id, available: moved[0].available };
  }

  /**
   * The check in docs/erd.md: each level equals what was moved into that bucket less
   * what was moved out of it. Empty when this Shop's stock balances.
   */
  async mismatches(): Promise<StockMismatch[]> {
    // One statement, so both sides come from the same snapshot. RLS limits it to
    // this Shop.
    const { rows } = await this.database.tx.execute<StockMismatch>(sql`
      SELECT s.part_id AS "partId", b.bucket, b.level, m.total AS movements
        FROM stock_levels s
       CROSS JOIN LATERAL (VALUES
               ('AVAILABLE'::stock_bucket, s.available),
               ('RESERVED', s.reserved),
               ('QUARANTINE', s.quarantine),
               ('DEFECTIVE', s.defective),
               ('AT_VENDOR', s.at_vendor)
             ) AS b (bucket, level)
       CROSS JOIN LATERAL (
               SELECT (COALESCE(sum(quantity) FILTER (WHERE to_bucket = b.bucket), 0)
                     - COALESCE(sum(quantity) FILTER (WHERE from_bucket = b.bucket), 0)
                      )::int AS total
                 FROM stock_movements
                WHERE shop_id = s.shop_id AND part_id = s.part_id
             ) AS m
       WHERE b.level <> m.total
       ORDER BY s.part_id, b.bucket::text
    `);
    return rows;
  }

  private async refuse(partId: string): Promise<never> {
    const [level] = await this.database.tx
      .select({ partId: stockLevels.partId })
      .from(stockLevels)
      .where(eq(stockLevels.partId, partId));
    if (!level) throw partNotFound();
    throw apiError(409, 'INSUFFICIENT_STOCK', 'ยอดอะไหล่ไม่พอ');
  }
}
