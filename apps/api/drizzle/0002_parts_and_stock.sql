-- Sprint 3 inventory schema (docs/erd.md, Inventory). Hand-written for the same reasons
-- as 0001. quotation_item_id, and the rule that a Reservation or Part Request comes
-- from a Quotation or replaces a defective Part, arrive with Quotations in Sprint 4.

CREATE TYPE stock_bucket AS ENUM (
  'AVAILABLE', 'RESERVED', 'QUARANTINE', 'DEFECTIVE', 'AT_VENDOR', 'WORK_ORDER',
  'EXTERNAL'
);
--> statement-breakpoint
CREATE TYPE movement_type AS ENUM (
  'RECEIPT', 'RESERVE', 'RELEASE', 'ISSUE', 'RETURN_UNUSED', 'MARK_DEFECTIVE',
  'INSPECT_PASS', 'INSPECT_FAIL', 'VENDOR_SEND', 'VENDOR_RESOLVE', 'SCRAP',
  'COUNT_ADJUST'
);
--> statement-breakpoint
CREATE TYPE defect_reason AS ENUM ('STORE_DAMAGE', 'REPAIR_DAMAGE', 'DOA');
--> statement-breakpoint
CREATE TYPE vendor_action AS ENUM ('RETURN', 'REPAIR', 'REPLACED', 'REPAIRED', 'CREDIT');
--> statement-breakpoint
CREATE TYPE part_request_status AS ENUM ('QUEUED', 'FULFILLED', 'CANCELLED');
--> statement-breakpoint

CREATE TABLE parts (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  unit_cost_satang integer NOT NULL CHECK (unit_cost_satang >= 0),
  unit_price_satang integer NOT NULL CHECK (unit_price_satang >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX parts_name_in_shop ON parts (shop_id, lower(name));
--> statement-breakpoint

-- One row per Part, created with it.
CREATE TABLE stock_levels (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  part_id uuid NOT NULL,
  available integer NOT NULL DEFAULT 0 CHECK (available >= 0),
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  quarantine integer NOT NULL DEFAULT 0 CHECK (quarantine >= 0),
  defective integer NOT NULL DEFAULT 0 CHECK (defective >= 0),
  at_vendor integer NOT NULL DEFAULT 0 CHECK (at_vendor >= 0),
  PRIMARY KEY (shop_id, part_id),
  FOREIGN KEY (shop_id, part_id) REFERENCES parts (shop_id, id)
);
--> statement-breakpoint

-- Only the part of a request that stock could not cover.
CREATE TABLE part_requests (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  work_order_id uuid NOT NULL,
  part_id uuid NOT NULL,
  replaces_movement_id uuid,
  quantity integer NOT NULL CHECK (quantity > 0),
  allocated_quantity integer NOT NULL DEFAULT 0 CHECK (allocated_quantity >= 0),
  queue_position bigint NOT NULL,
  status part_request_status NOT NULL DEFAULT 'QUEUED',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, id),
  CHECK (allocated_quantity <= quantity),
  FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
  FOREIGN KEY (shop_id, part_id) REFERENCES parts (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE reservations (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  work_order_id uuid NOT NULL,
  part_id uuid NOT NULL,
  replaces_movement_id uuid,
  part_request_id uuid,
  quantity integer NOT NULL CHECK (quantity > 0),
  issued_quantity integer NOT NULL DEFAULT 0 CHECK (issued_quantity >= 0),
  released_quantity integer NOT NULL DEFAULT 0 CHECK (released_quantity >= 0),
  returned_quantity integer NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, id),
  CHECK (issued_quantity + released_quantity <= quantity),
  CHECK (returned_quantity <= issued_quantity),
  FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
  FOREIGN KEY (shop_id, part_id) REFERENCES parts (shop_id, id),
  FOREIGN KEY (shop_id, part_request_id) REFERENCES part_requests (shop_id, id)
);
--> statement-breakpoint

-- The record of every change to stock_levels. The app can add rows and read them, and
-- nothing else.
CREATE TABLE stock_movements (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  part_id uuid NOT NULL,
  movement_type movement_type NOT NULL,
  from_bucket stock_bucket NOT NULL,
  to_bucket stock_bucket NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_cost_satang integer CHECK (unit_cost_satang >= 0),
  work_order_id uuid,
  reservation_id uuid,
  defect_reason defect_reason,
  vendor_action vendor_action,
  reason text,
  actor_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, part_id) REFERENCES parts (shop_id, id),
  FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
  FOREIGN KEY (shop_id, reservation_id) REFERENCES reservations (shop_id, id),
  FOREIGN KEY (shop_id, actor_user_id) REFERENCES users (shop_id, id),
  -- A CHECK passes when its condition is NULL, so a column that must hold one of a list
  -- is also tested for NOT NULL.
  CONSTRAINT movement_shape CHECK (
    CASE movement_type
      WHEN 'RECEIPT' THEN
        from_bucket = 'EXTERNAL' AND to_bucket IN ('AVAILABLE', 'QUARANTINE')
        AND unit_cost_satang IS NOT NULL
      WHEN 'RESERVE' THEN
        from_bucket = 'AVAILABLE' AND to_bucket = 'RESERVED'
        AND work_order_id IS NOT NULL AND reservation_id IS NOT NULL
      WHEN 'RELEASE' THEN
        from_bucket = 'RESERVED' AND to_bucket = 'AVAILABLE'
        AND work_order_id IS NOT NULL AND reservation_id IS NOT NULL
      WHEN 'ISSUE' THEN
        from_bucket = 'RESERVED' AND to_bucket = 'WORK_ORDER'
        AND work_order_id IS NOT NULL AND reservation_id IS NOT NULL
        AND unit_cost_satang IS NOT NULL
      WHEN 'RETURN_UNUSED' THEN
        from_bucket = 'WORK_ORDER' AND to_bucket = 'AVAILABLE'
        AND work_order_id IS NOT NULL AND reservation_id IS NOT NULL
      WHEN 'MARK_DEFECTIVE' THEN
        from_bucket IN ('AVAILABLE', 'WORK_ORDER') AND to_bucket = 'QUARANTINE'
        AND defect_reason IS NOT NULL AND unit_cost_satang IS NOT NULL
        AND (from_bucket <> 'WORK_ORDER'
             OR (work_order_id IS NOT NULL AND reservation_id IS NOT NULL))
      WHEN 'INSPECT_PASS' THEN
        from_bucket = 'QUARANTINE' AND to_bucket = 'AVAILABLE'
      WHEN 'INSPECT_FAIL' THEN
        from_bucket = 'QUARANTINE' AND to_bucket = 'DEFECTIVE'
      WHEN 'VENDOR_SEND' THEN
        from_bucket = 'DEFECTIVE' AND to_bucket = 'AT_VENDOR'
        AND vendor_action IS NOT NULL AND vendor_action IN ('RETURN', 'REPAIR')
      -- A replacement or repair comes back to the shelf. A credit brings nothing back.
      WHEN 'VENDOR_RESOLVE' THEN
        from_bucket = 'AT_VENDOR' AND vendor_action IS NOT NULL
        AND ((to_bucket = 'AVAILABLE' AND vendor_action IN ('REPLACED', 'REPAIRED'))
             OR (to_bucket = 'EXTERNAL' AND vendor_action = 'CREDIT'))
      WHEN 'SCRAP' THEN
        from_bucket IN ('QUARANTINE', 'DEFECTIVE') AND to_bucket = 'EXTERNAL'
        AND reason IS NOT NULL
      WHEN 'COUNT_ADJUST' THEN
        ((from_bucket = 'EXTERNAL' AND to_bucket = 'AVAILABLE')
         OR (from_bucket = 'AVAILABLE' AND to_bucket = 'EXTERNAL'))
        AND reason IS NOT NULL
      ELSE false
    END
  )
);
--> statement-breakpoint

-- A replacement points back at the MARK_DEFECTIVE of the Part it replaces.
ALTER TABLE reservations ADD FOREIGN KEY (shop_id, replaces_movement_id)
  REFERENCES stock_movements (shop_id, id);
--> statement-breakpoint
ALTER TABLE part_requests ADD FOREIGN KEY (shop_id, replaces_movement_id)
  REFERENCES stock_movements (shop_id, id);
--> statement-breakpoint

CREATE INDEX ON part_requests (shop_id, part_id, queue_position) WHERE status = 'QUEUED';
--> statement-breakpoint
CREATE INDEX ON part_requests (shop_id, work_order_id);
--> statement-breakpoint
CREATE INDEX ON reservations (shop_id, work_order_id);
--> statement-breakpoint
CREATE INDEX ON stock_movements (shop_id, created_at);
--> statement-breakpoint
CREATE INDEX ON stock_movements (shop_id, part_id, created_at);
--> statement-breakpoint

DO $$
DECLARE
  shop_table text;
BEGIN
  FOREACH shop_table IN ARRAY ARRAY[
    'parts', 'stock_levels', 'part_requests', 'reservations', 'stock_movements'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', shop_table);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', shop_table);
    EXECUTE format(
      'CREATE POLICY shop_isolation ON %I TO app_tenant
         USING (shop_id = NULLIF(current_setting(''app.shop_id'', true), '''')::uuid)
         WITH CHECK (shop_id = NULLIF(current_setting(''app.shop_id'', true), '''')::uuid)',
      shop_table
    );
  END LOOP;
END
$$;
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE ON parts, stock_levels, part_requests, reservations
  TO app_tenant;
--> statement-breakpoint
GRANT SELECT, INSERT ON stock_movements TO app_tenant;
