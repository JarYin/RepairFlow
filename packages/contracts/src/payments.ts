import { z } from 'zod';

export const paymentMethodSchema = z.enum(['CASH', 'BANK_TRANSFER', 'CARD', 'OTHER']);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
