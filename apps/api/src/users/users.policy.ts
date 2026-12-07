import type { UserRole } from '@repairflow/contracts';

// The permission table in docs/architecture.md.
export const canManageStaff = (role: UserRole) => role === 'OWNER';
export const canListTechnicians = (role: UserRole) => role !== 'CUSTOMER';
