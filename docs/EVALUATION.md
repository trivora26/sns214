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

## PRISM synthetic delivery smoke fixture

Rerun with `node bench/prism.js`. The 8 historical incident cases and 6 package questions were labelled by the implementer before the first run. They are synthetic diagnostic cases without independent adjudication or a held-out split.

| Track | First run | After matching corrections |
| --- | --- | --- |
| Incident matching | 2 true positives, 1 false positive, 1 missed match, 4 true negatives | 2 true positives, 0 false positives, 1 missed match, 5 true negatives |
| Package questions | 2 answered positives, 1 false positive, 1 missed answer, 2 true negatives | 2 answered positives, 0 false positives, 1 missed answer, 3 true negatives |

Negated delay and a question about another component exposed failures in the first run. Both are covered by the revised matching rules. In both tracks a paraphrase still missed. The raw [first run](../bench/results/prism-smoke-baseline.json) and [rerun](../bench/results/prism-smoke.json) use the same fixture hash. These small in-sample results do not estimate field performance. Isolation, admission, revocation and provenance are tested separately under a restricted database login. NEXUS-BENCH v1 result files are unchanged.
