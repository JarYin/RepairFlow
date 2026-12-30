import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { HealthModule } from './health/health.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { QuotationsModule } from './quotations/quotations.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { SpikeModule } from './spike/spike.module.js';
import { UsersModule } from './users/users.module.js';
import { WorkOrdersModule } from './work-orders/work-orders.module.js';

// Without the flag the module is not imported, so none of its routes exist.
const spikeModules = process.env.SPIKE_ENABLED === 'true' ? [SpikeModule] : [];

@Module({
  imports: [
    AuthModule,
    UsersModule,
    CustomersModule,
    WorkOrdersModule,
    InventoryModule,
    NotificationsModule,
    QuotationsModule,
    PaymentsModule,
    ReportsModule,
    HealthModule,
    ...spikeModules,
  ],
})
export class AppModule {}
