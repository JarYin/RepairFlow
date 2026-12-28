import { Injectable } from '@nestjs/common';
import type {
  CloseContactTaskRequest,
  ContactTask,
  WorkOrderContactTasks,
} from '@repairflow/contracts';
import { forbidUnless, type Actor } from '../actor.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { apiError } from '../errors.js';
import {
  ContactTasksService,
  type ContactTaskRecord,
} from '../notifications/contact-tasks.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { UsersService } from '../users/users.service.js';
import { COMPLETED_EVENT } from './completion-notice.js';
import {
  canCloseContactTask,
  canViewWorkOrders,
} from './work-orders.policy.js';
import { WorkOrdersService } from './work-orders.service.js';

/** Reading and closing the Customer Contact Tasks of a Work Order (AC-28). */
@Injectable()
export class CustomerContactService {
  constructor(
    private readonly workOrders: WorkOrdersService,
    private readonly contactTasks: ContactTasksService,
    private readonly notifications: NotificationsService,
    private readonly users: UsersService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async list(
    actor: Actor,
    workOrderId: string,
  ): Promise<WorkOrderContactTasks> {
    forbidUnless(canViewWorkOrders(actor));
    // 404 for a Work Order of another Shop, as everywhere else.
    await this.workOrders.find(workOrderId);
    return this.ofWorkOrder(actor, workOrderId);
  }

  async close(
    actor: Actor,
    workOrderId: string,
    taskId: string,
    { contactChannel }: CloseContactTaskRequest,
  ): Promise<WorkOrderContactTasks> {
    forbidUnless(canCloseContactTask(actor));
    await this.workOrders.find(workOrderId);
    const tasks = await this.contactTasks.ofWorkOrder(workOrderId);
    if (!tasks.some((task) => task.id === taskId)) {
      throw apiError(404, 'NOT_FOUND', 'ไม่พบ Customer Contact Task');
    }
    // One statement decides, so two people closing it at once cannot both succeed.
    const closed = await this.contactTasks.close(workOrderId, taskId, {
      channel: contactChannel,
      byUserId: actor.userId,
    });
    if (!closed) {
      throw apiError(
        409,
        'ALREADY_CLOSED',
        'Customer Contact Task นี้ปิดไปแล้ว',
      );
    }
    await this.auditLogs.record({
      actorUserId: actor.userId,
      action: 'contact_task.closed',
      entityType: 'customer_contact_task',
      entityId: taskId,
      details: { workOrderId, contactChannel },
    });
    return this.ofWorkOrder(actor, workOrderId);
  }

  private async ofWorkOrder(
    actor: Actor,
    workOrderId: string,
  ): Promise<WorkOrderContactTasks> {
    const tasks = await this.contactTasks.ofWorkOrder(workOrderId);
    const names = await this.users.displayNames(
      tasks.flatMap((task) => task.contactedByUserId ?? []),
    );
    const sentAt = await this.notifications.firstSentAbout(
      workOrderId,
      COMPLETED_EVENT,
    );
    return {
      tasks: tasks.map((task) => toContactTask(task, names)),
      notificationSentAt: sentAt?.toISOString() ?? null,
      canClose:
        canCloseContactTask(actor) &&
        tasks.some((task) => task.status === 'OPEN'),
    };
  }
}

const toContactTask = (
  task: ContactTaskRecord,
  names: Map<string, string>,
): ContactTask => ({
  id: task.id,
  eventType: task.eventType,
  status: task.status,
  contactChannel: task.contactChannel,
  contactedBy: task.contactedByUserId
    ? (names.get(task.contactedByUserId) ?? null)
    : null,
  contactedAt: task.contactedAt?.toISOString() ?? null,
  createdAt: task.createdAt.toISOString(),
});
