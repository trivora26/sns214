# Nexus Bench dataset

`dataset.json` adds eight documents to the seven-source synthetic demo in the domain module. It lists 30 questions, optional previous-question context, and the exact expected source excerpts. An empty gold array marks an unanswerable case. The run summary includes the authored label file's SHA-256. Results include ranked excerpts and timing samples for each condition. No confidential organizational data is included.

The retry policy and cross-tenant review scenarios are checked by integration assertions in `tests/core.test.js`. The browser test replays the full judge presentation flow through the normal UI.
