import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { SpikeBlobController } from './spike-blob.controller.js';
import { SpikeBlobStore } from './spike-blob-store.js';
import { SpikeController } from './spike.controller.js';
import { SpikeSetLocalController } from './spike-set-local.controller.js';
import { SpikeSetLocalService } from './spike-set-local.service.js';
import { SpikeSecretGuard } from './spike-secret.guard.js';
import { VercelSpikeBlobStore } from './vercel-spike-blob-store.js';

/**
 * Experiments that need the real production path: cookie through the Web proxy, cold
 * start, SET LOCAL through the pooler and, later, private Blob. Registered only when
 * SPIKE_ENABLED is set (see AppModule), and removed before Sprint 1 ends.
 *
 * Importing DatabaseModule means the API needs DATABASE_URL whenever the spike is on.
 */
@Module({
  imports: [DatabaseModule],
  controllers: [SpikeController, SpikeSetLocalController, SpikeBlobController],
  providers: [
    SpikeSecretGuard,
    SpikeSetLocalService,
    { provide: SpikeBlobStore, useClass: VercelSpikeBlobStore },
  ],
})
export class SpikeModule {}
