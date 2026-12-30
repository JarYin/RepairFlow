-- Sprint 5: the Platform Admin side (docs/erd.md, ADR-0009). Hand-written, because
-- Drizzle's schema builder cannot express the grants and policies.

-- app_platform is made the way app_tenant is in 0000: no password here, and refused if
-- it already exists with a way around RLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_platform') THEN
    CREATE ROLE app_platform LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  ELSIF EXISTS (
    SELECT FROM pg_roles
    WHERE rolname = 'app_platform' AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'app_platform exists with SUPERUSER or BYPASSRLS, so RLS would not apply to it';
  END IF;
END
$$;
--> statement-breakpoint

CREATE TABLE platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  is_read_only boolean NOT NULL DEFAULT false,
  failed_login_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint

CREATE TABLE platform_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_admin_id uuid NOT NULL REFERENCES platform_admins (id),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
--> statement-breakpoint

CREATE TABLE platform_refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES platform_sessions (id),
  token_hash text NOT NULL UNIQUE,
  used_at timestamptz,
  expires_at timestamptz NOT NULL
);
--> statement-breakpoint

-- platform_admin_id is null for what the operator did with the CLI. target_shop_id is
-- not a foreign key, so the row outlives a deleted Shop.
CREATE TABLE platform_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_admin_id uuid REFERENCES platform_admins (id),
  action text NOT NULL,
  target_shop_id uuid,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint

-- Numbers only, never a row of a Shop. A view reads with its owner's rights, so
-- app_platform needs nothing on users or work_orders. The owner is the Migration role.
-- FORCE binds it too: it counts across Shops only because it has BYPASSRLS (Neon) or is
-- a superuser (local, CI). Without either, every count is 0.
CREATE VIEW platform_usage_stats AS
  SELECT
    s.id AS shop_id,
    (SELECT count(*) FROM users u WHERE u.shop_id = s.id)::integer AS user_count,
    (SELECT count(*) FROM work_orders w WHERE w.shop_id = s.id)::integer
      AS work_order_count
  FROM shops s;
--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO app_platform;
--> statement-breakpoint

-- shops has FORCE RLS, so this role needs its own policies: every Shop, to read and to
-- update. The grants below narrow the update to the suspension.
CREATE POLICY platform_read ON shops FOR SELECT TO app_platform USING (true);
--> statement-breakpoint
CREATE POLICY platform_suspend ON shops FOR UPDATE TO app_platform USING (true);
--> statement-breakpoint
GRANT SELECT, UPDATE (suspended_at) ON shops TO app_platform;
--> statement-breakpoint

-- SELECT only. This view could otherwise be written through, with its owner's rights.
GRANT SELECT ON platform_usage_stats TO app_platform;
--> statement-breakpoint

-- Accounts come from the CLI only, so no INSERT, and the API cannot change a password
-- or lift is_read_only. It records failed logins, ends sessions and spends tokens.
GRANT SELECT, UPDATE (failed_login_count, locked_until) ON platform_admins
  TO app_platform;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (revoked_at) ON platform_sessions TO app_platform;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (used_at) ON platform_refresh_tokens TO app_platform;
--> statement-breakpoint

-- No UPDATE or DELETE: it is a record.
GRANT SELECT, INSERT ON platform_audit_logs TO app_platform;
