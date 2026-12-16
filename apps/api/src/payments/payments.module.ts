import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { UsersModule } from '../users/users.module.js';
import { WorkOrdersModule } from '../work-orders/work-orders.module.js';
import { OutstandingBalanceModule } from './outstanding-balance.module.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

/** Payment and Outstanding Balance. */
@Module({
  imports: [
    DatabaseModule,
    AuditLogsModule,
    UsersModule,
    WorkOrdersModule,
    OutstandingBalanceModule,
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService],
})
export class PaymentsModule {}
