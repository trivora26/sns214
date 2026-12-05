# Neural Nexus 2.0: plan and blockers

December 5, 2026, 23:14 IST. Coordinator: Claude Sonnet 5.5. This is planning only. No connector, schema or Adaption code was written. Owner decisions in the 2.0 directive are binding.

## Checkpoint (P0): not yet accepted

| Item | State |
| --- | --- |
| Wave 1 redesign | Committed (`11c44d8`), pushed, live at `sns214.vercel.app` |
| Phone layout pass | Uncommitted, not deployed; 60 server and 30 browser tests pass locally |
| Backups | `~/neural-nexus-backups/`: pre-redesign, and the current uncommitted tree |

## Findings that block or reshape the plan

| ID | Severity | Finding | Consequence |
| --- | --- | --- | --- |
| N-1 | Critical | The live site lets anyone choose any identity | **No real Gmail, Drive or GitHub data may enter this deployment.** Connectors need real user sign-in and a separate, non-public deployment |
| N-2 | High | A department vault is one JSON document, limited to 100 sources and 2 million characters | Imported mail and repositories need new tables, row-level security and a migration |
| N-3 | High | OAuth refresh tokens would need storage; there is no key service | Encrypt with a key held outside the database, document the limit, and support revocation |
| N-4 | High | `gmail.readonly` is a restricted scope. Testing status allows 100 named test users and tokens expire after 7 days; production needs verification and a recurring security assessment that can take weeks | Gmail can only be shown with named test accounts for now |
| N-5 | Medium | Community reports say `drive.file` folder selection does not grant the files inside. Not confirmed in official documentation | Start with individually selected files; test folders before promising them |
| N-6 | High | A dense retrieval arm needs embeddings. A hosted embedding service would receive content that was never selected for external inference | Use local embeddings (new dependency, unproven on Neon Functions) or leave the arm out |
| N-7 | High | Current Adaption code is gated to synthetic data and has no redaction, payload preview or consent record | Selected real mail needs a new consent path, a replaced key and read retention terms |
| N-8 | Medium | A bandit needs many labelled queries; the current set is 30 | Offline and shadow modes only; claim no learning |
| N-9 | High | The previously stated deadline is 09:00 IST on December 6, under 10 hours away (not verified against the brief) | The full directive does not fit before it |
| N-10 | High | The backend branch expires December 12 | Move or extend before any longer work |

## Proposed common source contract (for review, not implemented)

Adapter operations: `connect`, `listCandidates(projectContext, cursor)`, `preview(candidate)`, `importApproved(ids)`, `sync(cursor)`, `disconnect`, `purge`.

Rules: candidates are never persisted as sources; only approved IDs are fetched in full; `(workspace, connector, external_id, content_hash)` makes import idempotent; each record carries owner, department, permission, provenance and status; authorization is checked before retrieval and again before any outbound payload is built.

Fields: those in the directive, mapped onto existing sources and immutable versions rather than a second source model.

## Order if work starts

1. Real sign-in and a private deployment (N-1). Nothing real is connected before this.
2. Source tables, migration and security tests (N-2, N-3). One writer: Codex.
3. GitHub App, read-only, selected repositories. It has the lightest approval path.
4. Drive with Picker and selected files.
5. Gmail with test users.
6. Adaption consent path, then shadow-mode retrieval.

Webhooks and push come after polling works. Until then, show "last synchronized at".

## What fits before the stated deadline

| Do | Why |
| --- | --- |
| Accept the checkpoint and deploy the phone layout | Finished and tested |
| Clean workspace with linked, labelled synthetic records | The overview map is empty today |
| Four destinations: Briefing, Memory, Discover, Sharing (frontend only, existing routes kept) | Simplifies the product with low risk |
| Demonstration script with synthetic fixtures | The directive allows labelled fixtures |
| Present connectors as designed, not built | Truthful |

Ownership as directed: Codex backend, Antigravity frontend, DeepSeek bounded evaluation, Opus only for critical review. None of them has been started for this phase.

## Sources

- Google, restricted scope verification: <https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification>
- Google, app audience and testing status: <https://support.google.com/cloud/answer/15549945>
- Google, choose Drive API scopes: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
- Community report on Picker folders: <https://groups.google.com/g/google-apps-script-community/c/5Ll7dY9ibmw>

Facts above come from search summaries, not a full reading of the pages. GitHub App permissions, Gmail Pub/Sub setup and Drive channel renewal are not yet researched.
