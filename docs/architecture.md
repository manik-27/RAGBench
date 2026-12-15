# Architecture

## Request flow

```text
Browser / API client
       │
       ▼
 FastAPI routes ──────► Store (atomic JSON workspace file)
       │                         ▲
       ▼                         │
 Ingestion: document → overlapping chunks → local embeddings
       │
       ▼
 Query: question → embedding → cosine-ranked chunks → grounded answer
       │
       ▼
 Evaluation: fixed dataset → query runs → metric aggregation → persisted report
```

## Boundaries

- `models.py` defines the API and persisted domain shapes.
- `pipeline.py` owns chunking, embedding, ranking, answer generation, and token estimation. Its narrow functions are the provider-replacement seam.
- `evaluation.py` derives reproducible metric reports from a dataset and the current indexed corpus.
- `store.py` provides a small atomic local persistence boundary. A relational database can replace it without changing callers.
- `app.py` is the HTTP composition layer. `static/` is intentionally framework-free, reducing operational overhead for an internal workbench.

## Data and reproducibility

Datasets live as explicit question/reference/expected-source records. Save representative datasets under `datasets/` for review, then post them to the API to create a run. Reports include the run timestamp and every case-level result, so an aggregate score always has inspectable evidence.

The default embedding and answer steps are deterministic; identical corpus and dataset produce stable content metrics. Latency naturally varies by machine. When replacing providers, record model/version, chunk configuration, and corpus revision beside the dataset to preserve comparability.

## Production extension path

1. Replace `embed()` with a versioned embedding adapter and persist its model identifier.
2. Replace `generate_answer()` with a constrained LLM prompt that emits citations to retrieved chunk IDs.
3. Add model-judge metrics with a fixed rubric and sampled human calibration.
4. Move `Store` to Postgres/object storage and attach corpus/dataset/retriever revisions to each report.
5. Add authentication, rate limiting, audit logging, and a narrowly configured CORS allowlist before exposing the service outside a trusted environment.
