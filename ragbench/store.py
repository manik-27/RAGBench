from __future__ import annotations

import json
import os
from pathlib import Path

from .models import BenchmarkReport, Chunk, Dataset, Document, EvaluationReport


class Store:
    def __init__(self, root: str | Path | None = None):
        configured = root or os.getenv("RAGBENCH_DATA_DIR", "data")
        self.root = Path(configured)
        self.root.mkdir(parents=True, exist_ok=True)
        self.path = self.root / "workspace.json"
        self._state = {"documents": [], "chunks": [], "datasets": [], "reports": [], "benchmarks": []}
        if self.path.exists():
            self._state.update(json.loads(self.path.read_text()))

    def _save(self) -> None:
        staged = self.path.with_suffix(".tmp")
        staged.write_text(json.dumps(self._state, indent=2, default=str))
        staged.replace(self.path)

    @property
    def documents(self) -> list[Document]:
        return [Document.model_validate(item) for item in self._state["documents"]]

    @property
    def chunks(self) -> list[Chunk]:
        return [Chunk.model_validate(item) for item in self._state["chunks"]]

    @property
    def datasets(self) -> list[Dataset]:
        return [Dataset.model_validate(item) for item in self._state["datasets"]]

    @property
    def reports(self) -> list[EvaluationReport]:
        return [EvaluationReport.model_validate(item) for item in self._state["reports"]]

    @property
    def benchmarks(self) -> list[BenchmarkReport]:
        return [BenchmarkReport.model_validate(item) for item in self._state["benchmarks"]]

    def add_document(self, document: Document, chunks: list[Chunk]) -> None:
        self._state["documents"].append(document.model_dump(mode="json"))
        self._state["chunks"].extend(chunk.model_dump(mode="json") for chunk in chunks)
        self._save()

    def add_dataset(self, dataset: Dataset) -> None:
        self._state["datasets"].append(dataset.model_dump(mode="json"))
        self._save()

    def add_report(self, report: EvaluationReport) -> None:
        self._state["reports"].append(report.model_dump(mode="json"))
        self._save()

    def add_benchmark(self, report: BenchmarkReport) -> None:
        self._state["benchmarks"].append(report.model_dump(mode="json"))
        self._save()
