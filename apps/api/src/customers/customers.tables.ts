import { pgTable, text, uuid } from 'drizzle-orm/pg-core';

export const customers = pgTable('customers', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  name: text('name').notNull(),
  phone: text('phone'),
});

export const devices = pgTable('devices', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  customerId: uuid('customer_id').notNull(),
  brand: text('brand'),
  model: text('model').notNull(),
  serialNumber: text('serial_number'),
});
