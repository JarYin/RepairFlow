import { Injectable } from '@nestjs/common';
import type {
  NotificationPage,
  UnreadNotifications,
} from '@repairflow/contracts';
import { and, count, desc, eq, isNull, min, sql } from 'drizzle-orm';
import type { Actor } from '../actor.js';
import { DatabaseService } from '../database/database.service.js';
import { apiError } from '../errors.js';
import { notifications } from './notifications.tables.js';

const PAGE_SIZE = 20;

/** RLS keeps to the Shop. This keeps to the User, so every query here needs it. */
const ownedBy = (actor: Actor) =>
  eq(notifications.recipientUserId, actor.userId);

export interface NewNotification {
  /** Each gets their own copy, read on its own. */
  recipientUserIds: string[];
  workOrderId?: string;
  eventType: string;
  /** Shown to the recipient as is. */
  body: string;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly database: DatabaseService) {}

  /** Written in the caller's transaction, so it exists only if the event happened. */
  async notify({
    recipientUserIds,
    ...notification
  }: NewNotification): Promise<void> {
    // A Shop can have no one to tell, and an INSERT of no rows is an error.
    if (recipientUserIds.length === 0) return;
    const { shopId } = this.database;
    await this.database.tx.insert(notifications).values(
      recipientUserIds.map((recipientUserId) => ({
        shopId,
        recipientUserId,
        ...notification,
      })),
    );
  }

  /** When the first Notification of this event about the Work Order was written. */
  async firstSentAbout(
    workOrderId: string,
    eventType: string,
  ): Promise<Date | null> {
    const [row] = await this.database.tx
      .select({ sentAt: min(notifications.createdAt) })
      .from(notifications)
      .where(
        and(
          eq(notifications.workOrderId, workOrderId),
          eq(notifications.eventType, eventType),
        ),
      );
    return row.sentAt;
  }

  async list(actor: Actor, page: number): Promise<NotificationPage> {
    const [{ total }] = await this.database.tx
      .select({ total: count() })
      .from(notifications)
      .where(ownedBy(actor));
    const rows = await this.database.tx
      .select()
      .from(notifications)
      .where(ownedBy(actor))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE);
    return {
      items: rows.map((row) => ({
        id: row.id,
        workOrderId: row.workOrderId,
        eventType: row.eventType,
        body: row.body,
        readAt: row.readAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize: PAGE_SIZE,
    };
  }

  async unreadCount(actor: Actor): Promise<UnreadNotifications> {
    const [row] = await this.database.tx
      .select({ count: count() })
      .from(notifications)
      .where(and(ownedBy(actor), isNull(notifications.readAt)));
    return row;
  }

  async markRead(actor: Actor, id: string): Promise<void> {
    const marked = await this.database.tx
      .update(notifications)
      // The first time stands, however often it is marked.
      .set({ readAt: sql`COALESCE(${notifications.readAt}, now())` })
      .where(and(eq(notifications.id, id), ownedBy(actor)))
      .returning({ id: notifications.id });
    // Another User's is answered as one that does not exist.
    if (marked.length === 0) {
      throw apiError(404, 'NOT_FOUND', 'ไม่พบ Notification');
    }
  }
}
