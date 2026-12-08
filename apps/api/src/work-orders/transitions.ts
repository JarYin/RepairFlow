import type { WorkOrderStatus } from '@repairflow/contracts';

// The state diagram in docs/architecture.md, as data. Pure, so it is tested without a
// database.

export interface Transition {
  /** `quotation` moves happen only inside sending or answering a Quotation. */
  trigger: 'manual' | 'quotation';
  /** `repair`: Owner or the assigned Technician. `front`: Owner or Receptionist. */
  who: 'repair' | 'front';
}

const repair = { trigger: 'manual', who: 'repair' } as const;
const front = { trigger: 'manual', who: 'front' } as const;
const quotation = { trigger: 'quotation', who: 'front' } as const;

export const TRANSITIONS: Record<
  WorkOrderStatus,
  Partial<Record<WorkOrderStatus, Transition>>
> = {
  RECEIVED: { DIAGNOSING: repair, CANCELLED: front },
  DIAGNOSING: { WAITING_FOR_APPROVAL: quotation, CANCELLED: front },
  WAITING_FOR_APPROVAL: {
    WAITING_FOR_PARTS: quotation,
    IN_PROGRESS: quotation,
    DIAGNOSING: quotation,
    CANCELLED: front,
  },
  WAITING_FOR_PARTS: { IN_PROGRESS: repair, CANCELLED: front },
  IN_PROGRESS: {
    WAITING_FOR_PARTS: repair,
    WAITING_FOR_APPROVAL: quotation,
    COMPLETED: repair,
    CANCELLED: front,
  },
  // Sprint 4 adds the Outstanding Balance check before DELIVERED, through a port that
  // `payments` implements. Until Quotations exist there is no balance to owe.
  COMPLETED: { DELIVERED: front },
  CANCELLED: { DELIVERED: front },
  DELIVERED: {},
};
