import {
  Controller,
  Get,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  SpikeSetLocalService,
  type ShopRowsSeen,
  type UnscopedView,
} from './spike-set-local.service.js';
import { Public } from '../actor.js';
import { SpikeSecretGuard } from './spike-secret.guard.js';

@Public({ allowAnyOrigin: true })
@Controller('spike/set-local')
@UseGuards(SpikeSecretGuard)
export class SpikeSetLocalController {
  constructor(private readonly experiment: SpikeSetLocalService) {}

  @Post('seed')
  async seed(
    @Query('shop', new ParseUUIDPipe()) shopId: string,
  ): Promise<{ ok: true }> {
    await this.experiment.seed(shopId);
    return { ok: true };
  }

  @Get('read')
  read(
    @Query('shop', new ParseUUIDPipe()) shopId: string,
  ): Promise<ShopRowsSeen> {
    return this.experiment.read(shopId);
  }

  @Get('unscoped')
  unscoped(): Promise<UnscopedView> {
    return this.experiment.unscoped();
  }
}
