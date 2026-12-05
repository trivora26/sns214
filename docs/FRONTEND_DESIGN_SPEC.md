# Frontend design specification: "Archive & Signal"

For the implementer, who is the **only writer of the frontend**. Follow this exactly. Research and rationale: [FRONTEND_RESEARCH.md](FRONTEND_RESEARCH.md). Line numbers refer to the working tree on `feature/echo-prism` (HEAD `ff62385` plus uncommitted work) **before** any edit.

If something here is impossible or contradicts the code, stop and report it. Do not improvise a feature.

## 0. Rules

### Files you may change

| File | Change |
| --- | --- |
| `index.html` | `theme-color` only |
| `src/style.css` | Replace entirely with §3 |
| `src/ui.js` | New. Shared helpers, §4 |
| `src/main.js` | Views and handlers, §5 to §7 |
| `src/prism-ui.js` | §6.9 |
| `src/prism-ui.css` | Delete, and delete its import at `src/main.js:2` |
| `tests/browser/demo.spec.js`, `session.spec.js`, `prism.spec.js` | Only the four inserted lines in §1.3 |

Do not touch `src/server.js`, `src/domain.js`, `src/prism*.js` other than `prism-ui.js`, `src/store.js`, `src/model.js`, `src/demo-login.js`, `db/`, `cloud/`, `scripts/`, or any `.env*` file. The tree already holds uncommitted work; do not revert, stash or commit it.

### Hard constraints (each one breaks something if ignored)

1. **No inline styles.** The server sends `style-src 'self'` (`src/server.js:127`). Never emit `style="…"` or `<style>`. Use classes and `data-*` attributes.
2. **No new asset files** (fonts, images). `scripts/build-cloud.mjs` reads `dist/assets` as UTF-8 text. Only JS and CSS.
3. **No new dependencies.** Icons come from `lucide-static` only.
4. **No new API requests**, and do not change `api()`, `switchIdentity()` ordering, the `AbortController` logic, or request bodies. A browser test mocks every `/api/**` path and crashes on an unexpected GET (`tests/browser/session.spec.js:25-44`).
5. **Escape every data value** with `esc()` before putting it in HTML.
6. The built bundle must not contain `PRISM_` followed by a capital, `.env.`, `prism-preview-`, `NEXUS_ACCOUNTS`, `tokenHash`, or any 64-character hex string (`tests/prism-demo-login.test.js:191-200`). This includes CSS class names.
7. **The interface never grants permission.** Show or hide using `state.role`, `canWrite()` and the existing rules. The server decides.
8. No fake data, statistics, charts, scores or confidence values. No control without a working action. Do not show `citation.score`.
9. Keep every route: `overview, library, ask, decisions, timeline, radar, ci, preflight, reviews, prism`.

## 1. Browser test contract

### 1.1 Names the tests depend on (keep exactly)

Playwright role and text queries are case-insensitive substring matches unless marked **exact**. A query that matches **two** elements fails, including hidden elements for `getByText` and `getByLabel`.

| Kind | Name or text | Used at |
| --- | --- | --- |
| button | `Continue as Procurement Buyer`, `Continue as Independent Reviewer`, `Continue as Production Planner` | prism.spec 29, 131, 175, 177 |
| button | `Sign out` | prism.spec 32, 132, 148, 168, 174, 178; session.spec 48, 66, 203 |
| button | `Menu` (**exact**), with `aria-expanded` | prism.spec 34; demo.spec 50, 86-98 |
| button | `Add source` | prism.spec 46, 163; demo.spec 61 |
| button | `Ingest source` | prism.spec 49; demo.spec 67 |
| button | `Versions` (inside the source's `article`) | demo.spec 72 |
| button | `Read` (one only inside the record dialog for a one-version source) | demo.spec 73 |
| button | `All versions` | demo.spec 27 |
| button | `Close` (**exact**) | prism.spec 80 |
| button | `Propose release` | prism.spec 59 |
| button | `Approve`, `Revoke` (**exact**, inside the release `article`) | prism.spec 61, 65, 84 |
| button | `Search evidence` | prism.spec 76, 136; session.spec 52, 104, 115, 138, 195; demo.spec 23, 32, 40 |
| button | `Check proposal` | session.spec 59, 108 |
| button | `Open workspace` | session.spec 47, 190 |
| button | `Simulate policy update` (one per page) | demo.spec 6; session.spec 111 |
| button | `Review Memory PR` (one per page) | demo.spec 11; session.spec 118 |
| button | `Approve and apply` | demo.spec 19; session.spec 126 |
| button | `Useful` (**exact**) | demo.spec 54 |
| button | `/Approved delivery package/` (one only on Ask after a released search) | prism.spec 78 |
| button | `Production retry policy` (first match must be the citation) | demo.spec 25 |
| link | `Skip to content` | demo.spec 81 |
| link | `Overview` (**exact**) | session.spec 110 |
| link | `Knowledge Library`, `Privacy Control Center`, `ECHO Radar` | prism.spec 35, 52, 162; demo.spec 51, 97 |
| link | `Ask Nexus`, `Decision Preflight`, `Knowledge CI` | prism.spec 141-162; session.spec 57-137; demo.spec 21 |
| heading | `NEURAL NEXUS`, `Intelligence overview`, `Knowledge Library`, `Knowledge CI`, `ECHO Radar`, `Privacy Control Center`, `Evidence briefing` | all three files |
| heading | `<source title>`, `<source title> → production`, `Delivery update from procurement` | prism.spec 50, 39, 69 |
| heading | `Official TRIVORA brief` inside an `article` | demo.spec 70 |
| label | `Access token` (must **not** exist on role sign-in) | session.spec 46, 189; prism.spec 41 |
| label | `Title`, `Source type`, `Upload a document`, `Or paste source text` | prism.spec 47-48; demo.spec 63-65 |
| label | `Private source`, `Recipient department`, `Component` (**exact**), `Delay (days)`, `Schedule impact`, `Expires at (local time)` | prism.spec 53-58 |
| label | `Search scope`, `Your question`, `Proposed decision` | prism.spec 74-75, 142, 161; session.spec |
| label | `Disposition`, `Revised guidance` (inside `group`), `Review rationale` | demo.spec 14-18; session.spec 121-125 |
| group | `/Decision A/`, `/Runbook B/`, `/Project C/` (fieldset legends) | demo.spec 12; session.spec 120 |
| navigation | `Workspace navigation` containing groups `Memory`, `Intelligence`, `Governance` (**exact**) | demo.spec 89-91 |
| landmark | exactly one `main`, focusable | demo.spec 83 |
| dialog text | `Released by procurement` (case-sensitive), `Version 1`, `TRIVORA 2026`, the new policy sentence | prism.spec 79; demo.spec 26, 28, 74 |
| text | `Production retry limit is five.` / `Production retry limit is now two.` (**exact**, one element) | demo.spec 8-9, 24, 33, 41; session.spec 105, 132, 139 |
| text | `/serialize token refresh/` (one element on Radar) | demo.spec 53 |
| text | `Discovery feedback recorded.`, `Approved guidance is now current.` | demo.spec 55, 20; session.spec 127 |
| text | `pending · delivery-planning`, `approved · delivery-planning`, `revoked · delivery-planning` (inside the release `article`) | prism.spec 60, 66, 85 |
| text | `No released packages available.` | prism.spec 88 |
| text | `/delay 6 days/` (one element) | prism.spec 77 |
| text | `Synthetic Production Planner` (one element in the whole document) | prism.spec 152, 172 |
| text | `Private procurement ledger`, `987654` (absent for the planner) | prism.spec 70-71 |
| selector | `summary` containing `Project C · Rollout recommendation` (one only) | demo.spec 10 |
| selector | no `input` element at all on role sign-in | prism.spec 42 |
| option values | `production`, `BRACKET-12`, `confirmed`, `released`, `updated`, `report`; source option **label** equals its title | prism.spec 53-57, 74; demo.spec 15, 64 |
| width | `scrollWidth` ≤ viewport at 375 and 390 | demo.spec 56, 99; prism.spec 91 |

### 1.2 Rules that follow

- Never add a link or button whose name contains `Ask Nexus`, `Decision Preflight`, `Knowledge CI`, `Knowledge Library`, `Privacy Control Center` or `ECHO Radar`. The only exceptions are the sidebar links and the two existing overview links `Open Knowledge Library` and `Open Knowledge CI`. Cross-links to sharing are named `Open sharing`.
- Exactly one `Add source` button, in the header.
- Do not use `aria-label` or `aria-labelledby` on sections (they match label queries).
- Do not give any `role="group"` a record title.
- Do not put a record title or evidence quote inside any `summary` except the Knowledge CI trace node.
- Do not repeat an evidence quote on the same page.
- Never place the word "Synthetic" directly before a role name in DOM order.
- New `select` and `input` fields use `<label for="id">` plus a sibling control, so option text never becomes part of the label.

### 1.3 Required test edits (confirmation steps)

Insert exactly these lines. Change nothing else in the tests.

1. `tests/browser/demo.spec.js`, after line 19:
   `  await page.getByRole('button', { name: 'Confirm approval' }).click();`
2. `tests/browser/session.spec.js`, after line 126:
   `  await page.getByRole('button', { name: 'Confirm approval' }).click();`
3. `tests/browser/prism.spec.js`, after line 65 (`…'Approve', exact: true }).click();`):
   `      await page.getByRole('dialog').getByRole('button', { name: 'Confirm approval' }).click();`
4. `tests/browser/prism.spec.js`, after the line `await outgoing.getByRole('button', { name: 'Revoke', exact: true }).click();` (line 84 before edit 3):
   `      await page.getByRole('dialog').getByRole('button', { name: 'Confirm revocation' }).click();`

## 2. Design tokens and contrast

### 2.1 Changes to the brief's palette

| Brief value | Ratio on canvas / surface / muted | Verdict | Used instead |
| --- | --- | --- | --- |
| Secondary `#527B70` | 4.20 / 4.67 / 3.87 | fails 4.5 | `#456A60` |
| Text-secondary `#687570` | 4.25 / 4.73 / 3.92 | fails 4.5 | `#56635E` |
| Accent `#B87545` as text | 3.28 / 3.64 / 3.02 | fails 4.5 | text `#8A5128`; icons and borders `#A96A3B`; `#B87545` only as a decorative rule |
| Border `#D9DED6` | 1.21 / 1.34 / 1.11 | fails 3:1 | decorative dividers only; controls use `#748078` |

Canvas, Surface, Surface-muted, Primary, Text-primary and Danger are unchanged.

### 2.2 Measured ratios (WCAG 2.x relative luminance)

| Foreground | canvas `#F3F1EA` | surface `#FFFDF8` | surface-muted `#EAE8E0` | primary-soft `#E3ECE7` | accent-soft `#F6EADF` | danger-soft `#F5E4E1` | selected `#D8E4DE` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `--primary` `#203A35` | 10.82 | 12.02 | 9.96 | 10.14 | 10.33 | 9.93 | 9.35 |
| `--text` `#34413E` | 9.42 | 10.48 | 8.68 | 8.83 | 9.00 | 8.66 | 8.15 |
| `--text-secondary` `#56635E` | 5.56 | 6.18 | 5.12 | 5.21 | 5.31 | 5.11 | 4.81 |
| `--secondary` `#456A60` | 5.33 | 5.93 | 4.91 | 5.00 | 5.10 | 4.90 | 4.61 |
| `--accent-text` `#8A5128` | 5.65 | 6.28 | 5.21 | 5.30 | 5.40 | 5.19 | 4.89 |
| `--danger` `#A4473E` | 5.24 | 5.82 | 4.82 | 4.91 | 5.00 | 4.81 | 4.53 |
| `--accent-line` `#A96A3B` (non-text) | 3.86 | 4.29 | 3.56 | 3.62 | 3.69 | 3.55 | 3.34 |
| `--border-control` `#748078` (non-text) | 3.64 | 4.05 | 3.36 | 3.41 | 3.48 | 3.35 | 3.15 |
| `--focus` `#2F6A8A` (non-text) | 5.23 | 5.82 | 4.82 | 4.91 | 5.00 | 4.81 | 4.53 |

Text on filled buttons and toasts, using `#FFFDF8`: on `--primary` 12.02; on `--primary-hover` `#2D4E47` 9.01; on `--danger` 5.82; on `--danger-hover` `#84342D` 8.23.

Rule: `#B87545` is never text and never sits on `--surface-selected` (2.84).

### 2.3 Use of colour

Neutrals dominate. Copper = waiting for attention. Red = disputed record, destructive action, error. Every status has an icon and a word. Departments are neutral: icon plus name, never a department colour.

## 3. `src/style.css` (replace the whole file)

```css
:root {
  color-scheme: light;
  --canvas: #F3F1EA;
  --surface: #FFFDF8;
  --surface-muted: #EAE8E0;
  --surface-selected: #D8E4DE;
  --primary: #203A35;
  --primary-hover: #2D4E47;
  --primary-soft: #E3ECE7;
  --secondary: #456A60;
  --accent: #B87545;
  --accent-line: #A96A3B;
  --accent-text: #8A5128;
  --accent-soft: #F6EADF;
  --text: #34413E;
  --text-secondary: #56635E;
  --border: #D9DED6;
  --border-control: #748078;
  --danger: #A4473E;
  --danger-hover: #84342D;
  --danger-soft: #F5E4E1;
  --focus: #2F6A8A;
  --s1: 4px; --s2: 8px; --s3: 12px; --s4: 16px; --s5: 24px; --s6: 32px; --s7: 48px; --s8: 64px;
  --r-control: 6px; --r-button: 8px; --r-panel: 10px; --r-container: 12px; --r-pill: 999px;
  --target: 44px;
  --font-sans: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --text-small: 0.8125rem;
  --text-body: 0.9375rem;
  --text-h3: 1rem;
  --text-h2: 1.1875rem;
  --text-h1: 1.625rem;
  font-family: var(--font-sans);
  background: var(--canvas);
  color: var(--text);
}
* { box-sizing: border-box; }
body { margin: 0; font-size: var(--text-body); line-height: 1.55; background: var(--canvas); overflow-wrap: break-word; }
h1, h2, h3, h4, p, dl, dd, figure { margin: 0; }
h1, h2, h3, h4 { color: var(--primary); line-height: 1.3; overflow-wrap: anywhere; }
h1 { font-size: var(--text-h1); }
h2 { font-size: var(--text-h2); }
h3, h4 { font-size: var(--text-h3); }
button, input, select, textarea { font: inherit; }
a { color: var(--secondary); }
button, summary, select { cursor: pointer; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
[hidden] { display: none !important; }
code { font-family: var(--font-mono); font-size: var(--text-small); overflow-wrap: anywhere; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.icon { display: inline-grid; place-items: center; flex: none; width: 18px; height: 18px; }
.icon svg { width: 100%; height: 100%; stroke-width: 1.75; }
.skip { position: absolute; left: var(--s4); top: -6em; z-index: 60; background: var(--surface); padding: var(--s3); border: 1px solid var(--border-control); border-radius: var(--r-button); }
.skip:focus { top: var(--s3); }

/* Shell */
.layout { min-height: 100dvh; display: grid; grid-template-columns: 240px minmax(0, 1fr); }
.sidebar { position: sticky; top: 0; height: 100dvh; overflow-y: auto; display: flex; flex-direction: column; gap: var(--s4); padding: var(--s4) var(--s3); background: var(--surface-muted); border-right: 1px solid var(--border); }
.brand { display: flex; align-items: center; gap: var(--s3); min-height: var(--target); padding: 0 var(--s2); color: var(--primary); text-decoration: none; font-weight: 700; }
.brand small { display: block; font-size: var(--text-small); font-weight: 400; color: var(--text-secondary); line-height: 1.3; }
.brand-mark { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: var(--r-button); background: var(--primary); color: var(--surface); }
nav, .nav-group { display: grid; gap: var(--s1); }
nav { gap: var(--s3); }
.nav-label { padding: 0 var(--s3); font-size: var(--text-small); font-weight: 600; color: var(--text-secondary); }
nav a { display: flex; align-items: center; gap: var(--s3); min-height: var(--target); padding: var(--s2) var(--s3); border-radius: var(--r-control); color: var(--text); text-decoration: none; }
nav a:hover { background: var(--primary-soft); }
nav a[aria-current="page"] { background: var(--surface-selected); color: var(--primary); font-weight: 650; box-shadow: inset 3px 0 0 var(--primary); }
.nav-count { margin-left: auto; min-width: 22px; padding: 0 var(--s2); border-radius: var(--r-pill); background: var(--accent-soft); color: var(--accent-text); text-align: center; font-size: var(--text-small); }
.sidebar-collapse, .drawer-close, .sidebar .when-closed { display: none !important; }
.mobile-menu { display: none !important; }
.mobile-backdrop { display: none; }
.content { min-width: 0; display: flex; flex-direction: column; }
.topbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s3); min-height: 64px; padding: var(--s2) var(--s5); background: var(--surface); border-bottom: 1px solid var(--border); }
.context { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); color: var(--text-secondary); }
.identity { min-width: 0; text-align: right; line-height: 1.3; }
.identity strong { display: block; color: var(--primary); font-weight: 650; }
.identity span { font-size: var(--text-small); color: var(--text-secondary); }
main { width: 100%; max-width: 1120px; margin: 0 auto; padding: var(--s6) var(--s5); flex: 1; }
main:focus { outline: none; }
main:focus-visible { box-shadow: inset 0 3px 0 var(--focus); }
footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--s2); padding: var(--s4) var(--s5) var(--s5); font-size: var(--text-small); color: var(--text-secondary); }

/* Page building blocks */
.page { display: grid; gap: var(--s5); min-width: 0; }
.page, .panel, .prism-ui, .boundary, form { grid-template-columns: minmax(0, 1fr); }
.page-heading { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--s4); margin-bottom: var(--s5); }
.page-heading p { color: var(--text-secondary); max-width: 68ch; margin-top: var(--s1); }
.panel { display: grid; gap: var(--s4); min-width: 0; padding: var(--s5); background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-panel); }
.panel.attention { border-left: 3px solid var(--accent); }
.section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s3); }
.meta, .hint { font-size: var(--text-small); color: var(--text-secondary); }
.row-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); }
.empty { padding: var(--s5); border: 1px dashed var(--border-control); border-radius: var(--r-panel); background: var(--surface); }
.empty strong { display: block; color: var(--primary); }
.empty p { color: var(--text-secondary); }
.notice { display: flex; gap: var(--s3); padding: var(--s3) var(--s4); border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--primary-soft); }
.notice strong { display: block; color: var(--primary); }
.notice-warning { background: var(--accent-soft); }
.notice-warning > .icon, .notice-warning strong { color: var(--accent-text); }
.notice-danger { background: var(--danger-soft); }
.notice-danger > .icon, .notice-danger strong { color: var(--danger); }

/* Controls */
.button { display: inline-flex; align-items: center; justify-content: center; gap: var(--s2); min-height: var(--target); min-width: 0; padding: var(--s2) var(--s4); border: 1px solid var(--border-control); border-radius: var(--r-button); background: var(--surface); color: var(--primary); font-weight: 600; text-align: center; text-decoration: none; overflow-wrap: anywhere; }
.button:hover { background: var(--primary-soft); }
.button.primary { background: var(--primary); border-color: var(--primary); color: var(--surface); }
.button.primary:hover { background: var(--primary-hover); }
.button.quiet { border-color: transparent; background: transparent; color: var(--secondary); text-align: left; }
.button.quiet:hover { background: var(--primary-soft); }
.button.danger { background: var(--danger); border-color: var(--danger); color: var(--surface); }
.button.danger:hover { background: var(--danger-hover); }
.button.danger-outline { color: var(--danger); border-color: var(--danger); }
.button.icon-only { width: var(--target); padding: 0; }
button:disabled { opacity: .6; cursor: default; }
[aria-busy="true"] button:disabled { cursor: progress; }
form { display: grid; gap: var(--s4); }
label:not(.check) { display: grid; gap: var(--s1); font-weight: 600; color: var(--primary); }
.field { display: grid; gap: var(--s1); align-content: start; min-width: 0; }
input:not([type=checkbox]), select, textarea { width: 100%; min-width: 0; min-height: var(--target); padding: var(--s2) var(--s3); border: 1px solid var(--border-control); border-radius: var(--r-button); background: var(--surface); color: var(--text); font-size: 1rem; font-weight: 400; }
textarea { resize: vertical; min-height: 96px; }
::placeholder { color: var(--text-secondary); }
input[type=checkbox] { width: 20px; height: 20px; accent-color: var(--primary); flex: none; }
.check { display: flex; align-items: center; gap: var(--s2); min-height: 40px; }
fieldset { display: grid; gap: var(--s3); min-width: 0; margin: 0; padding: var(--s4); border: 1px solid var(--border); border-radius: var(--r-panel); }
legend { font-weight: 650; color: var(--primary); padding: 0 var(--s1); }
.form-error { color: var(--danger); font-weight: 600; }
.form-error:empty, [data-busy]:empty { display: none; }
.form-grid, .filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: var(--s3); align-items: end; }
.form-grid > :not(.field):not(label) { grid-column: 1 / -1; justify-self: start; }
summary { min-height: var(--target); padding: var(--s2) var(--s3); }

/* Status, tags, departments */
.status, .tag, .dept { display: inline-flex; align-items: center; gap: var(--s1); max-width: 100%; font-size: var(--text-small); font-weight: 600; line-height: 1.4; }
.status, .tag { padding: 2px var(--s2); border: 1px solid var(--border); border-radius: var(--r-pill); background: var(--surface); color: var(--text); }
.status .icon, .tag .icon, .dept .icon { width: 14px; height: 14px; }
.status-ok { background: var(--primary-soft); color: var(--primary); }
.status-neutral { background: var(--surface-muted); }
.status-warning { background: var(--accent-soft); color: var(--accent-text); border-color: var(--accent-line); }
.status-danger { background: var(--danger-soft); color: var(--danger); border-color: var(--danger); }
.dept { color: var(--text); }

/* Evidence */
blockquote { margin: 0; padding: var(--s3) var(--s4); border-left: 3px solid var(--secondary); background: var(--surface-muted); border-radius: 0 var(--r-control) var(--r-control) 0; overflow-wrap: anywhere; }
.evidence-text { margin: 0; padding: var(--s4); background: var(--surface-muted); border-radius: var(--r-panel); font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
mark { background: var(--accent-soft); color: var(--text); border-bottom: 2px solid var(--accent-line); }
.inspector { border: 1px solid var(--border); border-radius: var(--r-panel); }
.inspector > :not(summary) { margin: 0; padding: 0 var(--s3) var(--s3); }
.inspector summary { color: var(--text-secondary); font-size: var(--text-small); }
.inspector dl, .facts { display: grid; gap: var(--s2); }
.inspector dt, .facts dt, .release-grid dt { font-size: var(--text-small); color: var(--text-secondary); }

/* Lists */
.list, .source-list, .events, .citations, .version-list, .link-list { list-style: none; margin: 0; padding: 0; }
.list-row, .source-row, .event, .version-list li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s3); padding: var(--s3) 0; border-top: 1px solid var(--border); }
.list > :first-child, .source-list > :first-child, .events > :first-child { border-top: 0; }
.list-main, .source-body { flex: 1 1 240px; min-width: 0; overflow-wrap: anywhere; }
.source-row { align-items: flex-start; }
.source-body { display: grid; gap: var(--s2); }
.source-body h2 { font-size: var(--text-h3); }
.event > .icon { color: var(--secondary); }
.day h2 { font-size: var(--text-h3); }
.citations { display: grid; gap: var(--s4); }
.citation { display: grid; gap: var(--s2); justify-items: start; }
.citation blockquote { justify-self: stretch; }

/* Radar, preflight */
.radar { display: grid; gap: var(--s4); min-width: 0; }
.radar + .radar { padding-top: var(--s5); border-top: 1px solid var(--border); }
.compare, .diff { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s4); }
.compare > section, .diff-side { display: grid; gap: var(--s2); align-content: start; justify-items: start; min-width: 0; }
.compare blockquote, .diff-side blockquote { justify-self: stretch; }

/* Knowledge CI, Memory PR */
.change-layout { display: grid; grid-template-columns: minmax(0, 240px) minmax(0, 1fr); gap: var(--s4); align-items: start; }
.change-list { gap: var(--s1); padding: var(--s3); }
.change-pick { display: grid; gap: var(--s1); width: 100%; min-height: var(--target); padding: var(--s2) var(--s3); text-align: left; border: 1px solid transparent; border-radius: var(--r-control); background: transparent; color: var(--text); }
.change-pick:hover { background: var(--primary-soft); }
.change-pick[aria-current="true"] { background: var(--surface-selected); border-color: var(--primary); box-shadow: inset 3px 0 0 var(--primary); }
.diff-side { padding: var(--s3); border: 1px solid var(--border); border-radius: var(--r-panel); }
.diff-new { background: var(--primary-soft); }
.diff-new blockquote { background: var(--surface); }
.impact-root { display: flex; align-items: center; gap: var(--s2); padding: var(--s3); border: 1px solid var(--primary); border-radius: var(--r-panel); font-weight: 650; }
.trace { display: grid; gap: var(--s2); margin: var(--s2) 0 0; padding: 0; list-style: none; }
.impact-node { margin-left: var(--s4); border: 1px solid var(--border); border-left: 2px solid var(--secondary); border-radius: var(--r-panel); animation: trace .18s ease-out both; }
.impact-node[data-hop="2"] { margin-left: var(--s6); animation-delay: .12s; }
.impact-node[data-hop="3"] { margin-left: var(--s7); animation-delay: .24s; }
.impact-node[data-hop="4"] { margin-left: var(--s7); animation-delay: .36s; }
.impact-node summary { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); }
.impact-node summary::before { content: "\25B8"; color: var(--text-secondary); }
.impact-node[open] > summary::before { content: "\25BE"; }
.trace-title { flex: 1 1 160px; min-width: 0; font-weight: 600; }
.impact-body { display: grid; gap: var(--s3); justify-items: start; padding: 0 var(--s3) var(--s3); }
.impact-body blockquote { justify-self: stretch; }
.dependency-path { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s1); list-style: none; margin: 0; padding: 0; }
.dependency-path li { display: inline-flex; align-items: center; gap: var(--s1); min-width: 0; max-width: 100%; }
@keyframes trace { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
.review-note, .confirm-step { display: grid; gap: var(--s3); padding: var(--s4); border: 1px solid var(--border); border-radius: var(--r-panel); }
.confirm-step { background: var(--accent-soft); border-color: var(--accent-line); }

/* Privacy Control Center */
.prism-ui { display: grid; gap: var(--s5); min-width: 0; overflow-wrap: anywhere; }
.prism-ui .page-heading { margin-bottom: 0; }
.boundary { display: grid; gap: var(--s3); }
.boundary > div { display: grid; grid-template-columns: minmax(96px, 128px) minmax(0, 1fr); gap: var(--s3); }
.boundary dt { display: flex; align-items: center; gap: var(--s2); align-self: start; font-weight: 650; color: var(--primary); }
.release { display: grid; gap: var(--s3); padding-top: var(--s4); border-top: 1px solid var(--border); min-width: 0; }
.release h3 { overflow-wrap: anywhere; }
.release-state { justify-self: start; }
.release-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr)); gap: var(--s3); }
.release-grid dd { overflow-wrap: anywhere; }

/* Dialog, toast */
dialog { width: min(640px, calc(100% - 32px)); max-height: 90dvh; padding: var(--s5); border: 1px solid var(--border-control); border-radius: var(--r-container); background: var(--surface); color: var(--text); }
dialog[open] { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s4); align-content: start; }
dialog::backdrop { background: rgb(32 58 53 / .5); }
.dialog-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s3); }
#toast { display: none; position: fixed; z-index: 50; right: var(--s4); bottom: var(--s4); max-width: min(calc(100vw - 32px), 420px); padding: var(--s3) var(--s4); border-radius: var(--r-button); background: var(--primary); color: var(--surface); }
#toast.visible { display: block; }
#toast.bad { background: var(--danger); }

/* Sign-in */
.login, .role-login { width: 100%; min-height: 100dvh; margin: 0 auto; display: grid; align-content: center; gap: var(--s4); padding: var(--s5) var(--s4); }
.login { max-width: 480px; }
.role-login { max-width: 640px; }
.role-login header { display: grid; gap: var(--s2); justify-items: start; }
.role-list { list-style: none; margin: 0; padding: 0; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-container); }
.role-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s4); padding: var(--s4); border-top: 1px solid var(--border); }
.role-row:first-child { border-top: 0; }
.role-glyph { display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: var(--r-button); background: var(--surface-muted); color: var(--primary); }
.role-text { flex: 1 1 220px; display: grid; gap: var(--s1); min-width: 0; justify-items: start; }

/* Medium: user-collapsible sidebar */
@media (min-width: 768px) and (max-width: 1023px) {
  .layout { grid-template-columns: 208px minmax(0, 1fr); }
  .sidebar-collapse { display: inline-flex !important; margin-top: auto; }
  .layout.collapsed { grid-template-columns: 72px minmax(0, 1fr); }
  .collapsed .sidebar { padding-inline: var(--s2); }
  .collapsed .brand { padding: 0; justify-content: center; }
  .collapsed :is(.brand-name, .nav-text, .nav-label, .nav-count) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .collapsed nav a { justify-content: center; padding: var(--s2); }
  .collapsed .sidebar-collapse { padding: 0; }
  .collapsed .when-closed { display: inline-grid !important; }
  .collapsed .when-open { display: none; }
}
@media (max-width: 1023px) {
  .signout-extra { display: none; }
  .compare, .diff, .change-layout { grid-template-columns: minmax(0, 1fr); }
}
/* Mobile: drawer */
@media (max-width: 767px) {
  .layout { grid-template-columns: minmax(0, 1fr); }
  .sidebar { display: none; position: fixed; z-index: 30; inset: 0 auto 0 0; width: min(300px, 85vw); height: auto; }
  .sidebar.mobile-open { display: flex; }
  .drawer-close { display: inline-flex !important; align-self: flex-end; }
  .mobile-backdrop { display: block; position: fixed; inset: 0; z-index: 29; border: 0; background: rgb(32 58 53 / .5); }
  .mobile-menu { display: inline-flex !important; }
  .topbar { gap: var(--s2); padding: var(--s2) var(--s3); }
  .topbar .button { padding-inline: var(--s3); }
  .topbar-add { margin-left: auto; }
  .signout { margin-left: auto; }
  .topbar-add ~ .signout { margin-left: 0; }
  .topbar::after { content: ""; order: 1; flex-basis: 100%; }
  .context, .identity { order: 2; flex: 1 1 40%; }
  main { padding: var(--s5) var(--s3); }
  .panel { padding: var(--s4); }
  footer { padding-inline: var(--s3); }
  .boundary > div { grid-template-columns: minmax(0, 1fr); gap: var(--s1); }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}
```

Type: body 15px, small 13px (floor), inputs 16px. Monospace only in `code` (IDs, hashes). No gradients, glow, glass, box shadows (the inset selection bars are indicators), hover movement, or decorative motion. The only animation is the Knowledge CI trace.

Also in `index.html` set `<meta name="theme-color" content="#F3F1EA">`.

## 4. `src/ui.js` (new) and shared markup

Move **all** icon imports out of `main.js` into `ui.js`. Add these `lucide-static/icons/<name>.svg?raw` imports to the existing set: `lock, share-2, users, landmark, briefcase, wrench, package, truck, log-out, circle-check, circle-alert, circle-x, circle-help, triangle-alert, clock, hourglass, ban, circle-slash, info, panel-left-close, panel-left-open, file-diff`. Name the `package` import `package_box` (`package` is a reserved word). Key the `glyphs` map by file name.

```js
export const icon = (name) => `<span class="icon" aria-hidden="true">${glyphs[name] ?? ''}</span>`;
export const esc = /* unchanged from main.js:31 */;
export const cap = (value = '') => { const text = String(value ?? ''); return text ? text[0].toUpperCase() + text.slice(1) : ''; };

const STATUS = {
  'review required': ['warning', 'circle-alert', 'Review required'],
  pending: ['warning', 'hourglass', 'Pending'],
  proposed: ['warning', 'clock', 'Proposed'],
  approved: ['ok', 'circle-check', 'Approved'],
  active: ['ok', 'circle-check', 'Active'],
  current: ['ok', 'circle-check', 'Current'],
  updated: ['ok', 'circle-check', 'Updated'],
  'confirmed valid': ['ok', 'circle-check', 'Confirmed valid'],
  rejected: ['neutral', 'circle-x', 'Rejected'],
  superseded: ['neutral', 'history', 'Superseded'],
  historical: ['neutral', 'history', 'Historical'],
  'no longer applicable': ['neutral', 'ban', 'No longer applicable'],
  revoked: ['neutral', 'ban', 'Revoked'],
  expired: ['neutral', 'clock', 'Expired'],
  invalidated: ['warning', 'triangle-alert', 'Invalidated'],
  disputed: ['danger', 'triangle-alert', 'Disputed'],
  useful: ['ok', 'circle-check', 'Marked useful'],
  dismissed: ['neutral', 'circle-slash', 'Marked not useful'],
};
export const status = (value) => {
  const [tone, glyph, label] = STATUS[value] ?? ['neutral', 'info', cap(value || 'unknown')];
  return `<span class="status status-${tone}">${icon(glyph)}${esc(label)}</span>`;
};
export const statusTone = (value) => STATUS[value]?.[0] ?? 'neutral';
export const statusGlyph = (value) => STATUS[value]?.[1] ?? 'info';
export const tag = (text, glyph) => `<span class="tag">${glyph ? icon(glyph) : ''}${esc(text)}</span>`;

const DEPARTMENTS = { hr: ['users', 'HR'], finance: ['landmark', 'Finance'], business: ['briefcase', 'Business'],
  engineering: ['wrench', 'Engineering'], production: ['factory', 'Production'], procurement: ['package', 'Procurement'], logistics: ['truck', 'Logistics'] };
export const deptName = (key) => DEPARTMENTS[key]?.[1] ?? cap(key);
export const dept = (key) => `<span class="dept">${icon(DEPARTMENTS[key]?.[0] ?? 'users')}${esc(deptName(key))}</span>`;

export const formatDate = (at) => {
  const value = new Date(at ?? NaN);
  return Number.isNaN(value.getTime()) ? 'Not recorded'
    : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(value);
};
export const time = (at) => formatDate(at) === 'Not recorded' ? 'Not recorded' : `<time datetime="${esc(at)}">${esc(formatDate(at))}</time>`;
export const notice = (tone, title, text) => `<div class="notice notice-${tone}">${icon(tone === 'info' ? 'info' : 'triangle-alert')}<div><strong>${esc(title)}</strong><p>${esc(text)}</p></div></div>`;
export const empty = (title, text = '') => `<div class="empty"><strong>${esc(title)}</strong>${text ? `<p>${esc(text)}</p>` : ''}</div>`;
export const inspector = (rows) => `<details class="inspector"><summary>Technical details</summary><dl>${rows
  .filter(([, value]) => value !== undefined && value !== null && value !== '')
  .map(([key, value]) => `<div><dt>${esc(key)}</dt><dd><code>${esc(value)}</code></dd></div>`).join('')}</dl></details>`;
```

In `main.js`: delete `icon`, `esc`, `date`, `pill`, `empty`, `status` (lines 30-31, 67-68, 72-73) and import from `ui.js`. Replace every `date(x)` with `time(x)` in HTML and `formatDate(x)` inside plain text; every `pill(t)` with `tag(t)`; every `empty(...)` call per §6. Keep `button`, `link`, `kindIcon`, `canWrite`. `main.js` also imports `packageFields` from `./prism-ui.js`.

In work package 2 (not 1), `heading` (`main.js:222`) becomes, with no eyebrow; update every caller in the same step:

```js
function heading(title, subtitle, action = '') {
  return `<div class="page-heading"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>${action}</div>`;
}
```

## 5. Shell, sign-in, system states

### 5.1 `render()` (`main.js:359-383`)

Add `let sidebarCollapsed = false;` beside `mobileOpen`, and `let prismView;`. In `switchIdentity` also set `prismView = undefined`.

```js
const ROLE_LABELS = { reviewer: 'Reviewer', contributor: 'Contributor', reader: 'Reader, read only' };
const workspaceLabel = () => state.demo ? 'Synthetic demo workspace' : state.session ? 'Synthetic preview workspace' : 'Private workspace';
```

```js
const navLink = ([id, name, glyph]) => `<a href="#${id}" ${id === page ? 'aria-current="page"' : ''}>${icon(glyph)}<span class="nav-text">${name}</span>${id === 'reviews' && pending().length ? `<small class="nav-count">${pending().length}<span class="visually-hidden"> open</span></small>` : ''}</a>`;

root.innerHTML = `<div class="layout ${sidebarCollapsed ? 'collapsed' : ''}">
<aside id="workspace-sidebar" class="sidebar ${mobileOpen ? 'mobile-open' : ''}">
  <button class="button quiet icon-only drawer-close" data-action="menu" aria-label="Close menu">${icon('x')}</button>
  <a href="#overview" class="brand"><span class="brand-mark">${icon('network')}</span><span class="brand-name">Neural Nexus<small>Living Organizational Memory</small></span></a>
  <nav aria-label="Workspace navigation">…same overview link and groups as today (main.js:377)…</nav>
  <button class="button quiet sidebar-collapse" data-action="collapse" aria-controls="workspace-sidebar" aria-expanded="${!sidebarCollapsed}"><span class="icon when-open" …panel-left-close…></span><span class="icon when-closed" …panel-left-open…></span><span class="nav-text">${sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span></button>
</aside>
${mobileOpen ? '<button class="mobile-backdrop" data-action="menu" tabindex="-1" aria-label="Close menu"></button>' : ''}
<div class="content">
<header class="topbar">
  <button class="button mobile-menu" data-action="menu" aria-controls="workspace-sidebar" aria-expanded="${mobileOpen}">${icon('menu')}Menu</button>
  <div class="context"><span>${workspaceLabel()}</span>${state.department ? dept(state.department) : ''}</div>
  ${canWrite() ? button('Add source', page === 'decisions' ? 'ingest-decision' : 'ingest', 'plus', 'topbar-add') : ''}
  <div class="identity"><strong>${esc(state.identityTitle ?? state.actor)}</strong><span>${esc(ROLE_LABELS[state.role] ?? state.role)}</span></div>
  ${state.demo ? '' : `<button class="button quiet signout" data-action="logout">${icon('log-out')}<span>Sign out${state.session ? '<span class="signout-extra"> · switch identity</span>' : ''}</span></button>`}
</header>
<main id="main" tabindex="-1" ${mobileOpen ? 'inert' : ''}>${views[page]()}</main>
<footer><span>Neural Nexus</span><span>TRIVORA · Project Echo</span></footer>
</div></div>`;
```

Build the `when-open`/`when-closed` spans as `icon('panel-left-close').replace('class="icon"', 'class="icon when-open"')` and likewise for `when-closed`.

Remove the breadcrumb, the "Synthetic demo" pill and `.side-foot`. The identity must appear **once** in the document.

Add to `act()`:

```js
case 'collapse': {
  sidebarCollapsed = !sidebarCollapsed;
  root.querySelector('.layout').classList.toggle('collapsed', sidebarCollapsed);
  target.setAttribute('aria-expanded', String(!sidebarCollapsed));
  target.querySelector('.nav-text').textContent = sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar';
  return;
}
```

Do not call `render()` for collapse (it would clear typed form text). Keep `toggleMenu`, Escape handling and `navigate` as they are.

Source of each header item: workspace label from `state.demo` / `state.session`; department from `state.department` (PRISM only, omit otherwise); user from `state.identityTitle ?? state.actor`; role from `state.role`. There is no workspace name or workspace switcher (§8).

### 5.2 Role sign-in: `showRoles` (`main.js:111-121`)

Keep `demoRoles`, the `signin:` actions, `retry-signout`, the busy states and the note text.

```html
<main id="main" tabindex="-1" class="role-login" aria-busy="…">
  <header><span class="brand-mark">[network]</span><h1>NEURAL NEXUS</h1><p>Choose a synthetic demo identity. This is not single sign-on.</p></header>
  <p class="role-status" role="status">…unchanged…</p>
  <p class="form-error" role="alert">…</p>
  [Retry sign-out row, unchanged]
  <ul class="role-list">
    <li class="role-row">
      <span class="role-glyph">[glyph]</span>
      <div class="role-text"><h2>${name}</h2>${dept(department.toLowerCase())}<p>${description}</p></div>
      <button class="button primary" data-action="signin:${key}" aria-label="Continue as ${name}" ${busy ? 'disabled' : ''}>${busy === key ? 'Opening…' : 'Continue'} [arrow-right]</button>
    </li>
  </ul>
  <p class="hint">Synthetic demonstration. Anyone with this link can choose any identity, so enter no real data. These separate demo identities do not show that two different people took part.</p>
</main>
```

No `input`, no token field, no radio buttons.

### 5.3 Token sign-in, loading, error

- `showSignIn` (`main.js:157`): `<main id="main" tabindex="-1" class="login"><div class="panel">…` same content (brand-mark, `h1` Neural Nexus, text, form with `Access token`, `Open workspace`, alert). Make `Open workspace` `button primary`.
- Both loading screens (`main.js:632`, `715`): `<main id="main" tabindex="-1" class="login"><p role="status">Loading workspace…</p></main>`.
- Load failure (`main.js:217`): same `main` wrapper, `div.panel`, `h1` "Workspace unavailable", message, `Retry` button.

This fixes the skip link, which currently has no target on these screens.

### 5.4 Toast: `notify` (`main.js:198-203`)

`toast.textContent = bad ? `Error: ${message}` : message;` and timeout `bad ? 10000 : 4500`.

## 6. Pages

Every view except `prism` returns `heading(...)` followed by `<div class="page">…</div>`.

Define once:

```js
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
```

### 6.1 Overview: `overview()` (`main.js:258-283`)

Heading: `heading('Intelligence overview', 'What needs your attention, what changed, and what was discovered.')`. No header action.

**Panel 1**, `<section class="panel ${open.length ? 'attention' : ''}">`, `h2` "Needs your attention".

- Items: `pending()` (up to 4). Each `li.list-row`: `div.list-main` with `<strong>` `source(change.sourceId)?.title` and `<p class="meta">` reason; then `status(change.status)`; then `button('Inspect impact', `change:${change.id}`, 'arrow-right', index === 0 ? 'primary' : '')`. Wrap in `ul.list`.
- Reason, where `count = plural(change.affected.length, 'linked record')`:
  - `state.role !== 'reviewer'`: `${count}. Waiting for a reviewer.`
  - else `change.by === state.actor`: `${count}. You proposed this, so another reviewer must approve it.`
  - else: `${count}. Waiting for your decision.`
- If `open.length > 4`: `<p class="meta">${open.length - 4} more in Memory PR.</p>` (plain text).
- Empty: `<p>No reviews are waiting.</p>` then the existing buttons with the existing conditions (`main.js:271-272`): `Simulate policy update` / `View change impact` / `Open Knowledge Library` link, and `Reset demo`.
- If `state.prism`: `<p class="hint">Release requests and delivery packages are in the sharing workspace. <a href="#prism">Open sharing</a></p>`. Do not count pending releases here (§8).

**Panel 2**, `h2` "What changed".

- `ul.list` of `state.changes.slice(0, 4)`: title; `<p class="meta">` `time(change.reviewedAt ?? change.at)`; `status(change.status)`; `button('View', `change:${change.id}`, 'chevron-right', 'quiet')`. Empty: `<p>No source versions have been proposed.</p>`.
- `link('Open Knowledge CI', 'ci', 'quiet')`.
- `h3` "Recent activity": `ol.events` of `state.events.slice(0, 4).map((e) => eventRow(e))` (§6.8); `<p class="meta">${plural(state.sources.length, 'source')} in this workspace.</p>`; `link('View timeline', 'timeline', 'quiet')`. Empty: `<p>No activity recorded yet.</p>`.

**Panel 3**, `h2` "What was discovered": `radarCard(activeDiscoveries[0], true)` or `<p>No cross-project matches yet.</p>`; then `link('Open Radar', 'radar', 'quiet')`.

**Demo only**, replacing `evaluationCard` (`main.js:251-256`) markup: `<details class="inspector"><summary>Retrieval evaluation (synthetic benchmark)</summary><div>` containing the same sentence, the same two rows as plain text `Keyword baseline: 96.3% recall at 5` / `Contextual retrieval: 100.0% recall at 5` (computed from `benchmark.systems` as today; no `progress` bars), and the existing recall explanation.

Never tell a read-only user to add a source.

### 6.2 Knowledge Library and Decision DNA: `library(decisions)` (`main.js:285-294`)

Headings: `heading('Knowledge Library', 'Original evidence, its versions and what depends on it.')`; `heading('Decision DNA', 'Recorded decisions with their reasoning and links.')`. No header action.

Filters (only when `items.length`), `div.panel` containing `div.filters` and a count line:

| Control | `data-filter` | Label | Options |
| --- | --- | --- | --- |
| `input type="search"` | `q` | `Find a source` | matches title |
| `select` | `kind` | `Filter by kind` | `All` + distinct `item.kind` (omit on Decision DNA) |
| `select` | `project` | `Filter by project` | `All` + distinct non-empty `item.project` |
| `select` | `status` | `Filter by status` | `All` + distinct row status |

Row status = `underReview ? 'review required' : item.status` (existing logic, `main.js:289`). `All` has `value=""`. Use `<div class="field"><label for="filter-kind">…</label><select id="filter-kind" data-filter="kind">`.

Below: `<p class="meta" role="status" data-count>Showing N of N</p>`, and `<div class="empty" data-none hidden><strong>No sources match these filters.</strong> <button class="button" data-action="clear-filters">Clear filters</button></div>`.

List: `<section class="panel"><div class="source-list">`, each:

```html
<article class="source-row" data-row data-q="{title lowercased}" data-kind="{kind}" data-project="{project}" data-status="{row status}">
  <div class="source-body">
    <h2>{item.title}</h2>
    <p class="meta">{cap(kind)} · {project || 'No project'} · {plural(versions.length,'version')} · Added {time(versions[0].at)} by {versions[0].by}</p>
    <p class="meta">Depends on {item.dependencies.length} · Used by {usedBy}</p>
    <div class="row-actions">{status(rowStatus)}{state.prism ? tag(`Private to ${deptName(state.department)}`, 'lock') : ''}</div>
    {decisions ? <blockquote>{version(item).text}</blockquote> : ''}
  </div>
  <div class="row-actions">{button('Versions', `versions:${item.id}`, 'history')}{canWrite() ? button('New version', `ingest:${item.id}`, 'plus', 'quiet') : ''}</div>
</article>
```

`usedBy = state.sources.filter((s) => s.dependencies.includes(item.id)).length`.

Empty list: writable: `empty('No sources yet', 'Use Add source in the header to upload a document or paste text.')`, decisions: `empty('No decision records yet', 'Add a decision with its rationale and evidence.')`; read-only: `empty('No sources in this vault', 'This account can read but not add sources.')`.

Filtering (shared with Timeline):

```js
function applyFilters() {
  const values = [...root.querySelectorAll('[data-filter]')].map((el) => [el.dataset.filter, el.value.trim().toLowerCase()]);
  const rows = [...root.querySelectorAll('[data-row]')];
  let shown = 0;
  for (const row of rows) {
    row.hidden = !values.every(([key, value]) => !value || (key === 'q' ? row.dataset.q.includes(value) : (row.dataset[key] ?? '').toLowerCase() === value));
    if (!row.hidden) shown += 1;
  }
  for (const group of root.querySelectorAll('[data-group]')) group.hidden = !group.querySelector('[data-row]:not([hidden])');
  const count = root.querySelector('[data-count]');
  if (count) count.textContent = `Showing ${shown} of ${rows.length}`;
  const none = root.querySelector('[data-none]');
  if (none) none.hidden = shown > 0;
}
document.addEventListener('input', (event) => { if (event.target.closest('[data-filter]')) applyFilters(); });
```

`case 'clear-filters':` set every `[data-filter]` value to `''`, call `applyFilters()`, focus the first filter.

### 6.3 Record dialog: `historyDialog(id)` (`main.js:465-470`)

Title `item.title`. Body in this order:

1. `p.meta`: `cap(kind) · project`; `status(item.status)`.
2. `h3` "Versions": `ul.version-list`, newest first; each: "Version {number}", `{origin} · {entry.by} · {time(at)}`, a status, `button('Read', `evidence:${id}:${entry.id}`, 'book-open')`. Status mirrors `versionStatus` in `domain.js`: if `entry.id === item.current` then `status(['superseded','disputed','no longer applicable'].includes(item.status) ? item.status : 'current')`; else `const c = state.changes.find((c) => c.proposed === entry.id)`; `c?.status === 'review required'` → `proposed`; `c?.status === 'rejected'` → `rejected`; else `historical`.
3. `h3` "Depends on": `ul.link-list` of `button(dep.title, `versions:${dep.id}`, kindIcon(dep.kind), 'quiet')`; a missing id renders `Unavailable record`; none: "None recorded."
4. `h3` "Used by": same, for sources whose `dependencies` include `id`.
5. `h3` "Current evidence": `<pre class="evidence-text">{version(item).text}</pre>` (omit if no current version).
6. `inspector([['Record ID', item.id], ['Current version ID', item.current]])`.

No other button in this dialog may contain the word "Read".

### 6.4 Evidence and package dialogs: `act()` (`main.js:501-526`)

Change line 501 to `const [action, id, extra, from, to] = target.dataset.action.split(':');`.

Add:

```js
function highlight(text, from, to) {
  const start = Number(from), end = Number(to);
  if (!from || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > text.length) return esc(text);
  return `${esc(text.slice(0, start))}<mark>${esc(text.slice(start, end))}</mark>${esc(text.slice(end))}`;
}
```

Evidence dialog body: `div.row-actions` (`tag('Version N')`, `status(lifecycle)`, `button('All versions', …, 'history', 'quiet')`); `p.meta` `{origin} · Added by {by} · {time(at)}`; `<pre class="evidence-text">{highlight(record.text, from, to)}</pre>`; if highlighted, `<p class="hint">The cited passage is marked.</p>`; `inspector([['Record ID', id], ['Version ID', record.id], ['SHA-256', record.hash], ['Cited characters', from ? `${from}–${to}` : '']])`.

Pass offsets as `evidence:{sourceId}:{versionId}:{start}:{end}` from: Ask and Preflight citations, Radar historical evidence (`item.evidence.start/end`), and CI diff passages (§6.6).

Package dialog (title stays `Approved delivery package`): `<p>Released by {item.originDepartment} for delivery planning · Expires {time(item.expiresAt)}</p>` (department stays the raw lowercase value here); a `dl.release-grid` with Component, Delay (days), Schedule impact, Mitigation, Approved (`item.approvedAt`); `<p class="hint">Only these typed fields were released. The original source stays in the releasing department.</p>`; `inspector([['Package ID', item.id], ['Purpose', item.purpose]])`. Keep `dialog.dataset.packageId = id` after `showDialog`.

### 6.5 Ask Nexus: `askView()` (`main.js:296-305`)

Heading: `heading('Ask Nexus', 'Search recorded sources. Results are quoted evidence you can open.')`.

Form panel keeps `class="panel ask-panel"`, `data-form="ask"`, textarea `id="question" name="query"` with label `Your question`. Scope (PRISM only): `<div class="field"><label for="ask-scope">Search scope</label><select id="ask-scope" name="scope"><option value="vault">My departmental vault</option><option value="released">Approved delivery packages</option></select></div>` then `<p class="hint">Approved packages cover delivery facts only. Historical versions apply to your vault.</p>`. Keep the two checkboxes (`history`, `model`) and `Search evidence` (`button primary`). Add `<p class="meta" role="status" data-busy="Searching evidence…"></p>` inside the form.

In the submit handler, around the request: `const busy = form.querySelector('[data-busy]'); if (busy) busy.textContent = busy.dataset.busy;` and clear it in `finally`. Used by Ask and Preflight.

Result section **must keep** `class="panel answer"` (used at `main.js:433`). `h2` = `question`. Then exactly one of:

| State | Condition | Content |
| --- | --- | --- |
| Insufficient | `response.mode === 'abstained'` | `<div class="notice notice-info">[circle-help]<div><strong>Not enough evidence</strong><p>{response.answer}</p></div></div>` |
| Text answer | `response.answer` | `<p>{response.answer}</p>` |
| Evidence | otherwise | the three blocks below |

Evidence blocks, with `const cites = response.citations ?? []`:

1. `h3` "What was found": `<div class="citations">{cites.map(citationItem)}</div>`.
2. `h3` "Why these passages": if `response.mode === 'model-selected'`: `{response.model} chose these passages from the term matches. The wording is quoted from the sources.` else `These passages share terms with your question. No model wrote an answer.` Then `inspector` rows: `['Retrieval mode', response.mode]`, `['Model', response.model]`, and per citation `['Passage ' + (i+1), `${sourceId} / ${versionId} / ${start}–${end}`]` (skip for released).
3. `h3` "What is uncertain": `<ul>`: for each `underReview` citation: `{title} is under review. Check the open review before relying on it.`; for each `current === false`: `{title}, version {number}, is {versionStatus}, not the current version.`; if any `scope === 'released'`: `Approved packages hold only typed fields. The original sources stay with the releasing department.`; always: `A quote can omit conditions. Open the source before you act.` De-duplicate identical lines.

After the state block, always: `<div class="row-actions"><p class="hint">Your next question is treated as a follow-up to this one.</p><button class="button quiet" data-action="new-question">Start over</button></div>`.

`case 'new-question': response = undefined; question = ''; render(); return document.querySelector('#question')?.focus();`

Before any search: `empty('No search yet', 'Ask about a decision, policy or past incident.')`.

```js
function citationItem(entry) {
  const released = entry.scope === 'released';
  const kind = entry.kind ? `<p class="meta">${esc(cap(entry.kind))}</p>` : '';
  const action = released ? `package:${entry.sourceId}` : `evidence:${entry.sourceId}:${entry.versionId}:${entry.start ?? ''}:${entry.end ?? ''}`;
  return `<article class="citation">${kind}<div class="row-actions">${released ? tag('Approved disclosure', 'share-2') : entry.number ? tag(`${entry.id ? `[${entry.id}] ` : ''}v${entry.number}`) : ''}${entry.underReview ? status('review required') : ''}${entry.current === false ? status(entry.versionStatus) : ''}</div>
  <blockquote>${esc(entry.quote)}</blockquote>${button(entry.title, action, 'book-open', 'quiet')}</article>`;
}
```

The quote appears only inside its `blockquote`. The button's text is the title only.

In `refreshVisibleReleases` (`main.js:416`, `430`) use `(current?.citations ?? [])`. Keep the rest.

### 6.6 Knowledge CI and Memory PR: `changesView`, `changePanel` (`main.js:307-344`)

Headings: `heading('Knowledge CI', 'See what changed in a source and which records rely on it through recorded links.', …)`; `heading('Memory PR', 'Decide whether a proposed version becomes current.', …)`. Keep the demo `Simulate policy update` header action with its existing condition.

Layout: `div.change-layout` → `<aside class="panel change-list" aria-label="Source changes">` + detail. Each `button.change-pick` gets `aria-current="true|false"` (replaces the `selected` class), keeps `data-action="select:{id}"`, and shows title, `<span class="meta">{plural(affected.length,'affected record')}</span>`, `status(change.status)`.

Empty (`!entry`): writable: `empty('No source changes yet', 'Add a new version to an existing source to start a review.')`; read-only: `empty('No source changes', 'Proposed versions in your department appear here.')`.

Call `changePanel(entry, isReview)`. If `item`, `before` or `after` is missing return `notice('warning', 'Incomplete record', 'This change refers to a source or version that is no longer available.')`.

Order of `section.panel.change-detail`: header (`h2` title, `Proposed {time} by {by}`, status) → *(Memory PR only: decision block)* → **What changed** → **What depends on it** → *(Knowledge CI only: decision block)* → `inspector([['Change ID', id], ['Base version ID', base], ['Proposed version ID', proposed], ['Base SHA-256', before.hash], ['Proposed SHA-256', after.hash], ['Change type', delta.kind]])`.

**What changed** (`h3`): `div.diff` with `div.diff-side` "Previous evidence · v{before.number}" (icon `history`) and `div.diff-side.diff-new` "Proposed evidence · v{after.number}" (icon `plus`). Passages from `change.delta.removed` / `.added`, each as `blockquote`; none: `No sentence additions or removals.` Button `Open full source` → `evidence:{item.id}:{version.id}`, passing the first passage's `start:end` when there is one. Keep `diffDescription` (`main.js:311-315`) below.

**What depends on it** (`h3`):

- Scope line, always: `<p class="hint">Covers dependency links people recorded, one shortest path per record. Anything that relies on this source without a recorded link is not listed.</p>`
- Incomplete label, when `change.affected.some((hit) => hit.path.some((id) => !source(id)))`: `notice('warning', 'Analysis incomplete', 'Part of a stored path refers to a record that is no longer available.')`.
- Summary sentence when affected: `{plural(n,'record')} linked: {direct} directly, {n - direct} through another record.` where direct = `path.length === 2`.
- `div.impact-root` (icon `file-text`, source title), then `<ol class="trace">`, each `<li><details class="impact-node" data-hop="{Math.min(path.length - 1, 4)}" {index === 0 ? 'open' : ''}>`:
  - `summary`: kind icon, `<span class="trace-title">{target.title}</span>`, `tag(hops === 1 ? 'Direct link' : `${hops} links away`)`, `status(hit.status)`. Nothing else.
  - `div.impact-body`: `ol.dependency-path aria-label="Shortest recorded dependency path"`, each node a `button(node.title, `evidence:${id}:${pinned ?? node.current}`, kindIcon(node.kind), 'quiet')` exactly as `main.js:327-331` (missing node: `<li>Unavailable record</li>`); the two existing explanation sentences; `blockquote` of `version(target, hit.base)?.text`; `Open affected evidence`; if `hit.appliedVersion`: `button('Open revised version', `evidence:${target.id}:${hit.appliedVersion}`, 'book-open', 'quiet')`.
  - Missing `target`: render the `summary` with "Unavailable record" and no body buttons.
- No affected: `formatting` kind → nothing extra (the description covers it); else `<p>No recorded links point to this source.</p>`.

**Decision block**:

- `change.reviewedBy`: `div.review-note`: `status(change.status)`, `<strong>{reviewedBy}</strong> · {time(reviewedAt)}`, `<p>{note}</p>`.
- else `state.role !== 'reviewer'`: `<p>A workspace reviewer can resolve this request.</p>`.
- else: `<p>Approving makes v{after.number} current and records your decision for each affected record. Rejecting keeps v{before.number} current. Both versions are kept.</p>`; if `change.by === state.actor`: `<p>You proposed this change, so another reviewer must approve it. You can still reject it.</p>`; then `button('Review Memory PR', `review:${id}`, 'git-pull-request', 'primary')`.
- Memory PR only, when not yet decided: `<p class="hint">To ask for changes, reject with a rationale. The proposer can then submit a new version.</p>`.

### 6.7 ECHO Radar and Decision Preflight

**Radar** (`main.js:226-245`, view at `369-370`). Heading: `heading('ECHO Radar', 'Past incidents from another project that may relate to a current issue.')`. Cards inside one `section.panel`. Empty: `empty('No matches yet', 'Matches appear when an incident and an issue from different projects share enough terms.')`. If `state.prism` add under the panel: `<p class="hint">Matches against approved packages are in the sharing workspace. <a href="#prism">Open sharing</a></p>`.

`radarCard(item, compact)`: if `issue`, `incident`, or either version is missing: `notice('warning','Incomplete match','A source behind this match is not available.')`.

Compact: `article.radar` with `h3` issue title; `p.meta` `Possible relationship with {incident.title}. Not a verified root cause.`; solution `blockquote` (`item.solution.quote`) or `<p>The incident has no extracted resolution.</p>`; `button('View incident evidence', …)`.

Full, in order:

1. `h2` issue title; `p.meta` `{incident.project} → {issue.project} · Found {time(item.at)}`.
2. `notice('info', 'Possible relationship, not a verified root cause', 'Matched on terms shared between records from two projects.')`.
3. `div.compare`: section "Current issue" (`h3`; issue project; first 320 characters of `version(issue, item.issueVersion).text` + `…`; `View issue evidence`); section "Historical incident" (`h3`; incident title; `blockquote` `item.evidence.quote`; `View incident evidence` with offsets).
4. `dl.facts`:
   - **Similarities**: `Shared terms: {item.evidence.overlap.join(', ')}.`
   - **Differences**: `Different projects ({incident.project} and {issue.project}). Causes and operating conditions are not compared automatically.`
   - **Resolution recorded then**: `blockquote item.solution.quote` or `The incident has no extracted resolution.`
   - **Conditions to check**: the existing regex match (`main.js:230-231`) or `The incident states no conditions. Confirm that it applies.`
5. Feedback: if `item.feedback`: `status(item.feedback)`; else if `canWrite()`: `Useful` and `Not useful` buttons (existing actions) + `<p class="hint">Feedback is recorded once and cannot be changed.</p>`; else `<p class="hint">Recording feedback needs write access.</p>`.

Show the resolution quote once only.

**Preflight** (`main.js:346-357`). Heading: `heading('Decision Preflight', 'Gather related evidence and open reviews before you propose. This does not approve or reject anything.')`. Form unchanged (label `Proposed decision`, `Check proposal` primary) plus the busy line. Result `section.panel`: `h2` "Evidence briefing"; `notice('info','Not an approval','This is a search of recorded evidence. Decisions stay with people.')`; `h3` "Open reviews" with `brief.open` buttons (`change:{id}`, label `item.title`) or `No open reviews matched the retrieved evidence.`; `h3` "Precedents and supporting evidence": `brief.evidence.map(citationItem)`, (which shows the record kind when present); or `empty('No matching evidence', 'Nothing in this workspace matched the proposal. That does not mean the proposal is safe.')`; `h3` "Questions for reviewers" with the existing two questions.

### 6.8 Knowledge Timeline

Replace `timelineRows` (`main.js:247-249`):

```js
const eventCategory = (action) => action.startsWith('Disclosure') ? 'sharing' : action.startsWith('Radar') ? 'radar' : action.startsWith('Source') ? 'source' : 'review';
const EVENT_GLYPH = { source: 'file-text', review: 'git-pull-request', radar: 'radar', sharing: 'share-2' };
const eventSubject = (event) => source(event.sourceId)?.title
  ?? source(state.discoveries.find((d) => d.id === event.discoveryId)?.issue)?.title ?? 'Record not available';
function eventRow(event, detailed = false) { … }
```

`li.event data-row data-category="{category}" data-record="{subject}" data-person="{event.actor}"`: category icon; `div.list-main` with `<strong>{event.action}</strong>` and `p.meta` `{subject} · {event.actor} · {time(event.at)}`; if `event.status` add `Marked {event.status}`; if `event.value` add `Marked {event.value === 'useful' ? 'useful' : 'not useful'}`; if `event.changeId` the existing `View` button. When `detailed` and there is any of `before`, `after`, `disclosureId`: `inspector([['Event ID', id], ['Before SHA-256', before], ['After SHA-256', after], ['Disclosure ID', disclosureId]])`.

View: `heading('Knowledge Timeline', 'Recorded activity, newest first.')`; `p.hint` `Times show when Neural Nexus recorded each event. The data has no separate effective date.`; filters panel (same pattern as §6.2): `Filter by activity` (`category`: All, `source` Source changes, `review` Reviews, `radar` Radar feedback, `sharing` Sharing; include only categories present), `Filter by record` (`record`, distinct subjects), `Filter by person` (`person`, distinct actors); count line and `data-none` block ("No events match these filters."). Then one `section.panel.day data-group` per calendar day (`new Date(at).toLocaleDateString(undefined, { dateStyle: 'long' })`, keep event order) with `h2` date and `ol.events`. Empty: `empty('No recorded activity', 'Activity appears after sources are added or reviewed.')`.

### 6.9 Privacy Control Center: `src/prism-ui.js`, `loadPrism`

`loadPrism` (`main.js:385-409`): after the `read !== prismRead` check add `prismView = view;`. Keep the live-refresh logic and `data-live-release` attributes. Replace the error markup with `<p role="alert">{message}</p><button class="button" data-action="refresh-prism">Retry</button>`. Keep the loading text.

`prism-ui.js`: import `esc, icon, status, statusTone, statusGlyph, tag, dept, deptName, time, notice, inspector, cap` from `./ui.js`; delete the local `escapeHtml`. `export function packageFields` (main.js uses it) as `<dl class="release-grid">` of `<div><dt>Label</dt><dd>value</dd></div>`. Do not capitalise or reformat field values.

Root: `<section class="prism-ui">`:

1. `div.page-heading`: `h1` "Privacy Control Center", `p` `Release specific delivery facts while original sources stay in your department.`, `Refresh sharing` button. Below it `dept(actor.department)`.
2. `section.panel` with `h2` "What stays private and what is shared" and `<dl class="boundary">`:
   - `[lock] Private`: `Original sources stay in the {actor.department} vault. Other departments cannot open them.`
   - `[file-diff] Derived`: `A release is four facts a person types: component, delay, schedule impact and mitigation. They are not extracted automatically, so reviewers check them against the source.`
   - `[share-2] Shared`: `After a different person approves, the recipient department can read those four facts for delivery planning until the expiry.`

   then `p.hint`: `Revoking stops future access. It cannot recall what someone already read or copied.`

3. The four sections, each `section.panel`, ordered by `actor.role`:
   - `reviewer`: Outgoing releases, Released packages, Cross-department discoveries, Propose a release.
   - `reader`: Released packages, Cross-department discoveries, Propose a release, Outgoing releases.
   - `contributor`: Propose a release, Outgoing releases, Released packages, Cross-department discoveries.

**Released packages** (`data-live-release="inbox"`, `h2` "Released packages"): each `article.release`: `h3` `Delivery update from {originDepartment}`; `tag('Shared with your department', 'share-2')`; `packageFields`; `dl.release-grid`: Source department (`dept`), Recipient (`dept`), Purpose (raw), Approved (`time(approvedAt)`), Expires (`time(expiresAt)`); `Inspect approved package`. No source title, no reviewer, no status: the recipient projection does not carry them. Empty: `<p>No released packages available.</p>`.

**Cross-department discoveries** (`data-live-release="discoveries"`): each `article.release`: `h3` `{component} · Historical delivery disruption`; `notice('info','Possible relationship, not a verified root cause','Compare the conditions before reusing a response.')`; `p` why; `p` difference; `blockquote` quote; the two existing buttons. Empty: existing text.

**Propose a release**: existing conditions and empty texts. Form `data-prism="propose"` with `class="form-grid"`; every control as `div.field` with `<label for="prism-…">` and a sibling control. Ids: `prism-source`, `prism-recipient`, `prism-component`, `prism-delay`, `prism-impact`, `prism-mitigation`, `prism-expires`. Names unchanged. Source option text = exact title. Recipient: first option `<option value="">Select a department</option>`, then `<option value="{key}">{deptName(key)}</option>`. Impact and mitigation: `value` raw, text `cap(value)`. After the fields: `p.hint` `Expiry must be in the future and within 90 days.`; `<p>Purpose · Delivery planning</p>`; `Propose release` (primary); `p.form-error role="alert"`.

**Outgoing releases** (the release register): each

```html
<article class="release">
  <h3>{title} → {item.recipientDepartment}</h3>
  <p class="release-state status status-{statusTone(s)}">[statusGlyph(s)]{s} · {item.purpose}</p>
  <dl class="release-grid">Source department · Recipient · Purpose · Proposed by · Proposed · Reviewer · Reviewed · Expires</dl>
  {packageFields(item.fields)}
  {extra line}
  <div class="row-actions">{Open source evidence}{actions}</div>
  {inspector}
</article>
```

`s` is the existing computed status (`expired` rule, `prism-ui.js:43`): **rename that local from `status` to `s`**, or it shadows the imported `status()`. Keep it lowercase in that line. Data: `ownerDepartment`, `recipientDepartment`, `purpose`, `proposedBy`, `proposedAt`, `reviewedBy ?? 'Not yet reviewed'`, `reviewedAt`, `expiresAt`. Extra line: if `note`: `Review note: {note}`; if `closedBy`: `Closed by {closedBy} · {time(closedAt)}`; if `status === 'invalidated'`: `The source version changed or is no longer usable.` `Open source evidence`: `data-action="evidence:{sourceId}:{versionId}"` (class `button quiet`). Action buttons keep the existing rules (`prism-ui.js:34-42`) and exact names `Approve`, `Reject`, `Revoke`; classes `button primary`, `button`, `button danger-outline`. Inspector rows: Release ID `id`, Package ID `packageId`, Source version ID `versionId`, Source version SHA-256 `versionHash`. Empty: `<p>No outgoing releases.</p>`.

## 7. Confirmation of consequential actions

### 7.1 Release approve, reject, revoke

Today they call the API on first click (`main.js:577-591`). Replace that block so `data-prism-action` only opens a confirmation:

```js
const prismAction = event.target.closest('button[data-prism-action]');
if (prismAction) { const [action, id] = prismAction.dataset.prismAction.split(':'); confirmDisclosure(action, id); return; }
const confirmed = event.target.closest('button[data-prism-confirm]');
if (confirmed) {
  const [action, id] = confirmed.dataset.prismConfirm.split(':');
  const identity = session;
  confirmed.disabled = true;
  try {
    const revoke = action === 'revoke';
    await changeDisclosure(`prism/disclosures/${id}/${revoke ? 'revoke' : 'review'}`,
      revoke ? {} : { outcome: action === 'approve' ? 'approved' : 'rejected' }, identity);
    if (dialog.open) dialog.close();
    document.querySelector('#main')?.focus({ preventScroll: true });
  } catch (error) {
    if (!identity.signal.aborted) {
      const slot = dialog.querySelector('.form-error');
      if (slot) slot.textContent = error.message; else notify(error.message, true);
    }
  } finally { confirmed.disabled = false; }
  return;
}
```

`confirmDisclosure(action, id)`: find `record` in `prismView?.outgoing`; if missing `notify('This release changed. Refresh sharing.', true)`. Open `showDialog(label, …)` with: `p` `{source title} → {deptName(recipient)}`; `packageFields(record.fields)`; `p` `Purpose {purpose} · Expires {time(expiresAt)}`; effect sentence; `p.form-error role="alert"`; `div.row-actions` with `button('Cancel', 'close')` and `<button class="button {css}" data-prism-confirm="{action}:{id}">{label}</button>`.

| action | label (dialog title and button) | css | effect sentence |
| --- | --- | --- | --- |
| approve | `Confirm approval` | `primary` | `The recipient department will be able to read these four facts until the expiry.` |
| reject | `Confirm rejection` | `primary` | `Nothing is released. This proposal cannot be reopened.` |
| revoke, `record.status === 'approved'` | `Confirm revocation` | `danger` | `The recipient loses access from their next read. Anything already read or copied cannot be recalled. This cannot be undone.` |
| revoke, `pending` | `Confirm revocation` | `danger` | `This withdraws the proposal. Nothing has been released.` |

### 7.2 Memory PR: `reviewDialog` (`main.js:472-486`)

Keep the intro sentence, fieldsets, labels (`Disposition`, `Revised guidance`, `Review rationale`) and option values; option text `cap(value)` with explicit `value`. Replace the final row with:

```html
<p class="form-error" role="alert"></p>
<div class="row-actions review-choices">
  <!-- first button only when change.by !== state.actor -->
  <button class="button primary" name="intent" value="approved">[check] Approve and apply</button>
  <button class="button" name="intent" value="rejected">[x] Reject proposal</button>
</div>
<div class="confirm-step" hidden>
  <p class="confirm-summary"></p>
  <div class="row-actions">
    <button type="button" class="button" data-confirm-back>Back</button>
    <button class="button primary" name="outcome" value="approved">Confirm approval</button>
    <button class="button primary" name="outcome" value="rejected">Confirm rejection</button>
  </div>
</div>
```

In the submit handler, immediately after `const submit = event.submitter;`:

```js
if (form.dataset.form === 'review' && submit?.name === 'intent') return showReviewConfirmation(form, submit.value);
```

`showReviewConfirmation(form, outcome)`: if approving and any `fieldset[data-hit] select` is empty, set `.form-error` to `Choose a disposition for each affected record.`, focus that select, return. Otherwise clear the error; set `.confirm-summary` `textContent` to `Approve the proposed version of {title} and apply {n} dispositions? This cannot be undone here.` or `Reject the proposed version of {title}? The current version stays.`; show only the matching `outcome` button; unhide `.confirm-step`; hide `.review-choices`; focus the matching confirm button.

`hideReviewConfirmation(form)` reverses it. Call it from a new branch in the click listener for `button[data-confirm-back]` (that button has no `data-action`) (then focus the first `intent` button) and from the existing `change` listener and a new `input` listener when the event is inside `[data-form="review"]`.

The existing review request code (`main.js:679-692`) is unchanged.

Demo reset already confirms (`main.js:547`); keep it, with `Reset demo` as `button danger`. Source ingest, release proposal and Radar feedback are not confirmed.

### 7.3 Ingest dialog: `ingestDialog` (`main.js:453-463`)

Keep structure and labels. Source type options: `value="{kind}"`, text `cap(kind)`. After the text area add `<p class="hint">TXT, Markdown, DOCX or PDF up to 5 MB (PDF up to 100 pages), or up to 48,000 characters of text. A file takes precedence over pasted text.</p>` outside any `label`. Submit button `primary`.

## 8. NOT SUPPORTED by the existing API

Do not build these. Do not add disabled placeholders.

| Requested | Why | Show instead |
| --- | --- | --- |
| Filter by department | A caller reads one vault; sources carry no department field | The header department and `Private to {dept}` tag |
| Filter by classification | No field | Nothing |
| Filter by owner | No owner field | "Added … by" from the first version; no owner filter |
| Global search | No endpoint | Library title filter; Ask Nexus retrieval |
| Notifications or inbox | No endpoint | Open Memory PR count in navigation; Overview list |
| Pending release count on Overview or nav | `/api/state` strips disclosures; extra reads are out of scope | `Open sharing` link |
| Membership or user lists | No endpoint | Only the current identity |
| Policy list or policy editing | Rules are code (`src/prism.js:37-41`) | Fixed explanatory text in §6.9 |
| Workspace name or switcher | Not returned | Mode label in header |
| Request changes / defer | Only `approved` and `rejected` (`domain.js:232`, `prism.js:151`) | The "reject with a rationale" hint |
| Edit a proposal; reopen a closed one | Closed records never reopen | Submit a new proposal |
| Assign a reviewer | No field | "Waiting for a reviewer" |
| Structured rationale and alternatives (Decision DNA) | Free text only | The recorded text |
| Why-relevant explanation or matched terms for Ask | Not returned (Radar only returns `overlap`) | The retrieval-mode sentence |
| Confidence or relevance score | `score` is a ranking number | Omit |
| Retrieval timing or index details | Not returned | Inspector: mode, model, IDs, character range |
| Previous outcomes of similar decisions | No outcome data | Evidence with its status and kind |
| Computed differences or verified conditions (Radar) | Not computed | The factual sentence and regex match |
| Change or undo Radar feedback | Server returns 409 | The recorded choice |
| Valid-time or effective date | Only recorded `at` | The hint on Timeline |
| Delete, archive or edit a source or its links | No endpoint | Omit |
| Download an original file | Only extracted text is stored | Evidence text |
| Add a review note to a release decision | API accepts `note`, but there is no current UI feature to keep | Display an existing `note`; add no field |

## 9. Work packages

Do them in order. After each one run `npm run build && npm test && npm run test:browser` and report passed, failed and **skipped** counts. A skipped test is not a pass. The PRISM browser tests skip without `TEST_PRISM_DATABASE_URL` or `PRISM_PREVIEW_APP`; if you have neither, say that Privacy Control Center behaviour is unverified by tests. Do not read `.env*` files to find them.

| WP | Work | Acceptance checks |
| --- | --- | --- |
| 0 | Baseline. Run the commands before editing. | Results recorded. Any existing failure is reported, not fixed silently. |
| 1 | `src/ui.js`; move imports and helpers; replace `style.css`; delete `prism-ui.css` and its import; `theme-color`. | Build passes. `grep -n 'style="' src/*.js` empty. Hex colours appear only in `:root`. `grep -n "prism-ui.css" src` empty. Tests as at baseline. |
| 2 | Shell (§5.1), collapse, drawer, header `Add source`, remove header actions from Overview and Library headings, sign-in and system states (§5.2 to 5.4). | One `Add source`; hidden for reader. Identity text occurs once. At 375px no horizontal scroll with and without drawer; Menu opens, Escape closes, focus returns. At 900px the collapse button works and link names remain. At 1280px sidebar is fixed. Skip link works on all four screens. Role screen has no `input`. |
| 3 | Overview, Library, Decision DNA, filters, record, evidence, package and ingest dialogs (§6.1 to 6.4, §7.3). | demo.spec "uploads and reads a PDF" and "groups navigation" pass. Filters change the visible count; Clear restores. Citation offsets mark the right sentence. Reader sees no write controls or write instructions. |
| 4 | Ask, Preflight, Radar (§6.5, §6.7). | demo.spec "navigates the Radar" and session.spec account-switch test pass. An unanswerable question shows "Not enough evidence". Reader sees no feedback buttons. No score on screen. `Start over` clears the follow-up. |
| 5 | Knowledge CI, Memory PR, review confirmation (§6.6, §7.2); test edits 1 and 2. | demo.spec policy test and session.spec approval test pass. Approve and reject both require the second button; `Back` returns with entered values intact. A change with no recorded dependents says so. |
| 6 | Privacy Control Center and release confirmation (§6.9, §7.1); test edits 3 and 4. | With a PRISM test database: prism.spec passes. Without: report unverified. Approve, reject, revoke send no request until confirmed; Cancel sends none (check the network log). Recipient view shows no source title, reviewer or private text. |
| 7 | Timeline (§6.8). | Filters combine; empty day sections disappear; hashes appear only inside Technical details. |
| 8 | Final pass. | At 320, 375, 768, 1280 and 1440px: no horizontal scroll on every route. Keyboard-only walkthrough of sign-in, add source, review, confirm. Reduced-motion emulation shows no animation. 200% zoom usable. Browser console shows no errors or CSP violations when served by `npm run start` after `npm run build`. `git diff --stat` lists only the files in §0 plus what was already modified before you started. |

## Appendix A. Current problems found in the audit

| # | Problem | Where | Fixed by |
| --- | --- | --- | --- |
| 1 | Release approve, reject and revoke run on one click with no confirmation | `src/main.js:577-591`, `src/prism-ui.js:47` | §7.1 |
| 2 | Memory PR approve and reject submit with no summary or confirmation | `src/main.js:484`, `679-692` | §7.2 |
| 3 | Radar feedback buttons shown to read-only users; server returns 403 | `src/main.js:243`; `src/server.js:171-172` | §6.7 |
| 4 | Read-only users told to add sources | `src/main.js:281`, `370` | §6.1, §6.7 |
| 5 | Skip link has no target on token sign-in, loading and error screens; role screen target is not focusable | `src/main.js:113`, `159`, `217`, `632`, `715` | §5.2, §5.3 |
| 6 | Control borders about 1.9:1 (fails 1.4.11) | `src/style.css:106` | §3 |
| 7 | Text at 9 to 12px | `src/style.css:37,59,70,84,105,137` | §3 |
| 8 | Targets of 35 and 38px outside mobile | `src/style.css:43,62` | §3 |
| 9 | Selected change shown by colour only, no `aria-current` | `src/main.js:343`; `src/style.css:118` | §6.6 |
| 10 | Programmatic focus draws a box around the whole page | `src/main.js:713`; `src/style.css:26,57` | §3 |
| 11 | Dark violet theme; eyebrows; stripe shown even with nothing waiting; hover lift | `src/style.css:2-18,59,192,217-219`; `src/main.js:223,266` | §3, §6.1 |
| 12 | `Inter` and `Geist` named but not bundled | `src/style.css:14` | §3 |
| 13 | Header lacks workspace, department, user and role; identity buried at sidebar bottom (hidden in mobile drawer); sign-out uses a close icon and wraps on mobile | `src/main.js:378,380` | §5.1 |
| 14 | No collapse on medium widths; drawer offset hard-coded | `src/style.css:158-182` | §3, §5.1 |
| 15 | `Add source` placement differs by page and is absent on most | `src/main.js:265,287` | §5.1 |
| 16 | Library has no search or filters, no dependents, dependency names not openable | `src/main.js:285-294,468` | §6.2, §6.3 |
| 17 | Cited passage not marked although offsets exist | `src/main.js:303,515-516` | §6.4 |
| 18 | Ask has no relevance or uncertainty explanation, no distinct insufficient state, follow-up is invisible | `src/main.js:302-303,638` | §6.5 |
| 19 | `response.citations` and path records used without guards | `src/main.js:303,326,329,416,430` | §6.5, §6.6 |
| 20 | Knowledge CI and Memory PR render the same body | `src/main.js:340-344` | §6.6 |
| 21 | Preflight does not say it is not an approval | `src/main.js:347` | §6.7 |
| 22 | Dates omit the year | `src/main.js:67` | §4 |
| 23 | Nav count has no accessible meaning | `src/main.js:365` | §5.1 |
| 24 | Privacy: raw lowercase values, `hr` preselected as recipient, ISO expiry, no reviewer or source link, no expiry limit stated, same order for every role | `src/prism-ui.js:20-31,45-46,57,63-65` | §6.9 |
| 25 | Privacy error state has no retry | `src/main.js:407` | §6.9 |
| 26 | PRISM stylesheet duplicates and overrides global controls | `src/prism-ui.css:1-12` | §0 |
| 27 | Statuses are text and colour without icons | `src/main.js:68,73` | §4 |
| 28 | Error toasts vanish after 4.5s and differ by colour only | `src/main.js:198-203`; `src/style.css:155-157` | §5.4 |
| 29 | Benchmark bars compete with work on Overview | `src/main.js:251-256,282` | §6.1 |
| 30 | `theme-color` is dark | `index.html:6` | §3 |

Noted, not to be fixed here (server or product scope): the role card says "Independent Reviewer" (`src/main.js:106`) while the signed-in title is "Synthetic Procurement Reviewer" (`src/demo-login.js:20`). Tests depend on the card name; leave both. Opening or closing the mobile menu re-renders the page and clears unsent form text (`src/main.js:488-492`); leave it.

Baseline screenshots of the current interface are in `docs/screenshots/frontend/before/`.
