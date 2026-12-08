import { z } from 'zod';

export const notificationSchema = z.object({
  id: z.uuid(),
  /** The Work Order it is about, if it is about one. */
  workOrderId: z.uuid().nullable(),
  eventType: z.string(),
  body: z.string(),
  readAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Notification = z.infer<typeof notificationSchema>;

export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

export const notificationPageSchema = z.object({
  items: z.array(notificationSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type NotificationPage = z.infer<typeof notificationPageSchema>;

export const unreadNotificationsSchema = z.object({
  count: z.number().int(),
});
export type UnreadNotifications = z.infer<typeof unreadNotificationsSchema>;
