# AI and evaluation

Ask Nexus ranks literal evidence spans by lexical overlap, lightweight term aliases, inverse document frequency and limited follow-up context. Radar uses an explicit cross-project filter, term overlap, and excerpts from incident reports. Knowledge CI uses explicit dependency edges and version diffs. The generative model is optional. It selects and orders exact excerpts from the retrieved set, or returns insufficient evidence. A server-side check rejects invalid selectors and falls back to deterministic retrieval on provider errors.

The model registry supports local Ollama and opt-in Hugging Face Inference Providers. We ran `llama3.1:8b` locally. The hosted Hugging Face transport and consent gate are present in code, and were tested against a fixture. Live Hugging Face inference, embeddings, specialized reranking, OCR and audio remain unverified or pending. The local adapter is used only when explicitly selected, and the live public demo uses deterministic retrieval. [Hugging Face Inference Providers](https://huggingface.co/docs/inference-providers/en/index)

## Method

The corpus contains 15 synthetic documents. Thirty authored questions include single-source, multi-source, follow-up and three intentionally unanswerable cases. Each label names a source and an exact expected span. The baseline counts matched query terms. The contextual version adds aliases, IDF weighting and context. Both rank up to five spans. The optional model sees the contextual top five and selects at most three. We compare macro span recall on the 27 answerable questions, mean reciprocal rank, label precision, citation resolution and correct abstention. Citation resolution validates stored offsets, while label precision measures alignment with the selected gold spans. A model can select additional defensible passages that are absent from the gold labels.

| Condition | Gold-span recall | Label precision | Citation resolution | Abstention on 3 unanswerables |
| --- | ---: | ---: | ---: | ---: |
| Keyword top five | 96.3% | 31.1% | 100% | 1/3 |
| Contextual top five | 100% | 46.0% | 100% | 3/3 |
| Local Llama excerpt selection | 44.4% | 77.8% | 100% | 3/3 |

The model selects fewer, more targeted excerpts and omits labelled evidence often enough to retain the deterministic default. Its measured median latency was roughly 509 ms. The benchmark measures local retrieval time and model response time separately from human task duration. The proposed 25% human-time improvement remains untested.

Run `npm run bench` for the default comparison. Set `OLLAMA_MODEL=llama3.1:8b` and run `npm run bench -- --model` for the optional model condition. The raw runs and summaries are in `bench/results/`. The dashboard reads the baseline and contextual values from `bench/results/summary.json`. The dataset is synthetic and informed by the demo scenario. It has no held-out organization, independent citation adjudication, or real-user timing. These results describe the fixture. They provide no general estimate of production answer quality.

## Sprint verification and proposed v2

A clean rerun of the deterministic benchmark reproduced the committed recall and label-precision values. It ran in a temporary directory and preserved the published results. Direct local Ollama inference on a small, explicit acceptance case selected the retry-policy excerpt as expected.

| Hugging Face model | Intended role | Sprint status |
| --- | --- | --- |
| [BAAI/bge-m3](https://huggingface.co/BAAI/bge-m3) | Text embedding, 1,024-dimensional dense output according to the card | Not integrated or executed |
| [Qwen/Qwen3-Reranker-0.6B](https://huggingface.co/Qwen/Qwen3-Reranker-0.6B) | Query and candidate relevance scoring | Not integrated or executed |
| [PaddlePaddle/PaddleOCR-VL](https://huggingface.co/PaddlePaddle/PaddleOCR-VL) | OCR and layout | Not integrated or executed |
| [openai/whisper-large-v3](https://huggingface.co/openai/whisper-large-v3) | Speech transcription | Not integrated or executed |

Public model cards were verified. Consequently the table makes no project claim about available hosted providers, measured latency, actual inference output, pinned revisions or cost. An `HF_TOKEN` and selected model were absent from the active sprint environment. The opt-in chat adapter test uses a fixture, and the hosted public dashboard configures no external inference. The accepted selector sees only authorized retrieved excerpts. Benchmark rows need to record actual provider failures and fallback modes before reporting model performance.

For v2, keep v1 intact. Use 30–40 synthetic source documents across 4–5 projects and 50–60 independently labelled questions, with a held-out set by document family. Include exact evidence spans and scoped versions, paraphrases, conflict and missing-evidence cases, tenant-negative cases and inert injected instructions. Capture a corpus digest across all document bytes, labels, model revisions and index parameters. Compare keyword, dense, hybrid, reranked hybrid and full retrieval only after each implementation exists. Report compute cost and p50/p95 latency alongside recall, MRR, citation precision, evidence coverage, claim support and actual fallback rates.

Evaluate Radar and Knowledge CI separately. Label relevant historical matches and deliberately unrelated controls for Radar, and exact affected records and dependency paths for CI. Include reordered or duplicate passages, number changes, exceptions, negation, deep chains, and cases where one source contains two independent claims. Report precision, recall and counts of false positives and false negatives. Keep provider results and human judgements traceable by version. Neither a v2 corpus nor v2 results were produced in the read-only smoke phase.

## PRISM synthetic delivery smoke fixture

Rerun with `node bench/prism.js`. The 8 historical incident cases and 6 package questions were labelled by the implementer before the first run. They are synthetic diagnostic cases without independent adjudication or a held-out split.

| Track | First run | After matching corrections |
| --- | --- | --- |
| Incident matching | 2 true positives, 1 false positive, 1 missed match, 4 true negatives | 2 true positives, 0 false positives, 1 missed match, 5 true negatives |
| Package questions | 2 answered positives, 1 false positive, 1 missed answer, 2 true negatives | 2 answered positives, 0 false positives, 1 missed answer, 3 true negatives |

Negated delay and a question about another component exposed failures in the first run. Both are covered by the revised matching rules. In both tracks a paraphrase still missed. The raw [first run](../bench/results/prism-smoke-baseline.json) and [rerun](../bench/results/prism-smoke.json) use the same fixture hash. These small in-sample results do not estimate field performance. Isolation, admission, revocation and provenance are tested separately under a restricted database login. NEXUS-BENCH v1 result files are unchanged.

## Signature demonstration, step 7: private information stays private

December 5, 2026, local Postgres 17 with forced row-level security. `tests/signature-scenario.test.js` runs `scripts/verify-signature-scenario.mjs` over HTTP: **passed**.

As the Production Planner, five direct and indirect questions about Procurement's supplier price and negotiation note were asked while a release was active, and again after revocation. In every response the made-up price and note wording were absent. Questions in the planner's own vault returned no citations. Opening either version of the Procurement source returned "not found".

How the server refuses: a private question returns a normal reply with no answer or no private evidence, not an error status. **No audit record of such questions is kept** (deferred by the owner); no question text is logged by this feature.

Limits: these are five wordings against one synthetic record. They do not show that no phrasing or inference could ever reveal information, and nothing was tested on a hosted deployment or with a model enabled.
