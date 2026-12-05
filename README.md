# Neural Nexus — Living Organizational Memory

Decisions often outlast the people who made them. Neural Nexus **remembers** organizational decisions and their evidence, **discovers** historical solutions across projects, and **evolves** approved guidance when evidence changes. Knowledge CI traces real source dependencies and Memory PR records a human review before revised guidance becomes current.

The Neon-hosted demo uses synthetic sessions. Private workspaces can persist in PostgreSQL. Ask Nexus returns version-pinned evidence; an optional local model selects among already retrieved passages. The published 30-question synthetic benchmark and the current deployment limits are documented in the [evaluation](docs/EVALUATION.md) and [readiness audit](docs/FINAL_READINESS_AUDIT.md).

## Try the demo

Open the [live Neon dashboard](https://br-autumn-thunder-bdpl1n7y-nexusapp.compute.c-8.us-east-2.aws.neon.tech/) and select **Simulate policy update**. Knowledge CI shows the retry limit changing from five to two, direct dependencies on Decision A and Runbook B, and a transitive path to Project C. Open **Review Memory PR**, update each record, and approve. **Ask Nexus** then cites version 2. The Library preserves version 1. Use synthetic data in the hosted demo. A session is temporary and can be reset from Overview.

The [live impact endpoint](https://br-autumn-thunder-bdpl1n7y-knowledgeci.compute.c-8.us-east-2.aws.neon.tech/) returns the same engine's impact preview as JSON.

## Run locally

Requires Node.js 24 or newer. The default demo needs no database credentials or model.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:3000. Paste text or upload TXT, Markdown, DOCX, or selectable-text PDF. Select **Link evidence dependencies** to connect a new record to its sources. Add a new version from the Library to open a review. For local model-assisted retrieval, start Ollama and set `OLLAMA_MODEL=llama3.1:8b` on the application.

## Verify

```sh
npm test
npx playwright install chromium
npm run test:browser
npm run bench
```

Set `TEST_DATABASE_URL` to a **disposable** PostgreSQL database, run `npm run migrate` with that database as `DATABASE_URL`, then run the integration tests. The GitHub workflow demonstrates setup.

## Submission

- [Judge walkthrough and presentation outline](docs/DEMO.md)
- [Architecture and requirements traceability](docs/ARCHITECTURE.md)
- [Security, governance and credential response](docs/SECURITY_AND_GOVERNANCE.md)
- [Deployment and operations](docs/DEPLOYMENT_AND_OPERATIONS.md)
- [AI implementation and benchmark](docs/EVALUATION.md)
- [Research and differentiation](docs/RESEARCH_AND_DIFFERENTIATION.md)
- [Third-party disclosure](docs/THIRD_PARTY_DISCLOSURE.md)
- [Readiness audit and model routing](docs/FINAL_READINESS_AUDIT.md)
- [Implementation ledger](docs/IMPLEMENTATION_STATUS.md)
- [Original TRIVORA brief](PROJECT%20ECHO.pdf)

## Departmental memory with ECHO PRISM

The private PRISM preview gives each department its own evidence vault. A second person reviews releases of typed delivery facts, which another department can inspect, search, and compare with its own incidents. Revocation and approval of a new source version block future access to the old release. See the [architecture](docs/ECHO_PRISM_ARCHITECTURE.md), [privacy controls](docs/PRIVACY_AND_ACCESS_CONTROL.md), and [acceptance record](docs/PRISM_ACCEPTANCE.md).
