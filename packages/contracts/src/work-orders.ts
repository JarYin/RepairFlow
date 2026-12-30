import { z } from 'zod';
import { requiredText } from './common.js';
import { customerSchema, deviceSchema } from './customers.js';
import { technicianSchema, userStatusSchema } from './users.js';

export const workOrderStatusSchema = z.enum([
  'RECEIVED',
  'DIAGNOSING',
  'WAITING_FOR_APPROVAL',
  'WAITING_FOR_PARTS',
  'IN_PROGRESS',
  'COMPLETED',
  'DELIVERED',
  'CANCELLED',
]);
export type WorkOrderStatus = z.infer<typeof workOrderStatusSchema>;

export const MAX_IMAGES_PER_WORK_ORDER = 5;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const IMAGE_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const optionalText = (max: number) => z.string().trim().max(max).optional();

const newCustomer = z.object({ name: requiredText(100), phone: optionalText(30) });
const newDevice = z.object({
  brand: optionalText(60),
  model: requiredText(100),
  serialNumber: optionalText(60),
});

/** An existing Customer and Device by id, or new ones to create with the Work Order. */
export const createWorkOrderRequestSchema = z.object({
  customer: z.union([z.object({ id: z.uuid() }), newCustomer]),
  device: z.union([z.object({ id: z.uuid() }), newDevice]),
  problemDescription: requiredText(2000),
  promisedDate: z.iso.date().optional(),
});
export type CreateWorkOrderRequest = z.infer<typeof createWorkOrderRequestSchema>;

export const changeStatusRequestSchema = z.object({
  to: workOrderStatusSchema,
  reason: optionalText(500),
});
export type ChangeStatusRequest = z.infer<typeof changeStatusRequestSchema>;

export const assignTechnicianRequestSchema = z.object({
  technicianUserId: z.uuid().nullable(),
});

export const repairNotesRequestSchema = z.object({
  repairNotes: z.string().trim().max(4000),
});

export const workOrderListQuerySchema = z.object({
  status: workOrderStatusSchema.optional(),
  technicianId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  customer: optionalText(100),
  q: optionalText(100),
  overdue: z.enum(['true', 'false']).optional(),
  // Only 'true' filters: the Work Orders with a Customer Contact Task not yet closed.
  openContactTask: z.enum(['true', 'false']).optional(),
  // Only 'true' filters: not yet DELIVERED, and with no Technician.
  open: z.enum(['true', 'false']).optional(),
  unassigned: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export type WorkOrderListQuery = z.infer<typeof workOrderListQuerySchema>;

export const workOrderSummarySchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  status: workOrderStatusSchema,
  technician: technicianSchema.nullable(),
  customer: customerSchema,
  device: deviceSchema,
  promisedDate: z.iso.date().nullable(),
  overdue: z.boolean(),
  // A Customer Contact Task of this Work Order is still to be done.
  openContactTask: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type WorkOrderSummary = z.infer<typeof workOrderSummarySchema>;

export const workOrderPageSchema = z.object({
  items: z.array(workOrderSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type WorkOrderPage = z.infer<typeof workOrderPageSchema>;

export const workOrderDetailSchema = workOrderSummarySchema.extend({
  problemDescription: z.string(),
  repairNotes: z.string().nullable(),
  cancellationReason: z.string().nullable(),
  history: z.array(
    z.object({
      from: workOrderStatusSchema.nullable(),
      to: workOrderStatusSchema,
      changedBy: z.string(),
      reason: z.string().nullable(),
      changedAt: z.iso.datetime(),
    }),
  ),
  images: z.array(z.object({ id: z.uuid() })),
  // The Customer's User for the Portal, or null while there is none.
  customerUser: z.object({ status: userStatusSchema }).nullable(),
  // WAITING_FOR_PARTS with a Part Request still queued, so the repair cannot carry on.
  waitingForParts: z.boolean(),
  // What this caller may do now, so the Web shows buttons without repeating the rules.
  // The API still checks every request.
  allowed: z.object({
    statuses: z.array(workOrderStatusSchema),
    assignTechnician: z.boolean(),
    editRepairNotes: z.boolean(),
    addImage: z.boolean(),
    // Issue an invite or reset link for the Customer's User.
    inviteCustomer: z.boolean(),
  }),
});
export type WorkOrderDetail = z.infer<typeof workOrderDetailSchema>;
