/** Stock the queue has just given a Work Order. */
export interface PartAllocation {
  workOrderId: string;
  partName: string;
  quantity: number;
  /** What its Part Request is still waiting for. */
  stillQueued: number;
}

/**
 * Told of every allocation from the queue, in the transaction that made it, so that
 * a failure here also undoes the stock movement.
 *
 * `work-orders` implements it, in a global module, because who should hear of it is
 * the Work Order's business and `inventory` cannot call that module
 * (docs/architecture.md).
 */
export abstract class AllocationListener {
  abstract partAllocated(allocation: PartAllocation): Promise<void>;
}
