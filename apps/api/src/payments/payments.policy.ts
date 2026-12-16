import type { Actor } from '../actor.js';

// The permission table in docs/architecture.md.
// Not in that table: ticket 04 lets every staff role read them.
export const canViewPayments = ({ role }: Actor) => role !== 'CUSTOMER';

export const canRecordPayment = ({ role }: Actor) =>
  role === 'OWNER' || role === 'RECEPTIONIST';
