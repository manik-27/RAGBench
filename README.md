# RAGBench

[Open the public workbench](https://ragbench-manik-27.coypersimmon2048.chatgpt.site) · [Architecture and measurement notes](docs/architecture.md) · [Measured run](static/measured.json)

RAGBench helps a reviewer decide whether a retrieval change should ship. It keeps each question, ranked passage, extracted sentence and source together so a reviewer can investigate a higher average score that hides individual regressions.

## Two-minute walkthrough

1. Choose **Run comparison**. The baseline uses BM25 at K=1. The candidate uses BM25 and cached MiniLM vectors, reciprocal rank fusion, sentence reranking and K=3.
2. Open a regression at the top of Compare. Check the reference, source rank, extracted answer and passage text on both sides. Use **Release check** to change the allowed accuracy drop and latency ceiling. Export JSON before leaving.
3. Open **Optimize**. Run four validation trials and inspect the winner on the separate test questions. **Safety** runs three negative probes and one positive control.
4. In **Sources**, index a short PDF, Markdown file or text. Add cases using a verbatim reference or leave it blank for a missing answer. **Test** shows the actual cited passage. **Monitor** only counts queries entered through Test.

The public version runs in the browser. Files, cases and history live in page memory and disappear on reload. Exports include the evidence text. Text PDFs only, up to 4 MB, 100 pages and 100,000 characters. Use small, trusted documents. Private files use corpus co-occurrence vectors, which work poorly on very small libraries. The bundled MiniLM vectors apply only to the supplied questions and 120-word chunks. No model calls or API fees are required.

## Measured comparison

The checked-in Node run evaluated 235 test questions including 47 labeled unanswerable. Rank metrics use the 188 answerable cases.

| Configuration | Recall@K | Precision@K | MRR@K | nDCG@K | Answer pass | Mean search ms | Estimated tokens |
|---|---:|---:|---:|---:|---:|---:|---:|
| BM25, K=1 | 92.02% | 92.02% | .920 | .920 | 137/235 | 0.166 | 51,215 |
| Hybrid, K=3 | 99.47% | 33.16% | .962 | .970 | 139/235 | 0.617 | 121,251 |

**Review** was the measured decision. Two previously passing questions failed. Retrieval depth and reranking also changed, so the difference cannot be attributed to embeddings alone. The hybrid run had 100% citation coverage and literal extractive support among answered questions, yet only 59.15% passed. Copying a supported sentence does not guarantee it answers the question. Average reference token F1 was 0.205. Search times exclude model inference and indexing. Measured API spend was zero because generation was local. The configurable cost field models a hypothetical uniform token price.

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

The local API has no authentication. Bind it to loopback and use a single worker. The older /api/query route can send retrieved content to an OpenAI-compatible endpoint when credentials are configured. The advanced search route always uses local extraction. No hosted judge was used.

## Verification

```sh
pytest -q
ruff check ragbench scripts tests
node --test tests/engine.test.mjs
node scripts/bench.mjs
python -m pip install playwright
python -m playwright install chromium --only-shell
python scripts/browser.py http://127.0.0.1:8000/
```

The benchmark command regenerates static/measured.json, including machine-specific timings. Run the browser script against a running server. It creates synthetic in-memory documents and checks isolation with a second browser context.
