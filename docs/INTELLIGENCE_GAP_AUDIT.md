# Neural Nexus intelligence gap audit

Baseline: `e8e455f`, the P0 preview candidate. The public deployment and the P0 preview are separate releases. The P0 preview verified persistent synthetic sessions, same-tab identity isolation, restricted-role RLS, and authorized Memory PR. The public deployment predates that preview. See [P0 acceptance](P0_RELEASE.md) for the evidence.

| Capability | Baseline implementation | PRISM slice |
| --- | --- | --- |
| Ingestion | Real TXT, Markdown, DOCX and selectable PDF extraction. Versioned text and passage offsets. | Same parser in private departmental vaults. Original file bytes, OCR, image/table extraction, automatic claim classification, and mixed-document routing remain open. |
| Ownership | Authorization and RLS scope by organization workspace. | Seven server-configured department types, organization-and-department RLS and a reader role. All original records are private to their vault. Section-level classifications and custom departments remain open. |
| Ask Nexus | Deterministic term/alias ranking with optional citation selection. Local Ollama verified previously with two excerpts. | Private vault search and a separate released-package search. Both are extractive. |
| ECHO Radar | Deterministic project-to-project incident matching. Synthetic Alpha/Beta example. | One narrow comparison between an authorized delivery update and a current incident in the recipient vault. Communication-gap analysis and general semantic relevance remain open. |
| Knowledge CI | Version comparison, explicit source dependencies and shortest-path traversal, with manual linked-record dispositions. | Existing pipeline runs in one vault. Approving a version that backs an active release invalidates the release atomically. No cross-vault raw dependency graph. |
| Privacy governance | Workspace role and review checks with no cross-department package. | Typed delivery package, independent reviewer, expiry, revocation and owner-side audit. One purpose, one recipient and one source version per release. |
| Cloud | Neon PostgreSQL and Functions integrated. Auth, Realtime, Object Storage and AI Gateway were reported provisioned for the existing deployment. | Dedicated schema-only preview path; only PostgreSQL and Functions participate. |
| Evaluation | NEXUS-BENCH v1 had 30 questions over 15 synthetic documents. Keyword Recall@5 was 96.3% and contextual Recall@5 was 100%. | Restricted-role acceptance tests and a small labelled delivery smoke fixture. The full independent v2 benchmark remains open. |

The implementation and status boundary is described in [PRISM architecture](ECHO_PRISM_ARCHITECTURE.md) and [privacy and access control](PRIVACY_AND_ACCESS_CONTROL.md).
