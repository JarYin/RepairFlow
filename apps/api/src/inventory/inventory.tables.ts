import { integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';

export const parts = pgTable('parts', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  name: text('name').notNull(),
  unitCostSatang: integer('unit_cost_satang').notNull(),
  unitPriceSatang: integer('unit_price_satang').notNull(),
});

export const stockLevels = pgTable('stock_levels', {
  shopId: uuid('shop_id').notNull(),
  partId: uuid('part_id').notNull(),
  available: integer('available').default(0).notNull(),
  reserved: integer('reserved').default(0).notNull(),
  quarantine: integer('quarantine').default(0).notNull(),
  defective: integer('defective').default(0).notNull(),
  atVendor: integer('at_vendor').default(0).notNull(),
});
