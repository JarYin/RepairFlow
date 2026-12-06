import { Module } from '@nestjs/common';
import { SpikeController } from './spike.controller.js';
import { SpikeSecretGuard } from './spike-secret.guard.js';

/**
 * Experiments that need the real production path: cookie through the Web proxy, cold
 * start and, later, SET LOCAL and private Blob. Registered only when SPIKE_ENABLED is
 * set (see AppModule), and removed before Sprint 1 ends.
 */
@Module({
  controllers: [SpikeController],
  providers: [SpikeSecretGuard],
})
export class SpikeModule {}
