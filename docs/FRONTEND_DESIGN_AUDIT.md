# Frontend design audit

Audit by a Claude Sonnet 5.5 child before implementation; review by a second, fresh Sonnet 5.5 child after it. Line-level findings from before the redesign are in [Appendix A of the design spec](FRONTEND_DESIGN_SPEC.md#appendix-a-current-problems-found-in-the-audit). The anti-slop sources are community heuristics, used as diagnostics (see [research](FRONTEND_RESEARCH.md)).

## Visual and content patterns

| Found before | Now |
| --- | --- |
| Dark violet theme with violet accents throughout | Light neutral surfaces, evergreen actions, copper only for attention, red only for risk |
| Eyebrow labels above headings, hover lift on cards | Removed |
| `Inter` and `Geist` named but not bundled | System sans stack |
| Text at 9–12px, 35–38px targets | Body 15–16px and larger targets |
| Benchmark bars competing with work on Overview | Collapsed under "Retrieval evaluation (synthetic benchmark)" |
| Three role cards in a row | Three selection rows |

## Interaction and trust problems

| Found before | Now |
| --- | --- |
| Release approve, reject and revoke ran on one click | Confirmation dialog stating the consequence |
| Memory PR decisions submitted without a summary | Summary and second confirmation, with Back |
| Read-only users saw feedback buttons the server refuses | Write controls hidden |
| Cited passages not marked | Marked using the offsets the server already returns |
| No library filters or "used by" view | Filters on recorded data only, plus dependents |
| Identity hidden in the mobile drawer | Identity, role and department in the header |

## Defects found in review of the new code

All 15 were fixed. The revoke wording and the failed-refresh handling were then checked directly in a browser; the others are covered only by code reading and the existing suites.

- **High:** the revoke dialog could say nothing had been released when the release had since been approved.
- **Medium:** a late confirmation result could close another dialog or disappear; Radar claimed an incident stated no conditions; a follow-up hint was false for released packages; "All versions" could crash; a failed background refresh erased the proposal form; a held Enter key passed the confirmation; focus was lost after re-renders.
- **Low:** review note layout, released packages labelled "Report", "Not yet reviewed" on closed releases, "different person" wording, "Review required" on rejected changes, collapsed sidebar lacking tooltips and count, drawer stuck after widening.

## Known remaining issues

- The Outgoing releases list does not refresh by itself; use **Refresh sharing**.
- Opening or closing the mobile menu re-renders the page and clears unsent form text (older behaviour).
- The sign-in card says "Independent Reviewer"; the signed-in title is "Synthetic Procurement Reviewer".
