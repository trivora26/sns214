# Verified provider routing

The sprint reused the thread's T3 capabilities discovery. Displayed picker entries establish catalog visibility. The configured instance and child-task capability establish a valid route. Only the actual executed-model field establishes the independent model identity reported by T3. Completion establishes provider access for that call; account credentials were not inspected. The five smoke tasks used separate, in-place read-only async child threads. No task requested a special runtime mode or a worktree. OpenCode and Antigravity reported `full-access` runtime with the read-only scope specified in their task briefs.

| Catalog model | Instance / driver | Child support | Requested model ID | T3 executed model | Result |
| --- | --- | --- | --- | --- | --- |
| GPT-6.2 Sol | `codex` / `codex` | Yes | `gpt-6.2-sol` | Parent coordinator | Integration and verification |
| Claude Opus 5.5 | `claudeAgent` / `claudeAgent` | Yes | `claude-opus-5-5` | `claude-opus-5-5` | Completed, exact match |
| Claude Sonnet 5.5 | `claudeAgent` / `claudeAgent` | Yes | `claude-sonnet-5-5` | `claude-sonnet-5-5` | Completed, exact match |
| GPT-6.2 Astra | `codex` / `codex` | Yes | `gpt-6.2-astra` | `gpt-6.2-astra` | Completed, exact match |
| DeepSeek V4.1 Flash | `opencode` / `opencode` | Yes | `tokenharbor/deepseek-v4.1-flash-1017-fast` | Not returned | Configured route completed; exact runtime identity unverified |
| Gemini 4 Hydrogen | `antigravity` / `antigravity` | Yes | `gemini-4-hydrogen` | Not returned | Configured route completed; exact runtime identity unverified |

No provider or authentication errors were reported. The OpenCode and Antigravity thread and task metadata both omitted `executedModel`. That limits the supportable claim for those two runs. It does not establish a fallback or an authentication failure. The available delegate schema supports async and wait modes, with separate provider runtime settings where exposed. The audit used async mode and read terminal results after completion.

## Child execution ledger

| Child thread and completion | Findings | Files inspected and changed |
| --- | --- | --- |
| [Opus architecture and security audit](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3A8feee0cd-ca25-43e4-a9b7-136787a06bde) · completed 08:10:07Z | Self-approval, CI RLS verification gap, volatile demo workspaces, structural diff and depth limits. | Server, domain, store, model, migration, Neon Functions/config, tests, benchmark and docs. Changed: none. |
| [Sonnet product and frontend audit](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3Ab3a66a3c-f0a3-4b75-b4f8-232f020ebe05) · completed 08:12:30Z | Confirmed in-tab data retention across identities, stale answers, excess request payload and focus/menu problems. Proposed grouped, action-led IA. | UI, CSS, HTML, API, cloud adapter, tests, benchmark summary and docs. Changed: none. |
| [Astra impact and retrieval audit](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3Ad77d4c8e-11f7-47bd-a2b3-2287e2cd16c8) · completed 08:08:22Z | Whole-source dependencies can generate avoidable review work; a passage-linked impact track needs independent precision/recall labels. | Domain and model, core tests, benchmark runner, dataset and README. Changed: none. |
| [DeepSeek test and dataset audit](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3A7e01036a-2556-4ac5-ab22-7b3ba99d203f) · completed 08:13:17Z | Recomputed committed benchmark results. Found model-fallback mislabelling, incomplete corpus fingerprint, missing negatives and a depth boundary. | Engine, tests and fixtures, benchmark runner/raw/summaries, migration, cloud and workflow config, docs. Changed: none. |
| [Gemini competition and demo audit](t3-thread://v2/9667a990-3324-4791-a5e2-aab267c17b45/thread:delegated-task:command%3Amcp%3A475e8331-80d8-4946-84ea-c53b763502ee%3Adelegate-task%3Ac46c9cf2-407a-45d9-94bd-2dd97ed90416) · completed 08:14:11Z | Governed decision continuity is the strongest story. Live model absence, manual dependencies and a click-heavy demo need explicit treatment. | TRIVORA brief, UI, backend, Neon and CI config, tests, benchmark and product docs. Changed: none. |

The persistent policy is in [AGENTS.md](../AGENTS.md). Baseline acceptance checks were run by the coordinator and are reported separately in the [readiness audit](FINAL_READINESS_AUDIT.md).

## Adaption integration: December 5, 2026

Coordinator: Claude Sonnet 5.5. GPT-6.2 Sol did not coordinate this work.

| Work | Requested | T3 executed model | Result |
| --- | --- | --- | --- |
| Implementation, shared checkout | `opencode` · `tokenharbor/deepseek-v4.1-flash-1017-fast` | Not returned | Completed. Identity unconfirmed; only the child's own report names it. |
| Security review, read-only | `claudeAgent` · `claude-opus-5-5` | `claude-opus-5-5` | Completed. Safe for the synthetic preview only with a usage cap on the key. |

- Implementation changed: `src/adaption.js`, `src/server.js`, `src/main.js`, `src/style.css`, `cloud/prism-preview.ts`, `neon.prism-preview.ts`, `.env.example`, `tests/adaption.test.js`, `bench/adaption-eval.js`, `docs/ADAPTION.md`.
- Review changed nothing. Findings: content returned after in-flight revocation; no cost ceiling; unchecked uncertainty text and spelled numbers; over-sent records in Knowledge CI; calls not cancelled on disconnect; overstated documentation.
- The coordinator fixed these afterwards. The cost ceiling is only partly fixed (per-process caps). The fixes were not re-reviewed by Opus.
