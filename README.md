# RAGBench

RAGBench is a local-first evaluation workbench for retrieval-augmented generation systems. It gives engineering teams a small, inspectable loop: index source material, probe retrieval and answers, run a versionable dataset, and compare the resulting quality and operational metrics.

The default embedding path is `sentence-transformers/all-MiniLM-L6-v2`; it runs locally and persists each normalized vector beside its chunk. A deterministic hashing provider is retained only for tests and constrained environments. Generation stays local and extractive unless an OpenAI-compatible key is configured.

## What it includes

- Document ingestion with overlapping chunking and persisted local workspace state
- Sentence Transformer embeddings, persistent vector storage, cosine retrieval, and source-attributed answer generation
- Optional OpenAI-compatible grounded generation; no documents leave the machine unless you configure a provider
- JSON evaluation datasets with reference answers and expected source documents
- Per-case and aggregate Recall@K, Precision@K, MRR, nDCG@K, faithfulness, answer relevance, latency, token usage, throughput, and memory reports
- FastAPI JSON API plus a responsive, dependency-free browser workspace
- Automated API and pipeline tests

## Quick start

```bash
cd ~/Developer/ManikPortfolio/RAGBench
python3 -m venv .venv
source .venv/bin/activate
pip install -e '.[ml,dev]'
uvicorn ragbench.app:app --reload
```

Open [http://localhost:8000](http://localhost:8000). To run the tests:

```bash
pytest -q
```

Data is stored in `./data/workspace.json` by default. Set `RAGBENCH_DATA_DIR` to put it elsewhere.

For deterministic test-only embeddings (which avoids downloading a model), set `RAGBENCH_EMBEDDING_BACKEND=deterministic`.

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
| `POST` | `/api/benchmarks` | Compare retrieval configurations over a dataset |
| `GET` | `/api/benchmarks` | Read persisted benchmark reports |

Interactive API documentation is available at `/docs` while the server is running.

Example ingestion request:

```bash
curl -X POST http://localhost:8000/api/documents \
  -H 'content-type: application/json' \
  -d '{"title":"Security policy","content":"MFA is required for all company systems."}'
```

## Metrics

- **Recall@K, Precision@K, MRR, and nDCG@K**: calculated only when a case has expected document titles or chunk IDs. No relevance ground truth means no fabricated rank score.
- **Faithfulness heuristic**: lexical claim-token support against retrieved context.
- **Answer relevance heuristic**: embedding cosine similarity against a supplied reference answer.
- **Latency, throughput, memory, and tokens**: wall-clock pipeline time, cases/second, peak process memory, and transparent character-based token estimates.

Heuristic scores are explicitly labeled in reports. RAGBench does not currently claim LLM-judge scores; add a calibrated judge before using one as a release gate.

## Providers

`all-MiniLM-L6-v2` is loaded lazily on first ingestion/query. It is downloaded by Sentence Transformers into its standard local model cache. To enable compatible hosted generation, set `OPENAI_API_KEY`, `OPENAI_MODEL`, and optionally `OPENAI_BASE_URL` in a local `.env` or process environment. The provider uses temperature `0`, passes retrieved evidence only, and the API appends retrieved source titles. When no key is configured, RAGBench uses its local extractive generator.

## Benchmarks

Benchmark payloads name each configuration and vary `top_k` and provider backend. Each saved run records model identity, aggregate quality metrics, average latency, throughput, and peak RSS. Example:

```json
{"dataset_id":"<id>","configurations":[
  {"name":"miniLM-k4","top_k":4},
  {"name":"deterministic-k4","top_k":4,"embedding_backend":"deterministic"}
]}
```

No benchmark result is committed in this repository: results are machine-, corpus-, and model-cache-dependent. Run a benchmark against a named dataset and retain its generated report for a meaningful comparison.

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
