import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  inviteUserRequestSchema,
  updateUserRequestSchema,
  type InviteUserRequest,
  type UpdateUserRequest,
} from '@repairflow/contracts';
import { CurrentActor, forbidUnless, type Actor } from '../actor.js';
import { ZodPipe } from '../validation.js';
import { canListTechnicians } from './users.policy.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@CurrentActor() actor: Actor) {
    return this.users.listStaff(actor);
  }

  @Get('technicians')
  technicians(@CurrentActor() actor: Actor) {
    forbidUnless(canListTechnicians(actor.role));
    return this.users.activeTechnicians();
  }

  @Post()
  invite(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(inviteUserRequestSchema)) body: InviteUserRequest,
  ) {
    return this.users.invite(actor, body);
  }

  @Patch(':id')
  update(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateUserRequestSchema)) body: UpdateUserRequest,
  ) {
    return this.users.update(actor, id, body);
  }

  @Post(':id/access-link')
  issueLink(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.users.issueLink(actor, id);
  }
}
