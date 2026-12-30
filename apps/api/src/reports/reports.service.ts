import { Injectable } from '@nestjs/common';
import {
  workOrderStatusSchema,
  type Dashboard,
  type ReportPeriodQuery,
  type WorkOrderStatus,
} from '@repairflow/contracts';
import { asc, count, eq, sql } from 'drizzle-orm';
import { forbidUnless, type Actor } from '../actor.js';
import { DatabaseService } from '../database/database.service.js';
import { stockMovements } from '../inventory/inventory.tables.js';
import { payments } from '../payments/payments.tables.js';
import { users } from '../users/users.tables.js';
import { isOpen, isOverdue } from '../work-orders/conditions.js';
import { workOrders } from '../work-orders/work-orders.tables.js';
import {
  completed,
  completedRepairs,
  received,
  receivedOfCompleted,
  repairDamageMovements,
  revenuePayments,
  type Period,
} from './report-conditions.js';
import { canViewReports } from './reports.policy.js';

/**
 * Reads the tables of other modules and writes nothing (docs/architecture.md). Row
 * Level Security keeps every query to the request's Shop.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly database: DatabaseService) {}

  async dashboard(actor: Actor, query: ReportPeriodQuery): Promise<Dashboard> {
    forbidUnless(canViewReports(actor));
    const period = await this.period(actor.shopTimezone, query);
    // One after another: a transaction is one connection.
    return {
      ...period,
      workOrdersByStatus: await this.workOrdersByStatus(),
      overdue: await this.overdue(period.timezone),
      openByTechnician: await this.openByTechnician(),
      averageRepairSeconds: await this.averageRepairSeconds(period),
      revenueSatang: await this.revenueSatang(period),
      repairDamageCostSatang: await this.repairDamageCostSatang(period),
    };
  }

  /** The days asked for, or a whole month of the Shop's calendar. */
  private async period(
    timezone: string,
    { range, from, to }: ReportPeriodQuery,
  ): Promise<Period> {
    if (from && to) return { from, to, timezone };
    const monthsBack = range === 'LAST_MONTH' ? 1 : 0;
    const { rows } = await this.database.tx.execute<{
      from: string;
      to: string;
    }>(sql`
      SELECT to_char(first, 'YYYY-MM-DD') AS "from",
             to_char(first + interval '1 month' - interval '1 day', 'YYYY-MM-DD') AS "to"
        FROM (SELECT date_trunc('month', now() AT TIME ZONE ${timezone})
                     - make_interval(months => ${monthsBack}) AS first) AS month`);
    return { ...rows[0], timezone };
  }

  private async workOrdersByStatus(): Promise<Record<WorkOrderStatus, number>> {
    const rows = await this.database.tx
      .select({ status: workOrders.status, total: count() })
      .from(workOrders)
      .groupBy(workOrders.status);
    const totals = Object.fromEntries(
      workOrderStatusSchema.options.map((status) => [status, 0]),
    ) as Record<WorkOrderStatus, number>;
    for (const { status, total } of rows) totals[status] = total;
    return totals;
  }

  private async overdue(timezone: string): Promise<number> {
    const [{ total }] = await this.database.tx
      .select({ total: count() })
      .from(workOrders)
      .where(isOverdue(timezone));
    return total;
  }

  // Grouped by who is assigned, so a disabled User keeps its row while it has work.
  // By name, with the unassigned last, as Postgres sorts NULL.
  private async openByTechnician(): Promise<Dashboard['openByTechnician']> {
    const rows = await this.database.tx
      .select({
        id: workOrders.technicianUserId,
        displayName: users.displayName,
        open: count(),
      })
      .from(workOrders)
      .leftJoin(users, eq(users.id, workOrders.technicianUserId))
      .where(isOpen())
      .groupBy(workOrders.technicianUserId, users.displayName)
      .orderBy(asc(users.displayName), asc(workOrders.technicianUserId));
    return rows.map(({ id, displayName, open }) => ({
      technician: id ? { id, displayName: displayName! } : null,
      open,
    }));
  }

  /** From RECEIVED to COMPLETED, or null when nothing was COMPLETED. */
  private async averageRepairSeconds(period: Period): Promise<number | null> {
    const [{ seconds }] = await this.database.tx
      .select({
        seconds: sql<number | null>`round(extract(epoch FROM
          avg(${completed.changedAt} - ${received.changedAt})))`.mapWith(
          Number,
        ),
      })
      .from(completed)
      .innerJoin(received, receivedOfCompleted)
      .where(completedRepairs(period));
    return seconds;
  }

  // Sums are wider than the integer columns, and arrive from pg as text.
  private async revenueSatang(period: Period): Promise<number> {
    const [{ total }] = await this.database.tx
      .select({
        total: sql`coalesce(sum(${payments.amountSatang}), 0)`.mapWith(Number),
      })
      .from(payments)
      .where(revenuePayments(period));
    return total;
  }

  private async repairDamageCostSatang(period: Period): Promise<number> {
    const [{ total }] = await this.database.tx
      .select({
        total: sql`coalesce(sum(${stockMovements.quantity}::bigint
          * ${stockMovements.unitCostSatang}), 0)`.mapWith(Number),
      })
      .from(stockMovements)
      .where(repairDamageMovements(period));
    return total;
  }
}
