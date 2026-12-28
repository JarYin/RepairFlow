import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UsersModule } from '../users/users.module.js';
import { AllocationNotifierModule } from './allocation-notifier.module.js';
import { BlobStore, createBlobStore } from './blob-store.js';
import { CompletionNotice } from './completion-notice.js';
import { CustomerContactController } from './customer-contact.controller.js';
import { CustomerContactService } from './customer-contact.service.js';
import { ImagesService } from './images.service.js';
import { PartRequestsController } from './part-requests.controller.js';
import { PortalWorkOrdersController } from './portal-work-orders.controller.js';
import { WorkOrderPartsController } from './work-order-parts.controller.js';
import { WorkOrderPartsService } from './work-order-parts.service.js';
import { WorkOrdersController } from './work-orders.controller.js';
import { WorkOrdersService } from './work-orders.service.js';

@Module({
  imports: [
    DatabaseModule,
    CustomersModule,
    UsersModule,
    AuditLogsModule,
    AllocationNotifierModule,
    InventoryModule,
    NotificationsModule,
  ],
  controllers: [
    WorkOrdersController,
    PartRequestsController,
    WorkOrderPartsController,
    CustomerContactController,
    PortalWorkOrdersController,
  ],
  providers: [
    { provide: BlobStore, useFactory: createBlobStore },
    WorkOrdersService,
    ImagesService,
    WorkOrderPartsService,
    CompletionNotice,
    CustomerContactService,
  ],
  exports: [WorkOrdersService],
})
export class WorkOrdersModule {}
