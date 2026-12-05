# Visual-first redesign: proposal

December 5, 2026. Nothing here is built. Captures of the current app: `docs/screenshots/visual-first/before/` (reviewer, 1440 and 390 px). Mockup: [proposal.html](screenshots/visual-first/proposal.html), drawn by hand from the synthetic records.

## Measured today (reviewer, 1440 px)

| Page | Words on page | Words in sentences of 8 or more | Drawings |
| --- | --- | --- | --- |
| Briefing | 478 | 168 | 1 |
| Library | 520 | 160 | 0 |
| Decision DNA | 139 | 17 | 0 |
| Timeline | 360 | 208 | 0 |
| Memory PR | 363 | 118 | 1 |
| Ask Nexus | 124 | 82 | 1 |
| Radar | 186 | 104 | 0 |
| Knowledge CI | 380 | 137 | 1 |
| Preflight | 30 | 16 | 0 |
| Sharing | 531 | 182 | 3 |

Target: sentence words down by at least two thirds on every page. The counter includes record titles and dates in sentence-like lines, so use it to compare, not as an exact measure.

## Compositions and their data

| Page | Composition | Drawn from | Interaction |
| --- | --- | --- | --- |
| Briefing | Time stream: change with word diff and fan-out; match as two sheets joined by shared words; release passing the gate | events, changes, discoveries, releases | Open any sheet |
| Library | Shelf of document sheets with real first lines; stacked edges for versions | sources, versions, dependencies | Open sheet, step through versions; list toggle |
| Memory map | Lanes by project, recorded links only | sources, project, dependencies | Select to trace upstream and downstream; filters |
| Decision DNA | Decision spine: versions down the middle, recorded evidence beside it | versions, dependencies | Compare versions |
| Timeline | Rail with one lane per project, marks by event type | events, sources | Scrub, filter, open |
| Memory PR | Lifecycle rail: proposed, affected records, dispositions, decision | change, affected, reviewer fields | Set dispositions in place |
| Ask | Question, cited passages as highlighted sheets, answer linked to its numbers | ask response | Hover or focus a number to light its passage |
| Radar | Two sheets, ribbons between shared words, recorded resolution | discovery | Toggle words |
| Knowledge CI | Large diff, lineage beneath | change, affected paths | Select a path |
| Preflight | Proposal in the centre; evidence sheets around it; open reviews marked; proposal words found nowhere listed | preflight evidence and open reviews | Open evidence |
| Sharing | One track per release across the boundary; fields, approval, expiry, revocation | releases | Approve, revoke on the track |

Text that remains: titles, labels, one-line states, and the warnings that protect people (synthetic data, possible match, revocation cannot recall). Explanations move behind "About this view".

## What cannot be shown, because it does not exist

- **Shared entities:** there is no entity extraction. Only shared words.
- **Conflicts and missing evidence:** nothing detects them. Preflight can show open reviews and unmatched words, and must not call them conflicts.
- **Rationale, alternatives, constraints** as separate parts: decisions are plain text.
- **Document page images:** sources are text, so previews are typeset text.
- **Rediscovery** beyond the existing word-matching Radar.

## Rules

Own-department data only on owner views; recipients get released fields and nothing about the source, including in SVG and hidden text. No line without a recorded or computed origin, and each line type is distinguishable without colour. Every drawing has a list equivalent. Phones get stacked vertical versions, not shrunken drawings. No new dependency, API, route or CSP change.

## Delivery

| Wave | Pages | Why first |
| --- | --- | --- |
| A | Briefing, Sharing | What a visitor sees and the privacy story |
| B | Memory map and Library, Radar, Knowledge CI | The organisational memory itself |
| C | Ask, Timeline, Memory PR, Decision DNA, Preflight | Refinement |

Each wave ships with tests and before/after captures, and the app stays usable between waves. Implementation: Claude Opus 5.5 at medium effort.
