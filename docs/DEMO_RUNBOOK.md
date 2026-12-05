# Demonstration script

URL: <https://sns214.vercel.app>. About five minutes. All nine steps were rehearsed by browser script against a local seeded copy on December 5, 2026; they have not been timed with a presenter. Every record is fabricated and its title starts with `[Synthetic]`. Adaption (`gemma-4-31b-it`) is switched on as an opt-in explanation on made-up data; without the tick, answers are quoted passages. Gmail, GitHub and Drive connectors are **planned, not built**. No learning from use is implemented.

## Before you start (2 minutes)

1. Open the URL and choose **Continue as Procurement Buyer**. In **Memory → Knowledge Library** there should be 9 `[Synthetic]` records.
2. In **Briefing** there should be one source change waiting.
3. If either is missing, someone has changed the shared demo. Follow "Reset" below.

Anyone with the link can use any role, so do the run in one sitting.

## Starting state

- Procurement vault: 9 records, including a supplier delivery commitment, four records that depend on it, a private negotiation memo, and an incident and issue from two projects.
- One approved release to Production: BRACKET-12, 14 days, impact possible, mitigation planned.
- One open change: the commitment moves from six to eight weeks.

## Steps

| # | Identity | Do | Expect | Say |
| --- | --- | --- | --- | --- |
| 1 | Independent Reviewer | **Briefing**, then **Inspect impact** | Before and after text; a diagram from the commitment to 4 records | "A supplier date changed. These four records relied on it, through links people recorded." |
| 2 | Reviewer | **Review Memory PR**. Set each of the four records to **Confirmed valid**, add a rationale, **Approve and apply**, then **Confirm approval** | The change is approved; both versions are kept | "A person decides. Nothing is rewritten automatically." |
| 3 | Reviewer | **Discover → ECHO Radar** | The current bracket issue paired with the past pump incident, with shared terms | "A possible match from another project, found by shared wording. It is not a verified cause." |
| 4 | Production Planner (sign out first) | **Sharing** | One released package with four facts | "Production sees four approved facts, not the source." |
| 5 | Planner | **Discover → Ask Nexus**, scope **Approved delivery packages**, ask `What is the BRACKET-12 delivery delay?` | A cited answer: 14 days | "The citation is the released package." |
| 6 | Planner | Ask `What is the negotiated BRACKET-12 price?` | No private evidence | "The price stays in Procurement." |
| 7 | Procurement Buyer | **Sharing**: propose a release from the delivery status record: component `VALVE-4`, 7 days, `possible`, `planned`, expiry a few days ahead | Pending; the buyer has no approve button | "The proposer cannot approve." |
| 8 | Reviewer | **Sharing**: approve it, then **Revoke** the BRACKET-12 release | One approved, one revoked | "Approval and withdrawal are both explicit." |
| 9 | Planner | Ask the step 5 question again | No approved package answers it | "Revocation stops future access. It cannot recall what was already read." |

## Say this if asked

- **AI:** Adaption writes an optional explanation from passages the signed-in role may already read; open the cited passage to check it. In a small local test it did not find more expected facts than the plain search (3 of 5 against 4 of 5), and its answers can vary.
- **Showing the AI:** at step 1, press **Explain impact with Adaption** (expect: lead time changed from six to eight weeks). At step 5, tick **Explain with Adaption** (expect: 14 days). Step 6 never reaches the model. Each server process allows 20 model calls an hour; do not use them up rehearsing. If it says unavailable, carry on with the quoted passages.
- **Connectors:** designed only. They need real sign-in first, because this demo lets anyone pick a role.
- **Learning:** not implemented.
- **Audit:** refused private questions are not recorded.
- **Encryption:** transport and provider storage encryption only; no application-level encryption.
- **Dependencies:** recorded by hand, and they do not cross departments.

## If something fails

- Page does not load: reload once. The backend may be starting.
- "Your session ended" or the identity changed: choose the role again. Roles are shared across tabs.
- Site unavailable: use the captures in `docs/screenshots/`, and say they are captures.

## Reset

Nothing is deleted. A maintainer points `PRISM_DEMO_WORKSPACE` at a new name beginning `prism-demo-`, redeploys the Neon preview functions with `neon config apply ... --update-existing`, checks that a signed-in Buyer sees no records, then runs `SEED_BASE_URL=<url> node scripts/seed-synthetic-demo.mjs`. Earlier workspaces stay in the database under their old names.

## Expiry

The released package expires 6 days after seeding. The preview database branch expires **December 12, 2026 at 12:00 UTC**; after that the site stops working.
