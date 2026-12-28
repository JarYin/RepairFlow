import type { UserRole } from '@repairflow/contracts';

// A Customer's own Portal is not the staff's list of Customers, so CUSTOMER is refused.
export const canViewCustomers = (role: UserRole) => role !== 'CUSTOMER';
export const canCreateCustomers = (role: UserRole) =>
  role === 'OWNER' || role === 'RECEPTIONIST';

// Invite and reset links for a Customer's User. Not part of managing staff, which only
// an Owner does (docs/architecture.md, Authentication และ Authorization).
export const canInviteCustomers = canCreateCustomers;
