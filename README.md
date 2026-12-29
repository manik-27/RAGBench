# RAGBench

[Open the public workbench](https://ragbench-manik-27.coypersimmon2048.chatgpt.site) · [Architecture and measurement notes](docs/architecture.md) · [Measured run](static/measured.json)

RAGBench helps a reviewer decide whether a retrieval change should ship. It keeps each question, ranked passage, extracted sentence and source together so a reviewer can investigate a higher average score that hides individual regressions.

## First visit

Choose **Add document** for private evaluation. Paste a short source, index it, enter a question and its expected short answer, then save and run. For example, try “Applications close on 15th Jan” and ask “When do applications close?” with the reference “15 January”. Choose **No answer** only if the entire corpus lacks an answer. Edit saved questions before running. Results show the extracted text and citation separately. Compare uses BM25 sentence extraction versus your configured retrieval plus short extraction, both scored with the same normalized equality rule. This comparison changes two factors. Use Configure to hold retrieval fixed. Safety runs the built-in probes, Monitor tracks Test queries, and the optimizer requires separate validation and test cases.

The browser and local /api/search use the short reader for personal documents. Specify reader=sentence in the API for the previous strategy. English clause matching, date and amount rules are conservative heuristics. They can miss paraphrases, dates outside supported formats and qualifiers, and cannot establish factual truth. They do not convert currencies. Test supports simple follow-ups using the last cited document title within the current view.

**Import or export questions** accepts a JSON array or CSV with question,type,expected,source columns. Use type answer with a reference or none with an empty reference. Copy the document ID or download the template. Import is atomic with row diagnostics. The first case goes to test, the second to validation, then every third case to validation. **Run evaluation** scores all saved questions. For local persistence choose **Save on device** and later **Resume saved workspace**. Save and restore only documents and questions. Clear workspace deletes the browser copy and resets history. Downloads remain on disk. Avoid saving on shared devices.

Choose **Connect API** for a [consented direct request](docs/endpoints.md). Choose **Benchmarks** for public datasets and the original frozen reports.

### Targeted short-answer check

Run `node scripts/short.mjs` to reproduce the [12-case report](static/short-report.json). On these separately authored, single-document examples the original sentence reader passed 2/12 and the short reader passed 11/12. Both use normalized short-answer equality with a correct citation or abstention. The reader missed a duration expressed in words. The inputs were committed before implementation and visible to the developer. This diagnostic is not a blind estimate of general accuracy and uses different scoring from the frozen suites.

## Agent Lab

Choose **Agent Lab** for recorded LangGraph tool traces and a CPU comparison of cross-encoder reranking with multi-passage span selection. [Methods, limitations and local setup](docs/lab.md).

## Two-minute walkthrough

Choose **Start guide** to run the public SQuAD comparison, open a changed answer with both cited passages and export the paired JSON. **Skip** hides the invitation. **Replay guide** uses the same public defaults without changing your current settings. The browser remembers only the dismissal preference when local storage is available.

For a manual review, select a pipeline stage on Benchmarks to preview the source, chunk boundaries or retrieval settings. Then follow these steps.

1. Choose **Run comparison**. The baseline uses BM25 at K=3 with the same sentence reranking as the candidate. The candidate uses BM25 and cached MiniLM vectors, reciprocal rank fusion, sentence reranking and K=3.
2. Open a regression at the top of Compare. Check the reference, source rank, extracted answer and passage text on both sides. Use **Release check** to change the allowed accuracy drop and latency ceiling. Export JSON before leaving.
3. Open **Optimize**. Run seven validation trials and inspect the winner on the separate test questions. **Safety** runs nine probes including mixed evidence and a positive control.
4. In **Sources**, index a short PDF, Markdown file or text. Add a reference or explicitly mark **No answer**. **Test** shows the actual cited passage. **Monitor** only counts queries entered through Test.

In **Compare**, switch between accuracy, search latency and regressions with Tab and Enter. Each bar includes its numeric value. Choose an outcome to filter the evidence, then **Reset cases** to restore the list. Search-only timing measures chunk scoring through top-K selection, including sentence ranking. It excludes query preparation, indexing, model inference and final extraction. The chart reports the mean and nearest-rank p95 from this run. The broader query timer used for the gate includes sentence extraction. Sub-millisecond timings may round to zero in browsers.

The public version runs in the browser. History disappears on reload. Documents and cases persist only when explicitly saved. Exports include the evidence text. Text PDFs only, up to 4 MB, 100 pages and 100,000 characters. Use small, trusted documents. Private files and new questions use quantized MiniLM locally via WebAssembly (about 44 MB on first use). A failed download switches interactive queries to the labeled Context fallback. Evaluations stop and ask you to explicitly choose Context so a model failure cannot silently change the experiment. The standard suite uses cached embeddings. No API fees are required.

## Measured comparison

The checked-in Node run evaluated 235 test questions including 47 labeled unanswerable. Rank metrics use the 188 answerable cases.

| Configuration | Recall@K | Precision@K | MRR@K | nDCG@K | Answer pass | Mean search ms | Estimated tokens |
|---|---:|---:|---:|---:|---:|---:|---:|
| BM25, K=3 | 99.47% | 33.16% | .949 | .960 | 135/235 | 0.222 | 123,060 |
| Hybrid, K=3 | 99.47% | 33.16% | .962 | .970 | 139/235 | 0.647 | 121,251 |

**Review** was the measured decision. One previously passing case failed and five improved. Both methods retrieved the correct source in 187/188 answerable cases. Disabling reranking at the same K gave 136 passes for BM25 and 137 for hybrid. Validation selected hybrid without reranking, which passed 137/235 on test. The reranked candidate was specified separately. The hybrid run had 100% citation coverage and literal extractive support among answered questions, yet only 59.15% passed. Copying a supported sentence does not guarantee it answers the question. Average reference token F1 was 0.205. Search times exclude model inference and indexing. Measured API spend was zero because generation was local. The configurable cost field models a hypothetical uniform token price.

## Cross-domain evaluation

Choose **Use GeoNames** on Benchmarks to rerun the comparison on a separate geography corpus. [GeoNames](https://www.geonames.org/) supplies the country facts under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We transformed 60 records into short passages and 240 templated questions. Validation uses 20 countries and testing uses 40 different countries. The SQuAD settings were kept fixed for this comparison.

| Held-out domain | BM25 pass | Hybrid pass | Hybrid Recall@3 |
|---|---:|---:|---:|
| SQuAD 2.0 | 135/235 | 139/235 | 187/188 |
| GeoNames | 73/160 | 73/160 | 120/120 |

On GeoNames, hybrid passed 40/40 direct questions, 3/40 paraphrases, 0/40 questions requiring facts across sentences and 30/40 missing-answer checks. This is a diagnostic of single-sentence extraction. Question templates and the proportion of unanswerable cases differ between datasets, so the gap cannot be attributed solely to domain shift. [Measured slices](static/geo-report.json) · [Provenance and replay](docs/architecture.md#geonames-transfer-set)

## Endpoint evaluation and release checks

[Run the loopback HTTP fixture or connect a service](docs/endpoints.md). The public demo shows a recorded local endpoint run. Only the CLI can send public test questions to an external API with explicit consent.

The [quality workflow](.github/workflows/quality.yml) runs on pushes and pull requests. It checks lint, Python and Node tests, nine safety probes and 395 frozen cases across both domains. Run `node scripts/gate.mjs` to replay it locally. Run `node scripts/gate.mjs --negative-control` to deliberately require full question-term coverage and verify a nonzero exit. Neither command overwrites baseline files.

[quality.json](quality.json) controls the candidate and thresholds. The gate compares against each committed hybrid result, while the browser compares against matched BM25. The gate defaults to zero newly failing cases and zero loss in pass rate, recall or MRR, with a 100 ms mean search ceiling. The workflow uploads the small JSON gate report for 14 days. Changes to baseline files require human review because updating them in the same change as the candidate can mask a regression. This workflow sets a check result and leaves repository merge policies alone.

## Optional CPU reader

[The separate reader run](static/reader.json) passed **181/235 (77.02%)** using TinyRoBERTa on the top hybrid passage, versus 139/235 with sentence extraction. Mean reader time was 17.14 ms excluding model load and retrieval. This is a same-domain comparison on a development subset already used for earlier evaluations. The reader was fine-tuned on SQuAD 2.0. It is not evidence of general performance. The live demo shows saved reader results and runs sentence extraction for interactive queries.

After installing the ml extra, download [deepset/tinyroberta-squad2](https://huggingface.co/deepset/tinyroberta-squad2) locally with its tokenizer and safetensors weights. To enable the reader set RAGBENCH_READER_DIR to that directory before starting FastAPI and include `"reader":"tinyroberta"` in /api/search. To reproduce the experiment from the repository root:

```sh
node scripts/bench.mjs /tmp/ragbench-passages.json
OMP_NUM_THREADS=3 python -m scripts.reader_bench /path/to/tinyroberta-squad2 /tmp/ragbench-passages.json
```

## Local setup

Use Python 3.11+ and Node 22+ from the repository root.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
RAGBENCH_EMBEDDING_BACKEND=deterministic uvicorn ragbench.app:app --host 127.0.0.1
```

Open http://127.0.0.1:8000/ for the browser workspace. The separate persistent API workspace is accessible at /docs and /static/classic.html. For neural API searches install `python -m pip install -e '.[ml,dev]'` and start without the deterministic override. The first use requires a model download. To load environment variables from a local configuration file, use Uvicorn's `--env-file .env`. Use separate RAGBENCH_DATA_DIR directories for different model identities. Back up older workspaces and re-ingest their documents into a new directory before querying with a new model.

```sh
curl -F 'file=@tests/guide.pdf' http://127.0.0.1:8000/api/upload
curl -H 'Content-Type: application/json' -d '{"question":"When do coastal ferries operate?","mode":"hybrid","k":3}' http://127.0.0.1:8000/api/search
curl http://127.0.0.1:8000/api/monitor
```

The public demo has no shared telemetry backend. For local API use, an optional RAGBENCH_METRICS_KEY of at least 32 characters enables persistent daily counts, citations, cumulative milliseconds, tokens and estimated cost in the workspace SQLite file. GET /api/metrics requires that bearer key and allows 30 attempts per minute per process. The remaining local API routes have no authentication. Bind it to loopback and use a single worker. The older /api/query route can send retrieved content to an OpenAI-compatible endpoint when credentials are configured. The advanced search route always uses local extraction. No hosted judge was used.

## Verification

```sh
pytest -q
ruff check ragbench scripts tests
node --test tests/engine.test.mjs
node scripts/bench.mjs
python -m pip install playwright
python -m playwright install chromium --only-shell
python scripts/browser.py http://127.0.0.1:8000/
python scripts/first_visit.py http://127.0.0.1:8000/
python scripts/browser_endpoint.py http://127.0.0.1:8000/
python scripts/walkthrough.py http://127.0.0.1:8000/
```

The benchmark command regenerates static/measured.json, including machine-specific timings. Run the browser script against a running server. It creates synthetic in-memory documents and checks isolation with a second browser context.

## Returning to a review

The RAGBench logo goes Home without reloading. Choose **Resume** to return to the paused screen, including unsaved form fields. API consent is deliberately cleared. The paused screen lasts only in this tab.

After a private evaluation choose **Save run pair** or **Export pair JSON**. Home → Run history opens saved comparisons and imported pairs read-only. The pair contains both settings, questions, references, predictions and retrieved passages. It records SHA-256 identifiers for the original document set, questions and each configuration. The checksum detects accidental edits, it cannot authenticate a file's author. Only open trusted files. Opening a file does not save it or replace your active workspace.

Device storage is unencrypted and shared with other visitors using this browser profile. Saving a sixth pair evicts the oldest. Combined history is limited to four million characters or the browser's lower storage quota. **Clear saved history** removes the saved copies. **Clear workspace** also clears active runs and saved history. Neither action removes downloads. Use the separate workspace export for full documents and editable cases.

## Reading more than one passage

For private documents open **Configure**, select **Use TinyRoBERTa on this device** and apply. The optional [quantized ONNX conversion](https://huggingface.co/onnx-community/tinyroberta-squad2-ONNX/tree/7c9f69b7e6228375169a4553bcfa6639152e3a69) of [deepset TinyRoBERTa](https://huggingface.co/deepset/tinyroberta-squad2) uses CC BY 4.0. The browser fetches about 86 MB from Hugging Face and its download infrastructure. Only fixed public asset paths are requested. Text stays in the browser. A blocked download requires switching back to the built-in reader. The local Python alternative uses RAGBENCH_READER_DIR=data/reader with reader set to tinyroberta on /api/search.

The model proposes literal spans of up to 30 subword tokens from the first three ranked chunks. It requires a positive margin over abstention and declines close competing spans within one logit point. Browser inputs over 512 tokens are skipped. This is evidence selection, with no guarantee of multi-hop reasoning or reliable handling of negation. The built-in rules remain available for dates, prices, durations and quantities. A follow-up in Test can refer to the last cited title using “What about …”.

### Separate passage holdout

[Locked inputs](datasets/holdout.json) and [measured predictions](static/held-report.json) use 35 previously unused passages from Stanford SQuAD 2.0 dev under CC BY-SA 4.0. Selection was fixed before implementation in commit 083540d, one eligible passage per article with two answerable questions and one impossible question. The passage texts and question IDs are disjoint from the original suite. Topics overlap, and the reader was fine-tuned on SQuAD. No model training or threshold tuning used this split. It is a small held-out diagnostic, not an independent blind audit.

| Reader | Exact / 105 | Mean token F1 | Failed with source check |
|---|---:|---:|---:|
| Previous private rules | 34 | 0.352 | 71 |
| Updated rules | 34 | 0.341 | 71 |
| Local CPU TinyRoBERTa | 69 | 0.705 | 36 |
| Chromium TinyRoBERTa Q8 | 73 | 0.739 | 32 |

The updated rules lost 0.011 F1 and did not improve exact matches here. All readers shared the same hybrid Context and BM25 ranking, sentence reranking and 120-word chunks. Source recall at three was 70/70 answerable questions. Exact means identical case-folded word tokens against any reference. F1 uses multiset overlap. Correct empty answers score one. The failure count also requires a citation to the labeled source for answerable cases. This is separate from the 395-case release gate.

From the root, with the server running on port 8000, install the [lab dependencies and reader](docs/lab.md) plus Playwright in the main environment. To regenerate:

```sh
mkdir -p artifacts
curl -fsSL https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v2.0.json -o artifacts/dev.json
python scripts/holdout.py
node scripts/held.mjs short
node scripts/held.mjs
.venv/bin/python scripts/browser_reader.py http://127.0.0.1:8000
.venv-lab/bin/python -m scripts.score_holdout
.venv/bin/python scripts/browser_history.py http://127.0.0.1:8000
.venv/bin/python scripts/browser_https.py http://127.0.0.1:8000
```
