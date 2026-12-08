import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  assignTechnicianRequestSchema,
  changeStatusRequestSchema,
  createWorkOrderRequestSchema,
  repairNotesRequestSchema,
  workOrderListQuerySchema,
  type ChangeStatusRequest,
  type CreateWorkOrderRequest,
  type WorkOrderListQuery,
} from '@repairflow/contracts';
import type { Request, Response } from 'express';
import { CurrentActor, type Actor } from '../actor.js';
import { ZodPipe } from '../validation.js';
import { ImagesService } from './images.service.js';
import { WorkOrdersService } from './work-orders.service.js';

@Controller('work-orders')
export class WorkOrdersController {
  constructor(
    private readonly workOrders: WorkOrdersService,
    private readonly images: ImagesService,
  ) {}

  @Get()
  list(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(workOrderListQuerySchema)) query: WorkOrderListQuery,
  ) {
    return this.workOrders.list(actor, query);
  }

  @Post()
  open(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(createWorkOrderRequestSchema))
    body: CreateWorkOrderRequest,
  ) {
    return this.workOrders.open(actor, body);
  }

  @Get(':id')
  detail(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.workOrders.detail(actor, id);
  }

  @Post(':id/status')
  @HttpCode(200)
  changeStatus(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(changeStatusRequestSchema)) body: ChangeStatusRequest,
  ) {
    return this.workOrders.changeStatus(actor, id, body);
  }

  @Put(':id/technician')
  assign(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(assignTechnicianRequestSchema))
    body: { technicianUserId: string | null },
  ) {
    return this.workOrders.assignTechnician(actor, id, body.technicianUserId);
  }

  @Put(':id/repair-notes')
  repairNotes(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(repairNotesRequestSchema)) body: { repairNotes: string },
  ) {
    return this.workOrders.setRepairNotes(actor, id, body.repairNotes);
  }

  // The body is the image itself. configureApp reads it, up to the size limit.
  @Post(':id/images')
  addImage(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: Request,
  ) {
    return this.images.add(actor, id, request.body);
  }

  @Get(':id/images/:imageId')
  async image(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { bytes, contentType } = await this.images.read(actor, id, imageId);
    response.set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    });
    return new StreamableFile(bytes, { type: contentType });
  }
}
