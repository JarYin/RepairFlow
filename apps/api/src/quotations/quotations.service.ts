import { Injectable } from '@nestjs/common';
import {
  MAX_SATANG,
  type Quotation,
  type QuotationItemRequest,
  type SendQuotationRequest,
} from '@repairflow/contracts';
import { and, asc, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { apiError } from '../errors.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { WorkOrdersService } from '../work-orders/work-orders.service.js';
import { canSendQuotation, canViewQuotations } from './quotations.policy.js';
import { quotationItems, quotations } from './quotations.tables.js';

@Injectable()
export class QuotationsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly workOrders: WorkOrdersService,
    private readonly inventory: InventoryService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  /** Every Quotation of the Work Order, newest first. */
  async list(actor: Actor, workOrderId: string): Promise<Quotation[]> {
    forbidUnless(canViewQuotations(actor));
    await this.workOrders.find(workOrderId);
    return this.ofWorkOrder(actor, workOrderId);
  }

  async send(
    actor: Actor,
    workOrderId: string,
    { items, expiresOn }: SendQuotationRequest,
  ): Promise<Quotation[]> {
    forbidUnless(canSendQuotation(actor));
    // Locked until commit, so two sends at once cannot both start from one status.
    const order = await this.workOrders.find(workOrderId, { lock: true });
    // Already waiting means this is a new version, and the status stays.
    if (order.status !== 'WAITING_FOR_APPROVAL') {
      await this.workOrders.moveByQuotation(
        actor,
        order,
        'WAITING_FOR_APPROVAL',
      );
    }
    await this.refusePastDate(actor, expiresOn);
    const lines = await this.snapshot(items);
    const totalSatang = lines.reduce(
      (sum, line) => sum + line.quantity * line.unitPriceSatang,
      0,
    );
    if (totalSatang <= 0 || totalSatang > MAX_SATANG) {
      throw apiError(
        400,
        'INVALID_TOTAL',
        'ยอดรวมต้องมากกว่า 0 และไม่เกินยอดสูงสุดที่ระบบรับได้',
      );
    }

    // Before the new one is written, because a Work Order has one SENT at a time.
    const [replaced] = await this.database.tx
      .update(quotations)
      .set({ status: 'SUPERSEDED' })
      .where(
        and(
          eq(quotations.workOrderId, workOrderId),
          eq(quotations.status, 'SENT'),
        ),
      )
      .returning({ id: quotations.id });
    const { shopId } = this.database;
    const [{ id }] = await this.database.tx
      .insert(quotations)
      .values({
        shopId,
        workOrderId,
        totalSatang,
        sentAt: sql`now()`,
        // Midnight at the end of that day where the Shop is.
        expiresAt: sql`((${expiresOn}::date + 1)::timestamp AT TIME ZONE ${actor.shopTimezone})`,
        createdByUserId: actor.userId,
      })
      .returning({ id: quotations.id });
    await this.database.tx
      .insert(quotationItems)
      .values(lines.map((line) => ({ ...line, shopId, quotationId: id })));
    if (replaced) {
      await this.database.tx
        .update(quotations)
        .set({ supersededByQuotationId: id })
        .where(eq(quotations.id, replaced.id));
    }
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action: 'quotation.sent',
      entityType: 'quotation',
      entityId: id,
      details: {
        workOrderId: order.id,
        totalSatang,
        expiresOn,
        supersedes: replaced?.id ?? null,
      },
    });
    return this.ofWorkOrder(actor, workOrderId);
  }

  private async refusePastDate(actor: Actor, expiresOn: string) {
    const { rows } = await this.database.tx.execute<{ past: boolean }>(
      sql`SELECT ${expiresOn}::date < (now() AT TIME ZONE ${actor.shopTimezone})::date AS past`,
    );
    if (rows[0].past) {
      throw apiError(
        400,
        'EXPIRY_IN_PAST',
        'วันหมดอายุต้องไม่ใช่วันที่ผ่านมาแล้ว',
      );
    }
  }

  /** Each line as it will be kept, with what staff left to the Part filled in. */
  private async snapshot(items: QuotationItemRequest[]) {
    const found = await this.inventory.describeParts(
      items.flatMap((item) => (item.kind === 'PART' ? item.partId : [])),
    );
    return items.map((item) => {
      if (item.kind === 'LABOR') return { ...item, partId: null };
      // The ids found are in lower case, whatever case the request used.
      const part = found.get(item.partId.toLowerCase());
      if (!part) throw apiError(400, 'UNKNOWN_PART', 'ไม่พบ Part');
      return {
        ...item,
        description: item.description ?? part.name,
        unitPriceSatang: item.unitPriceSatang ?? part.unitPriceSatang,
      };
    });
  }

  private async ofWorkOrder(
    actor: Actor,
    workOrderId: string,
  ): Promise<Quotation[]> {
    const timezone = actor.shopTimezone;
    const rows = await this.database.tx
      .select({
        ...getTableColumns(quotations),
        expiresOn: sql<string>`to_char((${quotations.expiresAt} AT TIME ZONE ${timezone}) - interval '1 day', 'YYYY-MM-DD')`,
        expired: sql<boolean>`${quotations.expiresAt} <= now()`,
      })
      .from(quotations)
      .where(eq(quotations.workOrderId, workOrderId))
      .orderBy(desc(quotations.createdAt));
    if (rows.length === 0) return [];
    // Labour first, as the screen shows it.
    const items = await this.database.tx
      .select()
      .from(quotationItems)
      .where(
        inArray(
          quotationItems.quotationId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(
        asc(quotationItems.kind),
        asc(quotationItems.description),
        asc(quotationItems.id),
      );
    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      totalSatang: row.totalSatang,
      sentAt: row.sentAt!.toISOString(),
      expiresOn: row.expiresOn,
      expired: row.expired,
      supersededByQuotationId: row.supersededByQuotationId,
      items: items
        .filter((item) => item.quotationId === row.id)
        .map((item) => ({
          id: item.id,
          kind: item.kind,
          partId: item.partId,
          description: item.description,
          quantity: item.quantity,
          unitPriceSatang: item.unitPriceSatang,
        })),
    }));
  }
}
