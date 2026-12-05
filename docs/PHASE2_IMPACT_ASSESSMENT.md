# Phase 2 impact assessment

Updated December 5, 2026 for the judging-ready master prompt. Coordinator: Claude Sonnet 5.5. The brief's deadline (09:00 IST, December 6) was not independently checked.

## Baseline

- Branch `feature/echo-prism` at `2764987`, with uncommitted Adaption work and documents.
- Last run on this tree: both builds pass, 53 of 53 server tests (none skipped), 10 of 10 browser tests, on a local Postgres 17.

## Architecture (confirmed in code and configuration)

- Vite and vanilla JavaScript frontend on Vercel. `vercel.json` forwards `/api` and `/health` to a Neon Function.
- Express backend on Neon Functions; Neon Postgres with forced row-level security.
- PRISM mode: one private vault per department, typed four-field releases, a separate reviewer, recipient projections.
- Synthetic role sign-in (Buyer, Reviewer, Planner) with signed, revocable sessions.

## Verified capabilities and gaps in the signature scenario

| Step | Exists, with tests | Gap |
| --- | --- | --- |
| 1 Source change | Versions kept, changed passages shown, timestamp and author | No supplier record seeded with price and negotiation notes for this story |
| 2 Knowledge CI | Previous and new passage, recorded dependency path with explanation | No "possible relationship" or "inference" labels, because none are produced |
| 3 AI analysis | Adaption explanation with validated citations (local only) | Output has statements and uncertainty; no separate implications or review actions |
| 4 Proposal | Source link, four fields, recipient, expiry | No reason for sharing; no validation warnings |
| 5 Approval | Self-approval refused, reviewer and time recorded, audit entry | None found |
| 6 Production retrieval | Cited released facts | None found |
| 7 Unauthorized retrieval | Private price questions get no evidence | **No audit event is recorded.** A reader cannot write a vault, so this needs a design decision |
| 8 Revocation | Retrieval, Radar and in-flight model answers respect it; audit kept | None found |

Not verified: any of these steps on a hosted deployment of the current code.

## Other limitations

- No managed key service and no application-layer encryption.
- No event stream. ECHO Flow can only project recorded vault audit entries and release states.
- Dependencies do not cross departments.
- The backend preview branch expires December 12, 2026 at 12:00 UTC.
- `https://sns214.vercel.app` serves the old `main` interface and has no working backend.
- The Vercel preview of `2764987` is behind Vercel sign-in and is unverified.

## Approval and credential status

- **Synthetic inference approval: not given.** Real Adaption calls were nevertheless made on December 5, before this requirement was stated: two benchmark runs and one probe, all on invented fixtures.
- **Credential readiness: not confirmed.** No further live calls until the owner confirms it and approval is explicit.

## Work packages

| Order | Work | Writer | Depends on |
| --- | --- | --- | --- |
| P1 | `ADAPTION_ENABLED` and `ADAPTION_SYNTHETIC_ONLY` gates; reason for sharing and reviewer context | Hydrogen | Nothing |
| S1 | API-level check of the signature scenario, new files only, separate worktree | DeepSeek | Nothing |
| P2 | Refusal audit event | Hydrogen | Design decision |
| V | Hosted verification of the Vercel deployment | Coordinator | Owner's Vercel sign-in |
| P3 | Live Adaption on the Neon preview | Coordinator | New key, approval, usage cap |
| P4 | ECHO Flow from recorded events | Hydrogen | P0 scenario accepted |
| D | Evaluation, security, encryption design, impact, business, runbook, release reports | Coordinator, DeepSeek | Verified results |

## Planned file and contract changes

- P1: `src/adaption.js`, `src/server.js`, `src/prism.js`, `src/prism-ui.js`, `src/main.js`, `cloud/prism-preview.ts`, `neon.prism-preview.ts`, `.env.example`, tests, `docs/ADAPTION.md`.
- API: disclosure proposals accept an optional `reason`. It stays in the owner vault and never enters a recipient projection.
- Database: no migration. The reason is stored in the existing vault JSON.

## Security implications

- Adaption becomes disabled by default and refuses to run without the synthetic-only flag.
- The synthetic-only flag is an operator assertion. The server cannot tell whether text is synthetic; it can only require the synthetic demo-login workspace.
- The reason field is free text inside the origin department. It must not reach recipients, Adaption or ECHO Flow.

## External and deployment dependencies

Neon Functions and Postgres, Vercel (frontend only), Adaption (optional). Backend secrets belong on the Neon Function, not in Vercel. Production release needs the owner's authorization.

## Risks and rollback

| Risk | Rollback |
| --- | --- |
| P1 breaks the current preview | Redeploy `2764987` to the preview branch |
| Vercel preview fails | Production stays unchanged |
| Provider unavailable or unapproved | Leave `ADAPTION_ENABLED` unset; extractive answers continue |
| Time runs out | Drop P4; document ECHO Flow and encryption as not implemented |
