import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  createPartRequestSchema,
  partListQuerySchema,
  receiveStockRequestSchema,
  stockActionRequestSchema,
  updatePartRequestSchema,
  type CreatePartRequest,
  type PartListQuery,
  type ReceiveStockRequest,
  type StockActionRequest,
  type UpdatePartRequest,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { IdempotencyKey } from '../idempotency-key.js';
import { ZodPipe } from '../validation.js';
import { InventoryService } from './inventory.service.js';

@Controller('parts')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  list(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(partListQuerySchema)) query: PartListQuery,
  ) {
    return this.inventory.list(actor, query.q);
  }

  @Post()
  create(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(createPartRequestSchema)) body: CreatePartRequest,
  ) {
    return this.inventory.create(actor, body);
  }

  @Post(':id/receipts')
  receive(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(receiveStockRequestSchema)) body: ReceiveStockRequest,
    @IdempotencyKey() key: string,
  ) {
    return this.inventory.receive(actor, id, body, key);
  }

  @Post(':id/movements')
  act(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(stockActionRequestSchema)) body: StockActionRequest,
  ) {
    return this.inventory.act(actor, id, body);
  }

  @Patch(':id')
  update(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updatePartRequestSchema)) body: UpdatePartRequest,
  ) {
    return this.inventory.update(actor, id, body);
  }
}
