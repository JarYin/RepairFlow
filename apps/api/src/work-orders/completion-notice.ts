import { Injectable } from '@nestjs/common';
import type { ContactTaskEvent } from '@repairflow/contracts';
import { CustomersService } from '../customers/customers.service.js';
import { ContactTasksService } from '../notifications/contact-tasks.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { UsersService } from '../users/users.service.js';

export const COMPLETED_EVENT: ContactTaskEvent = 'work_order.completed';

/** What of the Work Order is needed. Not its record, which would import its service. */
export interface CompletedWorkOrder {
  id: string;
  number: number;
  deviceId: string;
}

/**
 * Tells the Customer that the repair is done (AC-27, Q6), in the caller's transaction.
 * A Customer with a User who can sign in gets a Notification. Any other Customer gets a
 * Customer Contact Task, because a Notification would reach no one.
 */
@Injectable()
export class CompletionNotice {
  constructor(
    private readonly customers: CustomersService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
    private readonly contactTasks: ContactTasksService,
  ) {}

  async tell(order: CompletedWorkOrder) {
    const owned = await this.customers.describeDevices([order.deviceId]);
    const { device, customer } = owned.get(order.deviceId)!;
    const userId = await this.users.activeUserIdOfCustomer(customer.id);
    if (userId) {
      await this.notifications.notify({
        recipientUserIds: [userId],
        workOrderId: order.id,
        eventType: COMPLETED_EVENT,
        body: `WO-${order.number} (${device.model}) ซ่อมเสร็จแล้ว มารับเครื่องได้`,
      });
    } else {
      await this.contactTasks.open({
        customerId: customer.id,
        workOrderId: order.id,
        eventType: COMPLETED_EVENT,
      });
    }
  }
}
