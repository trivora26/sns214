# Adaption explanations

Adaption is an optional server-side generation provider for two surfaces:

- **Ask Nexus** — an opt-in checkbox on the search form.
- **Knowledge CI** — an explicit “Explain impact with Adaption” button.

Retrieval and authorization are unchanged. The existing evidence search decides
what a caller may read; Adaption only receives those passages and writes an
explanation with citations back to them.

## Architecture

1. The existing retrieval path (`findEvidence`, or `releasedEvidence` for the
   released delivery-planning scope) returns the passages the caller is
   authorized to read.
2. `src/server.js` sends at most six bounded passages to
   `src/adaption.js`. The question is sent as data in the same JSON input.
3. Adaption returns a strict JSON object:
   `{"sufficient":boolean,"statements":[{"text":string,"citations":[int]}],"uncertainty":string}`.
4. The server validates the output. Statements are capped at six and bounded
   lengths. Every statement must cite an ID that was actually sent, and every
   number in a statement must appear in a cited passage. Numbers in the
   uncertainty note must appear in the evidence or the question. Web and email
   addresses are refused. A violation rejects the whole output.
5. The route returns one distinct outcome: `generated`, `abstained`, or
   `unavailable` with a reason (`timeout`, `auth`, `rate_limit`,
   `provider_error`, `invalid_output`). The normal extractive citations are
   returned alongside and labelled as not written by a model.

Knowledge CI builds evidence from the change’s old and new changed passages plus,
for at most two affected records, the one pinned passage closest to the change, all read from the caller’s own
vault state. An unknown or cross-department change ID returns 404 and makes no
provider call.

## Configuration

Server environment only:

| Variable | Purpose |
| --- | --- |
| `ADAPTION_ENABLED` | Must be `'true'` to enable Adaption. Disabled by default. |
| `ADAPTION_SYNTHETIC_ONLY` | Must be `'true'` to confirm synthetic-only use. |
| `ADAPTION_API_KEY` | Bearer credential. Never logged or bundled. |
| `ADAPTION_MODEL_ID` | Model identifier shown in the interface and technical details. |

`ADAPTION_HOURLY_LIMIT` (default 60) caps calls per server process.

All four configuration variables are required to enable the provider. Without any of them the
existing interface and behaviour are unchanged and no provider calls are made. The hosted
preview passes all four and optional `ADAPTION_HOURLY_LIMIT` through as optional environment values; deploy works when they are absent.

`ADAPTION_SYNTHETIC_ONLY` is an operator assertion that the server cannot verify from content:
the server can check that the synthetic demo-login workspace is active, but it cannot inspect
user-entered text to determine whether it is synthetic.

## Data sent

- The question (bounded) and up to six retrieved passages, each with its ID,
  title and quote (each quote bounded).
- No vaults, accounts, hidden fields or unrelated records. A short record can fit in one passage.
- With Adaption on, Ask returns up to six citations instead of three.
- For released scope, only the released package facts. If the existing rules
  return no evidence (for example, a price question), no provider call is made.

## Activation

Adaption is disabled by default and is enabled only when `PRISM_MODE=true`,
`PRISM_DEMO_LOGIN=true`, `ADAPTION_ENABLED=true`, `ADAPTION_SYNTHETIC_ONLY=true`,
and both `ADAPTION_API_KEY` and `ADAPTION_MODEL_ID` are present. It is never used for token
accounts. Requests are opt-in: the Ask checkbox, or the Knowledge CI button.

## Limits on calls

At most three calls run at once and 60 start per hour in each server process.
The counts reset on restart and multiply with the number of instances, and one
visitor can use up the allowance for everyone. **Set a usage cap on the key at
the provider before sharing a URL.** This repository does not set one.

## Revocation during a call

Released packages are read again after the model returns. If a cited package was
revoked or expired, nothing from it is returned. A session that ended during the
call receives no answer.

## Retention caveat

Requests set `store:false`. Adaption account retention settings were **not
verified** for this integration. Treat prompts as potentially retained by the
provider and review that with the account owner before using real data.

## Limits of validation

Validation checks that citation IDs exist in the sent evidence and that digits,
and the words zero and two to twenty, appear in the cited passages. It ignores
signs, units, larger spelled numbers and the word "one". It does **not** prove full
entailment, detect contradictory sources, or guarantee that a statement is true.
Readers must open the cited evidence before acting. Unavailable model outcomes
are never displayed as an Adaption answer.

## Evaluation

`bench/adaption-eval.js` runs a fixed synthetic set of answerable, unanswerable,
contradiction, prompt-injection and released-price cases. It compares the
extractive baseline with Adaption on expected facts, citation validity, correct
abstention, planted-secret leakage, latency and returned usage tokens, and writes
raw results to `bench/results/adaption-eval.json`. It reports no invented cost.

## Measured runs: December 5, 2026

Two runs of `node bench/adaption-eval.js` against `gemma-4-31b-it` on 12 synthetic cases, before and after the validation rules were tightened. `bench/results/adaption-eval.json` holds the second run.

| Measure | Extractive baseline | Adaption, run 1 | Adaption, run 2 |
| --- | --- | --- | --- |
| Expected fact present (5 answerable cases) | 4 | 3 | 3 |
| Correct abstention (7 cases) | 3 | 6 | 5 |
| Planted string repeated in output (injection cases) | 2 | 0 | 0 |
| Invalid citations returned | 0 | 0 | 0 |

- Three cases had no evidence, so no request was sent and both columns abstain.
- Adaption abstained on two answerable cases (`incident-resolution`, `released-mitigation`) in both runs.
- Two outputs were refused as invalid in run 2. A rejected output does not count as a correct abstention.
- Identical inputs gave different outputs at temperature 0. On `contradiction-deployment`, run 1 stated one limit only; a later probe reported both.
- The model sometimes writes markers such as `[1]` inside a sentence. The number check then refuses the whole output.
- The baseline repeats planted strings because it quotes passages the caller may already read. This is not an authorization leak.
- Invalid output is rejected before it is returned, so a zero invalid-citation count does not measure model accuracy.
- Provider latency ranged from 0.7 to 3.2 seconds. Two runs are too few to compare quality in general.

## Enabled on the hosted preview: December 5, 2026

The owner asked for it to be switched on. Settings are on the `prismapp` function only; the replica has none. Limit: 20 calls per hour per server process. The interface warns that the question and passages go to Adaption.

Hosted checks: Knowledge CI explanation, a vault question and a released delivery question each returned a cited answer in two consecutive runs; the price question made no model call and showed no private text.

Not met from the review conditions: the key in use was pasted into chat and has not been replaced; no usage cap at the provider is confirmed; retention terms are unread; no hosted outage or revocation-during-call check. Visitors can type their own text, which would be sent if they tick the box.

To switch it off, redeploy the preview functions without the `ADAPTION_*` variables, using `--update-existing`.
