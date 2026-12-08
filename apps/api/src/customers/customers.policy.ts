import type { UserRole } from '@repairflow/contracts';

// Customer accounts and their portal arrive in Sprint 4, so CUSTOMER is refused.
export const canViewCustomers = (role: UserRole) => role !== 'CUSTOMER';
export const canCreateCustomers = (role: UserRole) =>
  role === 'OWNER' || role === 'RECEPTIONIST';
