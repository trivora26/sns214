-- Create the dedicated LOGIN with no role memberships before applying this migration.
DO $role$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_roles r WHERE r.rolname = 'neural_nexus_prism_app'
      AND rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
      AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
  ) THEN
    RAISE EXCEPTION 'PRISM requires a dedicated restricted neural_nexus_prism_app login';
  END IF;
END
$role$;

CREATE SCHEMA IF NOT EXISTS neural_nexus_prism;
REVOKE ALL ON SCHEMA neural_nexus_prism FROM PUBLIC;
GRANT USAGE ON SCHEMA neural_nexus_prism TO neural_nexus_prism_app;

CREATE TABLE IF NOT EXISTS neural_nexus_prism.vaults (
  organization text NOT NULL,
  department text NOT NULL CHECK (department IN ('hr','finance','business','engineering','production','procurement','logistics')),
  state jsonb NOT NULL CHECK (jsonb_typeof(state) = 'object'),
  PRIMARY KEY (organization, department)
);
ALTER TABLE neural_nexus_prism.vaults ENABLE ROW LEVEL SECURITY;
ALTER TABLE neural_nexus_prism.vaults FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS vault_scope ON neural_nexus_prism.vaults;
CREATE POLICY vault_scope ON neural_nexus_prism.vaults TO neural_nexus_prism_app
  USING (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND department = nullif(current_setting('nexus.prism_department', true), ''))
  WITH CHECK (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND department = nullif(current_setting('nexus.prism_department', true), ''));
REVOKE ALL ON neural_nexus_prism.vaults FROM PUBLIC, neural_nexus_prism_app;
GRANT SELECT, INSERT, UPDATE (state) ON neural_nexus_prism.vaults TO neural_nexus_prism_app;

CREATE TABLE IF NOT EXISTS neural_nexus_prism.projections (
  id uuid PRIMARY KEY,
  organization text NOT NULL,
  owner_department text NOT NULL,
  recipient_department text NOT NULL CHECK (recipient_department IN ('hr','finance','business','engineering','production','procurement','logistics')),
  purpose text NOT NULL CHECK (purpose = 'delivery-planning'),
  component text NOT NULL CHECK (component IN ('BRACKET-12', 'PUMP-7', 'VALVE-4')),
  delay_days smallint NOT NULL CHECK (delay_days BETWEEN 0 AND 365),
  schedule_impact text NOT NULL CHECK (schedule_impact IN ('none','possible','confirmed')),
  mitigation text NOT NULL CHECK (mitigation IN ('none','planned','in-progress','complete')),
  approved_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > approved_at AND expires_at <= approved_at + interval '2160 hours'),
  valid boolean NOT NULL DEFAULT true,
  CHECK (owner_department <> recipient_department),
  FOREIGN KEY (organization, owner_department) REFERENCES neural_nexus_prism.vaults (organization, department)
);
CREATE INDEX IF NOT EXISTS projection_inbox ON neural_nexus_prism.projections (organization, recipient_department, purpose, expires_at) WHERE valid;
CREATE INDEX IF NOT EXISTS projection_outbox ON neural_nexus_prism.projections (organization, owner_department) WHERE valid;
ALTER TABLE neural_nexus_prism.projections ENABLE ROW LEVEL SECURITY;
ALTER TABLE neural_nexus_prism.projections FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS projection_owner ON neural_nexus_prism.projections;
CREATE POLICY projection_owner ON neural_nexus_prism.projections FOR SELECT TO neural_nexus_prism_app
  USING (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND owner_department = nullif(current_setting('nexus.prism_department', true), ''));
DROP POLICY IF EXISTS projection_publish ON neural_nexus_prism.projections;
CREATE POLICY projection_publish ON neural_nexus_prism.projections FOR INSERT TO neural_nexus_prism_app
  WITH CHECK (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND owner_department = nullif(current_setting('nexus.prism_department', true), '')
    AND valid AND approved_at <= statement_timestamp() + interval '15 seconds');
DROP POLICY IF EXISTS projection_invalidate ON neural_nexus_prism.projections;
CREATE POLICY projection_invalidate ON neural_nexus_prism.projections FOR UPDATE TO neural_nexus_prism_app
  USING (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND owner_department = nullif(current_setting('nexus.prism_department', true), '') AND valid)
  WITH CHECK (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND owner_department = nullif(current_setting('nexus.prism_department', true), '') AND NOT valid);
DROP POLICY IF EXISTS projection_recipient ON neural_nexus_prism.projections;
CREATE POLICY projection_recipient ON neural_nexus_prism.projections FOR SELECT TO neural_nexus_prism_app
  USING (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND recipient_department = nullif(current_setting('nexus.prism_department', true), '')
    AND purpose = nullif(current_setting('nexus.prism_purpose', true), '') AND valid AND expires_at > statement_timestamp());
REVOKE ALL ON neural_nexus_prism.projections FROM PUBLIC, neural_nexus_prism_app;
GRANT SELECT, INSERT, UPDATE (valid) ON neural_nexus_prism.projections TO neural_nexus_prism_app;
