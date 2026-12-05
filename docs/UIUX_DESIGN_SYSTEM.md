# Archive Atelier: design system

Proposed, awaiting owner approval.

## Colour

Canvas `#F5F3ED`, surface `#FCFBF7`, secondary surface `#E9EDE7`, text `#1D2925`, secondary text `#53615B`, forest `#1F4339`, forest hover `#2B5147`, copper `#9A5A2D`, error `#A33F36`. Added: hairline `#D6DCD3` (decoration only), control border `#6F7C75`.

Calculated contrast ratios:

| Foreground | on canvas | on surface | on secondary |
| --- | --- | --- | --- |
| text | 13.56 | 14.53 | 12.70 |
| secondary text | 5.86 | 6.28 | 5.49 |
| forest | 9.86 | 10.56 | 9.23 |
| forest hover | 7.98 | 8.55 | 7.48 |
| copper | 4.88 | 5.23 | 4.58 |
| error | 5.70 | 6.11 | 5.34 |
| control border (3:1 needed) | 3.93 | 4.21 | 3.68 |
| hairline | 1.26 | 1.35 | 1.18 |

Surface text on forest 10.56, on copper 5.23, on error 6.11. Hairline fails 3:1, so it must never be the only boundary of a control or the only carrier of meaning. Copper on the secondary surface passes narrowly (4.58).

Copper means a change or something waiting for you. Red means blocked, revoked or failed.

## Type

One sans-serif for the interface: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. A system serif only for the wordmark and the Briefing lead title. Mono for hashes and IDs. Sizes: 12 metadata (minimum), 14 body small, 15 body, 17 section, 22 page title, 28 lead. Weights 400 and 600. Sentence case.

## Space and shape

4 px base: 4, 8, 12, 16, 24, 32, 48. Radius 6 controls, 10 panels. Separate with space and hairlines; a box means a selectable or actionable record. Shadow only for the inspector overlay on narrow screens.

## Shell

Wide (≥1024): light rail 72 px, expandable to 216, with icon and label; header with workspace, identity and "Search memory" (opens Explore, Ask). Medium (600 to 1023): rail, single pane plus overlay inspector. Compact (<600): bottom bar with four destinations, screen title bar, full-screen detail with Back. Forest appears on the active marker, primary buttons and the wordmark.

## Visual grammar

| Form | Question it answers | Rules |
| --- | --- | --- |
| Evidence trail | Where does this claim come from? | Claim, passage, version, source |
| Version comparison | What changed? | Struck and underlined words, not colour alone |
| Memory timeline | What happened when? | Record time only |
| Relationship path | Why is this affected? | One focused path; solid recorded, dashed pending |
| Discovery explanation | Why does old knowledge matter now? | Two passages, shared words, recorded resolution, "possible" |
| Disclosure path | What may leave? | Source, four fields, review, recipient; recipient sees no source |

Every drawing has a one-sentence summary and a list. Documents are typeset from their text; there are no page images.

## Illustration and motion

Fine-line SVG in text and forest, copper for change. Used for the wordmark, the disclosure path and empty states. Motion 120 to 240 ms for pane, inspector, diff highlight, path emphasis and state change; off with reduced motion. Nothing loops.
