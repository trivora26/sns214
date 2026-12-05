-- Durable storage for the public synthetic demo. Isolated from neural_nexus.
--
-- Apply:  npm run migrate -- --require-demo
--
-- Operator prerequisites, run once as a database administrator BEFORE migrating.
-- Create the role with SQL: roles made in the Neon console, CLI or API join
-- neon_superuser and are rejected here and by the application.
--
--   CREATE ROLE neural_nexus_demo_app
--     LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
--     PASSWORD '<generated secret>';
--   -- Only if PUBLIC has lost CONNECT on this database:
--   GRANT CONNECT ON DATABASE <database> TO neural_nexus_demo_app;
--
-- The migration role needs CREATE on the database and owns the demo objects.
-- It does not need SUPERUSER or BYPASSRLS. All grants the app needs are below.
-- The application role gets no INSERT or DELETE: admission, cleanup and the
-- capacity limit are enforced by create_workspace().

DO $$
DECLARE
  app oid;
BEGIN
  SELECT oid INTO app FROM pg_catalog.pg_roles
    WHERE rolname = 'neural_nexus_demo_app' AND rolcanlogin
      AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication);
  IF app IS NULL
    OR current_user = 'neural_nexus_demo_app'
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members WHERE member = app) THEN
    RAISE EXCEPTION 'neural_nexus_demo_app must be a pre-created, unprivileged LOGIN role without memberships';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace n WHERE n.nspname = 'neural_nexus'
      AND pg_catalog.has_schema_privilege(app, n.oid, 'USAGE, CREATE')) THEN
    RAISE EXCEPTION 'neural_nexus_demo_app must not have access to the private neural_nexus schema';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS neural_nexus_demo;
REVOKE ALL ON SCHEMA neural_nexus_demo FROM PUBLIC;

CREATE TABLE IF NOT EXISTS neural_nexus_demo.workspaces (
  id uuid PRIMARY KEY,
  state jsonb NOT NULL CONSTRAINT demo_state_size CHECK (octet_length(state::text) <= 2097152),
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE neural_nexus_demo.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE neural_nexus_demo.workspaces FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS demo_session ON neural_nexus_demo.workspaces;
CREATE POLICY demo_session ON neural_nexus_demo.workspaces
  TO neural_nexus_demo_app
  USING (id::text = current_setting('nexus.demo_workspace', true) AND expires_at > now())
  WITH CHECK (id::text = current_setting('nexus.demo_workspace', true) AND expires_at > now());

-- Forced RLS also applies to the owner, which the SECURITY DEFINER function
-- runs as. These policies give it only what admission and cleanup require.
DROP POLICY IF EXISTS demo_owner_read ON neural_nexus_demo.workspaces;
DROP POLICY IF EXISTS demo_owner_admit ON neural_nexus_demo.workspaces;
DROP POLICY IF EXISTS demo_owner_expire ON neural_nexus_demo.workspaces;
DO $$
DECLARE
  -- The table owner also owns the function, even if another role re-runs this file.
  owner name := (SELECT pg_catalog.pg_get_userbyid(relowner) FROM pg_catalog.pg_class
    WHERE oid = 'neural_nexus_demo.workspaces'::regclass);
BEGIN
  EXECUTE format('CREATE POLICY demo_owner_read ON neural_nexus_demo.workspaces FOR SELECT TO %I USING (true)', owner);
  EXECUTE format($policy$CREATE POLICY demo_owner_admit ON neural_nexus_demo.workspaces FOR INSERT TO %I
    WITH CHECK (id::text = current_setting('nexus.demo_workspace', true)
      AND expires_at > now() AND expires_at <= now() + interval '24 hours')$policy$, owner);
  EXECUTE format('CREATE POLICY demo_owner_expire ON neural_nexus_demo.workspaces FOR DELETE TO %I USING (expires_at <= now())', owner);
END $$;

-- Returns 'ready', 'full' or 'expired'. The workspace id comes only from the
-- transaction setting. Call in a READ COMMITTED transaction of its own so the
-- capacity lock is held briefly.
CREATE OR REPLACE FUNCTION neural_nexus_demo.create_workspace(initial jsonb, expiry timestamptz)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  workspace uuid := nullif(current_setting('nexus.demo_workspace', true), '')::uuid;
BEGIN
  IF workspace IS NULL OR initial IS NULL OR expiry IS NULL THEN
    RAISE EXCEPTION 'A workspace, initial state and expiry are required';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('neural_nexus_demo.capacity', 0));
  DELETE FROM neural_nexus_demo.workspaces WHERE expires_at <= now();
  IF expiry <= now() THEN RETURN 'expired'; END IF;
  IF EXISTS (SELECT 1 FROM neural_nexus_demo.workspaces WHERE id = workspace) THEN RETURN 'ready'; END IF;
  IF (SELECT count(*) FROM neural_nexus_demo.workspaces) >= 200 THEN RETURN 'full'; END IF;
  INSERT INTO neural_nexus_demo.workspaces (id, state, expires_at)
    VALUES (workspace, initial, least(expiry, now() + interval '24 hours'));
  RETURN 'ready';
END $$;

REVOKE ALL ON FUNCTION neural_nexus_demo.create_workspace(jsonb, timestamptz) FROM PUBLIC;
REVOKE ALL ON neural_nexus_demo.workspaces FROM PUBLIC, neural_nexus_demo_app;
REVOKE ALL ON SCHEMA neural_nexus_demo FROM neural_nexus_demo_app;
GRANT USAGE ON SCHEMA neural_nexus_demo TO neural_nexus_demo_app;
GRANT SELECT, UPDATE (state, updated_at) ON neural_nexus_demo.workspaces TO neural_nexus_demo_app;
GRANT EXECUTE ON FUNCTION neural_nexus_demo.create_workspace(jsonb, timestamptz) TO neural_nexus_demo_app;
