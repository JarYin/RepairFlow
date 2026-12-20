import { Injectable } from '@nestjs/common';
import type {
  ChangeStatusRequest,
  CreateWorkOrderRequest,
  PortalWorkOrderDetail,
  PortalWorkOrderListQuery,
  PortalWorkOrderPage,
  WorkOrderDetail,
  WorkOrderListQuery,
  WorkOrderPage,
  WorkOrderStatus,
  WorkOrderSummary,
} from '@repairflow/contracts';
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { canInviteCustomers } from '../customers/customers.policy.js';
import { CustomersService } from '../customers/customers.service.js';
import { DatabaseService } from '../database/database.service.js';
import { apiError } from '../errors.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { containing } from '../like.js';
import { ContactTasksService } from '../notifications/contact-tasks.service.js';
import { UsersService } from '../users/users.service.js';
import { CompletionNotice } from './completion-notice.js';
import { OutstandingBalance } from './outstanding-balance.js';
import { TRANSITIONS } from './transitions.js';
import {
  allowedStatuses,
  canAddImage,
  canAssignTechnician,
  canEditRepairNotes,
  canOpenWorkOrder,
  canUsePortal,
  canViewWorkOrders,
  mayMake,
  ownsWorkOrder,
} from './work-orders.policy.js';
import {
  statusHistory,
  workOrderCounters,
  workOrderImages,
  workOrders,
} from './work-orders.tables.js';

export type WorkOrderRecord = typeof workOrders.$inferSelect;
type Row = WorkOrderRecord & { overdue: boolean };

export const PAGE_SIZE = 20;

// Past the Promised Date, in the Shop's own calendar, and the repair not finished.
const isOverdue = (timezone: string) =>
  sql<boolean>`COALESCE(${workOrders.promisedDate} < (now() AT TIME ZONE ${timezone})::date
    AND ${workOrders.status} NOT IN ('COMPLETED', 'CANCELLED', 'DELIVERED'), false)`;

// Midnight at the start of that day where the Shop is.
const startOfDay = (day: string, timezone: string) =>
  sql`((${day}::date)::timestamp AT TIME ZONE ${timezone})`;

const invalidTransition = (from: WorkOrderStatus, to: WorkOrderStatus) =>
  apiError(
    409,
    'INVALID_TRANSITION',
    `เปลี่ยนสถานะจาก ${from} เป็น ${to} ไม่ได้`,
  );

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly customers: CustomersService,
    private readonly users: UsersService,
    private readonly auditLogs: AuditLogsService,
    private readonly inventory: InventoryService,
    private readonly balance: OutstandingBalance,
    private readonly contactTasks: ContactTasksService,
    private readonly completionNotice: CompletionNotice,
  ) {}

  async open(
    actor: Actor,
    request: CreateWorkOrderRequest,
  ): Promise<WorkOrderDetail> {
    forbidUnless(canOpenWorkOrder(actor));
    const deviceId = await this.customers.resolveDevice(
      actor,
      request.customer,
      request.device,
    );
    const [{ number }] = await this.database.tx
      .insert(workOrderCounters)
      .values({ shopId: this.database.shopId, lastNumber: 1 })
      .onConflictDoUpdate({
        target: workOrderCounters.shopId,
        set: { lastNumber: sql`${workOrderCounters.lastNumber} + 1` },
      })
      .returning({ number: workOrderCounters.lastNumber });
    const [order] = await this.database.tx
      .insert(workOrders)
      .values({
        shopId: this.database.shopId,
        number,
        deviceId,
        problemDescription: request.problemDescription,
        promisedDate: request.promisedDate ?? null,
        createdByUserId: actor.userId,
      })
      .returning({ id: workOrders.id });
    await this.addHistory(actor, order.id, null, 'RECEIVED');
    await this.record(actor, order.id, 'work_order.created', { number });
    return this.detail(actor, order.id);
  }

  async list(actor: Actor, query: WorkOrderListQuery): Promise<WorkOrderPage> {
    forbidUnless(canViewWorkOrders(actor));
    const timezone = actor.shopTimezone;
    const where: (SQL | undefined)[] = [];

    if (query.status) where.push(eq(workOrders.status, query.status));
    if (query.technicianId) {
      where.push(eq(workOrders.technicianUserId, query.technicianId));
    }
    if (query.from) {
      where.push(
        sql`${workOrders.createdAt} >= ${startOfDay(query.from, timezone)}`,
      );
    }
    if (query.to) {
      where.push(
        sql`${workOrders.createdAt} < ${startOfDay(query.to, timezone)} + interval '1 day'`,
      );
    }
    if (query.overdue === 'true') where.push(isOverdue(timezone));
    // Tasks belong to another module, so ask it which Work Orders have one open.
    if (query.openContactTask === 'true') {
      where.push(
        inArray(workOrders.id, await this.contactTasks.allWithOpenTask()),
      );
    }
    // Customers and Devices belong to another module, so ask it which Devices match.
    if (query.customer) {
      const ids = await this.customers.deviceIdsByCustomer(query.customer);
      where.push(inArray(workOrders.deviceId, ids));
    }
    if (query.q) {
      const ids = await this.customers.deviceIdsByModel(query.q);
      const number = /^(?:wo-)?(\d{1,9})$/i.exec(query.q)?.[1];
      where.push(
        or(
          ilike(workOrders.problemDescription, containing(query.q)),
          inArray(workOrders.deviceId, ids),
          number ? eq(workOrders.number, Number(number)) : undefined,
        ),
      );
    }

    const condition = and(...where);
    const [{ total }] = await this.database.tx
      .select({ total: count() })
      .from(workOrders)
      .where(condition);
    const rows = await this.database.tx
      .select({
        ...getTableColumns(workOrders),
        overdue: isOverdue(timezone),
      })
      .from(workOrders)
      .where(condition)
      .orderBy(desc(workOrders.number))
      .limit(PAGE_SIZE)
      .offset((query.page - 1) * PAGE_SIZE);

    return {
      items: await this.summaries(rows),
      total,
      page: query.page,
      pageSize: PAGE_SIZE,
    };
  }

  private async summaries(rows: Row[]): Promise<WorkOrderSummary[]> {
    const owned = await this.customers.describeDevices(
      rows.map((row) => row.deviceId),
    );
    const names = await this.users.displayNames(
      rows.flatMap((row) => row.technicianUserId ?? []),
    );
    const withTask = await this.contactTasks.withOpenTask(
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      status: row.status,
      technician: row.technicianUserId
        ? {
            id: row.technicianUserId,
            displayName: names.get(row.technicianUserId)!,
          }
        : null,
      ...owned.get(row.deviceId)!,
      promisedDate: row.promisedDate,
      overdue: row.overdue,
      openContactTask: withTask.has(row.id),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /**
   * 404 also for another Shop's Work Order, which RLS does not let us see.
   *
   * The lock is not FOR UPDATE, which would also stop rows that only point at the Work
   * Order. A RECEIPT writes such rows while it holds stock that the holder of this
   * lock may be waiting for, so the two would deadlock.
   */
  async find(id: string, { lock = false } = {}): Promise<WorkOrderRecord> {
    const query = this.database.tx
      .select()
      .from(workOrders)
      .where(eq(workOrders.id, id));
    const [order] = await (lock ? query.for('no key update') : query);
    if (!order) throw apiError(404, 'NOT_FOUND', 'ไม่พบ Work Order');
    return order;
  }

  /**
   * For the Portal: the Customer's own Work Order. Another Customer's is 404 too, with
   * the same answer as for one that does not exist, so that a Customer cannot tell the
   * two apart (AC-04). The lock is taken only once it is known to be theirs.
   */
  async findOwn(
    actor: Actor,
    id: string,
    { lock = false } = {},
  ): Promise<WorkOrderRecord> {
    forbidUnless(canUsePortal(actor));
    const order = await this.find(id);
    const { customer } = (
      await this.customers.describeDevices([order.deviceId])
    ).get(order.deviceId)!;
    if (!ownsWorkOrder(actor, customer.id)) {
      throw apiError(404, 'NOT_FOUND', 'ไม่พบ Work Order');
    }
    return lock ? this.find(id, { lock }) : order;
  }

  /** The Customer's own Work Orders, newest first (AC-09). */
  async listOwn(
    actor: Actor,
    query: PortalWorkOrderListQuery,
  ): Promise<PortalWorkOrderPage> {
    forbidUnless(canUsePortal(actor));
    const where = inArray(
      workOrders.deviceId,
      await this.customers.deviceIdsOfCustomer(actor.customerId!),
    );
    const [{ total }] = await this.database.tx
      .select({ total: count() })
      .from(workOrders)
      .where(where);
    const rows = await this.database.tx
      .select()
      .from(workOrders)
      .where(where)
      .orderBy(desc(workOrders.number))
      .limit(PAGE_SIZE)
      .offset((query.page - 1) * PAGE_SIZE);
    return {
      items: await this.portalSummaries(rows),
      total,
      page: query.page,
      pageSize: PAGE_SIZE,
    };
  }

  /** One of the Customer's own Work Orders, with its whole Status History (AC-32). */
  async detailOwn(actor: Actor, id: string): Promise<PortalWorkOrderDetail> {
    const order = await this.findOwn(actor, id);
    const history = await this.database.tx
      .select()
      .from(statusHistory)
      .where(eq(statusHistory.workOrderId, id))
      .orderBy(desc(statusHistory.changedAt));
    const [summary] = await this.portalSummaries([order]);
    return {
      ...summary,
      problemDescription: order.problemDescription,
      history: history.map((entry) => ({
        from: entry.fromStatus,
        to: entry.toStatus,
        changedAt: entry.changedAt!.toISOString(),
      })),
    };
  }

  // Only what the Portal shows. Built field by field, so one added to a Work Order
  // does not reach a Customer unless it is added here.
  private async portalSummaries(rows: WorkOrderRecord[]) {
    const owned = await this.customers.describeDevices(
      rows.map((row) => row.deviceId),
    );
    const names = await this.users.displayNames(
      rows.flatMap((row) => row.technicianUserId ?? []),
    );
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      status: row.status,
      technician: row.technicianUserId
        ? { displayName: names.get(row.technicianUserId)! }
        : null,
      device: owned.get(row.deviceId)!.device,
      promisedDate: row.promisedDate,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /** The number of each of these Work Orders, by id. */
  async numbers(ids: string[]): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const rows = await this.database.tx
      .select({ id: workOrders.id, number: workOrders.number })
      .from(workOrders)
      .where(inArray(workOrders.id, ids));
    return new Map(rows.map((row) => [row.id, row.number]));
  }

  async detail(actor: Actor, id: string): Promise<WorkOrderDetail> {
    forbidUnless(canViewWorkOrders(actor));
    const [row] = await this.database.tx
      .select({
        ...getTableColumns(workOrders),
        overdue: isOverdue(actor.shopTimezone),
      })
      .from(workOrders)
      .where(eq(workOrders.id, id));
    if (!row) throw apiError(404, 'NOT_FOUND', 'ไม่พบ Work Order');

    const history = await this.database.tx
      .select()
      .from(statusHistory)
      .where(eq(statusHistory.workOrderId, id))
      .orderBy(desc(statusHistory.changedAt));
    const names = await this.users.displayNames(
      history.map((entry) => entry.changedByUserId),
    );
    const images = await this.database.tx
      .select({ id: workOrderImages.id })
      .from(workOrderImages)
      .where(eq(workOrderImages.workOrderId, id))
      .orderBy(asc(workOrderImages.createdAt));
    const [summary] = await this.summaries([row]);
    const waitingForParts = await this.waitingForParts(row);
    const owing = await this.owing(row);
    const customerStatus = (
      await this.users.customerStatuses([summary.customer.id])
    ).get(summary.customer.id);

    return {
      ...summary,
      problemDescription: row.problemDescription,
      repairNotes: row.repairNotes,
      cancellationReason: row.cancellationReason,
      history: history.map((entry) => ({
        from: entry.fromStatus,
        to: entry.toStatus,
        changedBy: names.get(entry.changedByUserId)!,
        reason: entry.reason,
        changedAt: entry.changedAt!.toISOString(),
      })),
      images,
      customerUser: customerStatus ? { status: customerStatus } : null,
      waitingForParts,
      allowed: {
        statuses: allowedStatuses(actor, row, { waitingForParts, owing }),
        assignTechnician: canAssignTechnician(actor, row),
        editRepairNotes: canEditRepairNotes(actor, row),
        addImage: canAddImage(actor, row),
        // A disabled User has to be enabled before it can have a link.
        inviteCustomer:
          canInviteCustomers(actor.role) && customerStatus !== 'DISABLED',
      },
    };
  }

  /** Waiting for parts that have not all arrived, so the repair cannot carry on. */
  private async waitingForParts(order: WorkOrderRecord): Promise<boolean> {
    return (
      order.status === 'WAITING_FOR_PARTS' &&
      (await this.inventory.hasQueuedRequest(order.id))
    );
  }

  /** Finished one way or the other, with money still to take before it goes back. */
  private async owing(order: WorkOrderRecord): Promise<boolean> {
    return (
      TRANSITIONS[order.status].DELIVERED !== undefined &&
      (await this.balance.of(order)) > 0
    );
  }

  async changeStatus(
    actor: Actor,
    id: string,
    { to, reason }: ChangeStatusRequest,
  ): Promise<WorkOrderDetail> {
    forbidUnless(canViewWorkOrders(actor));
    // Locked until commit, so two changes at once cannot both start from one status.
    const order = await this.find(id, { lock: true });
    const transition = TRANSITIONS[order.status][to];
    if (transition?.trigger !== 'manual') {
      throw invalidTransition(order.status, to);
    }
    forbidUnless(mayMake(actor, order, transition));
    if (to === 'CANCELLED' && !reason) {
      throw apiError(400, 'REASON_REQUIRED', 'การยกเลิกต้องระบุเหตุผล');
    }
    // AC-20. Only the Work Order's lock holder queues for it, so none can be added
    // after this check.
    if (to === 'IN_PROGRESS' && (await this.waitingForParts(order))) {
      throw apiError(409, 'PARTS_QUEUED', 'ซ่อมต่อไม่ได้เพราะรออะไหล่');
    }
    // AC-31, AC-35. Recording a Payment takes the same lock, so the balance stands.
    if (to === 'DELIVERED' && (await this.owing(order))) {
      throw apiError(
        409,
        'BALANCE_OUTSTANDING',
        'คืนเครื่องไม่ได้เพราะยังมียอดค้างชำระ',
      );
    }

    await this.move(actor, order, to, reason);
    return this.detail(actor, id);
  }

  private async move(
    actor: Actor,
    order: WorkOrderRecord,
    to: WorkOrderStatus,
    reason?: string,
  ): Promise<void> {
    const { id, status: from } = order;
    await this.database.tx
      .update(workOrders)
      .set({
        status: to,
        ...(to === 'CANCELLED' && { cancellationReason: reason }),
      })
      .where(eq(workOrders.id, id));
    await this.addHistory(actor, id, from, to, reason);
    // The repair is over either way, so its unused stock goes to who is waiting.
    if (to === 'CANCELLED' || to === 'COMPLETED') {
      await this.inventory.release(actor.userId, id);
    }
    // AC-27. Before the Audit Log, so a failure anywhere leaves no notice behind.
    if (to === 'COMPLETED') await this.completionNotice.tell(order);
    await this.record(actor, id, 'work_order.status_changed', { from, to });
  }

  /**
   * The moves that only sending or answering a Quotation makes, written with their
   * Status History and Audit Log. For `quotations`, so the permission check is the
   * caller's. The caller also holds the lock `find` takes, and `order` is what it read
   * under it.
   */
  async moveByQuotation(
    actor: Actor,
    order: WorkOrderRecord,
    to: WorkOrderStatus,
  ): Promise<void> {
    if (TRANSITIONS[order.status][to]?.trigger !== 'quotation') {
      throw invalidTransition(order.status, to);
    }
    await this.move(actor, order, to);
  }

  async assignTechnician(
    actor: Actor,
    id: string,
    technicianUserId: string | null,
  ): Promise<WorkOrderDetail> {
    forbidUnless(canViewWorkOrders(actor));
    const order = await this.find(id, { lock: true });
    forbidUnless(canAssignTechnician(actor, order));
    if (technicianUserId) {
      const technicians = await this.users.activeTechnicians();
      if (!technicians.some((one) => one.id === technicianUserId)) {
        throw apiError(400, 'UNKNOWN_TECHNICIAN', 'ไม่พบ Technician');
      }
    }
    await this.database.tx
      .update(workOrders)
      .set({ technicianUserId })
      .where(eq(workOrders.id, id));
    await this.record(actor, id, 'work_order.assigned', {
      from: order.technicianUserId,
      to: technicianUserId,
    });
    return this.detail(actor, id);
  }

  async setRepairNotes(
    actor: Actor,
    id: string,
    repairNotes: string,
  ): Promise<WorkOrderDetail> {
    forbidUnless(canViewWorkOrders(actor));
    const order = await this.find(id, { lock: true });
    forbidUnless(canEditRepairNotes(actor, order));
    await this.database.tx
      .update(workOrders)
      .set({ repairNotes: repairNotes || null })
      .where(eq(workOrders.id, id));
    await this.record(actor, id, 'work_order.repair_notes_updated', {
      from: order.repairNotes,
      to: repairNotes || null,
    });
    return this.detail(actor, id);
  }

  private async addHistory(
    actor: Actor,
    workOrderId: string,
    fromStatus: WorkOrderStatus | null,
    toStatus: WorkOrderStatus,
    reason?: string,
  ) {
    await this.database.tx.insert(statusHistory).values({
      shopId: this.database.shopId,
      workOrderId,
      fromStatus,
      toStatus,
      changedByUserId: actor.userId,
      reason: reason || null,
    });
  }

  record(
    actor: Actor,
    workOrderId: string,
    action: string,
    details: Record<string, unknown>,
  ) {
    return this.auditLogs.record({
      actorUserId: actor.userId,
      action,
      entityType: 'work_order',
      entityId: workOrderId,
      details,
    });
  }
}
