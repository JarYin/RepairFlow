import type { UserRole } from '@repairflow/contracts';

// The permission table in docs/architecture.md.
export const canViewStock = (role: UserRole) => role !== 'CUSTOMER';
export const canManageParts = (role: UserRole) => role === 'OWNER';
export const canReceiveStock = (role: UserRole) => role === 'OWNER';
// MARK_DEFECTIVE of stock on the shelf, inspection, the Vendor, Scrap and count
// adjustment.
export const canActOnStock = (role: UserRole) => role === 'OWNER';
// Not in that table: the Sprint 3 spec keeps cost and history to the Owner.
export const canViewStockMovements = (role: UserRole) => role === 'OWNER';
export const canSeeCost = (role: UserRole) => role === 'OWNER';
export const canViewPartQueue = (role: UserRole) => role === 'OWNER';
export const canReorderPartQueue = (role: UserRole) => role === 'OWNER';
