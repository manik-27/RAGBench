from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field


def utc_now() -> datetime:
    return datetime.now(UTC)


class DocumentInput(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=100_000)
    source: str | None = Field(default=None, max_length=500)


class Chunk(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    document_id: str
    document_title: str
    content: str
    ordinal: int
    embedding: list[float]
    embedding_model: str = "unknown"


class Document(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    title: str
    content: str
    source: str | None = None
    created_at: datetime = Field(default_factory=utc_now)


class RetrievedChunk(BaseModel):
    chunk_id: str
    document_title: str
    content: str
    score: float


class QueryRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    top_k: int = Field(default=4, ge=1, le=12)


class QueryResponse(BaseModel):
    answer: str
    contexts: list[RetrievedChunk]
    latency_ms: float
    token_usage: dict[str, int]


class DatasetCase(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    question: str = Field(min_length=2)
    reference_answer: str = ""
    expected_document_titles: list[str] = []
    expected_chunk_ids: list[str] = []


class DatasetInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    cases: list[DatasetCase] = Field(min_length=1, max_length=500)


class Dataset(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    name: str
    cases: list[DatasetCase]
    created_at: datetime = Field(default_factory=utc_now)


class CaseResult(BaseModel):
    case_id: str
    question: str
    answer: str
    retrieval_relevance: float
    faithfulness: float
    answer_relevance: float
    latency_ms: float
    total_tokens: int
    retrieval_metrics: dict[str, float] = {}
    metric_kind: Literal["heuristic", "llm_judge"] = "heuristic"


class EvaluationReport(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    dataset_id: str
    dataset_name: str
    created_at: datetime = Field(default_factory=utc_now)
    cases: list[CaseResult]
    summary: dict[str, float]
    status: Literal["completed"] = "completed"
    methodology: str = "heuristic"


class BenchmarkConfig(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    top_k: int = Field(default=4, ge=1, le=12)
    embedding_backend: Literal["sentence-transformers", "deterministic"] | None = None


class BenchmarkRequest(BaseModel):
    dataset_id: str
    configurations: list[BenchmarkConfig] = Field(min_length=1, max_length=10)


class BenchmarkRun(BaseModel):
    name: str
    top_k: int
    embedding_model: str
    cases_per_second: float
    latency_ms: float
    peak_memory_mb: float | None = None
    metrics: dict[str, float]


class BenchmarkReport(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    dataset_id: str
    dataset_name: str
    created_at: datetime = Field(default_factory=utc_now)
    runs: list[BenchmarkRun]
