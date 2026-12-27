# Evidence and reproducibility

The browser imports the same engine as the Node benchmark. The local FastAPI service uses a Node subprocess to call that engine for advanced search. The original Python pipeline and persisted JSON report formats remain available through the classic endpoints.

```mermaid
flowchart LR
  A[PDF.js or text] --> B[Browser memory]
  C[Stanford suite and cached MiniLM vectors] --> B
  B --> D[Search engine]
  E[FastAPI upload and pypdf] --> F[Local JSON store]
  F --> G[Python embedding provider]
  G --> D
  D --> H[Ranked chunks and cited sentence]
  H --> I[Case checks and comparison]
  I --> J[Review gate and JSON export]
  H --> K[Redacted query measurements]
```

## Dataset and licenses

[Stanford SQuAD 2.0](https://rajpurkar.github.io/SQuAD-explorer/) by Rajpurkar, Jia, Liang and contributors, with Wikipedia passages and crowd-authored questions. The selected and reformatted dataset in static/suite.json and its derived benchmark data are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Source IDs retain the Wikipedia article name and zero-based paragraph index. Original question IDs are preserved. PDF.js is redistributed with its [Apache license](../static/PDF-LICENSE.txt). [MiniLM model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2).

Download [dev-v2.0.json](https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v2.0.json), SHA-256 80a5225e94905956a6446d296ca1093975c4d3b3260f1d6c8f68bc2ab77182d8. Run from the checkout with the ml extra installed.

```sh
python scripts/sample.py /path/to/dev-v2.0.json
python scripts/embed.py sentence-transformers/all-MiniLM-L6-v2
node scripts/bench.mjs
```

The sampler takes up to two eligible passages per article and the first four answerable and first impossible questions per passage. All answer offsets were checked programmatically. Impossible labels apply to the original paragraph and might be answerable elsewhere. No independent human verification or difficulty annotation was performed. The 70 passages yield 280 answerable and 70 adversarial no-answer cases. Every third passage supplies validation questions (115), leaving 235 for testing. Topics can overlap across splits. These splits are internal to the original development set. The 451 cached 384-dimensional normalized embeddings were generated with Sentence Transformers 6.3.0 on CPU, rounded to five decimals. Use the checked-in vectors for exact replay because upstream model revisions can change.

## Interpretation

Chunks overlap by one fifth. IDs combine source ID and word offset. Context represents each term by its passage occurrences and sums weighted term vectors. BM25 uses k1=1.2 and b=.75. Fusion adds reciprocal ranks with offset 60. Reranking adds 0.025 times the best sentence's IDF-weighted question coverage over the leading ten or K candidates, whichever is larger. Coverage below the configured floor leads to abstention. The injection filter and numeric disagreement detector are narrow heuristics. No tools execute retrieved instructions.

Each answerable case has one relevant source. Only its first hit counts, with precision divided by K. Answer pass requires a normalized reference phrase in the extracted sentence and a citation to the right source. An impossible case passes on abstention. F1 uses unique normalized tokens. Faithfulness tests literal inclusion in the cited passage. These proxies cannot establish truth or entailment. Tokens approximate four characters each.

A run hashes the ordered corpus and selected cases together and hashes the retrieval settings separately. Comparisons reject mismatched input versions. The gate blocks if pass-rate loss exceeds the selected limit or mean search time exceeds its ceiling. Otherwise any individual regression flags review. The gate is advisory in the UI. Validation trials maximize pass rate plus 0.2 times MRR minus 0.001 times mean milliseconds. Timing noise may change near ties. No held-out results enter selection.

The browser records only query timestamps, citation flags, elapsed search time, estimated tokens and scenario cost. The local /api/monitor retains the latest 500 /api/search events in process memory and includes embedding and process startup in elapsed time. Alerts use the latest ten queries, warn below 70% cited after five requests or above 500 ms mean latency, and flag a drop above 15 points across two complete windows. Misses are uncited queries, including valid abstentions. Neither monitor observes ground-truth correctness. There is no cross-user telemetry, distributed service, production SLA or independent LLM judge.

## Runtime model and matched controls

Browser MiniLM uses [Xenova's quantized ONNX export](https://huggingface.co/Xenova/all-MiniLM-L6-v2), Transformers.js 3.8.1 and single-thread WASM. The files are served locally under static/ml with Apache and ONNX Runtime license texts. Model SHA-256 is afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1. Loading remote models is disabled. Up to 600 text vectors stay in tab memory. For single-sentence passages only, Browser MiniLM can also admit cosine scores of at least .55. This heuristic is uncalibrated. The Test timer includes runtime embedding and first-load time. Batch timing covers search and extraction after embedding.

The baseline copies the candidate's cutoff, chunk length, minimum coverage and reranking setting, then changes the retrieval mode to BM25. The controls array repeats both modes without reranking. The optimizer includes an 80-word BM25 variant, raw and reranked retrieval, dense-only ranking and a stricter top-five trial.

TinyRoBERTa weights SHA-256 are 39955cbf5f636762a2ef642b718c8c6e172d153c94a13de40b37efd00822cd80. The CPU reader maximizes start plus end logits over contiguous context spans of up to 30 tokens. It abstains unless this exceeds the null score. Validation chose a margin of zero from integer thresholds −8 through 8, with ties resolved toward zero. The benchmark stores raw span proposals including rejected ones. Use the margin and threshold to determine abstention. The API also abstains on detected conflicts or blocked passages. The reader experiment scores the first passage directly and uses the same source and phrase requirements as the browser.

The browser monitor is ephemeral. The optional authenticated local aggregate endpoint retains daily totals on disk across restarts and returns the latest 90 populated days. It excludes query strings, documents, IP addresses, identifiers and answers. It has no effect on the public demo.

## GeoNames transfer set

The [GeoNames countryInfo export](https://download.geonames.org/export/dump/countryInfo.txt) is provided by GeoNames under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [source terms](https://download.geonames.org/export/dump/readme.txt) describe attribution. The source file used here has SHA-256 79f8f59ea01cbb40438bf1856dd6c2ff201f03f8fc72d0530b2646aaf603ef04. The upstream export can change. The [frozen subset](../datasets/geonames.json) retains ISO2, ISO3, name, capital, domain, currency code and GeoNames identifier, in that order.

The sampler excludes missing fields and identical country/capital names, sorts by the SHA-256 of ISO2 and selects 60 records. The first and every third record thereafter go to validation. Each passage has direct, paraphrased, cross-sentence and missing-information questions. Reference answers derive from the source fields. Airport counts were deliberately omitted. Labels describe the supplied passages, not current geopolitical facts. These generated questions were not independently human reviewed.

Run the following with the ml extra installed. The first command uses the frozen rows. An optional file argument rebuilds the subset only from the exact original export. The committed vectors support offline replay without downloading a model.

```sh
python scripts/geography.py
python scripts/embed.py sentence-transformers/all-MiniLM-L6-v2 geo
node scripts/domains.mjs
python -m scripts.fixture
```

Only regenerate measured reports when intentionally reviewing a baseline change. The ordinary CI gate reads them without modifying them.
