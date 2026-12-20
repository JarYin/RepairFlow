import { Injectable } from '@nestjs/common';
import type {
  IssuePartsRequest,
  MarkPartsDefectiveRequest,
  ReturnPartsRequest,
  WorkOrderParts,
  WorkOrderStatus,
} from '@repairflow/contracts';
import { forbidUnless, type Actor } from '../actor.js';
import { IdempotencyService } from '../database/idempotency.service.js';
import { apiError } from '../errors.js';
import { InventoryService } from '../inventory/inventory.service.js';
import {
  canIssueParts,
  canTakeBackParts,
  canViewWorkOrders,
} from './work-orders.policy.js';
import { WorkOrdersService } from './work-orders.service.js';

const TAKE_BACK_STATUSES: WorkOrderStatus[] = [
  'IN_PROGRESS',
  'WAITING_FOR_PARTS',
  'CANCELLED',
];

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
    // the work below, so this is also the check for it. A Customer is turned away
    // before the lookup, so the answer does not say whether the Work Order exists.
    forbidUnless(canViewWorkOrders(actor));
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

  async returnUnused(
    actor: Actor,
    workOrderId: string,
    request: ReturnPartsRequest,
  ): Promise<WorkOrderParts> {
    await this.takingBack(actor, workOrderId);
    await this.inventory.returnFromWorkOrder(
      actor.userId,
      workOrderId,
      request,
    );
    return this.inventory.forWorkOrder(workOrderId);
  }

  async markDefective(
    actor: Actor,
    workOrderId: string,
    request: MarkPartsDefectiveRequest,
  ): Promise<WorkOrderParts> {
    const order = await this.takingBack(actor, workOrderId);
    if (request.needsReplacement && order.status === 'CANCELLED') {
      throw apiError(
        409,
        'NO_REPLACEMENT_WHEN_CANCELLED',
        'งานที่ยกเลิกแล้วขอชิ้นทดแทนไม่ได้',
      );
    }
    await this.inventory.markDefectiveInWork(
      actor.userId,
      workOrderId,
      request,
    );
    return this.inventory.forWorkOrder(workOrderId);
  }

  /**
   * The Work Order that issued Parts are coming back out of, locked until commit so
   * that its status and Technician cannot change under the movement.
   */
  private async takingBack(actor: Actor, workOrderId: string) {
    forbidUnless(canViewWorkOrders(actor));
    const order = await this.workOrders.find(workOrderId, { lock: true });
    forbidUnless(canTakeBackParts(actor, order));
    // CANCELLED too: what a cancelled repair was issued still has to come back.
    if (!TAKE_BACK_STATUSES.includes(order.status)) {
      throw apiError(
        409,
        'PARTS_NOT_RETURNABLE',
        'คืนหรือแจ้งอะไหล่เสียได้เมื่องานเป็น IN_PROGRESS, WAITING_FOR_PARTS หรือ CANCELLED เท่านั้น',
      );
    }
    return order;
  }
}
