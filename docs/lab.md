# Agent Lab

Choose **Explore Agent Lab** on Evaluate. Select the quote-and-multiply turn and inspect the resolved arithmetic argument. Compare a rejected stale quote. Open the timing table, then switch the answer study to GeoNames and inspect individual changes.

The no-login demo displays measured runs. It never runs Python, accesses paid services or sends uploads to tools. Only the optional public turn number persists in this browser. Clear selection removes it. The ordinary workbench still runs its original browser engine. This study does not change the release gate.

## Reproduce from the repository root

Use a separate Python 3.12 environment with Node 22 or later. Run on CPU with local disk space for dependencies, two public weight files and generated reports. No account or key is needed.

```sh
python3.12 -m venv .venv-lab
source .venv-lab/bin/activate
python -m pip install -r requirements-lab.txt
python -m pytest lab_tests -q
python -m scripts.agent_lab --replay
node scripts/pools.mjs
python -m scripts.context_scores
sh scripts/lab_models.sh
TOKENIZERS_PARALLELISM=false python -m scripts.lab_rank
```

Replay overwrites the four lab reports including machine-dependent timings. Frozen baseline files remain untouched. The model script downloads pinned [MS MARCO MiniLM L2](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L2-v2) (Apache 2.0) and [deepset TinyRoBERTa](https://huggingface.co/deepset/tinyroberta-squad2) (CC BY 4.0) into ignored data directories. Inference uses local safetensors. Reader training included SQuAD 2.0. Existing held-out splits have been studied before and do not establish performance on unseen domains.

## Retrieval and answers

All modes return K=3 with 120-word chunks. BM25, cached MiniLM and hybrid retain sentence reranking. Cross scores the hybrid top six and takes three. No reference enters the ranker or reader. Choose the best contiguous span per chunk and group normalized matching spans. Add one point per additional distinct supporting document to the highest span vs null logit margin. Discard margins at or below −10. Select the acceptance threshold in −8…8 on validation only, preferring smaller magnitude on ties. Abstain at or below the threshold. Raw margins are not calibrated probabilities. This aggregates evidence across passages but cannot compose arbitrary multi-hop prose.

| Test | Hybrid sentence | Cross + reader | Recovered / regressed | Candidate P50 / P95 ms |
|---|---:|---:|---:|---:|
| [SQuAD](../static/suite-lab.json) |139/235|180/235|63 / 22|117.73 / 229.60|
| [GeoNames](../static/geo-lab.json) |73/160|135/160|62 / 0|66.60 / 85.32|

The score requires a normalized reference span plus the expected source among citations or correct abstention. The earlier single-passage reader scored 181/235 on SQuAD. Changing both ranking and reading prevents attributing gains to either alone. For example, the new reader recovers France for Normandy but incorrectly selects Duke Richard II instead of Ethelred II for Emma's marriage. This is a spot check, not independent human annotation.

| Source hits @3 / MRR | BM25 | Dense | Hybrid | Cross |
|---|---|---|---|---|
| SQuAD (188) |187 / .9486|188 / .9681|187 / .9619|188 / .9707|
| GeoNames (120) |120 / 1|119 / .9917|120 / 1|120 / 1|

Apple arm64 CPU, three Torch threads, Python 3.12 and Node 26.15.0. Timed each warm request through local IPC, actual retrieval with cached vectors, reranking and span aggregation. Offline threshold application, model startup, index construction, networking and evaluation are excluded. Search-only measures a subset of retrieval. Percentiles use nearest rank. Timings vary by machine.

The separate Chroma cosine index under data/lab-chroma uses the SHA-256 of model label and ordered-by-key chunk vectors to identify collections. No default embedding model or network database. Chroma without sentence reranking found 187/188 and 117/120. [RAGAS 0.4.4](../static/contexts.json) scored original hybrid chunks against the full reference document with non-LLM string similarity at 0.5 on answerable questions. Context precision/recall were .93794/.98404 and approximately 1/1 respectively. These deterministic text comparisons have no sampling seed and favor short single-chunk records. They differ from source ID hits and cannot judge entailment. The legacy metric imports are deprecated and pinned. Faithfulness and answer relevance require an independently validated judge and are unavailable. No judge or GPT-OSS inference was performed.

## Local agent target

```sh
python -m scripts.agent_lab --session sample --ask 'calculate 15+3'
python -m scripts.agent_lab --session sample --ask 'multiply it by 4'
python -m scripts.agent_lab --session sample --reset
```

LangGraph routes by strict grammar, executes up to three ordered tools and composes or abstains. No LLM chooses actions. SQLite stores plaintext turns in data/lab.sqlite and uses only the last answer from the requested session. Reset deletes its rows. Session IDs are local namespaces, not authentication. Run only on a trusted single-user machine. Do not enter secrets.

* **document capital of Laos** searches a local SQLite FTS5 index of GeoNames plus small synthetic examples.
* **web Japan** and **wikipedia Japan** replay tiny authored records. Optional --public-search sends only a fixed topic (Japan, India or Canada) to Wikivoyage site search or Wikipedia respectively over HTTPS. It returns a matching title, page ID and fetch time. No arbitrary hosts, redirects, query forwarding or general web crawling. Only mocked HTTP tested.
* **quote DEMO** uses synthetic values and a frozen clock. Optional --quotes-csv reads a trusted local file with symbol,price,timestamp columns and aware ISO timestamps no more than five minutes old. No price feed or trading connection.
* **calculate (2+3)*7** uses bounded arithmetic with no eval. Combine commands with “ and ”. A missing value, unsupported instruction or rejected tool response aborts composition. There are zero automatic retries.

[Ordered scenarios](../datasets/agent.json) were committed before routing implementation. The two validation and twenty test turns are separate, developer-authored contract tests visible during development. All twenty test turns matched planned tools, exact answer or abstention and citation presence. The additional seeded arithmetic test (721) checks resolved arguments and citations. These fixtures do not measure general autonomous reasoning. [Traces](../static/agent.json) include tool arguments for the synthetic examples only. End-to-end turn time includes SQLite memory access and graph execution after initialization. Estimated tokens use four characters per token. No model tokens were billed or measured.

LangSmith is off. The standalone scripts.trace_sample module requires RAGBENCH_SHARE_SYNTHETIC=yes and an operator-configured LangSmith client. Only use after separate consent and confirmation of free capacity. It sends a fixed arithmetic probe's pass flag and duration, never session data. No hosted tracing was tested.
