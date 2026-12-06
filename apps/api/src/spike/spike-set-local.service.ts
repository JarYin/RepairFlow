import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { DatabaseService, PG_POOL } from '../database/database.service.js';

export interface ShopRowsSeen {
  shopIds: string[];
  count: number;
}

export interface UnscopedView {
  count: number;
  shopSetting: string | null;
  role: string;
  rolsuper: boolean;
  rolbypassrls: boolean;
  /** Whether DATABASE_URL names a Neon pooler host. Only the host name is looked at. */
  viaPooler: boolean;
}

// Neon's pooled hostnames carry "-pooler" (docs/architecture.md). Reading the URL here
// only to say yes or no, so the password never leaves the process.
function usesPoolerHost(): boolean {
  try {
    return new URL(process.env.DATABASE_URL ?? '').hostname.includes('-pooler');
  } catch {
    return false;
  }
}

/**
 * The SET LOCAL experiment (ticket 08). It runs the same code path the real modules
 * will use, so a pass here is a pass for them. It works on spike_shop_rows only, with
 * Shop ids the caller makes up, so no real Shop data is involved.
 */
@Injectable()
export class SpikeSetLocalService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(PG_POOL) private readonly pool: Pool,
  ) {}

  seed(shopId: string): Promise<void> {
    return this.database.runInShopTransaction(shopId, async () => {
      await this.database.tx.execute(
        sql`INSERT INTO spike_shop_rows (shop_id, note) VALUES (${shopId}, 'spike')`,
      );
    });
  }

  /** What a request for this Shop sees. Anything but its own id is a leak. */
  read(shopId: string): Promise<ShopRowsSeen> {
    return this.database.runInShopTransaction(shopId, async () => {
      const { rows } = await this.database.tx.execute<{ shop_id: string }>(
        sql`SELECT DISTINCT shop_id FROM spike_shop_rows ORDER BY shop_id`,
      );
      const { rows: counted } = await this.database.tx.execute<{
        count: string;
      }>(sql`SELECT count(*) AS count FROM spike_shop_rows`);
      return {
        shopIds: rows.map((row) => row.shop_id),
        count: Number(counted[0].count),
      };
    });
  }

  /**
   * A transaction that never sets a Shop, on a connection from the same pool the Shop
   * transactions use, so it may be a connection that has just served one. It must see
   * zero rows and no Shop value. It also reports who the database thinks this is, which
   * is how the experiment checks the role on Neon.
   */
  async unscoped(): Promise<UnscopedView> {
    const client = await this.pool.connect();
    let failure: unknown;
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{
        count: string;
        shop_setting: string | null;
        role: string;
        rolsuper: boolean;
        rolbypassrls: boolean;
      }>(`
        SELECT
          (SELECT count(*) FROM spike_shop_rows) AS count,
          -- '' is what a connection reports after SET LOCAL ended, and is not a leak.
          NULLIF(current_setting('app.shop_id', true), '') AS shop_setting,
          current_user AS role,
          r.rolsuper,
          r.rolbypassrls
        FROM pg_roles r
        WHERE r.rolname = current_user`);
      await client.query('COMMIT');
      const [row] = rows;
      return {
        count: Number(row.count),
        shopSetting: row.shop_setting,
        role: row.role,
        rolsuper: row.rolsuper,
        rolbypassrls: row.rolbypassrls,
        viaPooler: usesPoolerHost(),
      };
    } catch (error) {
      failure = error;
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      // Passing the error makes the pool discard a connection that may be broken.
      client.release(failure instanceof Error ? failure : undefined);
    }
  }
}
