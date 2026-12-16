import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ApprovedQuotationsModule } from '../quotations/approved-quotations.module.js';
import { OutstandingBalance } from '../work-orders/outstanding-balance.js';
import { BalanceService } from './balance.service.js';

// Global, so `work-orders` gets the implementation of its port without importing this
// module, which would close a cycle. Without it the app does not start.
@Global()
@Module({
  imports: [DatabaseModule, ApprovedQuotationsModule, InventoryModule],
  providers: [
    BalanceService,
    { provide: OutstandingBalance, useExisting: BalanceService },
  ],
  exports: [OutstandingBalance, BalanceService],
})
export class OutstandingBalanceModule {}
