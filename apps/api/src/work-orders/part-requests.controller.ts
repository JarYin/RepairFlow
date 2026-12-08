import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  moveInQueueRequestSchema,
  type MoveInQueueRequest,
  type QueuedPartRequest,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { PartQueueService } from '../inventory/part-queue.service.js';
import { ZodPipe } from '../validation.js';
import { WorkOrdersService } from './work-orders.service.js';

// Here and not in `inventory`, because the queue shows Work Order numbers and
// `inventory` cannot call this module (docs/architecture.md).
@Controller('part-requests')
export class PartRequestsController {
  constructor(
    private readonly queue: PartQueueService,
    private readonly workOrders: WorkOrdersService,
  ) {}

  @Get()
  async list(@CurrentActor() actor: Actor): Promise<QueuedPartRequest[]> {
    const entries = await this.queue.list(actor);
    const numbers = await this.workOrders.numbers(
      entries.map((entry) => entry.workOrderId),
    );
    return entries.map(({ workOrderId, ...entry }) => ({
      ...entry,
      workOrder: { id: workOrderId, number: numbers.get(workOrderId)! },
    }));
  }

  @Post(':id/move')
  @HttpCode(204)
  move(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(moveInQueueRequestSchema)) body: MoveInQueueRequest,
  ) {
    return this.queue.move(actor, id, body);
  }
}
