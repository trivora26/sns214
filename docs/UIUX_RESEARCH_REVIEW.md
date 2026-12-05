# UI and UX research review

December 6, 2026. Lead: Claude Sonnet 5.5. Method: web search summaries of the sources below; **the pages were not read in full**, so treat quotations of intent as indicative. No users were interviewed or observed. The product source of truth is `PROJECT ECHO.pdf`.

## What the brief asks

Capture, organise, retain and retrieve knowledge; answer with source references and follow-ups; preserve decisions and evolution; use generative AI with attribution; an intuitive interface; and, as the distinctive element, **proactively surfacing forgotten knowledge and explaining why it is relevant** (§4.1). Graphs, conflict detection and analytics are suggestions, not requirements (§4). The brief contains no judging weights and no deadline.

## Published research

| Finding | Source | Applied as |
| --- | --- | --- |
| In an interview study of 19 practitioners, node-link diagrams were of little use to knowledge *consumers*; cards and timeline views were proposed instead | [Li et al., Knowledge Graphs in Practice](https://arxiv.org/abs/2304.01311) | No general graph as a main view. Focused paths, document records and a timeline |
| 18 human-AI guidelines, including making clear what the system can do and how well, and supporting correction when it is wrong | [Amershi et al., CHI 2019](https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/) | AI text is labelled, cites passages, states uncertainty, and has a visible non-AI result beside it |

## Design-system guidance

| Guidance | Source | Applied as |
| --- | --- | --- |
| Sidebars cost width; compact layouts should use a tab bar for top-level sections | [Apple HIG, sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars), [tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) | Four destinations: slim rail on wide screens, bottom bar on phones |
| List-detail is a canonical layout: two panes when expanded, one at a time when compact; rail replaces bar as width grows | [Android canonical layouts](https://developer.android.com/develop/adaptive-apps/guides/canonical-layouts) (Material) | Memory, Explore and Sharing use list-detail |
| A split layout suits list-detail, with the pane scrolling independently | [Primer split page layout](https://primer.style/components/split-page-layout) | Same |
| Defer advanced options to a clearly visible secondary place | [NN/g progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/) | Technical detail in the inspector, never hover-only |
| Complex applications should favour learning by doing and reduce clutter | [NN/g complex applications](https://www.nngroup.com/articles/complex-application-design/) | Show real records first; no introductory prose |
| Motion should show relationships and changes, with purpose | [Fluent 2 motion](https://fluent2.microsoft.design/motion) | Motion only for state change |
| Prefer direct labels to legends; do not rely on colour alone | [Carbon legends](https://carbondesignsystem.com/data-visualization/legends/) | Lines are labelled where they are; style plus text |
| Give a plain-text account of a visualisation; a table alone is not an equivalent narrative | [USWDS data visualizations](https://designsystem.digital.gov/components/data-visualizations/) | Each drawing has a sentence summary and a list |
| Targets at least 24 by 24 px; focus not hidden | [WCAG 2.2 new criteria](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/) | 44 px targets; bottom bar must not cover focus |

Contrast (1.4.3, 1.4.11) and reflow at 320 px (1.4.10) are older WCAG criteria; they were not confirmed by these searches.

## Product observations

Not done. No enterprise evidence-management or data-lineage product was inspected first-hand; the data-lineage search returned nothing usable. No claim here rests on how another product behaves.

## Our hypotheses (untested)

1. Opening on one real discovery explains the product faster than a dashboard.
2. An evidence inspector that stays beside results builds more trust than answer text alone.
3. Disclosure shown as a track makes the privacy boundary understandable without a paragraph.
4. Four destinations with in-page modes are easier than eleven pages.
5. A light shell makes documents feel like the product.

Each needs a person unfamiliar with the project to try it.
