import { z } from 'zod';
import { requiredText } from './common.js';
import { movementQuantitySchema, satangSchema } from './inventory.js';

export const quotationStatusSchema = z.enum([
  'DRAFT',
  'SENT',
  'APPROVED',
  'REJECTED',
  'SUPERSEDED',
]);
export type QuotationStatus = z.infer<typeof quotationStatusSchema>;

export const quotationItemKindSchema = z.enum(['LABOR', 'PART']);
export type QuotationItemKind = z.infer<typeof quotationItemKindSchema>;

/** How a Customer gave an answer, or how staff reached them. */
export const decisionChannelSchema = z.enum(['PORTAL', 'PHONE', 'WALK_IN', 'OTHER']);
export type DecisionChannel = z.infer<typeof decisionChannelSchema>;

export const MAX_QUOTATION_ITEMS = 50;

const quotationDescriptionSchema = requiredText(200);

/** A PART takes its name and price from the Part where staff give none (AC-11). */
export const quotationItemRequestSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('LABOR'),
    description: quotationDescriptionSchema,
    quantity: movementQuantitySchema,
    unitPriceSatang: satangSchema,
  }),
  z.object({
    kind: z.literal('PART'),
    partId: z.uuid(),
    description: quotationDescriptionSchema.optional(),
    quantity: movementQuantitySchema,
    unitPriceSatang: satangSchema.optional(),
  }),
]);
export type QuotationItemRequest = z.infer<typeof quotationItemRequestSchema>;

/**
 * A new Quotation, which replaces the one still waiting for an answer. The total is not
 * taken from the client. It can be answered until the end of `expiresOn` where the Shop
 * is.
 */
export const sendQuotationRequestSchema = z.object({
  items: z.array(quotationItemRequestSchema).min(1).max(MAX_QUOTATION_ITEMS),
  // The database has no year 0.
  expiresOn: z.iso.date().refine((day) => !day.startsWith('0000'), 'Invalid date'),
});
export type SendQuotationRequest = z.infer<typeof sendQuotationRequestSchema>;

/** As it was sent. Changing a Part later changes nothing here. */
export const quotationItemSchema = z.object({
  id: z.uuid(),
  kind: quotationItemKindSchema,
  partId: z.uuid().nullable(),
  description: z.string(),
  quantity: z.number().int(),
  unitPriceSatang: satangSchema,
});
export type QuotationItem = z.infer<typeof quotationItemSchema>;

/** What a member of staff records of an answer given outside the Portal (AC-13). */
export const recordAnswerRequestSchema = z.object({
  channel: decisionChannelSchema.exclude(['PORTAL']),
});
export type RecordAnswerRequest = z.infer<typeof recordAnswerRequestSchema>;

/** Who approved or rejected a Quotation, how, and when. */
export const quotationDecisionSchema = z.object({
  channel: decisionChannelSchema,
  /** The Customer's name. */
  decidedBy: z.string(),
  /** The staff member who recorded it, or null when the Customer used the Portal. */
  recordedBy: z.string().nullable(),
  decidedAt: z.iso.datetime(),
});
export type QuotationDecision = z.infer<typeof quotationDecisionSchema>;

export const quotationSchema = z.object({
  id: z.uuid(),
  status: quotationStatusSchema,
  totalSatang: satangSchema,
  sentAt: z.iso.datetime(),
  expiresOn: z.iso.date(),
  /** Past its expiry date, whatever its status. */
  expired: z.boolean(),
  supersededByQuotationId: z.uuid().nullable(),
  items: z.array(quotationItemSchema),
  /** Null until it is approved or rejected. */
  decision: quotationDecisionSchema.nullable(),
});
export type Quotation = z.infer<typeof quotationSchema>;
