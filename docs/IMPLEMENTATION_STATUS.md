# Implementation ledger

| ID | Phase | Owner | Status | Files | Verification | Review or blocker |
| --- | --- | --- | --- | --- | --- | --- |
| NX-01 | Audit and architecture | GPT-6.2 Sol | Complete | INITIAL_AUDIT.md, ARCHITECTURE.md | Workspace, brief, GitHub and Neon CLI audited | Claude Opus independent architecture review |
| NX-02 | Neon | GPT-6.2 Sol | Complete | neon.ts, cloud/, db/ | Plan, deploy, live endpoint, Neon persistence, restricted-role RLS, bucket object round trip and Realtime change | Auth, Realtime and bucket were provisioned or present. Application wiring tracked below. |
| NX-03 | Ingestion and retrieval | GPT-6.2 Sol | Complete | src/server.js, src/domain.js | Local tests for TXT, MD, DOCX, PDF, citations, follow-ups and tenant boundaries | Text-based extraction and scoped citations |
| NX-04 | Knowledge CI and Memory PR | GPT-6.2 Sol | Complete | src/domain.js, src/store.js, tests/ | PostgreSQL and browser tests for approval, stale impact and history | Claude Opus reviewed atomicity and tenancy. Version labels and feedback idempotency were tightened after review. |
| NX-05 | Radar, Decision DNA, Preflight and Timeline | GPT-6.2 Sol | Complete | src/main.js, src/domain.js | Radar browser test, preflight and linked source tests | Fixture demonstrates cross-project discovery |
| NX-06 | Evaluation | GPT-6.2 Sol | Complete | bench/, EVALUATION.md | 30-question deterministic and local model runs | DeepSeek independent evaluation design |
| NX-07 | Managed integrations | GPT-6.2 Sol | Pending | src/model.js, OPERATIONS.md | Hosted provider privacy gate tested with fixture | Managed Auth, Realtime, uploaded binary storage, GitHub connector, vector retrieval and reranking pending. Neon Gateway inference needs credits. |
| NX-08 | Deployment and submission | GPT-6.2 Sol | Complete | README.md, DEMO.md, cloud/, .github/ | Local and live Chromium runs. Source pushed to the supplied private repository. | Public application serves a synthetic session. |

## ECHO PRISM

| Area | Status |
| --- | --- |
| Departmental vaults and restricted-role forced RLS | Verified on local PostgreSQL. |
| Typed delivery release, independent human review, revocation and source-version invalidation | Verified across two locally running instances. |
| Browser workflow from ingestion to revoked package | Verified in mobile and desktop Chromium, locally and on the private preview. |
| Cross-instance hosted storage | Verified on two Neon Functions backed by the same restricted pooled database. |
| Cross-department Radar | Partially implemented. Delivered-package comparison and local incident evidence run deterministically. General semantic matching is pending. |
| Classification and ingestion | Partially implemented. Parser and source-version provenance are available. Automated ownership and section routing, external connectors, original bytes, OCR, and transcription are pending. |
| Retrieval models | PRISM extractive paths verified. Hugging Face embeddings and reranking remain unimplemented. Previous local Ollama evidence applies to legacy Ask only. |
| Communication gaps and NEXUS-BENCH v2 | Not implemented. See [evaluation](EVALUATION.md) for synthetic acceptance and smoke results. |
