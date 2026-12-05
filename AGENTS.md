# Neural Nexus development routing

Use this policy for development agents. Application inference is configured separately in `src/model.js`.

| Work | Preferred model | T3 instance and model ID |
| --- | --- | --- |
| Coordination, integration and acceptance | GPT-6.2 Sol | `codex` · `gpt-6.2-sol` |
| Critical architecture, security and database review | Claude Opus 5.5 | `claudeAgent` · `claude-opus-5-5` |
| Backend and frontend implementation | Claude Sonnet 5.5 | `claudeAgent` · `claude-sonnet-5-5` |
| Complex algorithm reasoning and debugging | GPT-6.2 Astra | `codex` · `gpt-6.2-astra` |
| Routine implementation and test generation | DeepSeek V4.1 Flash | `opencode` · `tokenharbor/deepseek-v4.1-flash-1017-fast` |
| Independent research and demo review | Gemini 4 Hydrogen | `antigravity` · `gemini-4-hydrogen` |
| Final review of critical changes | Claude Opus 5.5 | `claudeAgent` · `claude-opus-5-5` |

- Reuse the current T3 capability discovery as directed by the harness. Verify the instance, driver, child-task support and exact model ID before routing.
- Use a scoped, read-only audit on the shared checkout. Give independent implementation tasks separate worktrees when available. Specify the base, owned files, acceptance tests and exclusions. Avoid concurrent edits to the same paths.
- For Knowledge CI, Sonnet implements, Opus reviews independently, and Sol integrates and runs acceptance. Critical security changes require an Opus review when the provider is available. Escalate a concrete failure using the evidence and relevant diff. Routine work needs a single appropriate delegate.
- Record the requested model, chosen provider, child thread, completion state, actual execution identity where the harness reports it, findings, files inspected and files changed. A completed route with a blank executed-model field has an unconfirmed execution identity. Report unavailable providers, unknown identity and any routing error explicitly. Obtain permission before substituting a user-requested model.
- Read the returned work and independently verify tests and deployment state before promotion. Use an isolated preview for behavior changes. Keep production credentials, workspace contents and confidential evidence out of delegated prompts and logs.

The initial execution record is in [the provider-routing matrix](docs/MODEL_ROUTING.md).
