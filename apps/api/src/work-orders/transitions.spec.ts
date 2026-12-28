import { workOrderStatusSchema } from '@repairflow/contracts';
import type { Actor } from '../actor.js';
import { TRANSITIONS } from './transitions.js';
import { allowedStatuses } from './work-orders.policy.js';

// The state diagram in docs/architecture.md, written out a second time on purpose, so
// a slip in the table does not also slip into its test.
const DIAGRAM = [
  'RECEIVED DIAGNOSING',
  'DIAGNOSING WAITING_FOR_APPROVAL',
  'WAITING_FOR_APPROVAL WAITING_FOR_PARTS',
  'WAITING_FOR_APPROVAL IN_PROGRESS',
  'WAITING_FOR_APPROVAL DIAGNOSING',
  'WAITING_FOR_PARTS IN_PROGRESS',
  'IN_PROGRESS WAITING_FOR_PARTS',
  'IN_PROGRESS WAITING_FOR_APPROVAL',
  'IN_PROGRESS COMPLETED',
  'COMPLETED DELIVERED',
  'RECEIVED CANCELLED',
  'DIAGNOSING CANCELLED',
  'WAITING_FOR_APPROVAL CANCELLED',
  'WAITING_FOR_PARTS CANCELLED',
  'IN_PROGRESS CANCELLED',
  'CANCELLED DELIVERED',
];

const STATUSES = workOrderStatusSchema.options;
const PAIRS = STATUSES.flatMap((from) => STATUSES.map((to) => [from, to]));

it.each(PAIRS)(
  'AC-01 %s → %s is allowed only if the diagram draws it',
  (from, to) => {
    expect(Boolean(TRANSITIONS[from][to])).toBe(
      DIAGRAM.includes(`${from} ${to}`),
    );
  },
);

const actor = (role: Actor['role']): Actor => ({
  userId: 'me',
  sessionId: 's',
  role,
  customerId: null,
  shopTimezone: 'Asia/Bangkok',
});

it.each(STATUSES)(
  'offers no one a direct move out of %s that a Quotation makes',
  (status) => {
    const offered = allowedStatuses(actor('OWNER'), {
      status,
      technicianUserId: null,
    });

    for (const to of offered) {
      expect(TRANSITIONS[status][to]?.trigger).toBe('manual');
    }
    expect(offered).not.toContain('WAITING_FOR_APPROVAL');
  },
);

it.each([
  ['OWNER', null, ['DIAGNOSING', 'CANCELLED']],
  ['RECEPTIONIST', null, ['CANCELLED']],
  ['TECHNICIAN', 'me', ['DIAGNOSING']],
  ['TECHNICIAN', 'someone else', []],
  ['CUSTOMER', null, []],
] as const)(
  'AC-10 from RECEIVED, %s (assigned: %s) may go to %j',
  (role, technicianUserId, expected) => {
    const order = { status: 'RECEIVED' as const, technicianUserId };

    expect(allowedStatuses(actor(role), order)).toEqual(expected);
  },
);

it.each(['COMPLETED', 'CANCELLED'] as const)(
  'AC-31 does not offer DELIVERED from %s while something is owed',
  (status) => {
    const order = { status, technicianUserId: null };

    expect(allowedStatuses(actor('OWNER'), order)).toContain('DELIVERED');
    expect(
      allowedStatuses(actor('OWNER'), order, { owing: true }),
    ).not.toContain('DELIVERED');
  },
);
