CREATE SCHEMA IF NOT EXISTS neural_nexus;

CREATE TABLE IF NOT EXISTS neural_nexus.workspaces (
  id text PRIMARY KEY,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE neural_nexus.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE neural_nexus.workspaces FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workspace_isolation ON neural_nexus.workspaces;
CREATE POLICY workspace_isolation ON neural_nexus.workspaces
  USING (id = current_setting('nexus.workspace', true))
  WITH CHECK (id = current_setting('nexus.workspace', true));
