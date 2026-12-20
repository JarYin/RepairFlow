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
  closeContactTaskRequestSchema,
  type CloseContactTaskRequest,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { ZodPipe } from '../validation.js';
import { CustomerContactService } from './customer-contact.service.js';

// No route opens a Task: the change to COMPLETED does. None changes or deletes one.
@Controller('work-orders/:id/contact-tasks')
export class CustomerContactController {
  constructor(private readonly contact: CustomerContactService) {}

  @Get()
  list(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.contact.list(actor, id);
  }

  @Post(':taskId/close')
  @HttpCode(200)
  close(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body(new ZodPipe(closeContactTaskRequestSchema))
    body: CloseContactTaskRequest,
  ) {
    return this.contact.close(actor, id, taskId, body);
  }
}
