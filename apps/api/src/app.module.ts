import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module.js';
import { SpikeModule } from './spike/spike.module.js';

// Without the flag the module is not imported, so none of its routes exist.
const spikeModules = process.env.SPIKE_ENABLED === 'true' ? [SpikeModule] : [];

@Module({
  imports: [HealthModule, ...spikeModules],
})
export class AppModule {}
