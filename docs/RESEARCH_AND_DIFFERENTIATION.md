# Research and differentiation

| Reference | Relevant pattern | Scope and license |
| --- | --- | --- |
| [Graphiti](https://github.com/getzep/graphiti) | Incremental temporal relationships and historical context | Apache-2.0. This project stores source versions and transaction time; it has no bitemporal graph database. |
| [Cognee](https://github.com/topoteretes/cognee) | Separate ingest, graph construction and retrieval stages | Apache-2.0. A smaller pipeline fits synchronous demo workloads. |
| [Hindsight](https://github.com/hindsightai/hindsight) | Recall from source-linked memory and separation between retaining and recalling | MIT. Application history is written under explicit lifecycle rules. |
| [HippoRAG](https://github.com/OSU-NLP-Group/HippoRAG) | Multi-hop retrieval by propagating through a knowledge graph | MIT. Our traversal serves deterministic change impact over explicitly linked records. |
| [Agentic GraphRAG](https://github.com/ontogr/agentic-graphrag) | Enterprise context graphs combining messages, knowledge and decisions | Apache-2.0. The prototype retains source and change lineage using an application-level model. |
| [Context Graph](https://github.com/dsivov/Context_Graph) | Decision lineage, approvals and policy context | MIT. Our scope is change proposals and revalidation tied to versioned evidence. |
| [Glean](https://www.glean.com/) and [Guru](https://www.getguru.com/) | Proactive enterprise discovery and governed knowledge access | Commercial references for the overall product context. |

The demo's defining workflow runs from a source update to a deterministic impact report, individually reviewed dispositions and versioned current guidance with an audit trail. The proposed advantage is decision continuity when evidence changes. The references show overlapping ideas and do not establish a novelty claim.

No source code from the reference projects was incorporated. Runtime dependencies include Express, Helmet, Express Rate Limit, Multer, node-postgres, Mammoth, PDF Parse, Lucide and serverless-http. Development uses Vite, Playwright and GitHub Actions. Package versions and license metadata are available in the lockfile. The submission brief is the supplied TRIVORA PDF. Hosted infrastructure is Neon. Local optional model weights are Llama 3.1, distributed under Meta's model license through Ollama.
