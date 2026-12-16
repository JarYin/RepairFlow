import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service.js';
import { quotationItems, quotations } from './quotations.tables.js';

/** What the Customer has approved of one Work Order, over all its Quotations. */
export interface Approved {
  totalSatang: number;
  partLines: {
    quotationItemId: string;
    quantity: number;
    unitPriceSatang: number;
  }[];
}

/**
 * For `payments`. Apart from QuotationsService, which needs `work-orders`, which in
 * turn asks `payments` for the Outstanding Balance.
 */
@Injectable()
export class ApprovedQuotationsService {
  constructor(private readonly database: DatabaseService) {}

  async of(workOrderId: string): Promise<Approved> {
    const approved = and(
      eq(quotations.workOrderId, workOrderId),
      eq(quotations.status, 'APPROVED'),
    );
    const totals = await this.database.tx
      .select({ totalSatang: quotations.totalSatang })
      .from(quotations)
      .where(approved);
    const partLines = await this.database.tx
      .select({
        quotationItemId: quotationItems.id,
        quantity: quotationItems.quantity,
        unitPriceSatang: quotationItems.unitPriceSatang,
      })
      .from(quotationItems)
      .innerJoin(quotations, eq(quotations.id, quotationItems.quotationId))
      .where(and(approved, eq(quotationItems.kind, 'PART')));
    return {
      totalSatang: totals.reduce((sum, one) => sum + one.totalSatang, 0),
      partLines,
    };
  }
}
