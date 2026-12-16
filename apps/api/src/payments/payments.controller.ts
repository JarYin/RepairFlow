import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  recordPaymentRequestSchema,
  type RecordPaymentRequest,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { IdempotencyKey } from '../idempotency-key.js';
import { ZodPipe } from '../validation.js';
import { PaymentsService } from './payments.service.js';

// No route changes or deletes a Payment.
@Controller('work-orders/:id/payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  list(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.list(actor, id);
  }

  @Post()
  record(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(recordPaymentRequestSchema)) body: RecordPaymentRequest,
    @IdempotencyKey() key: string,
  ) {
    return this.payments.record(actor, id, body, key);
  }
}
