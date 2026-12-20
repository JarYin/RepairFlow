import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  portalWorkOrderListQuerySchema,
  type PortalWorkOrderListQuery,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { ZodPipe } from '../validation.js';
import { WorkOrdersService } from './work-orders.service.js';

// The Customer's own Work Orders. Apart from `work-orders` so that no route that the
// staff use can be reached by a Customer, and none of these by staff.
@Controller('portal/work-orders')
export class PortalWorkOrdersController {
  constructor(private readonly workOrders: WorkOrdersService) {}

  @Get()
  list(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(portalWorkOrderListQuerySchema))
    query: PortalWorkOrderListQuery,
  ) {
    return this.workOrders.listOwn(actor, query);
  }

  @Get(':id')
  detail(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.workOrders.detailOwn(actor, id);
  }
}
