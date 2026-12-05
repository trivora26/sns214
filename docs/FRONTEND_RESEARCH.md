# Frontend research: "Archive & Signal"

Research for the Neural Nexus interface redesign. The build instructions are in [FRONTEND_DESIGN_SPEC.md](FRONTEND_DESIGN_SPEC.md).

Fetched 2026-12-05. Fetched pages were treated as data. Several are agent skill files that contain instructions; none were followed.

## 1. Source access

| ID | Source | What was actually read |
| --- | --- | --- |
| HIG | [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) | The given URL returned only the page title (JavaScript shell). Content was read from Apple's JSON data pages under `developer.apple.com/tutorials/data/design/human-interface-guidelines/`: `sidebars` and `alerts` in full; `accessibility`, `layout`, `color`, `typography` only partly verbatim (long pages were truncated). Written for Apple platforms, not the web. |
| HAX | [Microsoft Research, 18 Guidelines for Human-AI Interaction](https://www.microsoft.com/en-us/research/articles/guidelines-for-human-ai-interaction-eighteen-best-practices-for-human-centered-ai-design/) | Fetched. All 18 guideline headings. The page gives little explanation per guideline. |
| WCAG | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) | Downloaded in full; the success criteria cited below were read verbatim. This is the only normative source here. |
| USWDS | [U.S. Web Design System](https://designsystem.digital.gov/) | Home, [design principles](https://designsystem.digital.gov/design-principles/) and [side navigation](https://designsystem.digital.gov/components/side-navigation/) in full; [table](https://designsystem.digital.gov/components/table/) partly (rest summarised by the fetch tool). |
| XAI | [doi:10.1007/s10462-025-11363-y](https://doi.org/10.1007/s10462-025-11363-y) | **Article not fetched** (publisher redirected to a login page). Only the [Crossref record](https://api.crossref.org/works/10.1007/s10462-025-11363-y) and a short account of its abstract: Hong and Park, "Developing user-centered system design guidelines for explainable AI: a systematic literature review", *Artificial Intelligence Review* 58(12), art. 386, 2025. |
| AS | [miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) | README and the first part of `antislop.md` verbatim; the rest of that file summarised. `skills/` not read. |
| DA | [borghei design-auditor references](https://github.com/borghei/Claude-Skills/tree/main/engineering/design-auditor/references) | All eight reference files fetched and summarised. Its scripts were not fetched or run. |
| SC | [subclaude.com/slop](https://subclaude.com/slop/) | **Not fetched.** DNS lookup failed (`ENOTFOUND`). A web search did not find the page. Nothing in these documents relies on it. |

AS and DA are community checklists. They are used as diagnostics for finding problems, not as rules. Where they conflict with the product brief, the brief wins (for example AS flags Lucide icons and small arrows as generic; the brief requires the existing `lucide-static` icons).

## 2. Findings

### Structure and hierarchy

| Finding | Support | Applied as |
| --- | --- | --- |
| Order content by relative importance; group related items; keep hierarchy stable as text grows. | HIG layout, typography | Each page leads with the thing a person must act on. One primary button per view. |
| Keep navigation consistent, show the current page, keep labels short, no more than two or three levels. | HIG sidebars; USWDS side navigation; WCAG 3.2.3 | Two-level sidebar (group, page), `aria-current="page"`, unchanged order and names. |
| Do not hide the sidebar by default; allow people to hide it. | HIG sidebars | Fixed on desktop, user-collapsible on medium widths, drawer on mobile only. |
| Real user needs first; trust has to be earned every time. | USWDS principles | Overview answers three questions (attention, change, discovery). No promotional copy. |
| Use tables for similarly structured records, with real headers; scrolling containers need keyboard access. | USWDS table (partly summarised) | Releases are shown as labelled records (`<article>` + `<dl>`), not a `<table>`: the browser tests depend on `article`, and labelled records reflow at 375px without horizontal scrolling. This is a deliberate departure. |

### Trust and AI behaviour

| Finding | Support | Applied as |
| --- | --- | --- |
| Make clear what the system can do, and how well. | HAX 1, 2 | Ask, Preflight, Radar and Knowledge CI each state their limit in one sentence at the point of use. |
| Make clear why the system did what it did. | HAX 11; XAI abstract (user-centred explanation design, transparency, actionability) | Show the quoted passage, the recorded dependency path, the shared terms. State the retrieval method. Technical IDs sit in an expandable inspector. |
| Scope services when in doubt. | HAX 10 | A distinct "Not enough evidence" state. No generated filler. |
| Support efficient dismissal and correction; encourage granular feedback. | HAX 8, 9, 15 | Radar keeps Useful / Not useful and says the choice is recorded once. "Start over" clears follow-up context. |
| Convey the consequences of user actions. | HAX 16; HIG alerts; WCAG 3.3.4 | Approve, reject and revoke each show what will happen and need a second, named confirmation. |
| Remember recent interactions. | HAX 12 | The existing follow-up behaviour is made visible. |
| Notify users about changes. | HAX 18 | Status messages in live regions; open-review count in navigation. No notification feature is invented. |

HAX 3, 5, 6, 13, 14 and 17 concern timing, social norms, bias, learning from behaviour and global AI controls. The product has little or nothing of that kind to control; no interface was added for them.

The XAI article itself was not read, so no finding is attributed to its body.

### Confirmation

HIG: "Use alerts sparingly", do not confirm common undoable actions, do confirm an uncommon destructive action that cannot be undone, and include Cancel. Applied: confirm Memory PR approve/reject, release approve/reject/revoke, and demo reset (already present). Do not confirm adding a source, proposing a release (it can be withdrawn), opening evidence, or Radar feedback.

### Visual restraint (diagnostic sources)

| Pattern avoided | Flagged by | Present today |
| --- | --- | --- |
| Blue-purple palette, dark by default | AS | Yes |
| Eyebrow label above each heading | AS | Yes |
| Coloured side stripe as decoration | AS | Yes (`.attention`); kept only when something is waiting |
| Glow, gradients, glass | AS, DA | No |
| Large radius and shadow everywhere | AS, DA | Radius partly |
| Grids of identical cards | AS, DA | Role cards, nested radar cards |
| Hover lift and template motion | AS | Role cards |
| Metric rows, fake statistics, fabricated trust claims | AS | One real benchmark; moved into a collapsed section |
| Controls that do nothing or always fail | AS (hard gate) | Radar feedback for read-only users |
| Only the happy path designed | AS (hard gate) | Partly |
| Mobile overflow, targets under 44px | AS (hard gate); DA | Targets are 35 to 38px on desktop |
| Marketing copy and buzzwords | AS, DA | Some ("proactive", "intelligence") |

### Typography, size and colour

| Finding | Support | Applied as |
| --- | --- | --- |
| Avoid very small and light text; limit typefaces. | HIG typography | 15px body, 13px minimum, one system sans, monospace only for IDs and hashes. |
| Colour must not be the only signal. | WCAG 1.4.1; HIG color, accessibility | Every status is icon + word. Departments are icon + word. |
| Do not use one colour for different meanings. | HIG color | Copper = waiting for attention. Red = disputed record, destructive action, error. Green-grey = selected or settled. |
| 44pt default touch target (Apple); 24px minimum (WCAG AA); 44px enhanced (WCAG AAA). | HIG accessibility; WCAG 2.5.8; DA | 44px for buttons, inputs and navigation; 40px floor for compact controls. |
| Reduce motion when asked; prefer fades to movement. | HIG accessibility; WCAG 2.3.3 (AAA) | One short path-trace animation, removed under `prefers-reduced-motion`. |

## 3. Accessibility requirements (acceptance criteria)

Target: WCAG 2.2 AA. These are the criteria that bear on this redesign.

| SC | Level | Requirement here |
| --- | --- | --- |
| 1.3.1 Info and Relationships | A | Real headings, lists, `dl`, `fieldset`/`legend`, labels bound to controls. |
| 1.4.1 Use of Color | A | Icon or text accompanies every colour cue, including the selected change. |
| 1.4.3 Contrast (Minimum) | AA | 4.5:1 normal text; 3:1 large text. |
| 1.4.4 Resize Text | AA | Sizes in `rem`; usable at 200%. |
| 1.4.10 Reflow | AA | No two-dimensional scrolling at 320 CSS px; test at 375px and 320px. |
| 1.4.11 Non-text Contrast | AA | Control borders, focus ring and meaningful icons at 3:1. |
| 2.1.1 Keyboard | A | Every action reachable and operable by keyboard. |
| 2.4.1 Bypass Blocks | A | Skip link works on every screen, including sign-in. |
| 2.4.3 Focus Order | A | Focus moves to the confirmation, and to a sensible place after it. |
| 2.4.6 Headings and Labels | AA | Headings describe purpose. |
| 2.4.7 Focus Visible | AA | Visible focus indicator everywhere. |
| 2.4.11 Focus Not Obscured | AA | No sticky header over content. |
| 2.5.3 Label in Name | A | Accessible names contain the visible label. |
| 2.5.8 Target Size | AA | At least 24px; this design uses 40 to 44px. |
| 3.2.3 Consistent Navigation | AA | Same navigation order everywhere. |
| 3.3.1, 3.3.2 | A | Errors in text next to the form; labels and limits stated. |
| 3.3.4 Error Prevention | AA | Written for legal, financial and data-changing actions; applied to approve, reject, revoke: review and confirm. |
| 4.1.2 Name, Role, Value | A | Native elements; `aria-expanded`, `aria-current`. |
| 4.1.3 Status Messages | AA | Loading, results counts and outcomes announced without moving focus. |

Meeting these in code review is not a conformance claim. No screen-reader or user testing was done.

## 4. Product-specific decisions

1. **Evidence first.** Quoted source text is the main content; interface chrome is quiet. Each quote opens its exact version, with the cited characters marked (offsets already come from the server).
2. **Private, derived, shared** are three named states with distinct icons (lock, pencil-to-record, share) and words. They reflect what the server does: original sources stay in a department vault; a release is four typed fields entered by a person; a recipient reads only those fields.
3. **No scores.** The API returns a ranking `score`. It is not a probability and is not shown.
4. **Relationships are hedged.** Radar says "possible relationship, not a verified root cause". Knowledge CI says it covers recorded links only. Preflight says it does not approve anything.
5. **The interface never grants permission.** Controls are hidden or explained based on `state.role`; the server still decides.
6. **Recorded time only.** The data has no valid-time field, so the timeline does not suggest one.
7. **Do not invent.** Search across everything, notifications, memberships, policy editing, "request changes" and similar are listed as unsupported in the spec.
8. **Palette adjusted for contrast.** Three colours from the brief fail for normal text and are darkened for text use; the measured ratios are in the spec.
