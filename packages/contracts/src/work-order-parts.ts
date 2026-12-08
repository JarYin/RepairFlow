import { z } from 'zod';
import { movementQuantitySchema } from './inventory.js';

const partRefSchema = z.object({ id: z.uuid(), name: z.string() });

/** What is still to be issued is quantity less issuedQuantity and releasedQuantity. */
export const workOrderReservationSchema = z.object({
  id: z.uuid(),
  part: partRefSchema,
  quantity: z.number().int(),
  issuedQuantity: z.number().int(),
  releasedQuantity: z.number().int(),
  returnedQuantity: z.number().int(),
});
export type WorkOrderReservation = z.infer<typeof workOrderReservationSchema>;

export const workOrderPartRequestSchema = z.object({
  id: z.uuid(),
  part: partRefSchema,
  quantity: z.number().int(),
  allocatedQuantity: z.number().int(),
  status: z.enum(['QUEUED', 'FULFILLED', 'CANCELLED']),
});
export type WorkOrderPartRequest = z.infer<typeof workOrderPartRequestSchema>;

export const workOrderPartsSchema = z.object({
  reservations: z.array(workOrderReservationSchema),
  partRequests: z.array(workOrderPartRequestSchema),
});
export type WorkOrderParts = z.infer<typeof workOrderPartsSchema>;

export const MAX_ISSUE_LINES = 50;

/** One Issue of several lines, which all succeed or all fail. */
export const issuePartsRequestSchema = z.object({
  lines: z
    .array(z.object({ reservationId: z.uuid(), quantity: movementQuantitySchema }))
    .min(1)
    .max(MAX_ISSUE_LINES),
});
export type IssuePartsRequest = z.infer<typeof issuePartsRequestSchema>;
