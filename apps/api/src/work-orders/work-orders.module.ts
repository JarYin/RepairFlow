import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { UsersModule } from '../users/users.module.js';
import { AllocationNotifierModule } from './allocation-notifier.module.js';
import { BlobStore, createBlobStore } from './blob-store.js';
import { ImagesService } from './images.service.js';
import { PartRequestsController } from './part-requests.controller.js';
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
  ],
  controllers: [WorkOrdersController, PartRequestsController],
  providers: [
    { provide: BlobStore, useFactory: createBlobStore },
    WorkOrdersService,
    ImagesService,
  ],
})
export class WorkOrdersModule {}
