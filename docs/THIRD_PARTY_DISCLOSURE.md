# Third-party disclosure

| Area | Components and use |
| --- | --- |
| Runtime and build | Node.js, Express, Vite and serverless-http power the API, client bundle and Neon adapter. |
| Security and persistence | Helmet, Express Rate Limit, Multer and node-postgres handle security headers, request limiting, uploads and PostgreSQL connectivity. |
| Document extraction | Mammoth extracts DOCX text. unpdf extracts selectable PDF text. Lucide provides system icons. |
| Cloud | Neon Functions serve the synthetic public demo. Neon PostgreSQL supports the separate durable private mode. Managed Auth, Realtime, Object Storage and AI Gateway are provisioned separately. |
| Optional inference | Ollama runs the local Meta Llama 3.1 model under its model license. Hugging Face Inference Providers are supported as an opt-in excerpt selector adapter; a live hosted call has yet to be verified. Adaption's Responses API is an optional explanation provider, disabled by default; it was called from local synthetic evaluation and, since December 5, 2026, is enabled as an opt-in explanation on the hosted synthetic demo. |
| Verification and development | Playwright and GitHub Actions provide browser tests and CI. Claude, Codex, OpenCode and Antigravity are development-agent routes. Their audit execution evidence is recorded separately. |

The [lockfile](../package-lock.json) pins the resolved npm distribution versions. The [original TRIVORA brief](../PROJECT%20ECHO.pdf) is the supplied source material. The [research and differentiation notes](RESEARCH_AND_DIFFERENTIATION.md) identify the external references reviewed and their licenses. The application incorporates no code from those reference projects.

## ECHO PRISM

The PRISM slice adds no third-party application dependency. It reuses Express, PostgreSQL via `pg`, Vite, Mammoth, unpdf and Playwright. The isolated cloud configuration uses Neon PostgreSQL and Functions. Claude Opus 5.5, Claude Sonnet 5.5 and GPT-6.2 Astra assisted development through T3. PRISM retrieval and authorization are deterministic. By default PRISM makes no model requests. If an operator enables Adaption in the synthetic demo-login mode, passages the caller may already read, including released package facts, are sent to Adaption. Gemini 4 Hydrogen and DeepSeek V4.1 Flash also assisted development; T3 did not report their execution identity. See [Adaption](ADAPTION.md).
