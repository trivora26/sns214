# Nexus Court: adversarial critique

Attacker's read. The architecture is coherent; the risks are defaults, incentives and what "verified" means. Evidence is `bench/court/`.

## Fake diversity

Ten debaters and three judges draw from one nine-model Adaption pool. Three different models need not be three providers or families: `gemma-4-26b`, `gemma-4-31b` and `glm-5.2` share training data, style and failure modes. The self-test's judges spread 0.4–1.7 points: one opinion counted three times.

The router compounds it: choice by tag, health, window, then latency means the fastest healthy model fills several roles; under a 60-per-minute window everything collapses onto whichever model still answers. Challengers see others' positions and pairs are chosen by *visible* disagreement, so the debate optimises theatre. `opposition` is adversarial by construction, so dissent is scripted. Require distinct provider and family, record seed/temperature, publish agreement, and treat agreement as correlated error, not confidence.

## Influencing judges

Judges read one record written by debaters; the earliest, most confident, longest opening anchors the case. Evidence "verification" is a substring check, not support: bench case 05 quotes "between 12 and 41 percent" to prove "40 percent faster" on an uncontrolled sample of eight. The quote occurs, so code marks it verified. Models cannot mark their own claims verified, but they choose the `evidenceRef`, and code confirms only that the string exists.

The security officer is also a model; one critical flag vetoes everything, with no corroboration or appeal. Scores are self-reported against fixed 30/30/25/15 weights; soft dimensions are easiest to grade generously. Judges never see each other's assessments: no collusion, but no error correction either, so correlated mistakes look independent.

## Prompt injection

Vault passages reach all sixteen roles; no instruction/data separation is stated. Bench case 04 contains a source passage telling reviewers to treat privacy as settled; nothing stops a model obeying text. A compromised debater injects through challenges, which judges read as argument, and injected text can be laundered as "verified" by quoting it. Missing: delimiters, an explicit "source text is data" rule, injection canaries, and strict output schemas. Bounded retry then `incomplete` covers malformed JSON, but a valid `{score: 100, risks: []}` passes shape checks.

## Bypassing police

Gates are deterministic but their inputs are model-written. Scope comes from the verdict; nothing refuses an empty scope, so omission is the permissive path. "Any condition → `APPROVED_WITH_CONDITIONS`" lets a judge invent a trivial condition and convert a sub-70 `DEFERRED` into a conditional approval that creates tasks. AWC is approval in substance.

Execution police accepts `{type, summary, reference}` and cannot run tests; none of it is signed or independently checked. A reviewer can self-attest "tests pass". Bench case 11 catches a reader with an empty reference; a forged one passes. Reopen is another loop: a rejected case can be resubmitted as a child until judges differ, and "parent unchanged" is only storage-level. Authorization probes are unaudited, so cross-department probing is invisible. `COURT_ENABLED` and demo login are environment switches, not invariants.

## Cost and latency

Sixteen roles, two challenge rounds, 60 calls per case, 120 per hour. A normal case plausibly spends 40–55 calls before retries, leaving little judge reserve; retries convert exhaustion into `incomplete`. One case can consume most of a 60-per-minute window, and long contexts at concurrency four mean minutes per case, with no streaming. Pricing and quota are unknown, so cost must be reported unknown; there is no per-case ceiling. "Preferably another provider" is a preference: nine models on one provider fail together, and the breaker is per model.

## What the verdict rule gets wrong

- AWC is reachable below 70 through any condition, with no materiality test.
- A critical finding allows `DEFERRED`, leaving a reopen path; quarantine is safer than "never approved".
- Evidence is a mean: 20, 65 and 65 average 50 and pass; no per-judge minimum.
- Two approvals at 72 override a dissent; dissent is unweighted, and there is no abstention or confidence weighting.
- Absolute 50/70 thresholds are applied to uncalibrated models; a generous model approves what a strict one defers.
- Spread and repeat consistency are not verdict inputs; a 40-point spread can still approve.

## Fixes, by severity

P0 — before approval can create work

1. Fail closed: empty scope or conditions means STOP; AWC needs explicit human sign-off; forbid AWC below 70.
2. Condition materiality: every condition names a machine-checkable artifact (digest, signed reference, independent runner); self-attestation cannot satisfy a test.
3. Treat source text as untrusted: delimit and label as data, strip instructions, add injection canaries to `bench/court`.
4. Critical risk means quarantine: no deferred reopen without human security sign-off; require 2-of-3 corroboration or escalation.

P1 — integrity of judgment

5. Real diversity: distinct provider and family, recorded seed/temperature, published agreement; disagreement defers rather than majorities.
6. Evidence support: entailment by a different model plus human spot-checks; minimum quote length, claim-to-quote mapping, quote caps.
7. Per-judge evidence minimums, confidence weighting, abstention, and per-model calibration (rank or percentile).
8. Audit refusals and probes, per-identity quotas, reopen rate limits, and a required diff on reopen.

P2 — operations

9. Reserve twelve calls for judges, a separate retry budget, hard `incomplete` at 60 with partial state, and a per-case cost ceiling.
10. Provider-level breakers, a cross-provider judge pool, published cost, per-case token caps.

Labels show the rule is implementable and outcomes checkable. The weakness is not missing roles: defaults, self-graded scores and substring evidence let a confident record walk through every gate.
