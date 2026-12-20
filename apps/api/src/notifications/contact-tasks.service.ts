import { Injectable } from '@nestjs/common';
import type { ContactTaskEvent, DecisionChannel } from '@repairflow/contracts';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service.js';
import { customerContactTasks } from './notifications.tables.js';

export type ContactTaskRecord = typeof customerContactTasks.$inferSelect;

export interface NewContactTask {
  customerId: string;
  workOrderId: string;
  eventType: ContactTaskEvent;
}

/**
 * What the Shop has to tell a Customer who cannot be told in the app (ADR-0006). The
 * caller decides who may do what. These write in the caller's transaction.
 */
@Injectable()
export class ContactTasksService {
  constructor(private readonly database: DatabaseService) {}

  async open(task: NewContactTask): Promise<void> {
    await this.database.tx
      .insert(customerContactTasks)
      .values({ shopId: this.database.shopId, ...task });
  }

  /** Oldest first. */
  async ofWorkOrder(workOrderId: string): Promise<ContactTaskRecord[]> {
    return this.database.tx
      .select()
      .from(customerContactTasks)
      .where(eq(customerContactTasks.workOrderId, workOrderId))
      .orderBy(
        asc(customerContactTasks.createdAt),
        asc(customerContactTasks.id),
      );
  }

  /**
   * Closes it for good. False when it was not open: already closed, possibly a moment
   * ago by someone else, since one statement decides who closes it.
   */
  async close(
    workOrderId: string,
    id: string,
    contact: { channel: DecisionChannel; byUserId: string },
  ): Promise<boolean> {
    const closed = await this.database.tx
      .update(customerContactTasks)
      .set({
        status: 'DONE',
        contactChannel: contact.channel,
        contactedByUserId: contact.byUserId,
        contactedAt: sql`now()`,
      })
      .where(
        and(
          eq(customerContactTasks.id, id),
          eq(customerContactTasks.workOrderId, workOrderId),
          eq(customerContactTasks.status, 'OPEN'),
        ),
      )
      .returning({ id: customerContactTasks.id });
    return closed.length > 0;
  }

  /** Of these Work Orders, the ones with a Task not yet closed. */
  async withOpenTask(workOrderIds: string[]): Promise<Set<string>> {
    if (workOrderIds.length === 0) return new Set();
    const rows = await this.database.tx
      .selectDistinct({ id: customerContactTasks.workOrderId })
      .from(customerContactTasks)
      .where(
        and(
          eq(customerContactTasks.status, 'OPEN'),
          inArray(customerContactTasks.workOrderId, workOrderIds),
        ),
      );
    return new Set(rows.map((row) => row.id!));
  }

  /** Every Work Order of the Shop with a Task not yet closed. */
  async allWithOpenTask(): Promise<string[]> {
    const rows = await this.database.tx
      .selectDistinct({ id: customerContactTasks.workOrderId })
      .from(customerContactTasks)
      .where(eq(customerContactTasks.status, 'OPEN'));
    return rows.map((row) => row.id!);
  }
}
