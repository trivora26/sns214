# Deployment and operations

The current public [Neon dashboard](https://br-autumn-thunder-bdpl1n7y-nexusapp.compute.c-8.us-east-2.aws.neon.tech/) is a synthetic workspace. Its [Knowledge CI endpoint](https://br-autumn-thunder-bdpl1n7y-knowledgeci.compute.c-8.us-east-2.aws.neon.tech/) demonstrates the deterministic impact calculation separately. The private app can use Neon PostgreSQL with a restricted runtime account. Refer to the [operator guide](OPERATIONS.md) for links, setup and deployment commands.

## Competition promotion checklist

1. Save the production deployment reference and verify its current health. Keep credential work separate and follow the [rotation plan](SECURITY_AND_GOVERNANCE.md#owner-credential-rotation-plan).
2. Verify the candidate locally with `npm ci`, `npm run build:cloud`, `npm test` using a disposable PostgreSQL database, and `npm run test:browser`. Exercise the real cloud adapter in CI with synthetic settings.
3. Use an isolated Neon preview branch for deployment. Keep public synthetic storage isolated from private workspace data. Restrict runtime credentials and give any new synthetic state a bounded retention policy. Use the preview's URL with `DEMO_BASE_URL`.
4. Require a successful two-instance workspace replay and complete browser scenarios A–E. Inspect navigation and review on desktop and mobile. Run an independent Opus review for critical changes and verify findings locally.
5. Confirm the authorized repository identities for judges. Preserve production during review and keep the final submission unlocked until explicit approval.
6. Promote only the verified candidate. Re-run production smoke tests and record the commit, CI run and function deployment. If an existing working flow regresses, redeploy the last verified artifact without reusing any compromised credential.

The Phase 0 hosted regression is documented in the [readiness audit](FINAL_READINESS_AUDIT.md). Until it is resolved and reverified, use a clean local session for the timed judge demonstration and keep the cloud URL available for inspection.

## Isolated private PRISM preview

On a schema-only branch named `nexus-prism-preview`, create a dedicated PostgreSQL login with no role memberships, no BYPASSRLS, and no ownership or access to the legacy schemas. Apply [db/003_prism.sql](../db/003_prism.sql) and [db/004_prism_sessions.sql](../db/004_prism_sessions.sql) through a direct administrative connection. The local migration runner supports `npm run migrate -- --require-prism`. Keep migration credentials outside application configuration.

Use a pooled URL for the restricted `neural_nexus_prism_app` login. Set `DEMO_MODE=false`, `PRISM_MODE=true`, `PRISM_DATABASE_URL` and `NEXUS_ACCOUNTS` for a local app. Each account specifies `id`, `workspace`, `department`, `role` and a SHA-256 `tokenHash`. Keep raw bearer tokens in a separate secret store.

The cloud preview uses one-click synthetic role sign-in instead of accounts. Provide `PRISM_DATABASE_URL`, `PRISM_PREVIEW_BRANCH_ID`, `PRISM_DEMO_SESSION_SECRET` (at least 32 random characters) and `PRISM_DEMO_WORKSPACE` (`prism-preview-*` or `prism-demo-*`) in a gitignored environment file. Run `npm run build:cloud`, then `neon config plan --config neon.prism-preview.ts --env .env.prism-preview-deploy --branch nexus-prism-preview`. The plan should touch only the two PRISM Functions. Apply it to the same explicit branch with `--no-env-pull`, which leaves `.env.local` alone. A runtime check ties the Function to the expected branch ID, and the configuration rejects the default branch. Use synthetic records only. See [Neon branch isolation](https://neon.com/docs/introduction/branching) and [Function deployment](https://neon.com/docs/compute/functions/deploy).

Demo sign-in (`PRISM_DEMO_LOGIN=true`) refuses to start when `NEXUS_ACCOUNTS` lists any account. Anyone who reaches such a deployment can choose any identity, so never enable it where real organizational data is stored. Real deployments keep authenticated accounts.

Verification needs only the two HTTPS Function URLs: set `PRISM_PREVIEW_APP` and `PRISM_PREVIEW_REVIEW`, then run `node scripts/verify-prism-preview.mjs`. The prior owner credential rotation remains a separate approval and release requirement.

The [PRISM workspace](https://br-royal-sea-bduu95ul-prismapp.compute.c-8.us-east-2.aws.neon.tech/) and its [verification replica](https://br-royal-sea-bduu95ul-prismreview.compute.c-8.us-east-2.aws.neon.tech/) passed the cross-instance replay. Chromium passed at 390 px and 1440 px. The branch expires on December 12, 2026 at 12:00 UTC. See the [acceptance record](PRISM_ACCEPTANCE.md).
