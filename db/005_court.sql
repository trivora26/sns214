CREATE TABLE IF NOT EXISTS neural_nexus_prism.court_cases (
  id uuid PRIMARY KEY,
  organization text NOT NULL,
  department text NOT NULL CHECK (department IN ('hr','finance','business','engineering','production','procurement','logistics')),
  title text NOT NULL,
  brief jsonb NOT NULL CHECK (jsonb_typeof(brief) = 'object'),
  status text NOT NULL CHECK (status IN (
    'registered','analysis','cross_examination','evidence','deliberation','verdict','enforcement','closed','incomplete'
  )),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  parent_case_id uuid,
  lease_id uuid,
  lease_until timestamptz,
  CHECK ((lease_id IS NULL) = (lease_until IS NULL)),
  UNIQUE (organization, department, id),
  FOREIGN KEY (organization, department, parent_case_id)
    REFERENCES neural_nexus_prism.court_cases (organization, department, id)
);

CREATE INDEX IF NOT EXISTS court_cases_scope_updated
  ON neural_nexus_prism.court_cases (organization, department, updated_at DESC, id);

CREATE TABLE IF NOT EXISTS neural_nexus_prism.court_records (
  id uuid PRIMARY KEY,
  case_id uuid NOT NULL,
  organization text NOT NULL,
  department text NOT NULL,
  kind text NOT NULL CHECK (kind IN (
    'submission','challenge','response','evidence','assessment','verdict','condition',
    'task','inspection','test_evidence','invocation','audit'
  )),
  actor text NOT NULL,
  round integer NOT NULL DEFAULT 0 CHECK (round >= 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  simulated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  idempotency_key text NOT NULL,
  UNIQUE (case_id, kind, actor, round),
  UNIQUE (case_id, idempotency_key),
  FOREIGN KEY (organization, department, case_id)
    REFERENCES neural_nexus_prism.court_cases (organization, department, id)
);

ALTER TABLE neural_nexus_prism.court_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE neural_nexus_prism.court_cases FORCE ROW LEVEL SECURITY;
ALTER TABLE neural_nexus_prism.court_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE neural_nexus_prism.court_records FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS court_case_scope ON neural_nexus_prism.court_cases;
CREATE POLICY court_case_scope ON neural_nexus_prism.court_cases TO neural_nexus_prism_app
  USING (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND department = nullif(current_setting('nexus.prism_department', true), ''))
  WITH CHECK (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND department = nullif(current_setting('nexus.prism_department', true), ''));

DROP POLICY IF EXISTS court_record_scope ON neural_nexus_prism.court_records;
CREATE POLICY court_record_scope ON neural_nexus_prism.court_records TO neural_nexus_prism_app
  USING (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND department = nullif(current_setting('nexus.prism_department', true), ''))
  WITH CHECK (organization = nullif(current_setting('nexus.prism_org', true), '')
    AND department = nullif(current_setting('nexus.prism_department', true), ''));

REVOKE ALL ON neural_nexus_prism.court_cases, neural_nexus_prism.court_records FROM PUBLIC, neural_nexus_prism_app;
GRANT SELECT, INSERT, UPDATE (status, updated_at, lease_id, lease_until)
  ON neural_nexus_prism.court_cases TO neural_nexus_prism_app;
GRANT SELECT, INSERT ON neural_nexus_prism.court_records TO neural_nexus_prism_app;
