# ECHO PRISM architecture

PRISM adds private departmental memory to the existing Neural Nexus application. It reuses ingestion, retrieval, Decision DNA, Memory PR and Knowledge CI within one authorized department. Legacy private and public synthetic configurations retain their existing paths.

```mermaid
flowchart LR
    U[Server-verified account] --> V[One organization and department vault]
    V --> R[Owner drafts a typed disclosure]
    R --> H[Different owner-department reviewer]
    H --> P[Recipient projection]
    P --> A[Purpose-scoped Ask and Radar]
    V --> K[Knowledge CI and source version history]
    K -->|Approved version changes| X[Invalidate release and audit]
    X --> P
```

Each vault has a row with an organization and department primary key. The application uses a dedicated restricted login and sets organization, department, and purpose transaction-locally. Both tables have forced RLS. Each write locks the vault and commits vault, audit, and projection changes together.

An outgoing disclosure records its original source ID and exact approved version and hash inside the owner vault. A successful review creates a separate random package ID. Recipient rows contain the package ID, originating and receiving departments, purpose, component, delay in days, schedule impact, mitigation status, and approval and expiry dates. The scoped retrieval path reads those columns, with no join to the owner vault.

Cross-department Radar uses the released delivery fields and current incidents in the recipient’s own vault. Both evidence sides are inspectable. The rule looks for the same catalog component and an affirmative delivery disruption. It offers a historical comparison for review and carries no calibrated confidence score.

The first slice uses catalog components BRACKET-12, PUMP-7 and VALVE-4. Supported department slugs are `hr`, `finance`, `business`, `engineering`, `production`, `procurement` and `logistics`. Source text remains department-private. Release values are entered and approved by people, with no automated verification against the contract. See [privacy controls](PRIVACY_AND_ACCESS_CONTROL.md).
