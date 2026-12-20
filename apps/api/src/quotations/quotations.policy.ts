import type { Actor } from '../actor.js';

// The permission table in docs/architecture.md.
// Not in that table: ticket 02 lets every staff role read them.
export const canViewQuotations = ({ role }: Actor) => role !== 'CUSTOMER';

export const canSendQuotation = ({ role }: Actor) =>
  role === 'OWNER' || role === 'RECEPTIONIST';

// Staff-recorded. A Customer's own answer arrives with the Portal.
export const canRecordAnswer = canSendQuotation;

// The Portal. Whose Quotation it is follows from whose Work Order it is, which
// `WorkOrdersService.findOwn` checks, so a Customer can reach none but their own.
export const canViewOwnQuotations = ({ role, customerId }: Actor) =>
  role === 'CUSTOMER' && customerId !== null;

export const canAnswerOwn = canViewOwnQuotations;
