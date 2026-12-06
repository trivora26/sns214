# Nexus Court: what was built, reviewed and tested

December 6, 2026. Branch `nexus-court-integration`, from `main` `994eaa7`. Merged to `main` (`ec4ea9a`) and deployed on December 6. Court is off unless `COURT_ENABLED=true`; the hosted synthetic demo has it on.

## Hosted models: Groq

`COURT_GROQ_ENABLED=true` with `GROQ_API_KEY` makes Groq Court's only hosted provider (`gpt-oss-120b`, `gpt-oss-20b`, `qwen3.8-27b`). The key allows about 8,000 tokens a minute per model, so judges get a condensed copy of the debate when needed, rate-refused calls do not count against a case, and "Run to verdict" waits and continues.

Real runs, one case each, not an evaluation: a local supplier-notice case was rejected for a critical data-leak risk (139 s, about 58,000 tokens); a hosted office-rota case was approved with conditions (90 s). The changes made for Groq were not independently reviewed.

## How a case moves

1. A contributor or reviewer registers a proposal with up to six department sources.
2. Ten AI roles state positions independently, then cross-examine.
3. Code classifies evidence. "Quote found" means the text occurs in a source, not that it supports the claim.
4. Three AI judges assess separately.
5. A fixed rule computes the verdict. No model decides it.
6. Three rule checks run. A reviewer who wrote no brief attests conditions and closes; only then are tasks created.
7. The reasoning enters organizational memory, labelled as a model-written Court record. Ask never ranks it above recorded sources.

## Rules that fail closed

- Any critical risk, any category, from any role or judge, rejects. It follows the proposal through reopening until an outside reviewer records a resolution.
- A missing, empty or generic security review, a missing role or judge, or a failed model task cannot produce an approval.
- Two non-approving judges defer.
- Reopening is limited to one child per case and three per line. A proposal matching one that is not approved cannot be registered afresh.
- Source text that reads as an instruction is withheld from models and adds a reviewer condition. Closing a sourced case requires confirming the sources were read.

## Production verification status

One synthetic case was run on the live site with real Groq models (2026-12-06, 18 of an approved 60 calls). The ten debater submissions succeeded on `openai/gpt-oss-120b`, `qwen/qwen3.8-27b` and `openai/gpt-oss-20b`. Cross-examination was paused by Groq rate limits after two challenges and one response. **The judges, the computed verdict, the three enforcement checks and reviewer closure have not been verified in production.** The case remains open and is labelled as a synthetic test.

The recorded timings show every call inside eleven seconds, about three thousand input tokens each, with a 1,800-token answer allowance per call. The refusals are consistent with Groq's per-minute token allowance per model, but the response bodies were not kept, so this is an inference. Since then the router records which limit refused a call (kind and numbers only), reserves 1,200 answer tokens, runs at most two Groq calls at once, and waits up to fifteen seconds, inside the step allowance, for a model's token window before using another model or pausing. These changes are covered by tests with a stubbed provider and have not yet been run against the real service.

## Reliability limits

`COURT_HOURLY_LIMIT` (120), `COURT_DAILY_LIMIT` (600 per department), `COURT_STEP_SECONDS` (100, at most 480), 60 calls per case with 12 held for judges, 3 retries of failed tasks. Pauses and failures leave the case without a verdict. There is no background worker: the client drives each step.

## Independent security review

Requested model `claude-opus-5-5` (native subagent, read-only, `opus`); the model reported that ID, which the harness does not confirm. It reviewed `994eaa7..781c1a2`, ran 111 tests and 7 HTTP probes, and requested changes.

| Finding | Action |
| --- | --- |
| High: registering the same case again shed a critical veto | Refused when it matches an unapproved case. Rewording still gets through |
| Medium: boilerplate security review accepted | Two matching proposal terms now required. Still a heuristic |
| Medium: reworded injection passes the guard | Guard unchanged; reviewer must confirm reading sources |
| Medium: copied ruling became quotable evidence | Copies with the ruling header stay labelled; copied ruling lines are not "quote found" |
| Low: "no model wrote this" shown beside Court passages | Wording corrected |
| Low: inherited risks missing from the docket count | Counted |
| Low: unbounded step time | Capped below the case lease |
| Low: daily limit can be exceeded by parallel cases | Parallel readers of the allowance now take turns (advisory lock; test fails without it). Not yet re-reviewed |
| Low: session check sits just outside the write | The check now runs inside the write transaction. A sign-out that commits in the same instant can still lose the race; closing that fully needs a database grant change, not made |

**These fixes were not re-reviewed by the original reviewer.** Adaption's explanation now receives a "COURT RULING, model-generated opinion" label on Court passages (unit-tested, not yet checked against the live service).

### Second review (`781c1a2..c98193e`)

Requested model `claude-opus-5-5` (native subagent, read-only); the model reported that ID, which the harness does not confirm. No blockers. Findings and actions:

| Finding | Action |
| --- | --- |
| Medium: a session ending mid-step left the case locked for ten minutes (introduced by the in-transaction session check) | Fixed: the lease is released without further writes. The test fails without the fix |
| Medium: the Court label did not reach Adaption on the Memory PR impact path | Fixed in code; not covered by a test |
| Low: a Groq 413 was retried on the same model | Now stops at once and uses a smaller packet or another model |
| Low: inherited critical risks missing from the docket count | Counted until resolved |
| Low: a failed reservation held pacing tokens for up to a minute | Released |
| Low: `sourcesReviewed` is set by the client, and reworded injection still passes the guard | Unchanged; documented limitation |

**These later fixes have not had a third review.** Pacing against the real Groq service is untested.

## Tests

120 server tests (0 skipped when the demo and migration databases are supplied; 117 passed and 3 skipped without them; restricted PostgreSQL 17), 47 Playwright tests, and the Ask, Radar and PRISM benches passed. The Court scorer self-test and label check passed on fixture `nexus-court-cases-2`.

**Every model reply in the automated tests and screenshots is mocked or simulated.** Screenshot text starts "Mock"; the model names shown are registry labels, not executions.

## Real-model evaluation

**Not run.** No test budget is recorded, and there is no runner that drives the 14 cases through the server. Estimate: at least 21 calls per case, about 300–400 in total.

## Other limitations

- The injection and security-substance checks are heuristics.
- One model's critical flag vetoes, without corroboration.
- Rewording a refused proposal creates an unlinked case. An exhausted case stays incomplete and blocks the same wording.
- The demo has one reviewer persona, and synthetic identities do not prove different people.
- No retention or deletion policy. Budgets count calls, not money. Hosted models share one provider. Groq reported 1,000 requests a day and 8,000 tokens a minute per model; any daily token limit was not checked. Real models reject cautiously worded data proposals often.

## Screenshots

[`screenshots/court/integration`](screenshots/court/integration), desktop (1440) and phone (390): case room, debate, judicial chamber, verdict, enforcement blocked and closed, rejection, history, incomplete, briefing, past decisions, Ask.
