import { Injectable } from '@nestjs/common';
import type {
  DefectReason,
  MovementType,
  StockBucket,
  VendorAction,
} from '@repairflow/contracts';
import { and, eq, gte, sql, type SQL } from 'drizzle-orm';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { apiError } from '../errors.js';
import { stockLevels, stockMovements } from './inventory.tables.js';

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

/** A level that is not what its Stock Movements add up to. */
export interface StockMismatch extends Record<string, unknown> {
  partId: string;
  bucket: StockBucket;
  level: number;
  movements: number;
}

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

/** The only writer of `stock_levels` quantities and of `stock_movements`. */
@Injectable()
export class StockLedgerService {
  constructor(
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  /**
   * Moves the quantity, and writes its Stock Movement and Audit Log, in the caller's
   * transaction. Gives back the movement's id.
   *
   * The level row stays locked until commit. A caller moving several Parts must go
   * in `partId` order, so that two of them cannot deadlock.
   *
   * 409 INSUFFICIENT_STOCK when the source level holds less than the quantity, and
   * 404 for a Part this Shop does not have. Nothing is changed in either case.
   */
  async move(movement: StockMove): Promise<string> {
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
      .returning({ partId: stockLevels.partId });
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
    return id;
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
    if (!level) throw apiError(404, 'NOT_FOUND', 'ไม่พบ Part');
    throw apiError(409, 'INSUFFICIENT_STOCK', 'ยอดอะไหล่ไม่พอ');
  }
}
