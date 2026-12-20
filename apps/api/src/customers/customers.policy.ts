import type { UserRole } from '@repairflow/contracts';

// A Customer's own Portal is not the staff's list of Customers, so CUSTOMER is refused.
export const canViewCustomers = (role: UserRole) => role !== 'CUSTOMER';
export const canCreateCustomers = (role: UserRole) =>
  role === 'OWNER' || role === 'RECEPTIONIST';
