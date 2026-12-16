import { Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import {
  ApprovedQuotationsService,
  type Approved,
} from '../quotations/approved-quotations.service.js';
import {
  OutstandingBalance,
  type Owing,
} from '../work-orders/outstanding-balance.js';
import { payments } from './payments.tables.js';

/**
 * What a Work Order is charged, what it has paid and what is left (AC-30). Nothing
 * here may depend on WorkOrdersService, which depends on this.
 */
@Injectable()
export class BalanceService extends OutstandingBalance {
  constructor(
    private readonly database: DatabaseService,
    private readonly quotations: ApprovedQuotationsService,
    private readonly inventory: InventoryService,
  ) {
    super();
  }

  async of(order: Owing): Promise<number> {
    return (await this.figures(order)).outstandingBalanceSatang;
  }

  async figures(order: Owing) {
    const approved = await this.quotations.of(order.id);
    const received = await this.database.tx
      .select()
      .from(payments)
      .where(eq(payments.workOrderId, order.id))
      .orderBy(asc(payments.receivedAt), asc(payments.id));
    const chargedSatang =
      order.cancellationReason !== null
        ? await this.chargeForIssuedParts(order.id, approved)
        : approved.totalSatang;
    return {
      approvedTotalSatang: approved.totalSatang,
      chargedSatang,
      outstandingBalanceSatang: received.reduce(
        (left, payment) => left - payment.amountSatang,
        chargedSatang,
      ),
      payments: received,
    };
  }

  /**
   * A cancelled repair is charged only for the approved Parts it used, at the
   * approved price: no labour and no replacement (Q1, and the formula in the Sprint 4
   * spec).
   */
  private async chargeForIssuedParts(
    workOrderId: string,
    { partLines }: Approved,
  ): Promise<number> {
    const issued = await this.inventory.netIssuedByQuotationItem(workOrderId);
    return partLines.reduce(
      (sum, line) =>
        sum +
        Math.min(issued.get(line.quotationItemId) ?? 0, line.quantity) *
          line.unitPriceSatang,
      0,
    );
  }
}
