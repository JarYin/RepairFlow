import type { INestApplication } from '@nestjs/common';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../src/database/database.service.js';

// For making two transactions meet in a chosen order, not by chance.

/** Does `work` in a transaction that stays open, with its locks, until `commit`. */
export async function holdOpen<T>(
  app: INestApplication<App>,
  shopId: string,
  work: () => Promise<T>,
) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let report!: (result: T) => void;
  const worked = new Promise<T>((resolve) => (report = resolve));
  const done = app
    .get(DatabaseService)
    .runInShopTransaction(shopId, async () => {
      report(await work());
      await released;
    });
  const result = await Promise.race([worked, done.then(() => worked)]);
  return {
    result,
    commit: () => {
      release();
      return done;
    },
  };
}

/** Until some other transaction is waiting for a lock on the stock levels. */
export const untilStockIsAwaited = (admin: Client) =>
  vi.waitFor(
    async () => {
      const { rowCount } = await admin.query(
        `SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND query LIKE '%stock_levels%'`,
      );
      expect(rowCount).toBeGreaterThan(0);
    },
    { timeout: 4000 },
  );
