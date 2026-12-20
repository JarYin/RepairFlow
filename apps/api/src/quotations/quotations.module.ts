import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UsersModule } from '../users/users.module.js';
import { WorkOrdersModule } from '../work-orders/work-orders.module.js';
import { PortalQuotationsController } from './portal-quotations.controller.js';
import { QuotationsController } from './quotations.controller.js';
import { QuotationsService } from './quotations.service.js';

/** Quotation and Approval. */
@Module({
  imports: [
    DatabaseModule,
    AuditLogsModule,
    CustomersModule,
    UsersModule,
    NotificationsModule,
    InventoryModule,
    WorkOrdersModule,
  ],
  controllers: [QuotationsController, PortalQuotationsController],
  providers: [QuotationsService],
})
export class QuotationsModule {}
