import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentActor, type Actor } from '../actor.js';
import { CustomersService } from './customers.service.js';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  search(@CurrentActor() actor: Actor, @Query('q') q?: unknown) {
    const term = typeof q === 'string' ? q.trim().slice(0, 100) : '';
    return this.customers.search(actor, term);
  }

  @Post(':id/access-link')
  issueLink(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.customers.issueAccessLink(actor, id);
  }
}
