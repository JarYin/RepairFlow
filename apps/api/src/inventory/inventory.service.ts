import { Injectable } from '@nestjs/common';
import type {
  CreatePartRequest,
  Part,
  ReceiveStockRequest,
  StockActionRequest,
  StockMovementListQuery,
  StockMovementPage,
  UpdatePartRequest,
} from '@repairflow/contracts';
import { asc, count, desc, eq, ilike, sql } from 'drizzle-orm';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { isUniqueViolation } from '../database/errors.js';
import { IdempotencyService } from '../database/idempotency.service.js';
import { apiError } from '../errors.js';
import { containing } from '../like.js';
import { UsersService } from '../users/users.service.js';
import {
  canActOnStock,
  canManageParts,
  canReceiveStock,
  canSeeCost,
  canViewStock,
  canViewStockMovements,
} from './inventory.policy.js';
import { parts, stockLevels, stockMovements } from './inventory.tables.js';
import { StockLedgerService } from './stock-ledger.service.js';

export const MOVEMENT_PAGE_SIZE = 20;

export interface ReservationLine {
  partId: string;
  quantity: number;
  /** For a replacement: the MARK_DEFECTIVE of the Part it replaces. */
  replacesMovementId?: string;
}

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

  async movements(
    actor: Actor,
    { partId, page }: StockMovementListQuery,
  ): Promise<StockMovementPage> {
    forbidUnless(canViewStockMovements(actor.role));
    const condition = partId ? eq(stockMovements.partId, partId) : undefined;
    const [{ total }] = await this.database.tx
      .select({ total: count() })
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
      page,
      pageSize: MOVEMENT_PAGE_SIZE,
    };
  }
}
