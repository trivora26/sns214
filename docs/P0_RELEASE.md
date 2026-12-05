# Neural Nexus P0 preview

Baseline production commit: `21e8758`. The release work takes place on `release/p0-preview`. The preview is a schema-only Neon branch that expires December 12, 2026 at 12:00 UTC. Production and the exposed owner credential are outside this release.

## Engineering execution

- [Approve P0 remediation architecture](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3A84bd58b6-5ed7-42cb-b21e-5e8455aaa564) returned approval with conditions. T3 reported Claude Opus 5.5 as the executed model.
- [Implement shared demo storage and review integrity](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3A755886fc-7103-4043-9701-170abd6e1d4e) completed in a separate worktree. T3 confirmed Claude Sonnet 5.5. Submitted commit `5bf431f` was integrated as `f9a31bb` before coordinator fixes.
- T3 rejected both exact GPT-6.2 Astra delegation requests during provider probing. The error was `provider_unavailable: Codex app-server provider probe failed: workspace routing discovery timed out`. No child thread was created. The user explicitly authorized GPT-6.2 Sol to implement frontend identity isolation. The DeepSeek route was not used because T3 had not confirmed the exact runtime identity.
- [Final Opus review of P0 preview candidate](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3Aea50c375-3015-4740-b01d-fee0cb570dcc) verified the Claude Opus 5.5 runtime. Opus found no blocker for the isolated synthetic preview at `82530b1`. It identified anonymous capacity exhaustion, migration ownership and public-schema privileges as production follow-ups.

## Reproductions before application fixes

| Check | Observed baseline |
| --- | --- |
| Same-tab identity switch | The new Chromium test found Organization A's answer still displayed after Organization B signed in. |
| Memory PR cache invalidation | The new Chromium test found the cached five-retry answer still displayed after approval. |
| Self-approval | The restricted-role API regression received HTTP 200 from the proposer for an attempted approval; it expected 403. |
| Database RLS | The separate direct PostgreSQL regression passed as `neural_nexus_ci_app`. It tested read and write boundaries without invoking the Express filters. |
| Hosted cross-instance review | The Phase 0 record documents a failure on the old public deployment and a reproduction with two independent local instances. [Baseline audit](FINAL_READINESS_AUDIT.md) |

## Radar fixture

Run `node bench/radar.js`. Five authored synthetic incident pairs cover the original matching mechanism, a harder paraphrase, an unrelated packaging problem, a similar symptom with a known different cause, and a same-project control. The alias baseline returned one true positive, one false positive, one false negative and two true negatives. This is a diagnostic fixture, without independent adjudicators or enough cases to support a general performance claim. The failed matching cases are recorded in the [Radar report](../bench/results/radar-baseline.json). NEXUS-BENCH v1 is preserved and no Hugging Face model was integrated.

## Verification commands

```sh
npm run build:cloud
npm test
npm run test:browser
DEMO_BASE_URL=<preview-dashboard> KNOWLEDGE_CI_BASE_URL=<preview-impact-function> node scripts/verify-preview.mjs
DEMO_BASE_URL=<preview-dashboard> npm run test:browser
```

The CI PostgreSQL service runs migration with its owner and tests through dedicated restricted logins. [CI workflow](../.github/workflows/verify.yml)

## Release evidence

- **Verified locally.** The production build and cloud asset build passed. 21 API and integration tests passed with no skips. Seven Chromium tests passed, including a real two-account sign-in against the restricted PostgreSQL role and late-response handling.
- **Verified on Neon preview.** Both distinct Function handlers reported PostgreSQL. A cookie created through the dashboard was accepted across hosts by the Knowledge CI Function for the synthetic acceptance check. The first Function proposed the change, the second approved it, and both returned one audit approval, the current two-retry citation and the preserved five-retry version. A second browser/session obtained a distinct workspace.
- **Verified in preview Chromium.** The six applicable hosted tests passed. The real private PostgreSQL browser test is local and CI only. Inspected the deployed Overview at 1280 × 800 and Knowledge CI at 375 × 812. [Preview dashboard](https://br-frosty-star-bdzcoqxs-nexusapp.compute.c-8.us-east-2.aws.neon.tech/) · [Impact endpoint](https://br-frosty-star-bdzcoqxs-knowledgeci.compute.c-8.us-east-2.aws.neon.tech/)
- **Credential scan.** No known credential values or common secret patterns were found in the release's tracked history or browser bundle. The exposed owner credential remains blocked pending explicit rotation approval.
