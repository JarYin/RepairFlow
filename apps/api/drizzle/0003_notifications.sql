-- In-app Notifications (docs/erd.md, ADR-0006). Hand-written for the same reasons as
-- 0001. customer_contact_tasks arrives in Sprint 4.

CREATE TABLE notifications (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL,
  work_order_id uuid,
  event_type text NOT NULL,
  body text NOT NULL,
  read_at timestamptz,
  -- Not now(), so those written by one transaction keep their order.
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, recipient_user_id) REFERENCES users (shop_id, id),
  FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id)
);
--> statement-breakpoint

CREATE INDEX ON notifications (shop_id, recipient_user_id, created_at);
--> statement-breakpoint
-- The unread count is asked for on every page.
CREATE INDEX ON notifications (shop_id, recipient_user_id) WHERE read_at IS NULL;
--> statement-breakpoint

-- RLS keeps Shops apart. Which User of the Shop may see a row is the API's check.
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY shop_isolation ON notifications TO app_tenant
  USING (shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid);
--> statement-breakpoint

-- Once written, only read_at can change.
GRANT SELECT, INSERT ON notifications TO app_tenant;
--> statement-breakpoint
GRANT UPDATE (read_at) ON notifications TO app_tenant;
