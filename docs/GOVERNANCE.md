# Data model and governance

| Record | Stored data |
| --- | --- |
| Workspace | Server-derived tenant key and transactional JSON projection |
| Source | ID, title, type, project, approved version pointer, dependencies, revalidation status |
| Version | Stable ID, ordinal, extracted text, text SHA-256, author, source name, recorded time |
| Citation | Source ID, version ID, start/end character offsets, exact excerpt |
| Change request | Base/proposed IDs, before/after excerpts, affected record IDs, dependency paths and expected version/status |
| Discovery | Current issue and historical incident version IDs, overlap terms, cited resolution, feedback |
| Audit event | Actor, time, action, source/change references, and before/after hashes for changes |

The application's data model supports policies, decisions, runbooks, project recommendations, incidents, issues, meetings and reports. Decision DNA displays the rationale and alternatives recorded in source text. Dependency edges are chosen during ingestion from sources in the same workspace. Knowledge CI finds one shortest actual path per affected record with a bounded breadth-first traversal. The UI displays direct dependencies and transitive hop counts. A textual change in a cited source flags dependent records conservatively.

A proposal leaves its source's approved pointer and downstream versions intact. A reviewer chooses updated, confirmed valid, superseded, disputed or no longer applicable for each impacted record. Updating creates a separate version. A rejection records the rationale and preserves approved pointers. A Postgres transaction serializes concurrent approvals under a workspace row lock. The reviewer retries safely, and evidence or dependency changes require a fresh review. Accepted Radar feedback is idempotent, and a workspace at its audit capacity rejects new audited writes without removing earlier events. Version bytes in this system refer to the extracted text. Original binary objects and page coordinates are outside the implemented citation format.

Tenant IDs and roles originate from the server's authenticated account map. PostgreSQL applies forced RLS with a transaction-local tenant setting. A restricted application role should have read/write access only to the workspace table. The workspace aggregate and review events are API-level history. A database operator with administrative access can alter stored state, so this design does not provide tamper-evident history. Demo reviewers are synthetic identities. Private-mode reviewer roles should be issued to named human accounts. Workspace-level permissions apply to all members of a tenant. Document-specific ACLs, dedicated background workers, and external identity lifecycle management are pending.

Upload content is data. The model sees only retrieved excerpts and can return only selectors that resolve to those excerpts. It has no tool or mutation access. HTML uses escaping, a content security policy and same-origin requests. Hosted model inference requires explicit deployment authorization and a separate opt-in on the question. The hosted demo is designed for synthetic inputs and is isolated from the private PostgreSQL database.

## Departmental disclosure review

In PRISM mode a contributor or reviewer drafts a delivery release and a different reviewer in the same owner department must approve it. An open Memory PR on the source prevents release approval. Approving a source change retracts an existing release tied to the previous version. Expiry and revocation block future use in the recipient’s Ask and Radar. Provenance and review notes stay within the owning department. See [privacy and access control](PRIVACY_AND_ACCESS_CONTROL.md).
