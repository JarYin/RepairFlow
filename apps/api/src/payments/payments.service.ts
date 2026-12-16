import { Injectable } from '@nestjs/common';
import type {
  RecordPaymentRequest,
  WorkOrderPayments,
} from '@repairflow/contracts';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DatabaseService } from '../database/database.service.js';
import { IdempotencyService } from '../database/idempotency.service.js';
import { apiError } from '../errors.js';
import { UsersService } from '../users/users.service.js';
import {
  WorkOrdersService,
  type WorkOrderRecord,
} from '../work-orders/work-orders.service.js';
import { BalanceService } from './balance.service.js';
import { canRecordPayment, canViewPayments } from './payments.policy.js';
import { payments } from './payments.tables.js';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly workOrders: WorkOrdersService,
    private readonly balance: BalanceService,
    private readonly users: UsersService,
    private readonly auditLogs: AuditLogsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async list(actor: Actor, workOrderId: string): Promise<WorkOrderPayments> {
    forbidUnless(canViewPayments(actor));
    const order = await this.workOrders.find(workOrderId);
    return this.ofWorkOrder(actor, order);
  }

  /** A record only: no money moves through RepairFlow (AC-29). */
  async record(
    actor: Actor,
    workOrderId: string,
    { amountSatang, method }: RecordPaymentRequest,
    idempotencyKey: string,
  ): Promise<WorkOrderPayments> {
    forbidUnless(canRecordPayment(actor));
    return this.idempotency.run(
      {
        operation: 'PAYMENT',
        key: idempotencyKey,
        actorUserId: actor.userId,
        input: { workOrderId, amountSatang, method },
        responseStatus: 201,
      },
      async () => {
        // Locked until commit, so two Payments at once cannot both fit under one
        // balance.
        const order = await this.workOrders.find(workOrderId, { lock: true });
        await this.refuseUnlessPayable(order, amountSatang);
        const [{ id }] = await this.database.tx
          .insert(payments)
          .values({
            shopId: this.database.shopId,
            workOrderId,
            amountSatang,
            method,
            receivedByUserId: actor.userId,
          })
          .returning({ id: payments.id });
        await this.auditLogs.record({
          actorUserId: actor.userId,
          action: 'payment.recorded',
          entityType: 'payment',
          entityId: id,
          details: { workOrderId: order.id, amountSatang, method },
        });
        return this.ofWorkOrder(actor, order);
      },
    );
  }

  /**
   * A Payment is taken from the first Approval until the Device goes back, and never
   * for more than is outstanding.
   */
  private async refuseUnlessPayable(
    order: WorkOrderRecord,
    amountSatang: number,
  ) {
    if (order.status === 'DELIVERED') {
      throw apiError(
        409,
        'ALREADY_DELIVERED',
        'คืนเครื่องแล้ว บันทึกการรับเงินไม่ได้',
      );
    }
    const { approvedTotalSatang, outstandingBalanceSatang } =
      await this.balance.figures(order);
    // A Quotation is never for nothing, so no total means nothing was approved.
    if (approvedTotalSatang === 0) {
      throw apiError(
        409,
        'NOT_APPROVED',
        'บันทึกการรับเงินได้หลังอนุมัติ Quotation แล้ว',
      );
    }
    if (amountSatang > outstandingBalanceSatang) {
      throw apiError(409, 'OVER_BALANCE', 'ยอดรับเกินยอดค้างชำระ');
    }
  }

  private async ofWorkOrder(
    actor: Actor,
    order: WorkOrderRecord,
  ): Promise<WorkOrderPayments> {
    const { payments: received, ...figures } =
      await this.balance.figures(order);
    const names = await this.users.displayNames(
      received.map((payment) => payment.receivedByUserId),
    );
    return {
      ...figures,
      payments: received.map((payment) => ({
        id: payment.id,
        amountSatang: payment.amountSatang,
        method: payment.method,
        receivedBy: names.get(payment.receivedByUserId)!,
        receivedAt: payment.receivedAt.toISOString(),
      })),
      canRecordPayment:
        canRecordPayment(actor) &&
        order.status !== 'DELIVERED' &&
        figures.outstandingBalanceSatang > 0,
    };
  }
}
