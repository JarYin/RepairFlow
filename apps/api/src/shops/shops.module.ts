import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { ShopsService } from './shops.service.js';

@Module({
  imports: [DatabaseModule],
  providers: [ShopsService],
  exports: [ShopsService],
})
export class ShopsModule {}
