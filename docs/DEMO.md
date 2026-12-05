# The Day Your Organization Forgot

> The current demonstration of the hosted site is [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md). The walkthroughs below are older and use the previous menu names.

**Neural Nexus — Living Organizational Memory**

Start a clean synthetic workspace. Use the [hosted demo](https://br-autumn-thunder-bdpl1n7y-nexusapp.compute.c-8.us-east-2.aws.neon.tech/) only after the cross-instance acceptance check passes for the deployment you plan to present. For this audited baseline, run the [local demo](../README.md#run-locally) for the full live walkthrough and show the deployed endpoint at the end. Use synthetic data throughout. The fixture is created by `demo()` in `src/domain.js`.

| Clock | What the audience sees | What to say |
| --- | --- | --- |
| 0:00–0:25 | Overview, with the existing source library available | “When people leave a project, the reasoning behind their decisions often goes with them. And when a policy changes, the old reasoning still circulates. Neural Nexus remembers the source, finds relevant history, and shows who needs to act.” |
| 0:25–1:00 | Open ECHO Radar. Show Beta's renewal stalls and open Alpha's incident evidence. | “Beta described the symptom differently. Alpha had similar renewal contention and documented a single-flight lock with caching. The original incident says the conditions include a shared issuer and expiry window. Beta still has to confirm those conditions.” |
| 1:00–1:50 | From Overview, select **Simulate policy update**. Show the five-to-two evidence diff. Expand the dependency paths to Decision A, Runbook B and Project C. | “Knowledge CI traces the explicit links. The decision and runbook are one hop away. The rollout uses both; the screen shows one shortest real path. The separate retention policy is outside this change.” |
| 1:50–2:20 | Open **Review Memory PR**. Set each disposition to **Updated**, change “five” to “two,” add the rationale, and select **Approve and apply**. | “The proposal needs a reviewer. Approval records the three dispositions and creates versions. The original guidance is still available.” |
| 2:20–2:45 | In Ask Nexus, ask “What is the current production retry limit?” Open the v2 citation and **All versions** to show v1. | “The updated guidance points to the approved text. Version 1 is still readable.” |
| 2:45–3:00 | Show the Overview benchmark and the deployed cloud page or [impact endpoint](https://br-autumn-thunder-bdpl1n7y-knowledgeci.compute.c-8.us-east-2.aws.neon.tech/). | “These are 30 synthetic queries over 15 documents. We measured evidence recall and citation resolution. The cloud demo is public and synthetic. The optional model is verified locally.” |

Rehearse the three edits before timing; the current modal requires a disposition for each affected record. Have the local window ready if the hosted session loses state. Call the reviewer persona synthetic. The hosted application has no active model provider. If a judge asks where the model runs, use the local Ollama excerpt selector after the timed demo. [Model and evaluation details](EVALUATION.md)

## Reproducible user experiment

Recruit independent participants who were not involved in authoring the synthetic cases. Use the same immutable document corpus in a conventional folder and in Neural Nexus. Prepare matched Alpha/Beta-style cases so participants cannot reuse the exact answer from their first session. Counterbalance which tool is used first. Give each participant the same written instructions and no help during timing.

1. Find a historical fix using conventional search. Record the source, exact supporting quotation and conditions where the fix applies.
2. Find the equivalent historical fix in Neural Nexus. Record the evidence and whether the discovery was useful.
3. Identify affected decisions after a source change. Record the affected set, cited paths, missed dependents and unrelated items flagged. Compare reviewer effort with checking the provided manual dependency list.

Time each task from prompt reveal to final submission. An independent reviewer checks results against predeclared gold evidence and dependency sets. Record correctness, time, evidence coverage, usefulness, false positives and reviewer actions per participant. Report individual results and medians with participant count, incomplete cases and limitations. Target equal or better correctness with lower completion time; publish no time-savings claim before collecting data. No independent participants have run this experiment yet.

## ECHO PRISM preview walkthrough

The preview opens on a role screen: **Procurement Buyer**, **Independent Reviewer** and **Production Planner**. No credentials are needed. These are separate synthetic identities; choosing between them does not show that two people took part. With `PRISM_PREVIEW_APP` and `PRISM_PREVIEW_REVIEW` set, `node scripts/verify-prism-preview.mjs` runs the release, isolation, revocation and sign-out flow across two Functions.

1. Continue as Procurement Buyer and add a synthetic contract with a price, negotiation terms, and a delayed delivery for BRACKET-12. Open **Governance → Privacy Control Center**. Propose the component, delay, schedule impact and mitigation for Production with an expiry.
2. Choose **Sign out · switch identity** and continue as Independent Reviewer. Inspect the proposal and approve it. Use Knowledge Library to check the original source.
3. Switch to Production Planner. Inspect the approved package. In Ask Nexus, choose **Approved delivery packages** and ask about the BRACKET-12 delivery delay. Ask about price and confirm an abstention. An incident already recorded in Production (the planner identity is read-only) mentioning BRACKET-12 and a delivery delay can appear in cross-department discoveries with both evidence links.
4. Switch back to Independent Reviewer and revoke. The recipient’s next package read and search no longer return the release. Procurement still has the source and audit history.
