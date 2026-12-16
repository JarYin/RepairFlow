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
  recordAnswerRequestSchema,
  sendQuotationRequestSchema,
  type RecordAnswerRequest,
  type SendQuotationRequest,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { IdempotencyKey } from '../idempotency-key.js';
import { RetryOnDeadlock } from '../retry-on-deadlock.js';
import { ZodPipe } from '../validation.js';
import { QuotationsService } from './quotations.service.js';

// No route changes or deletes one: a change is a new Quotation (AC-12).
@Controller('work-orders/:id/quotations')
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Get()
  list(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.list(actor, id);
  }

  @Post()
  send(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(sendQuotationRequestSchema)) body: SendQuotationRequest,
  ) {
    return this.quotations.send(actor, id, body);
  }

  @Post(':quotationId/approval')
  @RetryOnDeadlock()
  approve(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('quotationId', ParseUUIDPipe) quotationId: string,
    @Body(new ZodPipe(recordAnswerRequestSchema)) body: RecordAnswerRequest,
    @IdempotencyKey() key: string,
  ) {
    return this.quotations.approve(actor, id, quotationId, body.channel, key);
  }

  @Post(':quotationId/rejection')
  @HttpCode(200)
  @RetryOnDeadlock()
  reject(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('quotationId', ParseUUIDPipe) quotationId: string,
    @Body(new ZodPipe(recordAnswerRequestSchema)) body: RecordAnswerRequest,
  ) {
    return this.quotations.reject(actor, id, quotationId, body.channel);
  }
}
