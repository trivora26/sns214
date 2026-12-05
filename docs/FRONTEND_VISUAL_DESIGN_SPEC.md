# Editorial Intelligence: design specification

Proposal C-5. Direction approved by the creative director (Claude Sonnet 5.5) subject to independent review.

## Central idea

**Draw the memory itself.** The main visual is a knowledge map built from the signed-in identity's own sources and recorded dependency links. It is real data, so it needs no invented metrics. The same drawing language shows lineage in Knowledge CI and the boundary in sharing.

## System

- **Palette:** the existing tokens. No new colours. Copper marks change or pending work; red marks errors, revocation and blocking only. `#A96A3B` is for lines, `#8A5128` for text.
- **Type:** a system serif stack (`"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`) for page headings, the hero line and record titles. Existing sans for controls and body; mono for IDs and hashes. No web fonts. Rendering differs by operating system.
- **Layout:** content up to 1200 px. Sections separated by space and hairlines. A border means "one record you can act on", not "a group".
- **Shell:** full-height evergreen sidebar with cream text, same groups and routes.
- **Illustration:** inline SVG from a new `src/art.js`. Colour through CSS classes, because the CSP blocks inline `style`. Decorative art is `aria-hidden`; data drawings have a text equivalent.
- **Images:** no photograph. No licensed one is in the repository, and the SVG art carries the identity.
- **Motion:** CSS only, one shot, 150–600 ms: page fade, path draw, changed-text highlight, disclosure open. Off under `prefers-reduced-motion`. Nothing loops. Nothing animates that did not happen.

## Pages

| Page | Composition |
| --- | --- |
| Role selection | Split: evergreen half with product line and a vault-and-gateway drawing; cream half with three identity rows, each one action. No data before sign-in |
| Overview | Evergreen hero with product line, truthful attention status and the knowledge map; then "Needs attention" and "What changed" side by side; activity as a dated spine; discovery as a linked pair |
| Library | Evidence index: search first, filters second; kind glyph, serif title, one preview line, version count, "depends on / used by", sharing state where it exists |
| Ask Nexus | Large composer with scope; answer column with cited passages given the most space; cited text highlighted; honest "not enough evidence" |
| Decision DNA | Record layout: decision, rationale, alternatives, constraints, evidence, links. Only fields the record contains; empty state explains how to add one |
| Timeline | Vertical spine grouped by day, marker per event type, filters, IDs folded. Record time only |
| Radar | Current issue and past incident drawn as a linked pair with shared terms. "Possible" until verified |
| Knowledge CI | Version header; before and after with changed words marked; a lineage drawing from source through affected records; then review action |
| Preflight | Proposal beside a briefing: related decisions, evidence, open reviews, gaps. States it approves nothing |
| Memory PR | Review as steps: proposed, affected, dispositions, decision; consequences before the action |
| Sharing | Private → derived → shared drawing; per release a still lifecycle strip (proposed, approved, revoked or expired) from stored fields; loading, error with retry, and empty states |

## Empty states

Each says what the area is for, why it is empty, what action fills it and what happens next, with a small workflow drawing. Demonstration actions only where they already exist.

## Constraints

No change to APIs, authorization, sessions, routes, CSP or dependencies. Keep headings, button names and selectors that tests use. Escape all text, including inside SVG. A recipient's drawings use only what the server sends that recipient. No horizontal overflow from 320 px.

## Delivery in waves

Each wave ends with tests, screenshots and a usable application, so time can run out safely between waves.

| Wave | Scope |
| --- | --- |
| 1 | Type, shell, role selection, overview with knowledge map, empty-state component, focus bar |
| 2 | Knowledge CI, sharing, Ask Nexus |
| 3 | Library, Timeline, Decision DNA, Radar, Preflight, Memory PR, motion polish |

## Acceptance

Before and after captures at 1440 × 900 and 390 × 844 for every page, with real synthetic data; no overflow at 320, 375, 390, 768, 1024, 1280 and 1440; keyboard path and visible focus; contrast measured, not judged; reduced motion verified; all existing tests passing.
