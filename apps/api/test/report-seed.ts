import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import type { TestShop } from './support.js';

// Rows for the reports, written straight to the database so that they can be dated in
// the past and be in whatever state a test asks for.

interface Seeded {
  status: string;
  technicianId?: string;
  promisedDate?: string;
  /** Status History, oldest first. */
  history?: [to: string, at: string][];
}

/** `admin` is read on each call, so a client connected in beforeAll will do. */
export function reportSeed(admin: () => Client) {
  let lastNumber = 1000;

  /** A Work Order written straight to the database, in whatever state is asked for. */
  async function workOrder(shop: TestShop, seeded: Seeded): Promise<string> {
    const customerId = randomUUID();
    const deviceId = randomUUID();
    const id = randomUUID();
    await admin().query(
      `INSERT INTO customers (shop_id, id, name) VALUES ($1, $2, 'ลูกค้า')`,
      [shop.id, customerId],
    );
    await admin().query(
      `INSERT INTO devices (shop_id, id, customer_id, model)
       VALUES ($1, $2, $3, 'iPhone 13')`,
      [shop.id, deviceId, customerId],
    );
    await admin().query(
      `INSERT INTO work_orders (shop_id, id, number, device_id, status,
         problem_description, technician_user_id, promised_date,
         created_by_user_id, cancellation_reason)
       VALUES ($1, $2, $3, $4, $5::work_order_status, 'จอแตก', $6, $7, $8,
         CASE WHEN $5::text = 'CANCELLED' THEN 'ลูกค้าไม่ซ่อม' END)`,
      [
        shop.id,
        id,
        (lastNumber += 1),
        deviceId,
        seeded.status,
        seeded.technicianId ?? null,
        seeded.promisedDate ?? null,
        shop.ownerId,
      ],
    );
    let from: string | null = null;
    for (const [to, at] of seeded.history ?? []) {
      await admin().query(
        `INSERT INTO status_history (shop_id, work_order_id, from_status, to_status,
           changed_by_user_id, changed_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [shop.id, id, from, to, shop.ownerId, at],
      );
      from = to;
    }
    return id;
  }

  const payment = (
    shop: TestShop,
    workOrderId: string,
    amountSatang: number,
    receivedAt: string,
  ) =>
    admin().query(
      `INSERT INTO payments (shop_id, work_order_id, amount_satang, method,
         received_by_user_id, received_at)
       VALUES ($1, $2, $3, 'CASH', $4, $5)`,
      [shop.id, workOrderId, amountSatang, shop.ownerId, receivedAt],
    );

  async function part(shop: TestShop): Promise<string> {
    const id = randomUUID();
    await admin().query(
      `INSERT INTO parts (shop_id, id, name, unit_cost_satang, unit_price_satang)
       VALUES ($1, $2, $3, 1, 2)`,
      [shop.id, id, `จอ ${id}`],
    );
    return id;
  }

  /**
   * A Stock Movement, written off the shelf whatever its reason so that it needs no
   * Work Order or Reservation. A report reads only its type, reason, cost and time. The
   * shape the app writes for Repair Damage is covered in reports.integration-spec.ts.
   */
  const movement = (
    shop: TestShop,
    partId: string,
    {
      type = 'MARK_DEFECTIVE',
      reason = 'REPAIR_DAMAGE' as string | null,
      quantity = 1,
      unitCostSatang = 1,
      at,
    }: {
      type?: 'MARK_DEFECTIVE' | 'RECEIPT';
      reason?: string | null;
      quantity?: number;
      unitCostSatang?: number;
      at: string;
    },
  ) =>
    admin().query(
      `INSERT INTO stock_movements (shop_id, part_id, movement_type, from_bucket,
         to_bucket, quantity, unit_cost_satang, defect_reason, actor_user_id,
         created_at)
       VALUES ($1, $2, $3, $4, 'QUARANTINE', $5, $6, $7, $8, $9)`,
      [
        shop.id,
        partId,
        type,
        type === 'RECEIPT' ? 'EXTERNAL' : 'AVAILABLE',
        quantity,
        unitCostSatang,
        reason,
        shop.ownerId,
        at,
      ],
    );

  const setTimezone = (shop: TestShop, timezone: string) =>
    admin().query('UPDATE shops SET timezone = $2 WHERE id = $1', [
      shop.id,
      timezone,
    ]);

  return { workOrder, payment, part, movement, setTimezone };
}
