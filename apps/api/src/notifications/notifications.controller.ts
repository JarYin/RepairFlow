import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  notificationListQuerySchema,
  type NotificationListQuery,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { ZodPipe } from '../validation.js';
import { NotificationsService } from './notifications.service.js';

// Every signed-in role has these routes. The service keeps each User to their own.
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(notificationListQuerySchema))
    query: NotificationListQuery,
  ) {
    return this.notifications.list(actor, query.page);
  }

  @Get('unread-count')
  unreadCount(@CurrentActor() actor: Actor) {
    return this.notifications.unreadCount(actor);
  }

  @Post(':id/read')
  @HttpCode(204)
  markRead(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(actor, id);
  }
}
