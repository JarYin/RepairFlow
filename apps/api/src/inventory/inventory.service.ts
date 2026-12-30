import { Injectable } from '@nestjs/common';
import type {
  CreatePartRequest,
  IssuePartsRequest,
  MarkPartsDefectiveRequest,
  Part,
  ReceiveStockRequest,
  ReturnPartsRequest,
  StockActionRequest,
  StockMovementListQuery,
  StockMovementPage,
  UpdatePartRequest,
  WorkOrderParts,
} from '@repairflow/contracts';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  sql,
} from 'drizzle-orm';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { isUniqueViolation } from '../database/errors.js';
import { IdempotencyService } from '../database/idempotency.service.js';
import { apiError } from '../errors.js';
import { containing } from '../like.js';
import { UsersService } from '../users/users.service.js';
import { markedDefective, movedOnDays, totalCost } from './conditions.js';
import {
  canActOnStock,
  canManageParts,
  canReceiveStock,
  canSeeCost,
  canViewStock,
  canViewStockMovements,
} from './inventory.policy.js';
import {
  partRequests,
  parts,
  reservations,
  stockLevels,
  stockMovements,
} from './inventory.tables.js';
import { StockLedgerService } from './stock-ledger.service.js';

export const MOVEMENT_PAGE_SIZE = 20;

/** A line is for an approved Quotation item, or replaces a defective Part. */
export type ReservationLine = { partId: string; quantity: number } & (
  | { quotationItemId: string; replacesMovementId?: never }
  | { replacesMovementId: string; quotationItemId?: never }
);

type PartRecord = typeof parts.$inferSelect;
type LevelRecord = typeof stockLevels.$inferSelect;

const toPart = (actor: Actor, part: PartRecord, level: LevelRecord): Part => ({
  id: part.id,
  name: part.name,
  unitPriceSatang: part.unitPriceSatang,
  ...(canSeeCost(actor.role) && { unitCostSatang: part.unitCostSatang }),
  stock: {
    available: level.available,
    reserved: level.reserved,
    quarantine: level.quarantine,
    defective: level.defective,
    atVendor: level.atVendor,
  },
});

/** The levels an Action moves between, and what its type records besides. */
function movementOf(action: StockActionRequest) {
  switch (action.type) {
    case 'MARK_DEFECTIVE':
      return {
        from: 'AVAILABLE',
        to: 'QUARANTINE',
        defectReason: action.defectReason,
      } as const;
    case 'INSPECT_PASS':
      return { from: 'QUARANTINE', to: 'AVAILABLE' } as const;
    case 'INSPECT_FAIL':
      return { from: 'QUARANTINE', to: 'DEFECTIVE' } as const;
    case 'VENDOR_SEND': {
      const { vendorAction, reason } = action;
      return {
        from: 'DEFECTIVE',
        to: 'AT_VENDOR',
        vendorAction,
        reason,
      } as const;
    }
    case 'VENDOR_RESOLVE': {
      const { vendorAction, reason } = action;
      return {
        from: 'AT_VENDOR',
        to: vendorAction === 'CREDIT' ? 'EXTERNAL' : 'AVAILABLE',
        vendorAction,
        reason,
      } as const;
    }
    case 'SCRAP':
      return {
        from: action.from,
        to: 'EXTERNAL',
        reason: action.reason,
      } as const;
    case 'COUNT_ADJUST': {
      const { direction, reason } = action;
      return direction === 'INCREASE'
        ? ({ from: 'EXTERNAL', to: 'AVAILABLE', reason } as const)
        : ({ from: 'AVAILABLE', to: 'EXTERNAL', reason } as const);
    }
  }
}

/** What an Audit Log keeps of a Part. */
const recorded = ({ name, unitCostSatang, unitPriceSatang }: PartRecord) => ({
  name,
  unitCostSatang,
  unitPriceSatang,
});

// The unique index on the name is the check, so two requests at once cannot both pass.
async function refusingTakenName<T>(write: PromiseLike<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    throw apiError(409, 'PART_NAME_TAKEN', 'มี Part ชื่อนี้อยู่แล้ว');
  }
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
    private readonly ledger: StockLedgerService,
    private readonly users: UsersService,
    private readonly idempotency: IdempotencyService,
  ) {}

  private withLevels() {
    // RLS limits both tables to this Shop, so the Part id alone joins them.
    return this.database.tx
      .select()
      .from(parts)
      .innerJoin(stockLevels, eq(stockLevels.partId, parts.id));
  }

  async list(actor: Actor, term?: string): Promise<Part[]> {
    forbidUnless(canViewStock(actor.role));
    const rows = await this.withLevels()
      .where(term ? ilike(parts.name, containing(term)) : undefined)
      .orderBy(asc(sql`lower(${parts.name})`));
    return rows.map((row) => toPart(actor, row.parts, row.stock_levels));
  }

  /**
   * The name and selling price of each of these Parts, by id. Another Shop's is not
   * there. For other modules, so the permission check is the caller's.
   */
  async describeParts(
    ids: string[],
  ): Promise<Map<string, { name: string; unitPriceSatang: number }>> {
    if (ids.length === 0) return new Map();
    const rows = await this.database.tx
      .select({
        id: parts.id,
        name: parts.name,
        unitPriceSatang: parts.unitPriceSatang,
      })
      .from(parts)
      .where(inArray(parts.id, ids));
    return new Map(rows.map((row) => [row.id, row]));
  }

  async create(actor: Actor, input: CreatePartRequest): Promise<Part> {
    forbidUnless(canManageParts(actor.role));
    const { shopId } = this.database;
    const [part] = await refusingTakenName(
      this.database.tx
        .insert(parts)
        .values({ shopId, ...input })
        .returning(),
    );
    const [level] = await this.database.tx
      .insert(stockLevels)
      .values({ shopId, partId: part.id })
      .returning();
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action: 'part.created',
      entityType: 'part',
      entityId: part.id,
      details: recorded(part),
    });
    return toPart(actor, part, level);
  }

  async update(
    actor: Actor,
    id: string,
    change: UpdatePartRequest,
  ): Promise<Part> {
    forbidUnless(canManageParts(actor.role));
    // Locked, so the Audit Log's "from" is what this change replaced. Not FOR UPDATE,
    // which would also stop movements and Reservations that only point at the Part.
    const [before] = await this.database.tx
      .select()
      .from(parts)
      .where(eq(parts.id, id))
      .for('no key update');
    if (!before) throw apiError(404, 'NOT_FOUND', 'ไม่พบ Part');

    const [part] = await refusingTakenName(
      this.database.tx
        .update(parts)
        .set({
          name: change.name ?? before.name,
          unitCostSatang: change.unitCostSatang ?? before.unitCostSatang,
          unitPriceSatang: change.unitPriceSatang ?? before.unitPriceSatang,
        })
        .where(eq(parts.id, id))
        .returning(),
    );
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action: 'part.updated',
      entityType: 'part',
      entityId: id,
      details: { from: recorded(before), to: recorded(part) },
    });
    const [level] = await this.database.tx
      .select()
      .from(stockLevels)
      .where(eq(stockLevels.partId, id));
    return toPart(actor, part, level);
  }

  /** RECEIPT. The cost paid becomes the Part's unit cost. */
  async receive(
    actor: Actor,
    partId: string,
    input: ReceiveStockRequest,
    idempotencyKey: string,
  ): Promise<Part> {
    forbidUnless(canReceiveStock(actor.role));
    const { quantity, to, unitCostSatang } = input;
    // Sent twice, a RECEIPT would count stock that is not on the shelf.
    return this.idempotency.run(
      {
        operation: 'RECEIPT',
        key: idempotencyKey,
        actorUserId: actor.userId,
        input: { partId, ...input },
        responseStatus: 201,
      },
      async () => {
        await this.ledger.move({
          type: 'RECEIPT',
          partId,
          from: 'EXTERNAL',
          to,
          quantity,
          unitCostSatang,
          actorUserId: actor.userId,
        });
        // After the move, so stock levels are locked before any other row.
        return this.update(actor, partId, { unitCostSatang });
      },
    );
  }

  /** One of the Owner's Actions on a Part's stock, apart from RECEIPT. */
  async act(
    actor: Actor,
    partId: string,
    action: StockActionRequest,
  ): Promise<Part> {
    forbidUnless(canActOnStock(actor.role));
    await this.ledger.move({
      type: action.type,
      partId,
      quantity: action.quantity,
      actorUserId: actor.userId,
      ...movementOf(action),
      // A defective Part is recorded at what it cost the Shop.
      ...(action.type === 'MARK_DEFECTIVE' && {
        unitCostSatang: await this.lockedUnitCost(partId),
      }),
    });
    return this.find(actor, partId);
  }

  /** The level is locked first, so a RECEIPT cannot change the cost meanwhile. */
  private async lockedUnitCost(partId: string): Promise<number> {
    await this.ledger.lockLevels([partId]);
    const [{ unitCostSatang }] = await this.database.tx
      .select({ unitCostSatang: parts.unitCostSatang })
      .from(parts)
      .where(eq(parts.id, partId));
    return unitCostSatang;
  }

  private async find(actor: Actor, partId: string): Promise<Part> {
    const [row] = await this.withLevels().where(eq(parts.id, partId));
    return toPart(actor, row.parts, row.stock_levels);
  }

  /**
   * Reserves for a Work Order in the caller's transaction: each line takes what is
   * Available and queues the rest. `short` says whether anything was queued.
   *
   * For other modules, so the permission check is the caller's. The caller also
   * holds the Work Order's lock, which comes before the stock's.
   */
  async reserve(
    actorUserId: string,
    workOrderId: string,
    lines: ReservationLine[],
  ): Promise<{ short: boolean }> {
    await this.ledger.lockLevels(lines.map((line) => line.partId));
    let short = false;
    for (const line of lines) {
      const queued = await this.ledger.reserve({
        ...line,
        workOrderId,
        actorUserId,
      });
      short ||= queued > 0;
    }
    return { short };
  }

  /**
   * Issues from this Work Order's Reservations, in the caller's transaction, at each
   * Part's unit cost. Either every line is issued or the call throws: 404 for a
   * Reservation the Work Order does not have, 409 INSUFFICIENT_RESERVATION for more
   * than one still holds.
   *
   * For other modules, as `reserve` is: the caller checks permission and holds the
   * Work Order's lock.
   */
  async issue(
    actorUserId: string,
    workOrderId: string,
    lines: IssuePartsRequest['lines'],
  ): Promise<void> {
    // A Reservation never changes its Part, so this needs no lock, and the levels
    // can be locked before the Reservations are.
    const held = await this.database.tx
      .select({
        id: reservations.id,
        partId: reservations.partId,
      })
      .from(reservations)
      .where(
        and(
          eq(reservations.workOrderId, workOrderId),
          inArray(
            reservations.id,
            lines.map((line) => line.reservationId),
          ),
        ),
      );
    const partOf = new Map(held.map(({ id, partId }) => [id, partId]));
    const issued = lines.map(({ reservationId, quantity }) => {
      const id = reservationId.toLowerCase();
      const partId = partOf.get(id);
      if (!partId) {
        throw apiError(
          404,
          'NOT_FOUND',
          'ไม่พบ Reservation ของ Work Order นี้',
        );
      }
      return { reservationId: id, partId, quantity };
    });
    await this.ledger.lockLevels(issued.map((line) => line.partId));
    // Read under that lock, which a RECEIPT holds while it changes a cost.
    const costs = new Map(
      (
        await this.database.tx
          .select({ id: parts.id, unitCostSatang: parts.unitCostSatang })
          .from(parts)
          .where(inArray(parts.id, [...partOf.values()]))
      ).map(({ id, unitCostSatang }) => [id, unitCostSatang]),
    );

    for (const { reservationId, partId, quantity } of issued) {
      // The condition is part of the UPDATE, so Postgres decides between two
      // requests for what is left (ADR-0005).
      const taken = await this.database.tx
        .update(reservations)
        .set({
          issuedQuantity: sql`${reservations.issuedQuantity} + ${quantity}`,
        })
        .where(
          and(
            eq(reservations.id, reservationId),
            gte(
              sql`${reservations.quantity} - ${reservations.issuedQuantity}
                - ${reservations.releasedQuantity}`,
              quantity,
            ),
          ),
        )
        .returning({ id: reservations.id });
      if (taken.length === 0) {
        throw apiError(
          409,
          'INSUFFICIENT_RESERVATION',
          'ยอดจองคงเหลือไม่พอให้เบิก',
        );
      }
      await this.ledger.move({
        type: 'ISSUE',
        partId,
        from: 'RESERVED',
        to: 'WORK_ORDER',
        quantity,
        unitCostSatang: costs.get(partId)!,
        workOrderId,
        reservationId,
        actorUserId,
      });
    }
  }

  /**
   * RETURN_UNUSED, in the caller's transaction. The pieces go back to Available,
   * and so to the Part's queue. 404 and 409 INSUFFICIENT_ISSUED as `takeBack` says.
   *
   * For other modules, as `reserve` is: the caller checks permission and holds the
   * Work Order's lock.
   */
  async returnFromWorkOrder(
    actorUserId: string,
    workOrderId: string,
    { reservationId, quantity }: ReturnPartsRequest,
  ): Promise<void> {
    const partId = await this.takeBack(workOrderId, reservationId, quantity);
    await this.ledger.move({
      type: 'RETURN_UNUSED',
      partId,
      from: 'WORK_ORDER',
      to: 'AVAILABLE',
      quantity,
      workOrderId,
      reservationId,
      actorUserId,
    });
  }

  /**
   * MARK_DEFECTIVE of issued pieces, in the caller's transaction, at the cost of the
   * latest ISSUE of their Reservation. With `needsReplacement`, as many are reserved
   * again for the Work Order, or queued, pointing back at this movement (AC-24).
   * 404 and 409 INSUFFICIENT_ISSUED as `takeBack` says.
   *
   * For other modules, as `reserve` is: the caller checks permission, holds the Work
   * Order's lock, and asks for no replacement for one that is cancelled.
   */
  async markDefectiveInWork(
    actorUserId: string,
    workOrderId: string,
    {
      reservationId,
      quantity,
      reason,
      note,
      needsReplacement,
    }: MarkPartsDefectiveRequest,
  ): Promise<void> {
    const partId = await this.takeBack(workOrderId, reservationId, quantity);
    const [issued] = await this.database.tx
      .select({ unitCostSatang: stockMovements.unitCostSatang })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.partId, partId),
          eq(stockMovements.reservationId, reservationId),
          eq(stockMovements.type, 'ISSUE'),
        ),
      )
      .orderBy(desc(stockMovements.createdAt))
      .limit(1);
    const movementId = await this.ledger.move({
      type: 'MARK_DEFECTIVE',
      partId,
      from: 'WORK_ORDER',
      to: 'QUARANTINE',
      quantity,
      // takeBack found pieces issued, so there is an ISSUE, and an ISSUE has a cost.
      unitCostSatang: issued.unitCostSatang!,
      defectReason: reason,
      reason: note,
      workOrderId,
      reservationId,
      actorUserId,
    });
    if (needsReplacement) {
      await this.reserve(actorUserId, workOrderId, [
        { partId, quantity, replacesMovementId: movementId },
      ]);
    }
  }

  /**
   * Counts pieces as out of the Work Order again, on the Reservation that issued
   * them, and gives back their Part, whose level is then locked. 404 for a
   * Reservation the Work Order does not have, 409 INSUFFICIENT_ISSUED for more than
   * it still has out.
   */
  private async takeBack(
    workOrderId: string,
    reservationId: string,
    quantity: number,
  ): Promise<string> {
    const ofThisOrder = and(
      eq(reservations.id, reservationId),
      eq(reservations.workOrderId, workOrderId),
    );
    // A Reservation never changes its Part, so this needs no lock, and the level
    // can be locked before the Reservation is.
    const [held] = await this.database.tx
      .select({ partId: reservations.partId })
      .from(reservations)
      .where(ofThisOrder);
    if (!held) {
      throw apiError(404, 'NOT_FOUND', 'ไม่พบ Reservation ของ Work Order นี้');
    }
    await this.ledger.lockLevels([held.partId]);

    // The condition is part of the UPDATE, so Postgres decides between two
    // requests for the same piece (ADR-0005).
    const taken = await this.database.tx
      .update(reservations)
      .set({
        returnedQuantity: sql`${reservations.returnedQuantity} + ${quantity}`,
      })
      .where(
        and(
          ofThisOrder,
          gte(
            sql`${reservations.issuedQuantity} - ${reservations.returnedQuantity}`,
            quantity,
          ),
        ),
      )
      .returning({ id: reservations.id });
    if (taken.length === 0) {
      throw apiError(
        409,
        'INSUFFICIENT_ISSUED',
        'จำนวนเกินที่เบิกไปและยังไม่คืน',
      );
    }
    return held.partId;
  }

  /**
   * How many pieces each approved Quotation item of a Work Order has been issued and
   * not returned unused. A defective piece stays counted, replaced or not (Sprint 4
   * spec). Its replacement has no item, so a replaced Part counts once (AC-24).
   *
   * For other modules, so the permission check is the caller's.
   */
  async netIssuedByQuotationItem(
    workOrderId: string,
  ): Promise<Map<string, number>> {
    const held = await this.database.tx
      .select({
        id: reservations.id,
        quotationItemId: reservations.quotationItemId,
        issuedQuantity: reservations.issuedQuantity,
      })
      .from(reservations)
      .where(eq(reservations.workOrderId, workOrderId));
    const returned = await this.database.tx
      .select({
        reservationId: stockMovements.reservationId,
        quantity: stockMovements.quantity,
      })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.workOrderId, workOrderId),
          eq(stockMovements.type, 'RETURN_UNUSED'),
        ),
      );
    const unused = new Map<string, number>();
    for (const { reservationId, quantity } of returned) {
      unused.set(reservationId!, (unused.get(reservationId!) ?? 0) + quantity);
    }

    const net = new Map<string, number>();
    for (const { id, quotationItemId, issuedQuantity } of held) {
      if (!quotationItemId) continue;
      net.set(
        quotationItemId,
        (net.get(quotationItemId) ?? 0) +
          issuedQuantity -
          (unused.get(id) ?? 0),
      );
    }
    return net;
  }

  /**
   * For a Work Order that is cancelled or completed (AC-34): releases what it has
   * not issued and cancels what it is still waiting for.
   *
   * For `work-orders`, in its transaction. As with `reserve`, the caller checks the
   * permission and holds the Work Order's lock.
   */
  release(actorUserId: string, workOrderId: string): Promise<void> {
    return this.ledger.release(workOrderId, actorUserId);
  }

  /** Whether a Part Request of this Work Order is still queued. */
  hasQueuedRequest(workOrderId: string): Promise<boolean> {
    return this.ledger.hasQueuedRequest(workOrderId);
  }

  /**
   * The Reservations and Part Requests of a Work Order, by Part name. For other
   * modules, so the permission check is the caller's.
   */
  async forWorkOrder(workOrderId: string): Promise<WorkOrderParts> {
    const reserved = await this.database.tx
      .select({ row: reservations, name: parts.name })
      .from(reservations)
      .innerJoin(parts, eq(parts.id, reservations.partId))
      .where(eq(reservations.workOrderId, workOrderId))
      .orderBy(asc(sql`lower(${parts.name})`), asc(reservations.id));
    const requested = await this.database.tx
      .select({ row: partRequests, name: parts.name })
      .from(partRequests)
      .innerJoin(parts, eq(parts.id, partRequests.partId))
      .where(eq(partRequests.workOrderId, workOrderId))
      .orderBy(asc(sql`lower(${parts.name})`), asc(partRequests.id));

    return {
      reservations: reserved.map(({ row, name }) => ({
        id: row.id,
        part: { id: row.partId, name },
        quantity: row.quantity,
        issuedQuantity: row.issuedQuantity,
        releasedQuantity: row.releasedQuantity,
        returnedQuantity: row.returnedQuantity,
      })),
      partRequests: requested.map(({ row, name }) => ({
        id: row.id,
        part: { id: row.partId, name },
        quantity: row.quantity,
        allocatedQuantity: row.allocatedQuantity,
        status: row.status,
      })),
    };
  }

  async movements(
    actor: Actor,
    { partId, defectReason, from, to, page }: StockMovementListQuery,
  ): Promise<StockMovementPage> {
    forbidUnless(canViewStockMovements(actor.role));
    const condition = and(
      partId ? eq(stockMovements.partId, partId) : undefined,
      defectReason ? markedDefective(defectReason) : undefined,
      from && to ? movedOnDays({ from, to }, actor.shopTimezone) : undefined,
    );
    const [{ total, totalCostSatang }] = await this.database.tx
      .select({ total: count(), totalCostSatang: totalCost })
      .from(stockMovements)
      .where(condition);
    const rows = await this.database.tx
      .select({ movement: stockMovements, partName: parts.name })
      .from(stockMovements)
      .innerJoin(parts, eq(parts.id, stockMovements.partId))
      .where(condition)
      .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
      .limit(MOVEMENT_PAGE_SIZE)
      .offset((page - 1) * MOVEMENT_PAGE_SIZE);
    const names = await this.users.displayNames(
      rows.map((row) => row.movement.actorUserId),
    );

    return {
      items: rows.map(({ movement, partName }) => ({
        id: movement.id,
        part: { id: movement.partId, name: partName },
        type: movement.type,
        from: movement.from,
        to: movement.to,
        quantity: movement.quantity,
        unitCostSatang: movement.unitCostSatang,
        workOrderId: movement.workOrderId,
        defectReason: movement.defectReason,
        vendorAction: movement.vendorAction,
        reason: movement.reason,
        actor: names.get(movement.actorUserId)!,
        createdAt: movement.createdAt.toISOString(),
      })),
      total,
      totalCostSatang,
      page,
      pageSize: MOVEMENT_PAGE_SIZE,
    };
  }
}
