# Editorial Intelligence redesign: wave 1 implementation

December 5, 2026. Designer and implementer: Claude Opus 5.5 (design sub-agent). Creative director and integrator: Claude Sonnet 5.5. Binding inputs: [FRONTEND_VISUAL_DESIGN_SPEC.md](FRONTEND_VISUAL_DESIGN_SPEC.md), the C-5 sections and the wave 1 checkpoint in [COURTROOM_REVIEW_LOG.md](COURTROOM_REVIEW_LOG.md). Not committed, pushed or deployed.

## Starting state and what was kept

A stopped implementer had left a new `src/art.js` and partial markup in `main.js`, `ui.js` and `prism-ui.js`, with no matching CSS. Reviewed and changed:

| Found | Decision |
| --- | --- |
| `prism-ui.js` had lost its `cap` import, so rendering the release proposal form would throw | Fixed |
| First identity on role selection styled as primary | Removed: the court ruled out a "primary" identity |
| Library buttons named by `aria-label="Versions for <title>"` | Kept unique names, now derived from a visually hidden suffix. The `aria-label` form collided with `getByLabel(<title>)` in an existing PRISM test |
| Box-and-text boundary SVG with SVG text that shrank below legibility | Rewritten |
| Map and lineage drawings | Rewritten: layering, wrapping, node roles, a narrow lineage variant, list equivalent |
| Empty-state component, overview order, Radar linked pair, prism skeleton | Kept in intent, restructured |

## What changed

**System.** Existing palette tokens only. Display scale `clamp(2rem … 3rem)` in the system serif stack for page headings, the hero line, the brand and record titles (source, release, change, role, trace and node titles). Sans for controls and body, mono for IDs. Content up to 1200 px. `.panel` and sections lost their borders: groups are separated by space and hairlines. Borders remain only on actionable records: attention records, Library articles, release cards and per-record disclosures. Evidence quotes are set in serif.

**Shell.** A full-height evergreen rail with the same groups and routes. Scoped tokens (`--ever-*`) for every element on `#203A35`. The rail is also painted on the layout grid, so it reaches the bottom of full-page captures. The blue bar across `main` after navigation is gone. Programmatic focus on `main` now underlines the page title in the focus colour (copper on evergreen). This is deliberate and visible, not a defect.

**Role selection.** A split composition. The evergreen half holds the wordmark, the product line and the boundary illustration. The cream half lists three identities as numbered steps in the demo's real order (Buyer, Reviewer, Planner), each with one equal `Continue` button named "Continue as …". The synthetic-demo warning remains. No input. Below 1024 px it stacks as intro, identities, then illustration.

**Overview.** An evergreen lead block holds the h1, the hero line and the single `.panel` "Needs your attention". The panel gives a truthful sentence (for example "1 source change is waiting." or "Nothing is waiting for a decision.") and the first action. It is above the fold at 320 and 390 px, which the tests check. Below it is an asymmetric 7/5 grid: the knowledge map and "What changed", then a dated activity spine (a marker per event type on a vertical line) and the discovery as a linked pair with its recorded shared terms.

**Knowledge CI.** A version header (serif title, "Version 1 → Version 2", proposer, kind, project). Then three numbered steps. **1 This changed** shows before and after, with removed words struck and added words underlined on a highlight, from a word-level LCS of each paired sentence. **2 Therefore these records need review** is the lineage drawing. **3 Review** is the action. After them come "Each affected record", the existing per-record `<details>` disclosures (one summary each), and then the Adaption explanation and technical details. In Memory PR the decision stays at the top, as before.

**Sharing.** The boundary illustration replaces the earlier box diagram and the `Private / Derived / Shared` list, whose wording moved into the four steps. Release cards are bordered records with serif titles.

**Empty states.** One component (`empty()` in `ui.js`): a small drawing, the title, what the area is for, then three labelled facts: *Why it is empty*, *What fills it*, *What happens next*. Actions are passed only where the role may use them (existing `canWrite()` branches). The overview map uses it with "Add first source" for writers and no action for readers.

## Illustrations and data drawings (`src/art.js`)

| Drawing | Data | Accessibility |
| --- | --- | --- |
| Boundary: private vault → proposed facts → human approval → authorized recipient, with a dashed department boundary before the recipient | None. Static and generic: no record, count, title or department-specific text, so it reads the same with empty vaults | `<figure>` with a caption beginning "Illustration of the sharing boundary…". The four steps are a real `<ol>`; pictograms are `aria-hidden` |
| Knowledge map | `state.sources` and their recorded `dependencies` only; pending state from `state.changes`. Never Radar, releases, packages or `prismView` | `role="img"` with a counted summary; a list equivalent (in the accessibility tree at ≥ 768 px, visible below 768 px, where it replaces the SVG) |
| Lineage | The change's `affected[].path` (one recorded shortest path per record) and own source titles | `role="img"` naming each record and its distance; the disclosures below are the list form |
| Empty-state glyph | None | `aria-hidden` |

Map rules as built: edges run dependency → dependent (longest-path layering, bounded for cycles). Changed and affected records sort first, with at most 24 sources shown and the omitted count stated. Unlinked sources are named under the drawing. 0 sources: no SVG, the empty component. Sources but 0 links: a sentence saying so plus the named sources, no SVG. In the seven-source legacy demo the drawing shows the four linked records and names Alpha, Beta and Data retention as not linked. Node roles are distinguished by shape as well as colour: a diamond for changed, a ring and dashed outline for affected, a dot for linked.

Lineage has a wide variant (columns by distance) and a narrow one (rows indented by distance, chosen by a container query at ≤ 560 px). Drawings carry titles only: no quoted evidence, no version labels, and none of "serialize token refresh", "v1" or "Expires within 24 hours".

All colour comes from classes and presentation attributes. There is no `style` attribute, no `<style>` in SVG and no `data:` image. Every string passes through `esc()`, including SVG `<title>`, `<tspan>` and `aria-label`.

## Motion

CSS only, one shot, off under `prefers-reduced-motion` (global rule). Nothing loops.

| Motion | Duration |
| --- | --- |
| First child of `main` fades and rises 6 px | 320 ms |
| Pending edges draw in the map and lineage (stroke dash), staggered 60 ms, at most 300 ms | 500 ms |
| Added words gain their highlight | 600 ms after a 200 ms delay |
| Per-record disclosures (existing) | 180 ms, staggered by distance |

With reduced motion, the drawn edges are fully visible because the base style has no dash. The loading skeleton is static.

## Measured contrast

WCAG 2 relative luminance, computed from the hex values (script in the session scratchpad, reproduced in the table).

| Pair | Colours | Ratio | Need |
| --- | --- | --- | --- |
| Rail and evergreen-block text | `#F3F1EA` on `#203A35` | 10.82 | 4.5 |
| Rail muted text, nav labels, icons, hero line, hints | `#D8E4DE` on `#203A35` | 9.35 | 4.5 |
| Link text on hover or current item | `#F3F1EA` on `#2D4E47` | 8.11 | 4.5 |
| Current item text | `#FFFDF8` on `#2D4E47` | 9.01 | 4.5 |
| Current item indicator bar | `#F3F1EA` on `#2D4E47` | 8.11 | 3 |
| Focus ring on evergreen / on hover | `#F3F1EA` on `#203A35` / `#2D4E47` | 10.82 / 8.11 | 3 |
| Nav count | `#8A5128` on `#F6EADF` | 5.40 | 4.5 |
| Copper icon, illustration accents and boundary on evergreen (graphics only, never text) | `#B87545` on `#203A35` | 3.30 | 3 |
| Inverted primary button in the evergreen block | `#203A35` on `#F3F1EA` | 10.82 | 4.5 |
| Danger button text | `#FFFDF8` on `#A4473E` | 5.82 | 4.5 |
| Focus ring and title underline on cream | `#2F6A8A` on `#FFFDF8` / `#F3F1EA` | 5.82 / 5.23 | 3 |
| Node outline | `#748078` on `#FFFDF8` | 4.05 | 3 |
| Changed or affected node outline | `#A96A3B` on `#FFFDF8` / `#F6EADF` | 4.29 / 3.69 | 3 |
| Node meta text: neutral / affected / changed | `#56635E` / `#8A5128` / `#8A5128` on surface or `#F6EADF` | 6.18 / 6.28 / 5.40 | 4.5 |
| Edge / pending edge | `#456A60` / `#A96A3B` on `#FFFDF8` | 5.93 / 4.29 | 3 |
| Illustration lines / accents and boundary on cream | `#203A35` / `#A96A3B` on `#F3F1EA` | 10.82 / 3.86 | 3 |
| Removed word / added word | `#56635E` on `#FFFDF8` / `#203A35` on `#F6EADF` | 6.18 / 10.33 | 4.5 |
| Role numerals, term chips | `#8A5128` on `#F3F1EA` / `#F6EADF` | 5.65 / 5.40 | 4.5 |

The old default focus colour and dark text on evergreen (2.07, 1.15 to 2.97) no longer occur: every evergreen surface overrides them.

## Privacy and security evidence

- The map and lineage read only the signed-in identity's own `state.sources` and `state.changes`; neither imports or reads `prismView`. Recipient pages render only the public projection fields the server sends.
- `art.js` keeps no identity-specific state. Its only module variable is a counter used to make SVG marker IDs unique. `switchIdentity()` already clears `state`, `prismView`, evidence, dialog, toast and the whole root.
- New browser test *switching identity in one tab…* (real PRISM database). The Buyer adds two linked sources and proposes a release with an owner-only reason; the Reviewer approves; the Planner then opens Privacy Control Center, Overview, Knowledge Library, Knowledge CI and Knowledge Timeline. On each page it searches the full `document.documentElement.outerHTML` for both source titles, the run marker, the reason, the private price string, both source IDs, the release ID, and the source and version IDs from the release card. None is present, there are no inline styles, and the Planner's map draws no SVG.
- Escaping was checked with a hostile title (`"><script>…<img onerror>&'`) through the map, the no-links map, the lineage and word marking: no raw `<script>`, `<img` or `style=` in the output, and 19 escaped occurrences.
- Loading never stalls: `loadPrism()` and `refresh-prism` race the request against `AbortSignal.timeout(15_000)`. On timeout or error they replace the static skeleton with an error notice and a Retry button, and a refresh failure on live sections shows an inline alert. Superseded reads are discarded by the `prismRead` counter, and the newest read always renders.
- No API, auth, session, route, backend, CSP or dependency change. No web font, photograph or remote asset.

## Checks actually performed

| Command | Result |
| --- | --- |
| `npm run build:cloud && npm run build` | Both built |
| `node --test tests/*.test.js` | 60 tests, 60 pass, 0 fail, 0 skipped |
| `npx playwright test` with `TEST_PRISM_DATABASE_URL`, `TEST_DATABASE_URL`, `TEST_DEMO_DATABASE_URL`, `TEST_MIGRATION_DATABASE_URL` set to the local temporary Postgres | 21 passed (the 12 existing and 9 new), 0 skipped, 0 failed |
| Built app under the server's helmet CSP and, separately, under the exact `vercel.json` CSP; 14 page states each (overview, Knowledge CI with a change, Memory PR, Library, Ask, Decision DNA, Timeline, Radar, Preflight, the ingest dialog, role selection, sharing, PRISM overview) | 0 `securitypolicyviolation` events and 0 CSP console messages under both. The only console error is the expected 401 from the first unauthenticated `/api/state` on role selection |
| Overflow in the capture run at 320, 390 and 1440 on every captured page | None |

New tests (`tests/browser/visual.spec.js`): map with 0 sources, map with 0 links, map pending/cap/text equivalent/no inline style/no duplicate names/action above the fold at 390, legacy demo map (4 linked, 3 named unlinked, columns run dependency → dependent) and Knowledge CI lineage (version header, marked words, aria summary, pending edges, no evidence or version text in either SVG, step order, one summary per affected record, narrow variant at 390), overflow at 320/390/1440 for overview and Knowledge CI, role selection and sharing at 320/390/1440, and the identity-switch DOM inspection.

## Screenshots

`docs/screenshots/visual-redesign/after/`, at 320, 390 and 1440 px wide, full page, from the built app: `role-selection`, `overview` (legacy demo, no change), `overview-with-change`, `knowledge-ci-with-change` (the synthetic "Production retry policy" change), `sharing-buyer`, `sharing-planner` and `overview-buyer` (an empty PRISM vault, which shows the map empty state). Each was viewed. Defects found and fixed in review: a dead gap in the role page's left half; step headings misaligned by the zone labels; lineage and map node text overflowing its boxes; dash-drawn edges and the boundary crossing line missing when a view re-rendered mid-animation (the crossing line is now static); the rail ending at 900 px in full-page captures; narrow lineage titles cut without an ellipsis (they now wrap to two lines). Existing screenshot folders were not touched.

## Not done or known limits

- Waves 2 and 3 as specified: Library as an evidence index, Ask Nexus, Decision DNA, Timeline, Radar, Preflight and Memory PR compositions, and the per-release lifecycle strip on sharing. These pages inherit only the new system: type, shell, borderless groups and empty states.
- In the narrow lineage, an elbow to a record two links away passes behind the intermediate record's box. It reads correctly but is less clear than the wide variant.
- Map layout is a simple layered DAG without crossing minimisation beyond one barycentre pass. It is fine for the demo, but a dense 24-node vault will look busy.
- Fonts: the serif stack renders as Iowan Old Style on macOS. Windows and Linux fall back to Palatino Linotype, Book Antiqua or Georgia; those were not captured.
- Not done: screen-reader walkthrough, hosted-preview check, and captures at 768, 1024 and 1280 px (the overflow tests cover 320, 390 and 1440 only).
- The focus indication for programmatic focus on `main` (title underline) is a design choice for reviewers to accept or reject. Focus on interactive elements is unchanged: a 3 px ring.

## Coordinator note on the captures

The captures in `docs/screenshots/visual-redesign/after/` were retaken by the coordinator with reduced motion, so that drawing animations are complete. Earlier captures taken mid-animation showed some edges missing.

## Mobile pass (below 768 px)

December 5, 2026. Design sub-agent: Claude Opus 5.5. Not committed, pushed or deployed. Every rule sits in one `@media (max-width: 767px)` block at the end of `src/style.css`, plus a `@media (min-width: 768px)` safe-area rule whose insets are zero on desktop. At 1440 px the before and after captures of overview, role selection and all three sharing views have the same heights, and the only pixel differences are the run-time timestamps. Tablets at 768 px and wider use the same rules as before.

**Folds.** `foldToggle()` in `ui.js` adds a button (`data-fold`, `aria-expanded`) to a `.fold` container. Below 768 px the container's `.fold-body` parts stay hidden until someone presses the button. At 768 px and wider the button has `display: none` and every part shows, so no JavaScript has to react to resizing. When a toggle repeats on a page, it gets a unique `aria-label`. A live release refresh carries open folds over to the new markup (`carryFolds`). These parts are folded on phones:
- the three facts of every empty state ("Why it is empty")
- the boundary explanation on the sharing page ("How sharing works")
- six of the nine metadata fields on each release card ("Release details"). Version, recipient, expiry, package fields, reason and actions stay visible.
- the release form for reviewers ("Open the release form"). For contributors the form stays open and first, because that is their task.
- unlinked map titles after the first four ("Show all N")
- non-search filters in Library and Timeline ("Filters", with an "N active" count)

**Other phone changes.**
- Type scale: display 26 px, h2 19 px, h3 16 px. Serif page subtitles are 15 px.
- Header: a two-row bar of 75 px. The first row holds Menu, the identity (one line with an ellipsis, role below) and icon-only Add source and Sign out buttons. Their names come from visually hidden text, so they are unchanged. The second row shows the workspace and department.
- Role rows: the number, the title and Continue on one line, then the department and the description.
- Drawer: every group fits 664 px and links stay 44 px.
- Paired short fields in the release form.
- Tighter records, sections and dialogs.
- Safe-area insets through `viewport-fit=cover`.

**Measured at 390 × 664 with synthetic data** (captures in `docs/screenshots/mobile-pass/{before,after}/`, regenerate with `CAPTURE=after npx playwright test -c scripts/mobile-capture/playwright.config.js`):

| Page | Before (px) | After (px) |
| --- | --- | --- |
| Role selection (first / last Continue bottom) | 1724 (632 / 1002) | 1334 (343 / 606) |
| Header | 116 (legacy), 136 (PRISM) | 75 |
| Sharing, reviewer (2 releases) | 4784 | 2259 |
| Sharing, contributor | 4732 | 2815 |
| Sharing, reader | 3008 | 1524 |
| Overview, contributor (11 unlinked) | 2307 | 1837 |
| Overview, legacy with pending change | 2838 | 2517 |
| Library, legacy / 11 sources | 2371 / 3296 | 1902 / 2720 |
| Knowledge CI / Memory PR | 2815 / 2864 | 2592 / 2619 |
| Ask / Timeline / Radar / Preflight / Decision DNA | 1842 / 1862 / 1460 / 2164 / 1058 | 1709 / 1592 / 1278 / 1859 / 762 |

The live sharing page measured 9435 px with more releases. The seeded capture has two releases, so the absolute numbers differ, but each card is now about 45 % shorter.

**Tests.** `tests/browser/mobile.spec.js` (9 tests) checks these phone targets:
- the first role action ends at least 120 px above the bottom of the screen, and all three end within 1.3 screens
- the header is no taller than 84 px, with the name on one line
- the first Library record starts on the first screen
- the reviewer sharing page is no taller than 2600 px with seeded data
- every fold opens with Enter or Space and shows its content
- at 1440 px no toggle is shown and folded content is visible
- 44 px targets and 16 px inputs
- no overflow at 320, 390 and 430 px on all pages, the drawer and dialogs

The existing boundary test in `visual.spec.js` now opens the fold below 768 px and asserts that each step is visible, not only that the steps exist.

**Not done.**
- Release cards still list package fields in a two-column grid. A denser key-value line would save another 80 px per card.
- The narrow lineage drawing is unchanged. Its arrowheads touch the dashed boxes of indented nodes.
- Timeline events keep their full timestamps, which wrap to a second line.
- No real-device check (iOS Safari or Android Chrome). Safe-area insets were verified only as zero in Chromium.
- The live vault (11 unlinked records, more releases) was not captured. Do not write to production.
