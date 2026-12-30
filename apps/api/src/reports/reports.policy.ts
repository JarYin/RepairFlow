import type { Actor } from '../actor.js';

// The permission table in docs/architecture.md: reports are the Owner's alone.
export const canViewReports = ({ role }: Actor) => role === 'OWNER';
