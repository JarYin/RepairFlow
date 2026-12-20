import { pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', [
  'OWNER',
  'RECEPTIONIST',
  'TECHNICIAN',
  'CUSTOMER',
]);
const userStatus = pgEnum('user_status', ['INVITED', 'ACTIVE', 'DISABLED']);
const accessLinkPurpose = pgEnum('access_link_purpose', ['INVITE', 'RESET']);

export const users = pgTable('users', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  role: userRole('role').notNull(),
  loginId: text('login_id').notNull(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash'),
  // Set for a Customer's User and for no one else (a CHECK in the migration).
  customerId: uuid('customer_id'),
  status: userStatus('status').notNull(),
  credentialsChangedAt: timestamp('credentials_changed_at', {
    withTimezone: true,
  })
    .defaultNow()
    .notNull(),
});

export const accessLinks = pgTable('access_links', {
  shopId: uuid('shop_id').notNull(),
  userId: uuid('user_id').notNull(),
  purpose: accessLinkPurpose('purpose').notNull(),
  tokenHash: text('token_hash').notNull(),
  issuedByUserId: uuid('issued_by_user_id'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
});

export const recoveryCodes = pgTable('recovery_codes', {
  shopId: uuid('shop_id').notNull(),
  userId: uuid('user_id').notNull(),
  codeHash: text('code_hash').notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
});
