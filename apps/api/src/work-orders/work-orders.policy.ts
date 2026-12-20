import type { WorkOrderStatus } from '@repairflow/contracts';
import type { Actor } from '../actor.js';
import { TRANSITIONS, type Transition } from './transitions.js';

// The permission table in docs/architecture.md. Everything about one Work Order takes
// the Work Order too, because a Technician writes only to the ones assigned to them.

export interface Assignable {
  status: WorkOrderStatus;
  technicianUserId: string | null;
}

export const canViewWorkOrders = ({ role }: Actor) => role !== 'CUSTOMER';

export const canOpenWorkOrder = ({ role }: Actor) =>
  role === 'OWNER' || role === 'RECEPTIONIST';

// The Portal. A Customer reads only Work Orders whose Device is theirs, which the
// service checks for each one with `ownsWorkOrder`.
export const canUsePortal = ({ role, customerId }: Actor) =>
  role === 'CUSTOMER' && customerId !== null;

export const ownsWorkOrder = (actor: Actor, ownerCustomerId: string) =>
  actor.customerId === ownerCustomerId;

const isFrontDesk = canOpenWorkOrder;

const isRepairer = (actor: Actor, order: Assignable) =>
  actor.role === 'OWNER' ||
  (actor.role === 'TECHNICIAN' && order.technicianUserId === actor.userId);

// Issuing also needs the Work Order to be IN_PROGRESS, which the service checks apart
// so that the answer says why.
export const canIssueParts = isRepairer;
// RETURN_UNUSED and MARK_DEFECTIVE of an issued Part. The service checks the status.
export const canTakeBackParts = isRepairer;

export const mayMake = (
  actor: Actor,
  order: Assignable,
  { who }: Transition,
) => (who === 'front' ? isFrontDesk(actor) : isRepairer(actor, order));

/** The statuses this caller can move the Work Order to directly. */
export function allowedStatuses(
  actor: Actor,
  order: Assignable,
  { waitingForParts = false, owing = false } = {},
): WorkOrderStatus[] {
  return Object.entries(TRANSITIONS[order.status])
    .filter(
      ([to, transition]) =>
        transition.trigger === 'manual' &&
        mayMake(actor, order, transition) &&
        !(waitingForParts && to === 'IN_PROGRESS') &&
        !(owing && to === 'DELIVERED'),
    )
    .map(([status]) => status as WorkOrderStatus);
}

// Every staff role reads the Tasks. The Technician has no part in them (AC-28).
export const canCloseContactTask = canOpenWorkOrder;

export const canAssignTechnician = (actor: Actor, order: Assignable) =>
  isFrontDesk(actor) && order.status !== 'DELIVERED';

export const canEditRepairNotes = (actor: Actor, order: Assignable) =>
  isRepairer(actor, order) &&
  (order.status === 'DIAGNOSING' || order.status === 'IN_PROGRESS');

export const canAddImage = (actor: Actor, order: Assignable) =>
  (isFrontDesk(actor) || isRepairer(actor, order)) &&
  order.status !== 'DELIVERED';
