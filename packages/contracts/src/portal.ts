import { z } from 'zod';
import { deviceSchema } from './customers.js';
import {
  decisionChannelSchema,
  quotationItemKindSchema,
  quotationStatusSchema,
} from './quotations.js';
import { satangSchema } from './inventory.js';
import { workOrderStatusSchema } from './work-orders.js';

// What a Customer reads of their own Work Orders, through the Portal. Written apart from
// what the staff read so that a field added there does not reach a Customer: no
// images, Payment, Outstanding Balance, cost, Audit Log, repair notes or staff ids.

export const portalWorkOrderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export type PortalWorkOrderListQuery = z.infer<
  typeof portalWorkOrderListQuerySchema
>;

export const portalWorkOrderSummarySchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  status: workOrderStatusSchema,
  /** Who is responsible for the repair (AC-09), by name. */
  technician: z.object({ displayName: z.string() }).nullable(),
  device: deviceSchema,
  promisedDate: z.iso.date().nullable(),
  createdAt: z.iso.datetime(),
});
export type PortalWorkOrderSummary = z.infer<
  typeof portalWorkOrderSummarySchema
>;

export const portalWorkOrderPageSchema = z.object({
  items: z.array(portalWorkOrderSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type PortalWorkOrderPage = z.infer<typeof portalWorkOrderPageSchema>;

export const portalWorkOrderDetailSchema = portalWorkOrderSummarySchema.extend({
  problemDescription: z.string(),
  /** Newest first, and whole for a DELIVERED Work Order too (AC-32). */
  history: z.array(
    z.object({
      from: workOrderStatusSchema.nullable(),
      to: workOrderStatusSchema,
      changedAt: z.iso.datetime(),
    }),
  ),
});
export type PortalWorkOrderDetail = z.infer<typeof portalWorkOrderDetailSchema>;

export const portalQuotationSchema = z.object({
  id: z.uuid(),
  status: quotationStatusSchema,
  totalSatang: satangSchema,
  sentAt: z.iso.datetime(),
  expiresOn: z.iso.date(),
  /** Past its expiry date, whatever its status. */
  expired: z.boolean(),
  /** Sent, not expired, and its Work Order is waiting for the answer: show the buttons. */
  canAnswer: z.boolean(),
  items: z.array(
    z.object({
      kind: quotationItemKindSchema,
      description: z.string(),
      quantity: z.number().int(),
      unitPriceSatang: satangSchema,
    }),
  ),
  /** Null until it is approved or rejected. */
  decision: z
    .object({ channel: decisionChannelSchema, decidedAt: z.iso.datetime() })
    .nullable(),
});
export type PortalQuotation = z.infer<typeof portalQuotationSchema>;
