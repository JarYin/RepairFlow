import { Injectable } from '@nestjs/common';
import {
  MAX_SATANG,
  type DecisionChannel,
  type PortalQuotation,
  type Quotation,
  type QuotationDecision,
  type QuotationItemRequest,
  type QuotationStatus,
  type SendQuotationRequest,
} from '@repairflow/contracts';
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  sql,
} from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { DatabaseService } from '../database/database.service.js';
import { IdempotencyService } from '../database/idempotency.service.js';
import { apiError } from '../errors.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { UsersService } from '../users/users.service.js';
import {
  WorkOrdersService,
  type WorkOrderRecord,
} from '../work-orders/work-orders.service.js';
import {
  canAnswerOwn,
  canRecordAnswer,
  canSendQuotation,
  canViewOwnQuotations,
  canViewQuotations,
} from './quotations.policy.js';
import { approvals, quotationItems, quotations } from './quotations.tables.js';

type QuotationRecord = typeof quotations.$inferSelect;
type ApprovalRecord = typeof approvals.$inferSelect;

const answered = [
  'QUOTATION_ALREADY_ANSWERED',
  'Quotation นี้ได้รับคำตอบไปแล้ว',
] as const;

// Why a Quotation in each status cannot be answered. One still SENT has expired.
const UNANSWERABLE: Record<QuotationStatus, readonly [string, string]> = {
  SENT: ['QUOTATION_EXPIRED', 'Quotation หมดอายุแล้ว'],
  SUPERSEDED: ['QUOTATION_SUPERSEDED', 'มี Quotation ฉบับใหม่แทนใบนี้แล้ว'],
  APPROVED: answered,
  REJECTED: answered,
  DRAFT: ['QUOTATION_NOT_SENT', 'Quotation ยังไม่ได้ส่ง'],
};

/** Null for an answer the Customer gave themselves. */
const recorderOf = (actor: Actor, channel: DecisionChannel) =>
  channel === 'PORTAL' ? null : actor.userId;

@Injectable()
export class QuotationsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly workOrders: WorkOrdersService,
    private readonly inventory: InventoryService,
    private readonly auditLogs: AuditLogsService,
    private readonly customers: CustomersService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /** Every Quotation of the Work Order, newest first. */
  async list(actor: Actor, workOrderId: string): Promise<Quotation[]> {
    forbidUnless(canViewQuotations(actor));
    const order = await this.workOrders.find(workOrderId);
    return this.ofWorkOrder(actor, order);
  }

  /** The Customer's own Quotations of their own Work Order, newest first. */
  async listOwn(actor: Actor, workOrderId: string): Promise<PortalQuotation[]> {
    forbidUnless(canViewOwnQuotations(actor));
    const order = await this.workOrders.findOwn(actor, workOrderId);
    return this.portalView(order, await this.ofWorkOrder(actor, order));
  }

  /**
   * Built field by field from what the Customer may read: not who on the staff recorded
   * an answer, nor the Part ids. A DRAFT is not theirs to see.
   */
  private portalView(
    order: WorkOrderRecord,
    sent: Quotation[],
  ): PortalQuotation[] {
    return sent
      .filter((one) => one.status !== 'DRAFT')
      .map((one) => ({
        id: one.id,
        status: one.status,
        totalSatang: one.totalSatang,
        sentAt: one.sentAt,
        expiresOn: one.expiresOn,
        expired: one.expired,
        // The same test the answer makes, so the buttons show when they can work.
        canAnswer:
          one.status === 'SENT' &&
          !one.expired &&
          order.status === 'WAITING_FOR_APPROVAL',
        items: one.items.map((item) => ({
          kind: item.kind,
          description: item.description,
          quantity: item.quantity,
          unitPriceSatang: item.unitPriceSatang,
        })),
        decision: one.decision && {
          channel: one.decision.channel,
          decidedAt: one.decision.decidedAt,
        },
      }));
  }

  /**
   * `order` was read before the answer moved the Work Order, so `canAnswer` is worked
   * out from the Work Order as it is now. The caller has checked that it is theirs.
   */
  private async portalViewAfterAnswer(
    order: WorkOrderRecord,
    sent: Quotation[],
  ): Promise<PortalQuotation[]> {
    return this.portalView(await this.workOrders.find(order.id), sent);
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
    return this.ofWorkOrder(actor, order);
  }

  /**
   * The Approval of the SENT Quotation: its Parts are reserved, or queued where short,
   * and the repair starts or waits for them. All of it or none (AC-14).
   */
  async approve(
    actor: Actor,
    workOrderId: string,
    quotationId: string,
    channel: DecisionChannel,
    idempotencyKey: string,
  ): Promise<Quotation[]> {
    forbidUnless(canRecordAnswer(actor));
    return this.idempotency.run(
      {
        operation: 'APPROVAL',
        key: idempotencyKey,
        actorUserId: actor.userId,
        input: { workOrderId, quotationId, channel },
        responseStatus: 201,
      },
      async () => {
        const order = await this.workOrders.find(workOrderId, { lock: true });
        return this.approveOf(
          actor,
          order,
          quotationId,
          channel,
          (await this.customerOf(order)).id,
        );
      },
    );
  }

  /**
   * The Customer's own Approval, through the Portal: the same steps as the staff's, by
   * their own id and with no one recording it for them (AC-13).
   */
  async approveOwn(
    actor: Actor,
    workOrderId: string,
    quotationId: string,
    idempotencyKey: string,
  ): Promise<PortalQuotation[]> {
    forbidUnless(canAnswerOwn(actor));
    return this.idempotency.run(
      {
        operation: 'APPROVAL',
        key: idempotencyKey,
        actorUserId: actor.userId,
        input: { workOrderId, quotationId, channel: 'PORTAL' },
        responseStatus: 201,
      },
      async () => {
        const order = await this.workOrders.findOwn(actor, workOrderId, {
          lock: true,
        });
        return this.portalViewAfterAnswer(
          order,
          await this.approveOf(
            actor,
            order,
            quotationId,
            'PORTAL',
            actor.customerId!,
          ),
        );
      },
    );
  }

  /** `order` is locked by the caller, who has checked the right to answer for it. */
  private async approveOf(
    actor: Actor,
    order: WorkOrderRecord,
    quotationId: string,
    channel: DecisionChannel,
    decidedByCustomerId: string,
  ): Promise<Quotation[]> {
    const id = await this.writeAnswer(order, quotationId, {
      status: 'APPROVED',
    });
    const lines = await this.database.tx
      .select()
      .from(quotationItems)
      .where(
        and(
          eq(quotationItems.quotationId, id),
          eq(quotationItems.kind, 'PART'),
        ),
      )
      .orderBy(asc(quotationItems.partId), asc(quotationItems.id));
    const { short } = await this.inventory.reserve(
      actor.userId,
      order.id,
      lines.map((line) => ({
        partId: line.partId!,
        quantity: line.quantity,
        quotationItemId: line.id,
      })),
    );
    await this.database.tx.insert(approvals).values({
      shopId: this.database.shopId,
      quotationId: id,
      decidedByCustomerId,
      channel,
      recordedByUserId: recorderOf(actor, channel),
    });
    await this.workOrders.moveByQuotation(
      actor,
      order,
      short ? 'WAITING_FOR_PARTS' : 'IN_PROGRESS',
    );
    await this.recordAndNotify(actor, order, id, {
      outcome: 'approved',
      channel,
      message: short
        ? 'Customer อนุมัติ Quotation แล้ว รออะไหล่'
        : 'Customer อนุมัติ Quotation แล้ว เริ่มซ่อมได้',
    });
    return this.ofWorkOrder(actor, order);
  }

  /**
   * No Idempotency-Key: the conditional update refuses a second answer. Nothing is
   * reserved.
   */
  async reject(
    actor: Actor,
    workOrderId: string,
    quotationId: string,
    channel: DecisionChannel,
  ): Promise<Quotation[]> {
    forbidUnless(canRecordAnswer(actor));
    const order = await this.workOrders.find(workOrderId, { lock: true });
    return this.rejectOf(actor, order, quotationId, channel);
  }

  /** The Customer's own rejection, through the Portal. */
  async rejectOwn(
    actor: Actor,
    workOrderId: string,
    quotationId: string,
  ): Promise<PortalQuotation[]> {
    forbidUnless(canAnswerOwn(actor));
    const order = await this.workOrders.findOwn(actor, workOrderId, {
      lock: true,
    });
    return this.portalViewAfterAnswer(
      order,
      await this.rejectOf(actor, order, quotationId, 'PORTAL'),
    );
  }

  private async rejectOf(
    actor: Actor,
    order: WorkOrderRecord,
    quotationId: string,
    channel: DecisionChannel,
  ): Promise<Quotation[]> {
    const id = await this.writeAnswer(order, quotationId, {
      status: 'REJECTED',
      rejectedAt: sql`now()`,
      rejectionChannel: channel,
      rejectedRecordedByUserId: recorderOf(actor, channel),
    });
    // Turning down an additional Quotation leaves what was approved before, so that
    // repair goes on. Turning down the first goes back to be priced again (Q5).
    const [approved] = await this.database.tx
      .select({ id: quotations.id })
      .from(quotations)
      .where(
        and(
          eq(quotations.workOrderId, order.id),
          eq(quotations.status, 'APPROVED'),
        ),
      )
      .limit(1);
    await this.workOrders.moveByQuotation(
      actor,
      order,
      approved ? 'IN_PROGRESS' : 'DIAGNOSING',
    );
    await this.recordAndNotify(actor, order, id, {
      outcome: 'rejected',
      channel,
      message: 'Customer ปฏิเสธ Quotation',
    });
    return this.ofWorkOrder(actor, order);
  }

  /**
   * Writes the answer on the SENT, unexpired Quotation of this Work Order, which the
   * caller has locked, and gives back its id. One statement decides, so it cannot be
   * answered twice (AC-17).
   */
  private async writeAnswer(
    order: WorkOrderRecord,
    quotationId: string,
    change: PgUpdateSetSource<typeof quotations>,
  ): Promise<string> {
    const ofThisOrder = and(
      eq(quotations.id, quotationId),
      eq(quotations.workOrderId, order.id),
    );
    const [written] = await this.database.tx
      .update(quotations)
      .set(change)
      .where(
        and(
          ofThisOrder,
          eq(quotations.status, 'SENT'),
          gt(quotations.expiresAt, sql`now()`),
        ),
      )
      .returning({ id: quotations.id });
    if (!written) {
      const [found] = await this.database.tx
        .select({ status: quotations.status })
        .from(quotations)
        .where(ofThisOrder);
      if (!found) throw apiError(404, 'NOT_FOUND', 'ไม่พบ Quotation');
      throw apiError(409, ...UNANSWERABLE[found.status]);
    }
    // Cancelling a Work Order leaves its Quotation SENT.
    if (order.status !== 'WAITING_FOR_APPROVAL') {
      throw apiError(
        409,
        'NOT_WAITING_FOR_APPROVAL',
        'Work Order นี้ไม่ได้รอคำตอบ Quotation แล้ว',
      );
    }
    return written.id;
  }

  /** The Audit Log of an answer, and word of it to those who carry the repair on. */
  private async recordAndNotify(
    actor: Actor,
    order: WorkOrderRecord,
    quotationId: string,
    {
      outcome,
      channel,
      message,
    }: {
      outcome: 'approved' | 'rejected';
      channel: DecisionChannel;
      message: string;
    },
  ): Promise<void> {
    const action = `quotation.${outcome}`;
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action,
      entityType: 'quotation',
      entityId: quotationId,
      details: { workOrderId: order.id, channel },
    });
    const technicians = await this.users.activeTechnicians();
    await this.notifications.notify({
      recipientUserIds: [
        ...(await this.users.activeFrontDeskIds()),
        ...technicians
          .filter((one) => one.id === order.technicianUserId)
          .map((one) => one.id),
      ],
      workOrderId: order.id,
      eventType: action,
      body: `WO-${order.number} ${message}`,
    });
  }

  private async customerOf(order: WorkOrderRecord) {
    const owned = await this.customers.describeDevices([order.deviceId]);
    return owned.get(order.deviceId)!.customer;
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
    order: WorkOrderRecord,
  ): Promise<Quotation[]> {
    const timezone = actor.shopTimezone;
    const rows = await this.database.tx
      .select({
        ...getTableColumns(quotations),
        expiresOn: sql<string>`to_char((${quotations.expiresAt} AT TIME ZONE ${timezone}) - interval '1 day', 'YYYY-MM-DD')`,
        expired: sql<boolean>`${quotations.expiresAt} <= now()`,
      })
      .from(quotations)
      .where(eq(quotations.workOrderId, order.id))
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
    const decisionOf = await this.decisions(order, rows);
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
      decision: decisionOf(row),
    }));
  }

  /** Who decided each of these Quotations, how and when. */
  private async decisions(
    order: WorkOrderRecord,
    rows: QuotationRecord[],
  ): Promise<(row: QuotationRecord) => QuotationDecision | null> {
    const approved: ApprovalRecord[] = await this.database.tx
      .select()
      .from(approvals)
      .where(
        inArray(
          approvals.quotationId,
          rows.map((row) => row.id),
        ),
      );
    const names = await this.users.displayNames(
      [
        ...approved.map((one) => one.recordedByUserId),
        ...rows.map((row) => row.rejectedRecordedByUserId),
      ].filter((id) => id !== null),
    );
    const { name } = await this.customerOf(order);
    const decision = (
      channel: DecisionChannel,
      recordedByUserId: string | null,
      decidedAt: Date,
    ) => ({
      channel,
      decidedBy: name,
      recordedBy: recordedByUserId && names.get(recordedByUserId)!,
      decidedAt: decidedAt.toISOString(),
    });

    return (row) => {
      if (row.status === 'REJECTED') {
        return decision(
          row.rejectionChannel!,
          row.rejectedRecordedByUserId,
          row.rejectedAt!,
        );
      }
      const approval = approved.find((one) => one.quotationId === row.id);
      return approval
        ? decision(
            approval.channel,
            approval.recordedByUserId,
            approval.decidedAt,
          )
        : null;
    };
  }
}
