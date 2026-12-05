-- Run only in a disposable test cluster. The passwords are test fixtures.
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'neural_nexus_ci_app') THEN
    CREATE ROLE neural_nexus_ci_app LOGIN PASSWORD 'nexus_private_test' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'neural_nexus_demo_app') THEN
    CREATE ROLE neural_nexus_demo_app LOGIN PASSWORD 'nexus_demo_test' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'neural_nexus_prism_app') THEN
    CREATE ROLE neural_nexus_prism_app LOGIN PASSWORD 'nexus_prism_test' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
  END IF;
END
$roles$;
