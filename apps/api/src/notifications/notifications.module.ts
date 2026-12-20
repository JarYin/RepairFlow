import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { ContactTasksService } from './contact-tasks.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, ContactTasksService],
  exports: [NotificationsService, ContactTasksService],
})
export class NotificationsModule {}
