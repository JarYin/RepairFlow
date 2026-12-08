-- Sprint 2 schema (docs/erd.md). Hand-written, because Drizzle's schema builder cannot
-- express FORCE ROW LEVEL SECURITY or the grants. The table objects each module uses
-- to query are in src/<module>/<module>.tables.ts and must match this file.

CREATE TYPE user_role AS ENUM ('OWNER', 'RECEPTIONIST', 'TECHNICIAN', 'CUSTOMER');
--> statement-breakpoint
CREATE TYPE user_status AS ENUM ('INVITED', 'ACTIVE', 'DISABLED');
--> statement-breakpoint
CREATE TYPE access_link_purpose AS ENUM ('INVITE', 'RESET');
--> statement-breakpoint
CREATE TYPE work_order_status AS ENUM (
  'RECEIVED', 'DIAGNOSING', 'WAITING_FOR_APPROVAL', 'WAITING_FOR_PARTS',
  'IN_PROGRESS', 'COMPLETED', 'DELIVERED', 'CANCELLED'
);
--> statement-breakpoint

CREATE TABLE shops (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name text NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Bangkok',
  is_demo boolean NOT NULL DEFAULT false,
  suspended_at timestamptz,
  last_active_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint

-- Signing up happens before a Shop exists, so this table has no shop_id and no RLS. It
-- holds only counts and hashed keys.
CREATE TABLE signup_counters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('IP', 'DAY')),
  scope_key_hash text NOT NULL,
  window_date date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  UNIQUE (scope, scope_key_hash, window_date)
);
--> statement-breakpoint

CREATE TABLE customers (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE users (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  role user_role NOT NULL,
  login_id text NOT NULL,
  display_name text NOT NULL,
  password_hash text,
  customer_id uuid,
  status user_status NOT NULL,
  -- A session older than this is refused. Set when the password changes or the User is
  -- disabled, so enabling the User again does not bring old sessions back.
  credentials_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, id),
  UNIQUE (shop_id, login_id),
  UNIQUE (shop_id, customer_id),
  CHECK ((role = 'CUSTOMER') = (customer_id IS NOT NULL)),
  FOREIGN KEY (shop_id, customer_id) REFERENCES customers (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE access_links (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  purpose access_link_purpose NOT NULL,
  token_hash text NOT NULL,
  issued_by_user_id uuid,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  PRIMARY KEY (shop_id, id),
  UNIQUE (shop_id, token_hash),
  FOREIGN KEY (shop_id, user_id) REFERENCES users (shop_id, id),
  FOREIGN KEY (shop_id, issued_by_user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE recovery_codes (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  code_hash text NOT NULL,
  used_at timestamptz,
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE sessions (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE refresh_tokens (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  token_hash text NOT NULL,
  used_at timestamptz,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (shop_id, id),
  UNIQUE (shop_id, token_hash),
  FOREIGN KEY (shop_id, session_id) REFERENCES sessions (shop_id, id)
);
--> statement-breakpoint

-- login_id is not a foreign key: guesses at names that do not exist are counted too.
CREATE TABLE login_attempts (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  login_id text NOT NULL,
  failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  PRIMARY KEY (shop_id, id),
  UNIQUE (shop_id, login_id)
);
--> statement-breakpoint

CREATE TABLE devices (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL,
  brand text,
  model text NOT NULL,
  serial_number text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, customer_id) REFERENCES customers (shop_id, id)
);
--> statement-breakpoint

-- One row per Shop, so numbers run 1, 2, 3 inside each Shop. Updating the row locks it
-- until commit, so two Work Orders opened at once cannot get the same number.
CREATE TABLE work_order_counters (
  shop_id uuid PRIMARY KEY REFERENCES shops (id) ON DELETE CASCADE,
  last_number integer NOT NULL
);
--> statement-breakpoint

CREATE TABLE work_orders (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  number integer NOT NULL,
  device_id uuid NOT NULL,
  status work_order_status NOT NULL DEFAULT 'RECEIVED',
  problem_description text NOT NULL,
  repair_notes text,
  promised_date date,
  technician_user_id uuid,
  created_by_user_id uuid NOT NULL,
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, id),
  UNIQUE (shop_id, number),
  CHECK (status <> 'CANCELLED' OR cancellation_reason IS NOT NULL),
  FOREIGN KEY (shop_id, device_id) REFERENCES devices (shop_id, id),
  FOREIGN KEY (shop_id, technician_user_id) REFERENCES users (shop_id, id),
  FOREIGN KEY (shop_id, created_by_user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE status_history (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  work_order_id uuid NOT NULL,
  from_status work_order_status,
  to_status work_order_status NOT NULL,
  changed_by_user_id uuid NOT NULL,
  reason text,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
  FOREIGN KEY (shop_id, changed_by_user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE work_order_images (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  work_order_id uuid NOT NULL,
  blob_pathname text NOT NULL,
  content_type text NOT NULL,
  uploaded_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
  FOREIGN KEY (shop_id, uploaded_by_user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint

CREATE TABLE audit_logs (
  shop_id uuid NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_user_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, actor_user_id) REFERENCES users (shop_id, id)
);
--> statement-breakpoint

CREATE INDEX ON devices (shop_id, customer_id);
--> statement-breakpoint
CREATE INDEX ON work_orders (shop_id, status);
--> statement-breakpoint
CREATE INDEX ON work_orders (shop_id, technician_user_id);
--> statement-breakpoint
CREATE INDEX ON work_orders (shop_id, device_id);
--> statement-breakpoint
CREATE INDEX ON status_history (shop_id, work_order_id);
--> statement-breakpoint
CREATE INDEX ON work_order_images (shop_id, work_order_id);
--> statement-breakpoint
CREATE INDEX ON sessions (shop_id, user_id);
--> statement-breakpoint
CREATE INDEX ON audit_logs (shop_id, created_at);
--> statement-breakpoint

-- Every table that holds Shop data gets the same policy (ADR-0001). FORCE binds the
-- table owner too. An unset app.shop_id compares as NULL, so it matches no row.
DO $$
DECLARE
  shop_table text;
BEGIN
  FOREACH shop_table IN ARRAY ARRAY[
    'customers', 'users', 'access_links', 'recovery_codes', 'sessions',
    'refresh_tokens', 'login_attempts', 'devices', 'work_order_counters',
    'work_orders', 'status_history', 'work_order_images', 'audit_logs'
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

ALTER TABLE shops ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE shops FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY shop_isolation ON shops TO app_tenant
  USING (id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (id = NULLIF(current_setting('app.shop_id', true), '')::uuid);
--> statement-breakpoint
-- For the role running this migration only, which owns shop_id_for_slug below. Without
-- it, FORCE would hide every row from that function unless the owner has BYPASSRLS.
CREATE POLICY owner_lookup ON shops FOR SELECT TO CURRENT_USER USING (true);
--> statement-breakpoint

-- Login starts from /s/:shopSlug, before there is a Shop to scope to. This is the one
-- way to look across Shops, and it gives back an id and nothing else.
CREATE FUNCTION shop_id_for_slug(wanted_slug text) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS 'SELECT id FROM public.shops WHERE slug = wanted_slug';
--> statement-breakpoint
REVOKE ALL ON FUNCTION shop_id_for_slug(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION shop_id_for_slug(text) TO app_tenant;
--> statement-breakpoint

-- Only what the API does today. No UPDATE on shops, so a Shop cannot lift its own
-- suspension. No UPDATE or DELETE on audit_logs and status_history: they are records.
GRANT SELECT, INSERT ON shops, status_history, audit_logs TO app_tenant;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON
  signup_counters, customers, users, access_links, sessions, refresh_tokens,
  devices, work_order_counters, work_orders
  TO app_tenant;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON recovery_codes, login_attempts TO app_tenant;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON work_order_images TO app_tenant;
