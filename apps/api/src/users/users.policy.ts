import type { UserRole } from '@repairflow/contracts';

// The permission table in docs/architecture.md.
export const canManageStaff = (role: UserRole) => role === 'OWNER';
export const canListTechnicians = (role: UserRole) => role !== 'CUSTOMER';

// Invite and reset links for a Customer's User. Not part of managing staff, which only
// an Owner does (docs/architecture.md, Authentication และ Authorization).
export const canInviteCustomers = (role: UserRole) =>
  role === 'OWNER' || role === 'RECEPTIONIST';
