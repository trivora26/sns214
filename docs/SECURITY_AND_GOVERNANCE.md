# Security and governance

For the existing workspace model, version history, citation offsets and Memory PR lifecycle, see [data model and governance](GOVERNANCE.md).

## Isolation and release blockers

The production dashboard serves synthetic workspaces in memory. The private PostgreSQL application role, `neural_nexus_app`, connected successfully on the target branch. It is neither a superuser nor an RLS bypass role. The workspace table has enabled and forced RLS. No rows were visible without a tenant setting.

The API's private integration test demonstrated scoped search, role checks, and rejection of cross-tenant review and version requests. Expand this to decision lists, discoveries, dependency validation, and mixed review outcomes. The CI service uses its database superuser and therefore exercises application scoping. Add a restricted login and direct RLS assertions before claiming CI covers RLS. Archive access isolation has no testable endpoint because original binaries are not retained.

The frontend keeps its latest Ask and Preflight responses in module state. An independent local audit reproduced one workspace's answer still being visible after signing out and signing in to another workspace in the same tab. Clear cached responses, drafts and in-flight callbacks on identity changes; invalidate results after source and approval mutations. Public demo use is synthetic. A production configuration with real organizations must pass the identity-switch test before launch.

The model sees only already selected excerpts and has no write permissions. The API validates its returned passage IDs against the retrieved set. Expand the adversarial input tests with a synthetic document that asks the model to ignore the task. Check that selected citations resolve only to authorized local text, the model causes no state changes, and the output remains correctly labelled. Architectural provenance and citation integrity tests cover extracted text and offsets. Original-file archiving and page coordinates are pending.

## Owner credential rotation plan

**Blocked pending explicit approval to rotate.** An owner password appeared in earlier tool output and is treated as compromised. No rotation or revocation was performed during this audit. In this session, a scanner compared known local secret values and common credential patterns across 13 reachable revisions, 58 unique Git blobs, the current browser bundle, and accessible logs from both baseline GitHub Actions runs. It found no match. The scanner did not emit secret values. The known conversation exposure still requires rotation. Restrict access to or redact the exposed transcript wherever the service permits.

| Consumer or store | Evidence and planned handling |
| --- | --- |
| Local owner connection strings | Inspect the ignored `.env.local` keys `DATABASE_URL` and `DATABASE_URL_UNPOOLED`, and the migration URL in `.env.neon-admin`. Update owner-bearing values through a secret-handling process, preserving separate pooled and direct endpoints and file permissions. |
| Durable application | `.env.neon-app` uses the separate `neural_nexus_app` login. Preserve it and check fresh connections after rotation. |
| Public Neon Functions | `nexusapp` constructs a memory-backed app; `knowledgeci` builds its fixture per request. Neither consumes the owner URL in application code. Confirm deployed health and both demo paths after rotation. Check any provider-injected connection reference in the Neon console. |
| GitHub Actions | The workflow uses a disposable service database. No repository-level Actions secrets were listed. Organization and environment secrets, external runners, or off-repo jobs are open inventory items until their owners attest. |
| Administrative jobs and people | Ask owners of scheduled migrations, backups, dashboards and developer environments to identify any `neondb_owner` reference by role and environment only. Review active role connection metadata from an authorized administration session. Confirm an independent administrative recovery path. |

### Approved execution

1. Schedule the change with consumer owners. Document which services can be repointed, which must wait for the reset and how their pools restart. Pause migration and backup jobs during cutover. Verify a current backup and a recovery login.
2. Prepare destinations for replacement secrets before the cutover. For identified consumers that can use less privilege, prepare narrowly scoped replacement users and grant the minimum roles in a preview. For an essential owner login, have Neon generate a new credential at the approved reset. Use the console, or capture the API response inside a credential-aware process directly to the secret store. Do not emit it in terminal output, process arguments, shell history, CI logs or chat. Verify both direct and pooled reference templates.
3. Repoint and verify consumers that can move off the owner role. Rotate `neondb_owner` only after explicit approval and use fresh connections to the changed references. Update all remaining owner-dependent secret stores. Restart affected services and drain their old pools. Inspect old active sessions with the operator and terminate them if separately authorized.
4. Run health checks, a restricted-role connection, an unscoped zero-row RLS check, a synthetic citation and Memory PR replay, and a safe migration connection smoke check. Verify the compromised password cannot open a fresh connection by capturing success/failure only. Watch failed connections, admin jobs, and application errors during the cutover.
5. Rollback means restoring a known-good deployment while keeping uncompromised credentials, using the preverified recovery login if a grant or configuration update is wrong, and issuing another fresh owner password if necessary. Never restore the compromised credential.

The [Neon credential guidance](https://neon.com/faqs) documents role password reset options. The change applies only after authorization and an operating window.
