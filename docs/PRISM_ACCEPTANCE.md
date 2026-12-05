# ECHO PRISM acceptance record

Baseline `e8e455f`. PRISM is a private, synthetic-only preview candidate. The existing public deployment uses a separate path.

## Test evidence

| Check | Result |
| --- | --- |
| Production and cloud asset builds | Passed with Vite 8.4.1. |
| Node API and integration suite | 33 passed, 0 failed, 0 skipped with PostgreSQL 17.10. DB tests used restricted private, demo and PRISM logins. The migration rejection test uses an administrator only to stage and roll back the invalid grant. |
| Local Chromium | 9 passed, including the full PRISM release and revocation flow at 390 px and 1440 px. |
| Hosted Chromium | Both PRISM tests passed, at 390 px and 1440 px. |
| A. Private departmental memory | Verified. The existing file parsers and vault-scoped evidence work, with source excerpts and preserved versions. |
| B. Departmental privacy | Verified across Procurement, Production, HR and Finance, a foreign organization, and direct PostgreSQL reads and writes through `neural_nexus_prism_app`. |
| C. Selective disclosure | Verified. Reviewer independence, a typed field whitelist, safe citations, and denial of private source reads are asserted. |
| D. Cross-department discovery | Verified for the narrow same-component delivery case. Wider accuracy remains experimental. |
| E. Revocation | Verified. Revoked and invalidated packages become unavailable through package, Ask and Radar routes. Owner source and audit survive. |
| F. Knowledge CI | Verified. Retry limit five to two with Decision A, Runbook B and Project C, an independent reviewer and preserved historical guidance. |
| G. Untrusted document text | Verified for the extractive PRISM path. Text is treated as evidence within the authenticated vault and cannot change the access context. Model-mediated resistance remains untested because PRISM disables inference. |
| H. Cross-instance reliability | Verified locally across two app instances on one restricted PostgreSQL database. Verified on Neon across two distinct Function URLs. The first created a proposed package, the second approved and revoked it, and both enforced the resulting state. |

See [evaluation](EVALUATION.md) for the preserved v1 results and the labelled PRISM smoke fixture. Membership rejection was added after the final architecture review identified the ambiguous `oid` reference in the migration.

## Verified execution identities

| Assignment | Requested model | Actual T3 execution | Result |
| --- | --- | --- | --- |
| Architecture boundaries | Claude Opus 5.5 | `claudeAgent / claude-opus-5-5` | Completed read-only. Required vault and projection separation. [Review ECHO PRISM privacy architecture](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3A8fb39ca2-6973-4482-855a-b9357dc75710) |
| Disclosure lifecycle | Claude Sonnet 5.5 | `claudeAgent / claude-sonnet-5-5` | Completed and integrated. Changed `src/prism.js` and its domain tests. [Implement PRISM disclosure lifecycle](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3Aa3ff5021-6129-4dfa-81ab-46f443d67a8a) |
| Workspace interface | GPT-6.2 Astra | `codex / gpt-6.2-astra` | Completed and integrated. Changed `src/prism-ui.js` and its stylesheet. [Build the departmental PRISM workspace interface](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3A29262ed6-8fd9-42dd-95dd-39a00d338414) |
| Independent evaluation assessment | Gemini 4 Hydrogen | `antigravity`; executed model field empty | Completed research route, runtime model identity unconfirmed, no edits. [Assess PRISM evidence and privacy evaluation](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3Acd964f0b-5ec8-429e-93ed-2e4faf158294) |
| Final security review | Claude Opus 5.5 | `claudeAgent / claude-opus-5-5` | Completed read-only. Identified the role-membership migration defect and one-way invalidation hardening. Both were fixed and tested. [Review integrated PRISM release boundary](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3A32149528-c221-4e97-817b-df7aaca8f07b) |

GPT-6.2 Sol coordinated, integrated the restricted persistence and application routes, and ran acceptance. DeepSeek was excluded because an earlier route exposed no exact execution identity.

## Preview deployment

- [PRISM workspace](https://br-royal-sea-bduu95ul-prismapp.compute.c-8.us-east-2.aws.neon.tech/) and [independent acceptance replica](https://br-royal-sea-bduu95ul-prismreview.compute.c-8.us-east-2.aws.neon.tech/) run on schema-only Neon branch `nexus-prism-preview`. The branch expires December 12, 2026 at 12:00 UTC.
- The deployment plan created only two Functions. The preview started with zero copied workspace records. The API replay verified authenticated cross-instance approval, recipient isolation, revocation and original-source preservation. The direct restricted-role SQL test also passed against Neon, including expiry and one-way invalidation.
- A targeted exact-value scan found no preview DSN, password or bearer token in tracked and nonignored changes, branch patch history, or generated browser assets. Credentials remain in ignored local files and Function environment configuration. Production promotion is outside this preview and the previously exposed owner credential still requires an approved rotation.

## Runtime inference

The legacy selector was rechecked with Ollama `llama3.1:8b`. It selected the correct retry-policy excerpt from two synthetic candidates in 4,149 ms in a single local run. This is a smoke result. PRISM uses extractive retrieval and sends zero content to model providers. The proposed Hugging Face embedding, reranker, OCR and transcription models were not integrated or run in this release.

## Hosted PDF timing

The PRISM preview extracted a one-page synthetic PDF in 2.1 seconds and a 1.11 MB synthetic PDF in 27.8 seconds, both HTTP 200. On the separate P0 preview, Memory PR, Radar and keyboard navigation passed. Its standard Chromium PDF test exceeded the 20-second response budget on two attempts. Direct HTTP and a separate Chromium replay of the same 1.13 MB fixture succeeded in 12.3 and 19.0 seconds. Hosted PDF response time remains variable. These are individual observations.

## Role sign-in (December 5, 2026)

The preview replaced token entry with three one-click synthetic identities: `buyer` (procurement, contributor), `reviewer` (procurement, reviewer) and `planner` (production, read-only). The earlier preview bearer accounts, including HR, are retired; the deployed Functions rejected all four old tokens with HTTP 401. Earlier token-based results above describe the preceding release.

Locally, 39 tests passed with restricted-role PostgreSQL (0 skipped) and 10 Chromium tests passed. On the hosted preview, the two-Function replay and 3 Chromium tests passed. Session expiry was tested locally only. An independent Claude Opus review found no critical or high-severity defect; two low-severity session findings were fixed.

Open limits: anyone with the preview URL can act as any identity and write to the single shared workspace. The sign-in limit (30 per minute) and API limit (150 per minute) are shared by all visitors on each Function instance, so one visitor can exhaust them. Confinement to synthetic data rests on the branch check and workspace naming, not on inspecting stored records.
