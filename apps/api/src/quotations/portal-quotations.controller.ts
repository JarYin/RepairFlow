import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentActor, type Actor } from '../actor.js';
import { IdempotencyKey } from '../idempotency-key.js';
import { RetryOnDeadlock } from '../retry-on-deadlock.js';
import { QuotationsService } from './quotations.service.js';

// A Customer's own Quotations and their answer (AC-13). The Work Order is theirs or it
// is 404. Apart from the staff's routes, which record an answer for the Customer.
@Controller('portal/work-orders/:id/quotations')
export class PortalQuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Get()
  list(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.quotations.listOwn(actor, id);
  }

  @Post(':quotationId/approval')
  @RetryOnDeadlock()
  approve(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('quotationId', ParseUUIDPipe) quotationId: string,
    @IdempotencyKey() key: string,
  ) {
    return this.quotations.approveOwn(actor, id, quotationId, key);
  }

  @Post(':quotationId/rejection')
  @HttpCode(200)
  @RetryOnDeadlock()
  reject(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('quotationId', ParseUUIDPipe) quotationId: string,
  ) {
    return this.quotations.rejectOwn(actor, id, quotationId);
  }
}
