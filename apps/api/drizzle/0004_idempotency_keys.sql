-- Idempotency keys (docs/erd.md). Hand-written for the same reasons as 0001. Rows
-- older than anyone would retry are deleted by a Cron in Sprint 6.

CREATE TABLE idempotency_keys (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  operation text NOT NULL,
  key text NOT NULL,
  -- What was asked and by whom, so the key cannot fetch the answer to anything else.
  request_hash text NOT NULL,
  -- Empty only inside the transaction that claimed the key, which fills them before
  -- it commits.
  response_status integer,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, id),
  -- Also what makes a second request with the key wait for the first one.
  UNIQUE (shop_id, operation, key)
);
--> statement-breakpoint

ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY shop_isolation ON idempotency_keys TO app_tenant
  USING (shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid);
--> statement-breakpoint

GRANT SELECT, INSERT ON idempotency_keys TO app_tenant;
--> statement-breakpoint
GRANT UPDATE (response_status, response_body) ON idempotency_keys TO app_tenant;
