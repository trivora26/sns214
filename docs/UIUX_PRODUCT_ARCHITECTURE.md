# Product architecture

## Destinations

| Destination | Answers | Composition |
| --- | --- | --- |
| Briefing | What matters now? | One lead item (a discovery or change), then a compact dated stream |
| Memory | What do we know? | List and detail: Sources, Decisions, Timeline |
| Explore | What connects, and what is the evidence? | Composer, results and evidence inspector, with modes Ask, Discoveries, Changes |
| Sharing | What may leave the department? | Review queue and selected release |

## Every current route

| Hash today | New home | Notes |
| --- | --- | --- |
| `#overview` | Briefing | Same hash |
| `#library` | Memory, Sources | |
| `#decisions` | Memory, Decisions | |
| `#timeline` | Memory, Timeline | |
| `#reviews` | Explore, Changes (review state) | Pending count shown on Explore and Briefing |
| `#ask` | Explore, Ask | |
| `#radar` | Explore, Discoveries | |
| `#ci` | Explore, Changes | |
| `#preflight` | Explore, Ask, "Check a decision" | |
| `#prism` | Sharing | Absent outside PRISM mode |

All old hashes keep working and open the new location with the matching mode and selection. No API changes.

## Journeys

| # | Task | Path | Evidence of success |
| --- | --- | --- | --- |
| 1 | Add knowledge | Memory, Add source, choose file or text and dependencies | Record appears selected, with version 1 |
| 2 | Find history | Explore, Ask, select a result | Exact passage and version in the inspector |
| 3 | See a forgotten solution | Briefing lead item, or Explore, Discoveries | Both passages and the recorded resolution |
| 4 | Understand a change | Briefing, Explore, Changes | Before, after, affected paths, decision |
| 5 | Inspect evidence | Any citation | Inspector opens in place |
| 6 | Share approved facts | Sharing, propose; second identity approves | Recipient sees four fields only |

## Gaps the design must not hide

Account login (pasted text and files only), no connectors, dependencies recorded by hand within one department, matching by shared words, no conflict detection, decisions stored as plain text, and no extraction of people or entities.
