import { z } from 'zod';
import { decisionChannelSchema } from './quotations.js';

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

export const contactTaskStatusSchema = z.enum(['OPEN', 'DONE']);

/** What a Task is for. Only a finished repair so far. */
export const contactTaskEventSchema = z.enum(['work_order.completed']);
export type ContactTaskEvent = z.infer<typeof contactTaskEventSchema>;

/** The Shop closes it by saying how it reached the Customer. Never the Portal. */
export const closeContactTaskRequestSchema = z.object({
  contactChannel: decisionChannelSchema.exclude(['PORTAL']),
});
export type CloseContactTaskRequest = z.infer<typeof closeContactTaskRequestSchema>;

export const contactTaskSchema = z.object({
  id: z.uuid(),
  eventType: contactTaskEventSchema,
  status: contactTaskStatusSchema,
  contactChannel: decisionChannelSchema.nullable(),
  /** The staff member who contacted the Customer, once it is closed. */
  contactedBy: z.string().nullable(),
  contactedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type ContactTask = z.infer<typeof contactTaskSchema>;

export const workOrderContactTasksSchema = z.object({
  /** Oldest first. */
  tasks: z.array(contactTaskSchema),
  /** When the Customer was sent the Notification that the repair is done, if they were. */
  notificationSentAt: z.iso.datetime().nullable(),
  // Whether this caller may close one now. The API still checks every request.
  canClose: z.boolean(),
});
export type WorkOrderContactTasks = z.infer<typeof workOrderContactTasksSchema>;
