-- Server-side sessions for the synthetic PRISM demo login. A row must exist and be
-- unexpired for its signed cookie to work, so sign-out revokes across instances.
-- Requires 003_prism.sql.
CREATE TABLE IF NOT EXISTS neural_nexus_prism.sessions (
  id uuid PRIMARY KEY,
  organization text NOT NULL,
  identity text NOT NULL CHECK (identity IN ('buyer','reviewer','planner')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (expires_at <= created_at + interval '8 hours')
);
ALTER TABLE neural_nexus_prism.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE neural_nexus_prism.sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS session_scope ON neural_nexus_prism.sessions;
CREATE POLICY session_scope ON neural_nexus_prism.sessions TO neural_nexus_prism_app
  USING (organization = nullif(current_setting('nexus.prism_org', true), ''))
  WITH CHECK (organization = nullif(current_setting('nexus.prism_org', true), ''));
REVOKE ALL ON neural_nexus_prism.sessions FROM PUBLIC, neural_nexus_prism_app;
GRANT SELECT, DELETE, INSERT (id, organization, identity, expires_at) ON neural_nexus_prism.sessions TO neural_nexus_prism_app;
