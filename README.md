# Neural Nexus

**The living organizational memory.** Built for TRIVORA 2026, *Project Echo*, by Team Neural Nexus (TRIV214).

[![Verify Neural Nexus](https://github.com/trivora26/sns214/actions/workflows/verify.yml/badge.svg)](https://github.com/trivora26/sns214/actions/workflows/verify.yml)

**Live demo: [sns214.vercel.app](https://sns214.vercel.app)** (synthetic data only)

Decisions often outlast the people who made them. Neural Nexus keeps those decisions with their evidence, surfaces past solutions from other projects, and shows what is affected when that evidence changes.

![Briefing page: a changed supplier commitment reaches four dependent records](docs/screenshots/readme/briefing.png)

## Contents

- [What it does](#what-it-does)
- [Try the live demo](#try-the-live-demo)
- [How it works](#how-it-works)
- [AI usage](#ai-usage)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security and privacy](#security-and-privacy)
- [Limitations and roadmap](#limitations-and-roadmap)
- [Project layout](#project-layout)
- [Documentation](#documentation)
- [Team](#team)

## What it does

| Principle | Meaning |
| --- | --- |
| **Remember** | Records are stored with versions, content hashes and the dependencies people link between them. |
| **Discover** | A current issue is matched with past incidents from other projects without anyone searching. |
| **Evolve** | When a source changes, the records that depend on it are listed for a person to review. |

### Features

| Feature | What you get |
| --- | --- |
| **Briefing** | What needs attention, recent activity and released updates. |
| **Knowledge Library** | Add pasted text or TXT, Markdown, DOCX and PDF files. Every version stays readable. |
| **Ask Nexus** | Ask a question and get quoted passages with source, version and position. If the evidence is not there, it says so. |
| **Knowledge CI and Memory PR** | See direct and indirect impact of a change. Revised guidance becomes current only after human review. |
| **Decision Preflight** | Gather related evidence and open reviews before proposing a change. |
| **Decision DNA and Timeline** | Decision records and the recorded activity history. |
| **ECHO Radar** | Possible links between a current issue and past incidents, with both passages side by side. |
| **ECHO PRISM Sharing** | Each department has its own vault. Only approved, typed delivery facts cross over, with expiry and revocation. |

![ECHO Radar pairing a current bracket issue with a past pump incident](docs/screenshots/readme/radar.png)

## Try the live demo

Open [sns214.vercel.app](https://sns214.vercel.app) and pick a role. There is no password.

| Role | Department | Can do |
| --- | --- | --- |
| Procurement Buyer | Procurement | Add sources and propose delivery releases. Cannot approve them. |
| Independent Reviewer | Procurement | Review changes. Approve, reject or revoke releases. |
| Production Planner | Production | Read approved delivery packages. Cannot see Procurement sources. |

> **Use made-up text only.** Anyone with the link can use any role and read what that role can read.

Things to try in **Explore → Ask Nexus**:

| Role | Scope | Question | Expected |
| --- | --- | --- | --- |
| Buyer or Reviewer | My departmental vault | `What is the BRACKET-12 delivery delay?` | Two weeks |
| Buyer or Reviewer | My departmental vault | `What is the BRACKET-12 delivery lead time from purchase order?` | Six weeks (an eight-week revision is awaiting review) |
| Buyer or Reviewer | My departmental vault | `What is the negotiated BRACKET-12 price per unit?` | 48 credits |
| Planner | Approved delivery packages | `What is the BRACKET-12 delivery delay?` | 14 days, from the approved release |
| Planner | Either | `What is the negotiated BRACKET-12 price per unit?` | No evidence: the price stays in Procurement |
| Any | My departmental vault | `What is the current production retry limit?` | No evidence: the demo data does not contain it |

The demo is shared, so other visitors can change the records and therefore these results.

A step-by-step walkthrough is in the [demo runbook](docs/DEMO_RUNBOOK.md).

## How it works

```mermaid
flowchart LR
    A[Text, TXT, MD,<br/>DOCX, PDF] --> B[Extract and version]
    B --> C[(Departmental vault<br/>PostgreSQL + row-level security)]
    C --> D[Retrieve passages<br/>the role may read]
    D --> E[Quoted, cited evidence<br/>or 'not enough evidence']
    D -. optional, opt-in .-> F[Adaption<br/>cited explanation]
    C --> G[Knowledge CI<br/>dependency impact]
    C --> H[ECHO Radar<br/>related incidents]
    C -. approved typed facts .-> I[ECHO PRISM<br/>another department]
```

### Retrieval

- Sources are split into passages at paragraph and sentence boundaries when a question is asked.
- Ranking is **lexical**: shared terms, a small alias list and term rarity. There are no embeddings, vector database or reranker.
- A question with more than two key terms needs at least two to match.
- Naming an environment such as production or staging skips passages that name only another one.
- Replaced versions are searched only when you tick **Include historical versions**.
- Each citation carries the source, version and character position.

## AI usage

Neural Nexus works without a generative model. AI is an optional layer on top of retrieval.

**Adaption** (model `gemma-4-31b-it` on the live demo) can explain an Ask Nexus answer or the impact of a change in Knowledge CI.

- It runs only when you ask, after access checks.
- It receives the question and at most six passages the role may already read.
- Every statement must cite a passage, and every number must appear in a cited passage, or the output is rejected.
- It can answer that the evidence is insufficient.
- It is rate limited and meant for synthetic data only.

**What we measured** (12 synthetic cases, second of two runs, December 5, 2026):

| Measure | Quoted search | With Adaption |
| --- | --- | --- |
| Expected fact present (5 answerable) | 4 | 3 |
| Correct abstention (7 cases) | 3 | 5 |
| Planted injection text repeated | 2 | 0 |

Adaption declined more often when it should, but also missed more facts, so quoted evidence stays the default. The sample is too small for general conclusions. Details: [Adaption notes](docs/ADAPTION.md).

Separately, non-department deployments can use a local Ollama model, or opt in to Hugging Face, to **select** among retrieved passages. See [evaluation](docs/EVALUATION.md).

## Run it locally

Requirements: **Node.js 24 or newer**. PostgreSQL is needed only for saved or department-based setups.

### Option 1: quick start (no database)

```sh
git clone https://github.com/trivora26/sns214.git
cd sns214
npm ci
npm run build
npm start
```

Open <http://127.0.0.1:3000>. This mode starts with sample records, keeps data in memory and has no departments. Everything is lost when you stop it.

### Option 2: department vaults and role sign-in

This is the same mode as the live demo. Use a **disposable local PostgreSQL** database.

```sh
export ADMIN_URL=postgres://postgres@127.0.0.1:5432/nexus_local
createdb -h 127.0.0.1 -U postgres nexus_local

# Creates the restricted logins with test passwords. Local, disposable clusters only.
psql -v ON_ERROR_STOP=1 "$ADMIN_URL" -f tests/fixture-roles.sql
DATABASE_URL="$ADMIN_URL" npm run migrate -- --require-demo --require-prism

DEMO_MODE=false PRISM_MODE=true PRISM_DEMO_LOGIN=true \
PRISM_DATABASE_URL=postgres://neural_nexus_prism_app:nexus_prism_test@127.0.0.1:5432/nexus_local \
PRISM_DEMO_SESSION_SECRET="$(openssl rand -hex 32)" \
PRISM_DEMO_WORKSPACE=prism-demo-local-dev \
npm start
```

To load the BRACKET-12 sample data into the empty workspace, run this in a second terminal:

```sh
SEED_BASE_URL=http://127.0.0.1:3000 node scripts/seed-synthetic-demo.mjs
```

### Using your own data

Never put real data in a one-click role deployment. For real accounts, set `PRISM_MODE=true` with `NEXUS_ACCOUNTS` and leave `PRISM_DEMO_LOGIN` unset. Each account has an `id`, `workspace`, `department`, `role` and the SHA-256 `tokenHash` of its access token. Review [Security and privacy](#security-and-privacy) first.

## Configuration

Copy `.env.example` to `.env` for local settings. Never commit `.env` files.

| Variable | Purpose |
| --- | --- |
| `PORT`, `HOST` | Listen address. Defaults to `127.0.0.1:3000` outside production. |
| `DEMO_MODE` | `true` (default) for the simple demo. `false` for persistent modes. |
| `DATABASE_URL` | Restricted PostgreSQL login for private, non-department mode. |
| `PRISM_MODE`, `PRISM_DATABASE_URL` | Department vaults and their restricted login. |
| `NEXUS_ACCOUNTS` | JSON list of real accounts. |
| `PRISM_DEMO_LOGIN` | One-click roles. Synthetic data only; cannot be combined with accounts. |
| `PRISM_DEMO_SESSION_SECRET` | At least 32 random characters. |
| `PRISM_DEMO_WORKSPACE` | Name starting `prism-demo-` or `prism-preview-`. |
| `ADAPTION_ENABLED`, `ADAPTION_SYNTHETIC_ONLY`, `ADAPTION_API_KEY`, `ADAPTION_MODEL_ID` | All four are required to enable Adaption, in the role sign-in demo only. |
| `ADAPTION_HOURLY_LIMIT` | Adaption calls per server process per hour. Default 60. |
| `OLLAMA_MODEL` | Optional local passage selection (not in department mode). |
| `COURT_ENABLED` | Experimental Nexus Court. Off by default and off on the live demo. |

### Limits

| Item | Limit |
| --- | --- |
| Upload size | 5 MB |
| Extracted text per source | 48,000 characters |
| PDF length | 100 pages (selectable text; no OCR) |
| Sources per workspace | 100 |
| Versions per source | 20 |
| Total stored source text | 2,000,000 characters |
| Question length | 1,000 characters |

## Testing

```sh
npm test                          # server tests
npx playwright install chromium   # once
npm run build
npm run test:browser              # browser tests
npm run bench                     # retrieval benchmark
```

Database tests are **skipped** unless these point at a disposable, migrated database (see [the CI workflow](.github/workflows/verify.yml) for the full setup):

```sh
export TEST_MIGRATION_DATABASE_URL=postgres://postgres@127.0.0.1:5432/nexus_local
export TEST_DATABASE_URL=postgres://neural_nexus_ci_app:nexus_private_test@127.0.0.1:5432/nexus_local
export TEST_DEMO_DATABASE_URL=postgres://neural_nexus_demo_app:nexus_demo_test@127.0.0.1:5432/nexus_local
export TEST_PRISM_DATABASE_URL=postgres://neural_nexus_prism_app:nexus_prism_test@127.0.0.1:5432/nexus_local
```

The private-mode login also needs the two grants shown in the CI workflow.

**Last release (December 6, 2026):** 103 of 103 server tests and 46 of 46 browser tests passed in CI.

**Retrieval benchmark** (30 authored questions over 15 synthetic documents): 100% gold-span recall in the top five, and all 3 unanswerable questions declined. This describes the test set, not real-world accuracy.

## Deployment

The live demo has two parts that are **deployed separately**:

| Part | Host | Updated by |
| --- | --- | --- |
| Web interface | Vercel | A push to `main` |
| API | Neon Functions (isolated preview branch) | A manual `neon config apply` |
| Database | Neon PostgreSQL | Migrations in `db/` |

`vercel.json` forwards `/api` and `/health` to the API. **A push to `main` does not update the API.** See [deployment and operations](docs/DEPLOYMENT_AND_OPERATIONS.md) before releasing. The Neon preview branch is documented to expire on December 12, 2026.

## Security and privacy

In place:

- Department vaults enforced with PostgreSQL row-level security and restricted logins.
- Role checks, and a second person to approve a release or another person's change.
- Releases carry only typed fields, expire, and can be revoked. Revocation cannot recall what was already read.
- Content Security Policy, security headers and request rate limits.

Not in place:

- The one-click demo sign-in is **not authentication**.
- No application-level encryption beyond transport and provider storage.
- No completed independent security audit.

Details: [privacy and access control](docs/PRIVACY_AND_ACCESS_CONTROL.md) and [security and governance](docs/SECURITY_AND_GOVERNANCE.md).

## Limitations and roadmap

**Current limitations**

- Term-based retrieval can miss paraphrases and can quote a passage that is related but does not answer.
- Radar matches are possible relationships, not verified causes.
- Dependencies are recorded by hand and do not cross departments.
- Not load tested.

**Planned, not built**

- Real sign-in, then Gmail, GitHub and Drive connectors
- Semantic embeddings and reranking
- OCR and speech transcription
- Learning from reviewer feedback

## Project layout

```text
src/          Express server, domain logic, retrieval and web interface
  domain.js     versions, passages, retrieval, impact, review
  server.js     API routes and access control
  prism*.js     department vaults and releases
  adaption.js   optional explanation provider
  main.js       web interface
  court/        experimental Nexus Court
db/           SQL schema and row-level security
cloud/        Neon Function entry points
scripts/      seeding, build and verification tools
tests/        server tests, and Playwright tests in tests/browser
bench/        benchmarks and results
docs/         architecture, security and operations notes
```

Built with Node.js, Express 5, PostgreSQL, Vite, plain JavaScript and CSS, Mammoth, unpdf and Playwright.

## Documentation

| Topic | Document |
| --- | --- |
| Demo walkthrough | [Demo runbook](docs/DEMO_RUNBOOK.md) |
| Architecture | [Core](docs/ARCHITECTURE.md), [ECHO PRISM](docs/ECHO_PRISM_ARCHITECTURE.md) |
| AI and evaluation | [Evaluation](docs/EVALUATION.md), [Adaption](docs/ADAPTION.md) |
| Security | [Privacy and access](docs/PRIVACY_AND_ACCESS_CONTROL.md), [Governance](docs/SECURITY_AND_GOVERNANCE.md) |
| Operations | [Deployment](docs/DEPLOYMENT_AND_OPERATIONS.md), [Operator guide](docs/OPERATIONS.md) |
| Research | [Research and differentiation](docs/RESEARCH_AND_DIFFERENTIATION.md) |
| Third-party software | [Disclosure](docs/THIRD_PARTY_DISCLOSURE.md) |
| Challenge brief | [Project Echo](PROJECT%20ECHO.pdf) |

Some documents record earlier stages of the project. Where they differ from this page, check the code.

## Team

**Neural Nexus, TRIV214**

- Rishitha C
- Himavarshini K
- Ranjith Raja B S
- Kaushal S
