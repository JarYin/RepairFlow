import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  issuePartsRequestSchema,
  markPartsDefectiveRequestSchema,
  returnPartsRequestSchema,
  type IssuePartsRequest,
  type MarkPartsDefectiveRequest,
  type ReturnPartsRequest,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { IdempotencyKey } from '../idempotency-key.js';
import { RetryOnDeadlock } from '../retry-on-deadlock.js';
import { ZodPipe } from '../validation.js';
import { WorkOrderPartsService } from './work-order-parts.service.js';

@Controller('work-orders/:id/parts')
export class WorkOrderPartsController {
  constructor(private readonly parts: WorkOrderPartsService) {}

  @Get()
  list(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.parts.list(actor, id);
  }

  @Post('issues')
  @RetryOnDeadlock()
  issue(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(issuePartsRequestSchema)) body: IssuePartsRequest,
    @IdempotencyKey() key: string,
  ) {
    return this.parts.issue(actor, id, body, key);
  }

  @Post('returns')
  @RetryOnDeadlock()
  returnUnused(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(returnPartsRequestSchema)) body: ReturnPartsRequest,
  ) {
    return this.parts.returnUnused(actor, id, body);
  }

  @Post('defects')
  @RetryOnDeadlock()
  markDefective(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(markPartsDefectiveRequestSchema))
    body: MarkPartsDefectiveRequest,
  ) {
    return this.parts.markDefective(actor, id, body);
  }
}
