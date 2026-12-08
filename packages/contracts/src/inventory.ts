import { z } from 'zod';
import { requiredText } from './common.js';

/** Money in satang, up to what the column holds. */
export const satangSchema = z.number().int().min(0).max(2_147_483_647);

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
