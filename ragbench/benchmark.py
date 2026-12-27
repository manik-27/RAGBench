from __future__ import annotations

import resource
import time
from statistics import fmean
from types import SimpleNamespace

from .evaluation import evaluate
from .models import BenchmarkConfig, BenchmarkReport, BenchmarkRun, Dataset
from .providers import GenerationProvider
from .store import Store


def _memory_mb() -> float | None:
    try:
        value = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return round(value / (1024 * 1024) if value > 10_000_000 else value / 1024, 2)
    except (AttributeError, OSError):
        return None


def benchmark(dataset: Dataset, store: Store, configurations: list[BenchmarkConfig], resolve_embedder,
              generator: GenerationProvider) -> BenchmarkReport:
    runs: list[BenchmarkRun] = []
    for config in configurations:
        embedder = resolve_embedder(config.embedding_backend)
        started = time.perf_counter()
        chunks = store.chunks
        vectors = embedder.embed([chunk.content for chunk in chunks])
        converted = [chunk.model_copy(update={"embedding": vector, "embedding_model": embedder.name})
                     for chunk, vector in zip(chunks, vectors, strict=True)]
        report = evaluate(dataset, SimpleNamespace(chunks=converted), embedder, generator, config.top_k)
        elapsed = time.perf_counter() - started
        runs.append(BenchmarkRun(name=config.name, top_k=config.top_k, embedding_model=embedder.name,
                                 cases_per_second=round(len(dataset.cases) / max(elapsed, 0.0001), 3),
                                 latency_ms=round(fmean(case.latency_ms for case in report.cases), 2),
                                 peak_memory_mb=_memory_mb(), metrics=report.summary))
    return BenchmarkReport(dataset_id=dataset.id, dataset_name=dataset.name, runs=runs)
