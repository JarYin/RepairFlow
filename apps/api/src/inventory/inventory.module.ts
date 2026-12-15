import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { UsersModule } from '../users/users.module.js';
import { InventoryController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';
import { PartQueueService } from './part-queue.service.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { StockMovementsController } from './stock-movements.controller.js';

@Module({
  imports: [DatabaseModule, AuditLogsModule, UsersModule],
  controllers: [InventoryController, StockMovementsController],
  providers: [InventoryService, StockLedgerService, PartQueueService],
  exports: [InventoryService, PartQueueService],
})
export class InventoryModule {}
