# Deployment and operations

## Verified cloud resources

- Neon organization `org-young-mode-35451414`, project `empty-bread-97263465`, branch `production`, Ohio `aws-us-east-2`.
- `nexusapp` hosts the synthetic dashboard. `knowledgeci` serves an isolated synthetic impact preview.
- The branch has PostgreSQL, managed Auth, Realtime, AI Gateway credentials and a private `uploads` bucket. The app connects to PostgreSQL. A synthetic object was uploaded, downloaded byte-for-byte and removed. A Realtime subscription received a test table snapshot and a subsequent insert. Managed Auth status was confirmed. Dashboard sign-in, subscriptions and original-file archiving are separate integration work. Neon CLI reported that model access requires purchasing AI Gateway credits.
- The separate `neural_nexus` database uses `neural_nexus.workspaces`; its migration and application-role read/write/RLS smoke check were run against the live branch.
- Railway declined creation because the account's trial expired. The live app was deployed entirely with Neon Functions.

## Redeploy

Install Neon CLI, sign in, link the documented branch, and keep a gitignored `.env.deploy` with a cryptographically random `NEXUS_CLOUD_SESSION_SECRET`. Build before planning so the newest assets are bundled.

```sh
npm ci
npm run build:cloud
neon config plan --env .env.deploy
neon deploy --env .env.deploy --no-env-pull
DEMO_BASE_URL=https://br-autumn-thunder-bdpl1n7y-nexusapp.compute.c-8.us-east-2.aws.neon.tech/ npm run test:browser
```

Cloud dashboard state is session-scoped and in memory, with at most 40 recently used workspaces per process. Cold starts, rolling deployments and eviction can reset a demo. The function uses a signed, secure cookie and per-workspace request limits. Across isolates, the process-local demo state and rate counters are separate. To operate a durable private workspace, host the Node app with persistent PostgreSQL and the account settings below. The demo or its public preview endpoint never reads the private database.

## P0 durable demo preview

The preview is a schema-only branch. Only its `nexusapp` and `knowledgeci` Functions are covered by `neon.preview.ts`. The existing production dashboard referred to above is the earlier in-memory deployment. Explicitly select the preview on every Neon command.

Create the restricted `neural_nexus_demo_app` login with SQL, following [the migration prerequisites](../db/002_demo.sql). Keep its pooled server URL and a shared independent session secret of at least 32 characters in an ignored, mode-0600 deployment env file. Pass an owner connection separately for the migration. Keep this role separate from the private workspace role and leave its PostgreSQL privileges at the grants set by the demo migration.

```sh
npm run migrate -- --require-demo
npm run build:cloud
neon config plan --branch nexus-p0-preview --config neon.preview.ts --env .env.preview-deploy
neon deploy --branch nexus-p0-preview --config neon.preview.ts --env .env.preview-deploy --no-env-pull
```

The deployment file expects `DEMO_DATABASE_URL` and `NEXUS_CLOUD_SESSION_SECRET`. Set `DEMO_SESSION_TTL_SECONDS` on both Functions through the same file if a shorter lifetime is needed. The default and hard ceiling are 24 hours. Local Node uses `DEMO_SESSION_SECRET`. Each browser gets a host-only signed cookie. Both Functions share the restricted store when presented with a valid session. The standalone impact preview is stateless.

The store rejects anonymous admissions once it reaches 200 unexpired workspaces and bounds each workspace to 2 MiB. Subsequent admissions clear expired rows. Capacity limits prevent unbounded storage; the public preview can still reject legitimate visitors if the cap is exhausted. Do not use synthetic demo sessions for private data. Keep the production deployment unchanged until promotion is separately authorized.

## Private mode

Use a TLS PostgreSQL URL for a dedicated restricted runtime role, with `sslmode=verify-full`. Apply `npm run migrate` as a migration user using `MIGRATION_DATABASE_URL`. Grant the restricted account `CONNECT` on the database, `USAGE` on schema `neural_nexus` and `SELECT, INSERT, UPDATE` on `neural_nexus.workspaces`. The role should never own the table or have `BYPASSRLS`.

Set `DEMO_MODE=false`, `DATABASE_URL`, and `NEXUS_ACCOUNTS` on the server. Each account entry has `id`, `workspace`, `role` (`contributor` or `reviewer`), and `tokenHash`, the hex SHA-256 of a separate high-entropy access token. Give the raw token to its user via a secure channel. Never store tokens in source control. Use TLS at the host and deploy secret-backed configuration. A missing database or invalid account configuration fails closed. `GET /health` checks application storage.

## Reliability and cost

The private app uses a bounded connection pool, per-tenant row locking and native PostgreSQL transactions. The cloud demo carries no external model charges and uses small Functions payloads. This prototype has a workspace text budget and file, version and request limits. Retain a backup of deployed state before schema changes. Schema rollback and role migrations require an operator-run plan. Review Neon usage for actual hosting costs and credits. Normalize versions and queue ingestion before expanding to large corpora or slow document workloads.
