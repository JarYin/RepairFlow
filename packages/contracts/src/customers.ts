import { z } from 'zod';

export const deviceSchema = z.object({
  id: z.uuid(),
  brand: z.string().nullable(),
  model: z.string(),
  serialNumber: z.string().nullable(),
});
export type Device = z.infer<typeof deviceSchema>;

export const customerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string().nullable(),
});
export type Customer = z.infer<typeof customerSchema>;

export const customerWithDevicesSchema = customerSchema.extend({
  devices: z.array(deviceSchema),
});
export type CustomerWithDevices = z.infer<typeof customerWithDevicesSchema>;
