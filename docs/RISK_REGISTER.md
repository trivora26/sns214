# Risk register

Opened December 5, 2026. Credential-handling items are tracked outside this public repository (R-03 and R-09 are omitted). Owner "Project owner" means a person must act.

| ID | Risk | Severity | Likelihood | Action | Owner | Closed when | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R-01 | Public site `sns214.vercel.app` has no working backend | High | Demonstrated | Verify the preview, then release or take the link out of the submission | Project owner, coordinator | Hosted checks pass on the submitted URL | Open |
| R-02 | No part of the current code is verified hosted | High | Demonstrated | Sign in to the preview or allow `vercel curl` | Project owner | Signature scenario passes hosted | Open |
| R-04 | Real Adaption calls made before explicit approval (synthetic fixtures only) | Medium | Demonstrated | No further calls without approval | Coordinator | Approval or refusal recorded | Open |
| R-05 | Open demo sign-in allows model cost abuse; limits are per process | High | Possible | Provider usage cap, or a stored budget | Project owner | Cap confirmed | Open |
| R-06 | Refused private questions leave no audit record | Medium | Demonstrated | Deferred by the owner; state the limitation; negative test covers disclosure | Coordinator | Limitation stated in the evaluation and release reports | Accepted risk |
| R-07 | Model answers vary and miss conflicts and known facts | High | Demonstrated | Show cited text; rehearse fixed questions; report all results | Coordinator | Runbook and evaluation report state it | Open |
| R-08 | Backend preview branch expires December 12, 2026 | High | Demonstrated | Extend or move before judging ends | Project owner | New expiry covers judging | Open |
| R-10 | Deadline: about 13 hours at the time of writing, scope still growing | High | Likely | P0 first; drop C-1 before the core scenario | Coordinator | Submission made | Open |
| R-11 | All work is uncommitted on a shared checkout | High | Possible | Commit a tested baseline once the owner agrees | Project owner | Baseline commit exists | Open |
| R-12 | Alibaba Cloud or other external outage during the demo | Medium | Possible | Extractive mode works without a model; keep screenshots | Coordinator | Runbook has the fallback | Open |
| R-13 | No managed key service or application-layer encryption | Medium | Demonstrated | Design only; claim nothing more | Coordinator | Status document says "designed, not implemented" | Open |
| R-14 | Hosted visitors share one request and sign-in rate limit | High | Likely | Package C-4 | Hydrogen | Separate budgets tested | Open |
| R-15 | Judging weights and deadline are not in the supplied PDF | Medium | Demonstrated | Confirm with the organisers | Project owner | Confirmed | Open |
