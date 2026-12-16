import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  sendQuotationRequestSchema,
  type SendQuotationRequest,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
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
}
