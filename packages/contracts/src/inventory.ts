import { z } from 'zod';
import { calendarDaySchema, givenTogether, inOrder, requiredText } from './common.js';

/** What an integer column holds. */
export const MAX_SATANG = 2_147_483_647;

/** Money in satang, up to what the column holds. */
export const satangSchema = z.number().int().min(0).max(MAX_SATANG);

export const createPartRequestSchema = z.object({
  name: requiredText(100),
  unitCostSatang: satangSchema,
  unitPriceSatang: satangSchema,
});
export type CreatePartRequest = z.infer<typeof createPartRequestSchema>;

export const updatePartRequestSchema = createPartRequestSchema.partial();
export type UpdatePartRequest = z.infer<typeof updatePartRequestSchema>;

export const partListQuerySchema = z.object({
  /** Part of the name, in any case. */
  q: z.string().trim().max(100).optional(),
});
export type PartListQuery = z.infer<typeof partListQuerySchema>;

export const stockLevelsSchema = z.object({
  available: z.number().int(),
  reserved: z.number().int(),
  quarantine: z.number().int(),
  defective: z.number().int(),
  atVendor: z.number().int(),
});
export type StockLevels = z.infer<typeof stockLevelsSchema>;

export const partSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  unitPriceSatang: satangSchema,
  /** Sent to the Owner only. */
  unitCostSatang: satangSchema.optional(),
  stock: stockLevelsSchema,
});
export type Part = z.infer<typeof partSchema>;

/** Where stock can be. WORK_ORDER and EXTERNAL have no level of their own. */
export const stockBucketSchema = z.enum([
  'AVAILABLE',
  'RESERVED',
  'QUARANTINE',
  'DEFECTIVE',
  'AT_VENDOR',
  'WORK_ORDER',
  'EXTERNAL',
]);
export type StockBucket = z.infer<typeof stockBucketSchema>;

export const movementTypeSchema = z.enum([
  'RECEIPT',
  'RESERVE',
  'RELEASE',
  'ISSUE',
  'RETURN_UNUSED',
  'MARK_DEFECTIVE',
  'INSPECT_PASS',
  'INSPECT_FAIL',
  'VENDOR_SEND',
  'VENDOR_RESOLVE',
  'SCRAP',
  'COUNT_ADJUST',
]);
export type MovementType = z.infer<typeof movementTypeSchema>;

export const defectReasonSchema = z.enum(['STORE_DAMAGE', 'REPAIR_DAMAGE', 'DOA']);
export type DefectReason = z.infer<typeof defectReasonSchema>;

export const vendorActionSchema = z.enum([
  'RETURN',
  'REPAIR',
  'REPLACED',
  'REPAIRED',
  'CREDIT',
]);
export type VendorAction = z.infer<typeof vendorActionSchema>;

/** The most one movement may carry, so that a slip of the keyboard is refused. */
export const MAX_MOVEMENT_QUANTITY = 100_000;

export const movementQuantitySchema = z.number().int().min(1).max(MAX_MOVEMENT_QUANTITY);

export const receiveStockRequestSchema = z.object({
  quantity: movementQuantitySchema,
  to: stockBucketSchema.extract(['AVAILABLE', 'QUARANTINE']),
  unitCostSatang: satangSchema,
});
export type ReceiveStockRequest = z.infer<typeof receiveStockRequestSchema>;

/**
 * The Owner's work on one Part's stock, apart from RECEIPT. Each type says which
 * levels it moves between, so a request names a level only where there is a choice.
 */
export const stockActionRequestSchema = z.discriminatedUnion('type', [
  // Only for stock on the shelf, so never REPAIR_DAMAGE.
  z.object({
    type: z.literal('MARK_DEFECTIVE'),
    quantity: movementQuantitySchema,
    defectReason: defectReasonSchema.extract(['STORE_DAMAGE', 'DOA']),
  }),
  z.object({
    type: z.literal('INSPECT_PASS'),
    quantity: movementQuantitySchema,
  }),
  z.object({
    type: z.literal('INSPECT_FAIL'),
    quantity: movementQuantitySchema,
  }),
  // There is no Vendor table, so the reason names the Vendor or their reference.
  z.object({
    type: z.literal('VENDOR_SEND'),
    quantity: movementQuantitySchema,
    vendorAction: vendorActionSchema.extract(['RETURN', 'REPAIR']),
    reason: requiredText(500),
  }),
  // REPLACED and REPAIRED come back to the shelf. A CREDIT brings nothing back.
  z.object({
    type: z.literal('VENDOR_RESOLVE'),
    quantity: movementQuantitySchema,
    vendorAction: vendorActionSchema.extract(['REPLACED', 'REPAIRED', 'CREDIT']),
    reason: requiredText(500),
  }),
  z.object({
    type: z.literal('SCRAP'),
    quantity: movementQuantitySchema,
    from: stockBucketSchema.extract(['QUARANTINE', 'DEFECTIVE']),
    reason: requiredText(500),
  }),
  // The correction after a count: more or fewer on the shelf than recorded.
  z.object({
    type: z.literal('COUNT_ADJUST'),
    quantity: movementQuantitySchema,
    direction: z.enum(['INCREASE', 'DECREASE']),
    reason: requiredText(500),
  }),
]);
export type StockActionRequest = z.infer<typeof stockActionRequestSchema>;

/** `from` and `to` are days of the Shop's calendar, both included, and come together. */
export const stockMovementListQuerySchema = z
  .object({
    partId: z.uuid().optional(),
    defectReason: defectReasonSchema.optional(),
    from: calendarDaySchema.optional(),
    to: calendarDaySchema.optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
  })
  .refine(givenTogether, { path: ['from'], message: 'from and to are given together' })
  .refine(inOrder, { path: ['from'], message: 'from is after to' });
export type StockMovementListQuery = z.infer<typeof stockMovementListQuerySchema>;

export const stockMovementSchema = z.object({
  id: z.uuid(),
  part: z.object({ id: z.uuid(), name: z.string() }),
  type: movementTypeSchema,
  from: stockBucketSchema,
  to: stockBucketSchema,
  quantity: z.number().int(),
  unitCostSatang: satangSchema.nullable(),
  workOrderId: z.uuid().nullable(),
  defectReason: defectReasonSchema.nullable(),
  vendorAction: vendorActionSchema.nullable(),
  reason: z.string().nullable(),
  /** The display name of the User who made it. */
  actor: z.string(),
  createdAt: z.iso.datetime(),
});
export type StockMovement = z.infer<typeof stockMovementSchema>;

export const stockMovementPageSchema = z.object({
  items: z.array(stockMovementSchema),
  total: z.number().int(),
  // Quantity times unit cost of all the filtered movements, not only of this page. A
  // movement with no cost adds nothing.
  totalCostSatang: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type StockMovementPage = z.infer<typeof stockMovementPageSchema>;

/** A Part Request still waiting for stock, as the queue shows it. */
export const queuedPartRequestSchema = z.object({
  id: z.uuid(),
  part: z.object({ id: z.uuid(), name: z.string() }),
  workOrder: z.object({ id: z.uuid(), number: z.number().int() }),
  /** What is still missing, not what was first asked for. */
  quantity: z.number().int(),
  requestedAt: z.iso.datetime(),
});
export type QueuedPartRequest = z.infer<typeof queuedPartRequestSchema>;

/** One place towards the head of its Part's queue, or one away from it. */
export const moveInQueueRequestSchema = z.object({
  direction: z.enum(['UP', 'DOWN']),
});
export type MoveInQueueRequest = z.infer<typeof moveInQueueRequestSchema>;
