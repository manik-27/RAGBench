# RAGBench

RAGBench is a local-first evaluation workbench for retrieval-augmented generation systems. It gives engineering teams a small, inspectable loop: index source material, probe retrieval and answers, run a versionable dataset, and compare the resulting quality and operational metrics.

It intentionally has no required hosted-model dependency. The default pipeline uses deterministic feature-hashing embeddings and a grounded extractive answer synthesizer, making demos and CI repeatable. The `pipeline.py` interfaces are deliberately compact so a production embedding and generation provider can be swapped in without changing the API or evaluator.

## What it includes

- Document ingestion with overlapping chunking and persisted local workspace state
- Deterministic local embeddings, cosine retrieval, and source-attributed answer generation
- JSON evaluation datasets with reference answers and expected source documents
- Per-case and aggregate retrieval relevance, faithfulness, answer relevance, latency, and token-usage metrics
- FastAPI JSON API plus a responsive, dependency-free browser workspace
- Automated API and pipeline tests

## Quick start

```bash
cd ~/Developer/ManikPortfolio/RAGBench
python3 -m venv .venv
source .venv/bin/activate
pip install -e '.[dev]'
uvicorn ragbench.app:app --reload
```

Open [http://localhost:8000](http://localhost:8000). To run the tests:

```bash
pytest -q
```

Data is stored in `./data/workspace.json` by default. Set `RAGBENCH_DATA_DIR` to put it elsewhere.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/documents` | Ingest and chunk a document |
| `GET` | `/api/documents` | List indexed documents |
| `POST` | `/api/query` | Retrieve and generate a grounded answer |
| `POST` | `/api/datasets` | Create a repeatable evaluation dataset |
| `GET` | `/api/datasets` | List datasets |
| `POST` | `/api/evaluations/{dataset_id}` | Execute a dataset and save its report |
| `GET` | `/api/reports` | Read completed reports |

Interactive API documentation is available at `/docs` while the server is running.

Example ingestion request:

```bash
curl -X POST http://localhost:8000/api/documents \
  -H 'content-type: application/json' \
  -d '{"title":"Security policy","content":"MFA is required for all company systems."}'
```

## Metrics

- **Retrieval relevance**: expected-document recall when expected titles are supplied; otherwise mean retrieval similarity.
- **Faithfulness**: lexical claim coverage against the chunks retrieved for the answer.
- **Answer relevance**: cosine similarity between the answer and the reference answer (or the question when no reference is provided).
- **Latency and tokens**: wall-clock local pipeline time and transparent, character-based token estimates.

These local metrics make iteration inexpensive, but they are proxy metrics. Use model-based judges, calibrated token counters, and production telemetry before treating scores as release gates.

## Configuration and security

Copy `.env.example` only if you add an external provider; never commit `.env`. The default implementation does not read credentials or send documents over the network. The API applies size limits to document and query input and only allows same-origin browser requests by default. Persisted workspace data is intentionally ignored by Git.

## Repository hygiene

```bash
git init
git add .
git commit -m "Initial RAGBench evaluation platform"
git branch -M main
git remote add origin https://github.com/<your-account>/RAGBench.git
git push -u origin main
```

Create the empty GitHub repository first, without adding a README or `.gitignore`, then substitute your account name. Review `git status` before staging so local `.env` and `data/` files remain untracked.

See [docs/architecture.md](docs/architecture.md) for system design and extension points.
