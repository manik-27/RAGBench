# Architecture

## Request flow

```text
Browser / API client
       │
       ▼
 FastAPI routes ──────► Store (atomic JSON workspace file)
       │                         ▲
       ▼                         │
 Ingestion: document → overlapping chunks → Sentence Transformer embeddings → persisted vectors
       │
       ▼
 Query: question → embedding → cosine-ranked chunks → grounded answer with source titles
       │
       ▼
 Evaluation: fixed dataset → query runs → metric aggregation → persisted report
```

## Boundaries

- `models.py` defines the API and persisted domain shapes.
- `providers.py` separates Sentence Transformer embeddings, the deterministic test double, the local extractive generator, and the OpenAI-compatible adapter. Provider credentials remain process-local.
- `pipeline.py` owns chunking, ranking, answer assembly, and token estimation. Embeddings are stored with an explicit `embedding_model` identity.
- `evaluation.py` derives reproducible rank metrics (Recall@K, Precision@K, MRR, nDCG@K) only from supplied relevance ground truth; faithfulness and answer relevance are labeled heuristics.
- `benchmark.py` runs named configurations and persists latency, throughput, memory, and comparison metrics.
- `store.py` provides a small atomic local persistence boundary. A relational database can replace it without changing callers.
- `app.py` is the HTTP composition layer. `static/` is intentionally framework-free, reducing operational overhead for an internal workbench.

## Data and reproducibility

Datasets live as explicit question/reference/expected-source records. Save representative datasets under `datasets/` for review, then post them to the API to create a run. Reports include the run timestamp and every case-level result, so an aggregate score always has inspectable evidence.

The deterministic backend exists for tests. For production embeddings, model downloads and hardware can affect runtime; persist the model name, chunk configuration, corpus revision, and dataset revision with results to preserve comparability. Latency and memory naturally vary by machine.

## Production extension path

1. Replace `embed()` with a versioned embedding adapter and persist its model identifier.
2. Replace `generate_answer()` with a constrained LLM prompt that emits citations to retrieved chunk IDs.
3. Add model-judge metrics with a fixed rubric and sampled human calibration.
4. Move `Store` to Postgres/object storage and attach corpus/dataset/retriever revisions to each report.
5. Add authentication, rate limiting, audit logging, and a narrowly configured CORS allowlist before exposing the service outside a trusted environment.
