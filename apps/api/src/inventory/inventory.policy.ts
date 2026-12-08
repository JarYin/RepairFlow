import type { UserRole } from '@repairflow/contracts';

// The permission table in docs/architecture.md.
export const canViewStock = (role: UserRole) => role !== 'CUSTOMER';
export const canManageParts = (role: UserRole) => role === 'OWNER';
// Not in that table: the Sprint 3 spec keeps cost to the Owner.
export const canSeeCost = (role: UserRole) => role === 'OWNER';
