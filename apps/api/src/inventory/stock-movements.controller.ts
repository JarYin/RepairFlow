import { Controller, Get, Query } from '@nestjs/common';
import {
  stockMovementListQuerySchema,
  type StockMovementListQuery,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { ZodPipe } from '../validation.js';
import { InventoryService } from './inventory.service.js';

@Controller('stock-movements')
export class StockMovementsController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  list(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(stockMovementListQuerySchema))
    query: StockMovementListQuery,
  ) {
    return this.inventory.movements(actor, query);
  }
}
