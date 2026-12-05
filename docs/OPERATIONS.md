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

## Private mode

Use a TLS PostgreSQL URL for a dedicated restricted runtime role, with `sslmode=verify-full`. Apply `npm run migrate` as a migration user using `MIGRATION_DATABASE_URL`. Grant the restricted account `CONNECT` on the database, `USAGE` on schema `neural_nexus` and `SELECT, INSERT, UPDATE` on `neural_nexus.workspaces`. The role should never own the table or have `BYPASSRLS`.

Set `DEMO_MODE=false`, `DATABASE_URL`, and `NEXUS_ACCOUNTS` on the server. Each account entry has `id`, `workspace`, `role` (`contributor` or `reviewer`), and `tokenHash`, the hex SHA-256 of a separate high-entropy access token. Give the raw token to its user via a secure channel. Never store tokens in source control. Use TLS at the host and deploy secret-backed configuration. A missing database or invalid account configuration fails closed. `GET /health` checks application storage.

## Reliability and cost

The private app uses a bounded connection pool, per-tenant row locking and native PostgreSQL transactions. The cloud demo carries no external model charges and uses small Functions payloads. This prototype has a workspace text budget and file, version and request limits. Retain a backup of deployed state before schema changes. Schema rollback and role migrations require an operator-run plan. Review Neon usage for actual hosting costs and credits. Normalize versions and queue ingestion before expanding to large corpora or slow document workloads.
