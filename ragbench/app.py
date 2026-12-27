from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .benchmark import benchmark
from .config import Settings
from .evaluation import evaluate
from .models import (
    BenchmarkRequest,
    Dataset,
    DatasetInput,
    Document,
    DocumentInput,
    EvaluationReport,
    QueryRequest,
    QueryResponse,
)
from .pipeline import chunk_document, run_query
from .providers import DeterministicEmbedder, build_embedder, build_generator
from .reliability import mount
from .store import Store


def create_app(store: Store | None = None, settings: Settings | None = None) -> FastAPI:
    app = FastAPI(title="RAGBench", version="0.1.0", description="Evaluate RAG systems with repeatable datasets.")
    app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:8000"], allow_methods=["*"], allow_headers=["*"])
    app.state.store = store or Store()
    app.state.settings = settings or Settings.from_env()
    app.state.embedder = build_embedder(app.state.settings)
    app.state.generator = build_generator(app.state.settings)
    static_dir = Path(__file__).resolve().parent.parent / "static"
    app.mount("/static", StaticFiles(directory=static_dir), name="static")

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/")
    def index() -> FileResponse:
        return FileResponse(static_dir / "index.html")

    @app.get("/api/overview")
    def overview() -> dict:
        active_store = app.state.store
        return {"documents": len(active_store.documents), "chunks": len(active_store.chunks),
                "datasets": len(active_store.datasets), "embedding_model": app.state.embedder.name,
                "generation_provider": app.state.generator.name,
                "reports": [r.model_dump(mode="json") for r in active_store.reports[-5:]]}

    @app.post("/api/documents", status_code=201)
    def ingest(payload: DocumentInput) -> dict:
        document = Document(**payload.model_dump())
        try:
            chunks = chunk_document(document, app.state.embedder)
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        app.state.store.add_document(document, chunks)
        return {"document": document.model_dump(mode="json"), "chunks_created": len(chunks)}

    @app.get("/api/documents")
    def list_documents() -> list[dict]:
        return [document.model_dump(mode="json") for document in app.state.store.documents]

    @app.post("/api/query", response_model=QueryResponse)
    def query(payload: QueryRequest) -> QueryResponse:
        try:
            answer, contexts, latency, usage = run_query(payload.question, app.state.store.chunks, payload.top_k,
                                                          app.state.embedder, app.state.generator)
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        return QueryResponse(answer=answer, contexts=contexts, latency_ms=latency, token_usage=usage)

    @app.post("/api/datasets", status_code=201)
    def create_dataset(payload: DatasetInput) -> dict:
        dataset = Dataset(**payload.model_dump())
        app.state.store.add_dataset(dataset)
        return dataset.model_dump(mode="json")

    @app.get("/api/datasets")
    def list_datasets() -> list[dict]:
        return [dataset.model_dump(mode="json") for dataset in app.state.store.datasets]

    @app.post("/api/evaluations/{dataset_id}", response_model=EvaluationReport)
    def run_evaluation(dataset_id: str) -> EvaluationReport:
        dataset = next((item for item in app.state.store.datasets if item.id == dataset_id), None)
        if not dataset:
            raise HTTPException(status_code=404, detail="Dataset not found")
        if not app.state.store.chunks:
            raise HTTPException(status_code=400, detail="Ingest documents before evaluating")
        report = evaluate(dataset, app.state.store, app.state.embedder, app.state.generator)
        app.state.store.add_report(report)
        return report

    @app.get("/api/reports")
    def reports() -> list[dict]:
        return [report.model_dump(mode="json") for report in app.state.store.reports]

    @app.post("/api/benchmarks")
    def run_benchmark(payload: BenchmarkRequest) -> dict:
        dataset = next((item for item in app.state.store.datasets if item.id == payload.dataset_id), None)
        if not dataset:
            raise HTTPException(status_code=404, detail="Dataset not found")
        if not app.state.store.chunks:
            raise HTTPException(status_code=400, detail="Ingest documents before benchmarking")

        def resolve_embedder(backend: str | None):
            if backend == "deterministic":
                return DeterministicEmbedder()
            if backend == 'sentence-transformers':
                from .providers import SentenceTransformerEmbedder
                return SentenceTransformerEmbedder(app.state.settings.embedding_model)
            return app.state.embedder

        try:
            report = benchmark(dataset, app.state.store, payload.configurations, resolve_embedder, app.state.generator)
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        app.state.store.add_benchmark(report)
        return report.model_dump(mode="json")

    @app.get("/api/benchmarks")
    def benchmarks() -> list[dict]:
        return [report.model_dump(mode="json") for report in app.state.store.benchmarks]

    mount(app)
    app.mount("/", StaticFiles(directory=static_dir), name="web")
    return app


app = create_app()
