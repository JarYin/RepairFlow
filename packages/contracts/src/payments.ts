import { z } from 'zod';
import { satangSchema } from './inventory.js';

export const paymentMethodSchema = z.enum(['CASH', 'BANK_TRANSFER', 'CARD', 'OTHER']);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/** Money the Shop says it took. Who took it is the User who records it. */
export const recordPaymentRequestSchema = z.object({
  amountSatang: satangSchema.min(1),
  method: paymentMethodSchema,
});
export type RecordPaymentRequest = z.infer<typeof recordPaymentRequestSchema>;

export const paymentSchema = z.object({
  id: z.uuid(),
  amountSatang: satangSchema,
  method: paymentMethodSchema,
  receivedBy: z.string(),
  receivedAt: z.iso.datetime(),
});

// Sums of several Quotations or Payments, so they can pass what one column holds.
export const workOrderPaymentsSchema = z.object({
  approvedTotalSatang: z.number().int(),
  // What the Customer is charged: the approved total, or for a CANCELLED Work Order
  // only the Parts it was issued.
  chargedSatang: z.number().int(),
  // Below zero when a CANCELLED Work Order was paid more than it is charged.
  outstandingBalanceSatang: z.number().int(),
  payments: z.array(paymentSchema),
  // Whether this caller may record one now. The API still checks every request.
  canRecordPayment: z.boolean(),
});
export type WorkOrderPayments = z.infer<typeof workOrderPaymentsSchema>;
