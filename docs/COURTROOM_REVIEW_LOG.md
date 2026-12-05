# Courtroom review log

Judge: Claude Sonnet 5.5. Opened December 5, 2026. Reviewers examine each proposal independently. Verdicts are recorded only after their findings arrive and are answered.

Judging weights: Innovation 20, Implementation 20, AI usage 15, Cloud 15, Impact 15, UX 5, Business 5, Presentation 5. The brief's deadline is 09:00 IST, December 6, 2026 (not independently checked).

## C-0: Adaption gates and review context (already in progress)

Delegated to Hydrogen **before** this process existed. It gets no prior verdict, only implementation acceptance.

- Adaption off unless `ADAPTION_ENABLED` and `ADAPTION_SYNTHETIC_ONLY` are both `true`.
- Optional private "reason for sharing" on proposals, and warnings for the reviewer.
- Evidence required: tests showing no provider call when any condition is missing, and the reason absent from every recipient response.

## C-1: ECHO Flow

| Question | Proposal |
| --- | --- |
| What | A page showing a department's recorded events moving through source, vault, policy gateway and recipient, with a timeline, node inspection and a labelled synthetic replay |
| Why | The cross-department boundary is the differentiator and is hard to see in forms and lists |
| Who benefits | Judges, reviewers, department users tracing what was shared |
| Reuse | Vault audit entries and release states; existing visual system; no new dependency |
| Changes | A read-only, department-scoped projection; one new view |
| Can fail | Looks like live telemetry; leaks another department's events; unreadable on mobile; eats time from the core scenario |
| Expected judging benefit | Innovation, UX, Presentation |
| Evidence of success | Every item traces to a stored record; a Planner sees no Procurement internal event; keyboard, reduced-motion and mobile tests |

## C-2: Live Adaption on the hosted preview

| Question | Proposal |
| --- | --- |
| What | Enable Adaption on the Neon preview for Ask Nexus and Knowledge CI |
| Why | AI usage is 15 points and the default product calls no model |
| Who benefits | Users wanting a plain explanation of cited evidence |
| Reuse | The existing adapter, retrieval and citation checks |
| Changes | Backend environment variables and a redeploy |
| Can fail | Wrong or inconsistent answers on stage; cost abuse through open demo sign-in; provider outage; data-retention terms unverified |
| Measured so far | 3 of 5 expected facts (baseline 4); 5 or 6 of 7 correct refusals (baseline 3); outputs vary between identical runs |
| Expected judging benefit | AI usage, Innovation |
| Evidence of success | Hosted calls with resolving citations; honest failure state; new key, owner approval and usage cap in place first |

## C-3: Audit event for refused private questions

| Question | Proposal |
| --- | --- |
| What | Record that a released-scope question about private matters was refused, without storing the question |
| Why | The brief's step 7 requires it; nothing is recorded today |
| Who benefits | Owners and auditors |
| Reuse | Vault audit entries |
| Changes | A write caused by a read-only account; who may see the event; a limit so it cannot be flooded |
| Can fail | Readers gain a write path; origin departments learn what recipients ask; audit capacity exhausted; a keyword match mislabelled as a security refusal |
| Expected judging benefit | Implementation, security evidence |
| Evidence of success | Negative tests for write access, content, visibility and flooding |

## Cross-examination and verdicts

Reviewers: technical and security (`cd0c364b`), design (`55453698`), business, competition and research (`f206a6e8`). All three ran `claude-sonnet-5-5`, as does the judge.

The business reviewer could not find judging weights, a deadline or a refusal-audit requirement in `PROJECT ECHO.pdf`. All three come from the owner's own prompt and are unverified against the brief.

### C-0: implementation acceptance

Accepted. Coordinator rerun: builds pass, 58 of 58 server tests (including the scenario check), 11 of 11 browser tests. Not verified hosted. Hydrogen's execution identity is unconfirmed.

### C-1: ECHO Flow. Verdict: RED, deferred

| Objection | Source | Response |
| --- | --- | --- |
| Deliveries, reads and refusals are not stored, so a flow would invent them | Technical | Accepted |
| A still lifecycle strip on each release card is clearer and accessible | Design, technical | Accepted as the substitute |
| Takes time from hosted verification and the core journey | All three | Accepted |
| Makes the department boundary visible to judges | Defence | Partly accepted; the strip covers it |

Dissent kept: the technical reviewer would allow it (Amber) with strict data rules. **This defers an item the owner listed as P1 and as acceptance point 9. The owner may overrule.**

### C-2: live Adaption. Verdict: AMBER, off until every condition is met

Conditions: owner approval; replaced key; usage cap at the provider; both gates set on one Function only; retention terms read; a synthetic-data warning in the interface; hosted runs of the exact demo questions with failures reported; hosted outage and revocation checks; rehearsed extractive fallback.

| Objection | Source | Response |
| --- | --- | --- |
| Finds fewer expected facts than the baseline, and varies between runs | All three | Accepted; make no accuracy claim and show cited text |
| Reject for now | Design | Same effect as the conditions; it stays off |
| Enable Knowledge CI only, not Ask | Business | Rejected: the owner asked for both. The risk remains |
| Cost abuse through open sign-in | Technical | Accepted; provider cap is a condition |

### C-3: refusal audit. Verdict: RED, deferred

| Objection | Source | Response |
| --- | --- | --- |
| Gives read-only identities a write path near the deadline | Business, design | Accepted |
| A naive write would make the Planner's question fail | Technical | Accepted |
| An empty keyword match is not a security refusal | All three | Accepted |
| A safe counter design exists without a migration | Technical | Accepted as the later design |

Dissent kept: the technical and design reviewers would allow it with that design and its tests. **Consequence: step 7's audit event is not met and must be stated as a limitation.**

## C-4: journey and availability fixes

Raised by the cross-examination. Verdict: GREEN. These repair the core workflow and add no capability.

| ID | Fix | Acceptance |
| --- | --- | --- |
| J2 | Overview counts pending releases | A reviewer with one sees it and reaches it in one click |
| J3 | Memory PR approval names releases it will invalidate | Named before confirmation |
| J4 | The Planner's repeat question after revocation reads as unavailable, with no reason given | Same question goes from cited to unavailable |
| J7 | Read-only identities start from approved packages | First BRACKET-12 question returns the release |
| T5 | Hosted visitors no longer share one rate limit | Two sessions have separate budgets |
| S3 | The hourly model limit reaches the backend | Setting is passed through |
| J1 | One timed demo script including release and revocation | Coordinator; rehearsal still needed |

Deferred: J5, J6, J8, J9.

## Competition estimate

The business reviewer's skeptical estimate is **45 to 67 out of 100**, a judgement and not a measurement. Largest exposure: the hosted application calls no model, and nothing current is verified hosted.

## C-5: Editorial Intelligence redesign. Verdict: AMBER, approved with conditions

Specification: [FRONTEND_VISUAL_DESIGN_SPEC.md](FRONTEND_VISUAL_DESIGN_SPEC.md). Reviewers: UX, accessibility, feasibility and competition (`28a995b8`, Sonnet); brand and anti-slop (`63b3dc1e`, DeepSeek). The owner asked for the redesign; the court sets its shape.

| Objection | Source | Response |
| --- | --- | --- |
| Existing text colours fail on evergreen (1.15 to 2.97) | Sonnet | Accepted. Scoped sidebar and hero colour rules; text ≥ 4.5, graphics ≥ 3 |
| A node-and-line hero is a cliché and looks empty with sparse data | DeepSeek | Partly accepted. Keep it, because it is real data: show counts, a legend, pending impact, and a sentence instead of art when there are no links |
| Hosted sharing vaults start empty, so the map may be blank | Sonnet | Accepted. Boundary drawing carries role selection; seed synthetic records before judging |
| Serif over the same panels reads as a font swap | DeepSeek | Accepted. Display scale and a rule: only an actionable record has a border |
| Three equal identity rows look generic | DeepSeek | Partly accepted. Number them as the demo's real order; no "primary" identity |
| Add letterspaced eyebrow labels | DeepSeek | Rejected. The owner's directive forbids repeated eyebrow labels |
| Identity pages arrive too late | DeepSeek | Accepted. Knowledge CI lineage moves into wave 1, last, and is dropped first if time runs short |
| Cut wave 3 and most motion | Sonnet | Accepted for the deadline; wave 3 only if time remains |
| Package nodes on a recipient's map could outlive revocation | Sonnet | Accepted. Maps use the identity's own sources only |
| Hero can push the next action below the fold | Sonnet | Accepted. Status and action first, map second |

**Conditions:** keep the test hooks listed by reviewer `28a995b8`; no inline `style`; map capped near 24 nodes with a stated omission count, hidden below 768 px in favour of its list; text equivalent for every data drawing; new captures go to a new folder.

**Revised wave 1:** type and shell; boundary drawing on role selection and sharing; overview with map and list; empty states; then Knowledge CI lineage.

DeepSeek noted that AGENTS.md routes research and demo review elsewhere. The owner's later instruction assigns it visual QA, so this was not a substitution.

## C-5: owner's final adjudication (December 5, 2026)

**Approved with conditions.** This follows the court's verdict above and adds to it. The reviewers' disagreements above are kept unchanged.

1. Knowledge map approved: own sources and recorded dependencies only, dependency to dependent; four linked and three unlinked records in the seven-source demo; about 24 nodes; list below 768 px.
2. ECHO Flow animation deferred. Keep a static private, derived, shared illustration and a real event and lineage explanation.
3. See the discrepancy below.
4. Release blockers: sidebar and hero contrast (A1); test hooks and a complete Playwright run with the PRISM database (A2); the boundary illustration understandable with empty vaults (A3).
5. Security blockers: no release or package nodes on the overview map; recipients see only the public projection; identity-specific visual state cleared on switching (A4, A5).
6. A6 to A9 to be addressed. The differentiator is change-to-impact lineage, so Knowledge CI lineage is now required in wave 1.
7. Acceptance: full tests, build verified under the real CSP, measured contrast, captures at 320, 390 and 1440, and a privacy DOM inspection after switching identities.
8. Wave 1 ends in a local checkpoint commit on `feature/echo-prism` only, after diff inspection, secret scan and tests. No push to `main`, no deployment.

**Discrepancy on item 3.** The adjudication says to "retain the previously approved metadata-only implementation" of the blocked-question audit. No such implementation or approval exists: C-3 was deferred, and no audit code for refused questions is in the tree. Nothing was built. Awaiting the owner's decision.

## C-3: owner's correction and final decision (December 5, 2026)

**Deferred. Not in this release.** The owner confirmed that the earlier instruction to "retain" an audit implementation was incorrect: none exists. No write path, counter, timestamp record or database operation is to be added for read-only Planner identities. This closes the discrepancy above.

Step 7 of the signature demonstration stays mandatory without an audit record:

- The Production Planner asks for Procurement's private supplier price.
- The server gives no restricted content: no direct or indirect disclosure.
- An automated negative test verifies this.
- The outcome is recorded in the evaluation report. Raw question text and confidential context are not logged.

## Wave 1 checkpoint: owner's scope

One local commit on `feature/echo-prism` after complete diff review, secret scan and full tests. Include relevant documentation and verified after-screenshots. Exclude backups, credentials, secret-bearing environment files and transient build output. No push to `main`, no deployment.

## C-5: wave 1 acceptance (coordinator, December 5, 2026)

**Accepted for a local checkpoint.** Implemented by `claude-opus-5-5` at medium effort, replacing Hydrogen on the owner's instruction.

Rerun by the coordinator: both builds; 60 of 60 server tests; 21 of 21 browser tests with the PRISM database; no console error or horizontal overflow in the captured states at 320, 390 and 1440; no violation under the `vercel.json` policy on the legacy demo overview and Knowledge CI; lowest measured text contrast 5.33:1 on four legacy pages (a 3.86:1 arrow glyph is a graphic); full source diff read.

Found at acceptance: the first captures were taken mid-animation and showed missing lineage edges. The application draws every edge; the captures were retaken with finished drawings.

Not verified: hosted behaviour, screen-reader walkthrough, other operating systems' fonts, 768, 1024 and 1280 px captures. No independent model reviewed wave 1 beyond the coordinator. Open: the sharing page's four empty blocks are repetitive.
