-- Sprint 4 schema (docs/erd.md, Quotation, Approval and Payment). Hand-written for the
-- same reasons as 0001. Also ties each Reservation and Part Request to where it came
-- from, which 0002 left for Quotations.
--
-- The new CHECK on reservations and part_requests is validated against the rows already
-- there. Production has none before this migration, because no route could reserve.
-- If it ever does, this migration fails and nothing is deployed.

CREATE TYPE quotation_status AS ENUM (
  'DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'SUPERSEDED'
);
--> statement-breakpoint
CREATE TYPE quotation_item_kind AS ENUM ('LABOR', 'PART');
--> statement-breakpoint
CREATE TYPE decision_channel AS ENUM ('PORTAL', 'PHONE', 'WALK_IN', 'OTHER');
--> statement-breakpoint
CREATE TYPE payment_method AS ENUM ('CASH', 'BANK_TRANSFER', 'CARD', 'OTHER');
--> statement-breakpoint
CREATE TYPE contact_task_status AS ENUM ('OPEN', 'DONE');
--> statement-breakpoint

CREATE TABLE quotations (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  work_order_id uuid NOT NULL,
  status quotation_status NOT NULL DEFAULT 'SENT',
  superseded_by_quotation_id uuid,
  total_satang integer NOT NULL CHECK (total_satang > 0),
  sent_at timestamptz,
  expires_at timestamptz,
  rejected_at timestamptz,
  rejected_recorded_by_user_id uuid,
  rejection_channel decision_channel,
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (shop_id, id),
  CHECK (status = 'DRAFT' OR (sent_at IS NOT NULL AND expires_at IS NOT NULL)),
  -- A staff member records a rejection made outside the Portal.
  CHECK (
    status <> 'REJECTED'
    OR (rejected_at IS NOT NULL AND rejection_channel IS NOT NULL
        AND (rejection_channel = 'PORTAL' OR rejected_recorded_by_user_id IS NOT NULL))
  ),
  FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
  FOREIGN KEY (shop_id, superseded_by_quotation_id) REFERENCES quotations (shop_id, id),
  FOREIGN KEY (shop_id, rejected_recorded_by_user_id) REFERENCES users (shop_id, id),
  FOREIGN KEY (shop_id, created_by_user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint
CREATE INDEX ON quotations (shop_id, work_order_id);
--> statement-breakpoint
-- A Work Order waits for one answer at a time.
CREATE UNIQUE INDEX quotations_one_sent_per_order ON quotations (shop_id, work_order_id)
  WHERE status = 'SENT';
--> statement-breakpoint

CREATE TABLE quotation_items (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  quotation_id uuid NOT NULL,
  kind quotation_item_kind NOT NULL,
  part_id uuid,
  description text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_satang integer NOT NULL CHECK (unit_price_satang >= 0),
  PRIMARY KEY (shop_id, id),
  CHECK ((kind = 'PART') = (part_id IS NOT NULL)),
  FOREIGN KEY (shop_id, quotation_id) REFERENCES quotations (shop_id, id),
  FOREIGN KEY (shop_id, part_id) REFERENCES parts (shop_id, id)
);
--> statement-breakpoint
CREATE INDEX ON quotation_items (shop_id, quotation_id);
--> statement-breakpoint

CREATE TABLE approvals (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  quotation_id uuid NOT NULL,
  decided_by_customer_id uuid NOT NULL,
  channel decision_channel NOT NULL,
  recorded_by_user_id uuid,
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (shop_id, id),
  UNIQUE (shop_id, quotation_id),
  CHECK (channel = 'PORTAL' OR recorded_by_user_id IS NOT NULL),
  FOREIGN KEY (shop_id, quotation_id) REFERENCES quotations (shop_id, id),
  FOREIGN KEY (shop_id, decided_by_customer_id) REFERENCES customers (shop_id, id),
  FOREIGN KEY (shop_id, recorded_by_user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE payments (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  work_order_id uuid NOT NULL,
  amount_satang integer NOT NULL CHECK (amount_satang > 0),
  method payment_method NOT NULL,
  received_by_user_id uuid NOT NULL,
  -- The day revenue is counted on.
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
  FOREIGN KEY (shop_id, received_by_user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint
CREATE INDEX ON payments (shop_id, work_order_id);
--> statement-breakpoint

CREATE TABLE customer_contact_tasks (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL,
  work_order_id uuid,
  event_type text NOT NULL,
  status contact_task_status NOT NULL DEFAULT 'OPEN',
  contact_channel decision_channel CHECK (contact_channel <> 'PORTAL'),
  contacted_by_user_id uuid,
  contacted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (shop_id, id),
  CHECK (
    status = 'OPEN'
    OR (contact_channel IS NOT NULL AND contacted_by_user_id IS NOT NULL
        AND contacted_at IS NOT NULL)
  ),
  FOREIGN KEY (shop_id, customer_id) REFERENCES customers (shop_id, id),
  FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
  FOREIGN KEY (shop_id, contacted_by_user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint
CREATE INDEX ON customer_contact_tasks (shop_id, work_order_id);
--> statement-breakpoint
CREATE INDEX ON customer_contact_tasks (shop_id, created_at) WHERE status = 'OPEN';
--> statement-breakpoint

-- A Reservation or Part Request is for an approved Quotation item, or replaces a
-- defective Part, never both and never neither.
ALTER TABLE reservations ADD COLUMN quotation_item_id uuid;
--> statement-breakpoint
ALTER TABLE part_requests ADD COLUMN quotation_item_id uuid;
--> statement-breakpoint
ALTER TABLE reservations ADD FOREIGN KEY (shop_id, quotation_item_id)
  REFERENCES quotation_items (shop_id, id);
--> statement-breakpoint
ALTER TABLE part_requests ADD FOREIGN KEY (shop_id, quotation_item_id)
  REFERENCES quotation_items (shop_id, id);
--> statement-breakpoint
ALTER TABLE reservations ADD CONSTRAINT reservation_origin
  CHECK (num_nonnulls(quotation_item_id, replaces_movement_id) = 1);
--> statement-breakpoint
ALTER TABLE part_requests ADD CONSTRAINT part_request_origin
  CHECK (num_nonnulls(quotation_item_id, replaces_movement_id) = 1);
--> statement-breakpoint

DO $$
DECLARE
  shop_table text;
BEGIN
  FOREACH shop_table IN ARRAY ARRAY[
    'quotations', 'quotation_items', 'approvals', 'payments', 'customer_contact_tasks'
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

-- What was sent, approved or received cannot be rewritten. A Quotation only changes
-- what became of it, and a Customer Contact Task only how it was closed.
GRANT SELECT, INSERT ON quotations, quotation_items, approvals, payments,
  customer_contact_tasks TO app_tenant;
--> statement-breakpoint
GRANT UPDATE (status, superseded_by_quotation_id, rejected_at,
  rejected_recorded_by_user_id, rejection_channel) ON quotations TO app_tenant;
--> statement-breakpoint
GRANT UPDATE (status, contact_channel, contacted_by_user_id, contacted_at)
  ON customer_contact_tasks TO app_tenant;
