# Visual audit: before the Editorial Intelligence redesign

December 5, 2026. Author: Claude Sonnet 5.5. Baseline: local captures in `docs/screenshots/frontend/after/`. Viewed: role selection, overview, Knowledge CI and Library at 1440 × 900. Findings about other screens come from the owner's directive and are not re-verified here. The hosted preview could not be opened.

## What is wrong

| Screen | Observed |
| --- | --- |
| Role selection | A 600 px column on a 1440 px screen; no illustration; three identical "Continue" buttons |
| Overview | Three stacked bordered panels of equal weight; no picture of the knowledge it holds; four identical "Source added" rows |
| Library | One tall card of identical rows; title, kind, status and dependencies read at the same weight; two actions repeated on every row |
| Knowledge CI | The strongest content on the weakest layout: boxes inside boxes, the dependency path reads as an accordion, not a path |
| All pages | One sans-serif at similar weights; every group is enclosed in a border; the main column is identical everywhere |
| After navigation | A blue focus bar spans the top of the content on Overview and Library |

The sidebar ending partway down in full-page captures may be a capture effect of a sticky sidebar. Check it in a real viewport before changing it.

## What already works and must survive

Plain wording, honest limits ("Possible relationship… Not a verified root cause"), visible synthetic-data notice, previous and new text side by side, real dependency paths, 44 px targets.

## Reference images

The ten supplied images are style references from other products, not captures of this one. None will be copied or embedded; their origin and licence are unknown.

| Take | Leave |
| --- | --- |
| Deep evergreen sidebar and one evergreen feature block | KPI tiles, sparklines, donut and bar charts with no real data behind them |
| Editorial serif display headings on warm cream | Portraits and avatar stacks |
| Fine-line knowledge network with a few node roles | Lime and neon greens; maroon decoration, since red means blocked here |
| Calm tables and generous space | Stock architecture photography |
