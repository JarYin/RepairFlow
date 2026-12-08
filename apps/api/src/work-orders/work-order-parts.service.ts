import { Injectable } from '@nestjs/common';
import type { IssuePartsRequest, WorkOrderParts } from '@repairflow/contracts';
import { forbidUnless, type Actor } from '../actor.js';
import { IdempotencyService } from '../database/idempotency.service.js';
import { apiError } from '../errors.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { canIssueParts, canViewWorkOrders } from './work-orders.policy.js';
import { WorkOrdersService } from './work-orders.service.js';

/**
 * The Parts of one Work Order. They are here, not in `inventory`, because who may
 * move them depends on the Work Order's status and Technician.
 */
@Injectable()
export class WorkOrderPartsService {
  constructor(
    private readonly workOrders: WorkOrdersService,
    private readonly inventory: InventoryService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async list(actor: Actor, workOrderId: string): Promise<WorkOrderParts> {
    forbidUnless(canViewWorkOrders(actor));
    await this.workOrders.find(workOrderId);
    return this.inventory.forWorkOrder(workOrderId);
  }

  async issue(
    actor: Actor,
    workOrderId: string,
    request: IssuePartsRequest,
    idempotencyKey: string,
  ): Promise<WorkOrderParts> {
    // Without a lock, which must not come before the key's. A stored answer skips
    // the work below, so this is also the check for it.
    forbidUnless(canIssueParts(actor, await this.workOrders.find(workOrderId)));
    return this.idempotency.run(
      {
        operation: 'ISSUE',
        key: idempotencyKey,
        actorUserId: actor.userId,
        input: { workOrderId, ...request },
        responseStatus: 201,
      },
      async () => {
        // Locked until commit, so the status and the Technician cannot change under
        // the Issue.
        const order = await this.workOrders.find(workOrderId, { lock: true });
        forbidUnless(canIssueParts(actor, order));
        if (order.status !== 'IN_PROGRESS') {
          throw apiError(
            409,
            'NOT_IN_PROGRESS',
            'เบิกอะไหล่ได้เมื่องานเป็น IN_PROGRESS เท่านั้น',
          );
        }
        await this.inventory.issue(actor.userId, workOrderId, request.lines);
        return this.inventory.forWorkOrder(workOrderId);
      },
    );
  }
}
