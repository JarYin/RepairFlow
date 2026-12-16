/**
 * The Work Order to work it out for. A cancellation reason marks a cancelled repair,
 * which its status stops saying once the Device has gone back.
 */
export interface Owing {
  id: string;
  cancellationReason: string | null;
}

/**
 * What a Work Order still owes the Shop, in satang. Below zero when a cancelled one
 * was paid more than it is charged.
 *
 * `payments` implements it, in a global module, because money is that module's
 * business and `work-orders` cannot call it (docs/architecture.md). The caller holds
 * the Work Order's lock when the answer decides something.
 */
export abstract class OutstandingBalance {
  abstract of(order: Owing): Promise<number>;
}
