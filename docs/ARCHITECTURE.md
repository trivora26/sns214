# Architecture and implementation decisions

Status: Accepted for the prototype.

The Node service serves the Vite UI and owns authentication, extraction, retrieval and governance. A PostgreSQL workspace row holds the current projection, immutable source versions and append-only audit entries. Each mutation runs in one transaction under a row lock, with transaction-local tenant context used for row-level security. Tenant IDs and reviewer roles come from configured identities or a signed synthetic-demo session. A version snapshot on every affected record prevents stale approvals. The design uses the PostgreSQL wire protocol on local Postgres and Neon, with deployment credentials supplied through environment variables.

An aggregate keeps transactions and tenant isolation simple at hackathon scale. Large tenants will need normalized source, chunk, dependency and audit tables with composite tenant foreign keys, indexed search and background extraction jobs. The prototype bounds uploads and the number of retained versions. A stateless cloud host can use Postgres for durable mode. Synthetic demo mode uses bounded in-process state and each browser has its own workspace.

The model adapter accepts retrieved, tenant-scoped excerpts. Local inference is available through Ollama. Hosted Hugging Face inference requires a separate explicit authorization flag. Model output can select and order verified excerpts. All writes, impact traversal and review decisions use deterministic application logic.

## Requirements traceability

| Requirement | Implementation | Verification |
| --- | --- | --- |
| PDF §3.1 Multi-source ingestion | Text, Markdown, DOCX and PDF extraction; versioned Library | Ingestion and duplicate checks |
| PDF §3.2 Contextual retrieval | Ask Nexus, current/history scope, evidence excerpts and follow-up context | Retrieval benchmark and HTTP tests |
| PDF §3.3 Organizational memory | Decision DNA, Timeline and source versions | Immutable history checks |
| PDF §3.4 Generative AI | Optional model-assisted evidence selection, verified citations | Adapter tests and model smoke run |
| PDF §3.5 User experience | Overview, Library, search and review views | Production build and browser workflow |
| PDF §4.1 Forgotten knowledge | ECHO Radar compares current issues to historical reports across projects | Alpha–Beta fixture and feedback test |
| Directive §11 Knowledge CI | Version diff, deterministic dependency traversal and impact review | Retry-policy 5 → 2 acceptance test |
| Directive §2 Memory PR | Reviewer-only atomic approval, rejection and audit history | Tenant, role, stale and retry assertions |
| PDF §5 and §6 Delivery | Cloud deployment, GitHub source, evaluation and demo walkthrough | Live endpoint and repository verification |

## ECHO PRISM departmental memory

The optional private PRISM runtime scopes the existing evidence engine to a separate PostgreSQL vault per organization and department. Approved sharing uses a separate, purpose-restricted table of typed values. The underlying source and review stay within the owner’s vault. Both tables use forced RLS, and version changes and release revocation commit atomically. See [ECHO PRISM architecture](ECHO_PRISM_ARCHITECTURE.md).
