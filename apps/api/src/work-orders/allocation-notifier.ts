import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service.js';
import {
  AllocationListener,
  type PartAllocation,
} from '../inventory/allocation-listener.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { UsersService } from '../users/users.service.js';
import { workOrders } from './work-orders.tables.js';

/**
 * Tells whoever has to carry the repair on (AC-19): the assigned Technician, or every
 * active Owner when no active Technician is assigned.
 */
@Injectable()
export class AllocationNotifier extends AllocationListener {
  constructor(
    private readonly database: DatabaseService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
  ) {
    super();
  }

  async partAllocated({
    workOrderId,
    partName,
    quantity,
    stillQueued,
  }: PartAllocation): Promise<void> {
    const [order] = await this.database.tx
      .select({
        number: workOrders.number,
        technicianUserId: workOrders.technicianUserId,
      })
      .from(workOrders)
      .where(eq(workOrders.id, workOrderId));
    const technicians = await this.users.activeTechnicians();
    const assigned = technicians.find(
      (one) => one.id === order.technicianUserId,
    );
    const waiting = stillQueued > 0 ? ` ยังรออีก ${stillQueued} ชิ้น` : '';

    await this.notifications.notify({
      recipientUserIds: assigned
        ? [assigned.id]
        : await this.users.activeOwnerIds(),
      workOrderId,
      eventType: 'part.allocated',
      body: `WO-${order.number} ได้รับ ${partName} จากคิว ${quantity} ชิ้น${waiting}`,
    });
  }
}
