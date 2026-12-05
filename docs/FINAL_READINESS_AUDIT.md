# Final competition-readiness audit

## Scope and evidence

Baseline audited December 5, 2026 at `21e8758` on a clean local `main` tracking `origin/main`. The audit covered the Vite dashboard's nine hash destinations, Express routes, source extraction, ranking and model adapter, the PostgreSQL migration and store, Neon Function handlers and config, tests, benchmark artifacts and submission docs. The deployed Overview was inspected at 1280 × 800 and 375 × 812. Independent delegates returned separate reports. [Execution record](MODEL_ROUTING.md)

| Check | Result |
| --- | --- |
| `npm run build` | **Verified.** Vite 8.4.1, 27 modules, 66 ms. JS 33.91 kB (10.52 kB gzip); CSS 13.88 kB (4.20 kB gzip); HTML 0.55 kB. |
| `npm test` with local PostgreSQL | **Verified.** 7 passed, 0 failed, 0 skipped. |
| `npm run test:browser`, local | **Verified.** 3 passed. |
| `npm run test:browser`, existing Neon dashboard | **Partially implemented.** 2 passed; approval failed with UI error “Memory PR does not exist.” Radar at 375 px and PDF ingestion passed. |
| Reproduction of missing Memory PR | **Verified.** Two local app instances shared the signing secret and accepted the same cookie. Instance A proposed a change with three affected records; instance B showed zero open changes and returned 404 on review. The live request routing cause was not observed directly. |
| Private Neon PostgreSQL | **Verified.** Read-only connection as `neural_nexus_app` to database `neural_nexus`. Role lacks superuser and `BYPASSRLS`; RLS is enabled and forced, and zero rows are visible without tenant context. The prior deployment write/read round trip is recorded in the operations guide. |
| Hosted dashboard health | **Verified.** HTTP 200 reported memory storage. Neon CLI confirmed both Functions deployed. |
| Fresh synthetic dashboard | **Verified.** 7 sources, 0 open Memory PRs, 0 affected records, and 1 Radar discovery. The reported 1 review and 3 affected records describe the state after proposing the retry update. |
| NEXUS-BENCH v1 | **Verified.** A clean rerun in a temporary output directory reproduced 96.3% keyword Recall@5 and 100% contextual Recall@5 on 30 questions and 15 synthetic documents. Committed artifacts were preserved. |
| Actual inference | **Verified locally.** Ollama `llama3.1:8b` returned `model-selected` and selected the correct retry-policy citation in a two-excerpt smoke case. Public demo offers deterministic extraction. |
| GitHub | **Verified.** Private repository, accessible to the authenticated account; prior CI for `21e8758` passed. The repository listed four collaborators and zero pending invitations. Designated judge access remains unconfirmed without their GitHub identities. |

## Feature inventory

| Feature | Status | What the implementation does and where it stops |
| --- | --- | --- |
| Overview | Implemented, insufficiently tested | Actual session counts, demo action, Radar card, timeline and committed evaluation. Nine flat navigation links and a large decorative hero push meaningful activity down on desktop and mobile. `src/main.js:114–150,212–230` |
| Knowledge Library | Fully implemented and verified for selectable text | Pasted text, TXT, Markdown, DOCX and selectable-text PDF extraction. Versioned extracted text, hashes and character offsets. Bulk upload, OCR, and binary download are absent. `src/server.js:18–60,131–134` |
| Ask Nexus | Partially implemented | Version-pinned excerpts, contextual term aliases, optional follow-up and abstention. Historical filters do not completely separate rejected material from accepted history. Cached answers can remain visible following approval and identity changes. `src/domain.js:234–269`, `src/main.js:163–170,278–395` |
| Decision DNA | Partially implemented | Existing decisions appear as filtered versioned records with their authored rationale. No structured decision extraction. `src/main.js:152–160` |
| ECHO Radar | Partially implemented | Alpha/Beta discovery, matching excerpts, solution and persistent feedback in the workspace. Existing algorithm uses cross-project issue/incident pairs and aliased term overlap. No vector retrieval, reranking, independently scored confidence or comparative explanation of important differences. `src/domain.js:103–121,223–232` |
| Knowledge CI | Partially implemented | Proposes an immutable version at the application layer. Shows changed excerpts and follows persisted source links. Local fixture verifies the exact three records and a shortest path to each. Sentence multiset and reorder detection are incomplete; a bounded traversal can omit deeper dependents. Dependencies are source-level and human-entered. No model-generated impact explanation or semantic claim adjudication. `src/domain.js:44–87,123–144` |
| Memory PR | Partially implemented | Reviewer-only approval and rejection, audit events, stale impact check and previous versions are covered locally. An authorized reviewer can currently approve their own proposal. Request changes and defer are absent. Hosted review is intermittent with isolated in-memory state. `src/domain.js:166–221`, `src/store.js` |
| Decision Preflight | Implemented, insufficiently tested | Retrieves precedents and related open reviews. API test verifies review linkage and historical evidence. There is no dedicated Chromium coverage or formal recommendation scoring. `src/server.js:174–185` |
| Timeline and audit trail | Implemented, insufficiently tested | Workspace event stream and review links. Application history is persisted in private mode; no tamper-evident database log or archival workflow. `src/domain.js:30–33`, `src/main.js:110,221` |
| Tenant boundaries | Partially implemented | Live private role and forced RLS verified; HTTP test covers limited cross-tenant cases. Existing CI uses the PostgreSQL service superuser, so it does not validate forced RLS. Sonnet confirmed stale answer data can cross a sign-out/sign-in boundary within one tab even though server requests are scoped. Binary access isolation is inapplicable until file storage exists. |
| Public hosted workspace | UI and demo only | Real feature workflows, backed by an in-process synthetic workspace. It has no private organizational data or durable identity. A 40-workspace limit per process and cross-instance state loss undermine judging reliability. `cloud/dashboard.ts:5`, `src/server.js:80–128`, `src/store.js:40–53` |
| Private workspace | Fully implemented and verified within the current scope | Restricted-role PostgreSQL workspace storage and server-issued membership via configured bearer identities. Managed multi-user lifecycle and public private-mode hosting were not verified. |
| Managed Auth, Realtime and Object Storage | Provisioned, not application-integrated | Neon confirmed enabled Auth, enabled Realtime and a private `uploads` bucket. Code uses configured bearer identities, manual refreshes and extracted text only. |
| Neon AI Gateway | Provisioned, not application-integrated | Configured on the branch, while the app model adapter supports Ollama and opt-in Hugging Face. No paid Gateway call was attempted. |
| Dense retrieval, reranking, OCR and transcription | Not implemented | No dependency, model registry route, embedding index or API calls for the four proposed specialist models. |
| NEXUS-BENCH v2 and user experiment | Not implemented | The existing benchmark is a synthetic retrieval fixture. It has no independent participant results, dense comparisons or claim-level impact track. A trial protocol is in [DEMO.md](DEMO.md#reproducible-user-experiment). |

## Browser acceptance coverage

| Scenario | Evidence at baseline | Remaining gap |
| --- | --- | --- |
| A · Knowledge ingestion | One PDF upload and version read in Chromium. Four file formats and cited offsets covered in API tests. | Upload multiple documents in one user journey, then verify question and citations against the correct source versions. |
| B · Forgotten knowledge | Alpha/Beta match, solution text and feedback on mobile. | Add the Beta issue during the test, open the Alpha version, check material differences and verify feedback survives reload. |
| C · Knowledge CI | Full local review and version check. Hosted approval failed on this run. | Confirm shared state across instances, inspect dependency edges in Chromium, and verify both final and unchanged historical decisions. |
| D · Security | Existing API tests cover unauthorized access and representative foreign workspace requests. | Restricted-role CI, account-switch Chromium, state-preserving model test against an inert injected instruction, and binary access isolation once an archive exists. |
| E · Negative cases | API tests cover unsupported content, abstention, rejection, stale impact and repeat proposal. | Unrelated Radar issue, reprocessing at limits, duplicate document versions, and negative states across the browser workflow. |

## Priority before promotion

1. Fix same-tab identity leakage and stale authoritative answers. Add a Chromium test that changes identities and a separate proposal/approval invalidation test. Assert the UI clears old data even when a request completes after sign-out.
2. Move synthetic demo state to an isolated, restricted-role store with bounded retention. First verify two application instances share the same workspace and that unrelated browser sessions remain separate. Run every judge scenario on a preview branch before promotion.
3. Make Knowledge CI conservative when evidence changes structurally. Ensure duplicate passage removal and deeper dependency chains require an explicit disposition, retain the shortest real path, and exercise self-review, stale impact and competing review actions in tests.
4. Promote the product story through existing routes. Group the navigation under Overview, Memory, Intelligence and Governance; lead with evidence requiring action. Make working provenance and limits visible.
5. Expand the QA matrix A–E and establish versioned independent gold labels for the larger corpus. Add a separate impact track for changed passages and a historical Radar track with unrelated controls. Record fallback modes and matched candidate counts so a provider failure cannot masquerade as a model run.

The original deployment was used for baseline verification only. This audit made no deployment or database changes. [Production CI](https://github.com/trivora26/sns214/actions/runs/47496481830)
