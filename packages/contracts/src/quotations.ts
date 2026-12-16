import { z } from 'zod';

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
