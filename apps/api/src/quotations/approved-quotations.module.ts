import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { ApprovedQuotationsService } from './approved-quotations.service.js';

@Module({
  imports: [DatabaseModule],
  providers: [ApprovedQuotationsService],
  exports: [ApprovedQuotationsService],
})
export class ApprovedQuotationsModule {}
