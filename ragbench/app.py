from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .evaluation import evaluate
from .models import (
    Dataset,
    DatasetInput,
    Document,
    DocumentInput,
    EvaluationReport,
    QueryRequest,
    QueryResponse,
)
from .pipeline import chunk_document, run_query
from .store import Store


def create_app(store: Store | None = None) -> FastAPI:
    app = FastAPI(title="RAGBench", version="0.1.0", description="Evaluate RAG systems with repeatable datasets.")
    app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:8000"], allow_methods=["*"], allow_headers=["*"])
    app.state.store = store or Store()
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
                "datasets": len(active_store.datasets), "reports": [r.model_dump(mode="json") for r in active_store.reports[-5:] ]}

    @app.post("/api/documents", status_code=201)
    def ingest(payload: DocumentInput) -> dict:
        document = Document(**payload.model_dump())
        chunks = chunk_document(document)
        app.state.store.add_document(document, chunks)
        return {"document": document.model_dump(mode="json"), "chunks_created": len(chunks)}

    @app.get("/api/documents")
    def list_documents() -> list[dict]:
        return [document.model_dump(mode="json") for document in app.state.store.documents]

    @app.post("/api/query", response_model=QueryResponse)
    def query(payload: QueryRequest) -> QueryResponse:
        answer, contexts, latency, usage = run_query(payload.question, app.state.store.chunks, payload.top_k)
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
        report = evaluate(dataset, app.state.store)
        app.state.store.add_report(report)
        return report

    @app.get("/api/reports")
    def reports() -> list[dict]:
        return [report.model_dump(mode="json") for report in app.state.store.reports]

    return app


app = create_app()
