import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AllocationListener } from '../inventory/allocation-listener.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UsersModule } from '../users/users.module.js';
import { AllocationNotifier } from './allocation-notifier.js';

// Global, so `inventory` gets the implementation of its port without importing this
// module, which would close a cycle. Without it the app does not start.
@Global()
@Module({
  imports: [DatabaseModule, UsersModule, NotificationsModule],
  providers: [{ provide: AllocationListener, useClass: AllocationNotifier }],
  exports: [AllocationListener],
})
export class AllocationNotifierModule {}
