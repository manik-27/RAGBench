import json
import subprocess
import time
from collections import deque
from io import BytesIO
from pathlib import Path
from statistics import fmean
from threading import Lock
from typing import Literal

from fastapi import HTTPException, UploadFile
from pydantic import BaseModel, Field
from pypdf import PdfReader

from .models import Document
from .pipeline import chunk_document


class Search(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    mode: Literal["bm25", "dense", "hybrid"] = "hybrid"
    size: int = Field(default=120, ge=40, le=400)
    k: int = Field(default=3, ge=1, le=12)
    rerank: bool = True
    min: float = Field(default=0.36, ge=0, le=1)
    rate: float = Field(default=0, ge=0, le=1000)


def mount(app):
    events = deque(maxlen=500)
    lock = Lock()

    @app.get("/api/monitor")
    def monitor():
        with lock:
            rows = list(events)

        def window(batch):
            if not batch:
                return {}
            return {
                "citation_rate": fmean(r["cited"] for r in batch),
                "mean_ms": fmean(r["ms"] for r in batch),
                "estimated_cost": sum(r["cost"] for r in batch),
                "misses": sum(not r["cited"] for r in batch),
            }

        latest, previous = window(rows[-10:]), window(rows[-20:-10])
        alerts = []
        if len(rows) >= 5 and latest["citation_rate"] < 0.7:
            alerts.append("low citation coverage")
        if latest.get("mean_ms", 0) > 500:
            alerts.append("high latency")
        if len(rows) >= 20 and previous["citation_rate"] - latest["citation_rate"] > 0.15:
            alerts.append("citation drift")
        return {"events": rows, "recent": latest, "prior": previous, "alerts": alerts}

    @app.post("/api/upload", status_code=201)
    def upload(file: UploadFile):
        raw = file.file.read(4_000_001)
        if len(raw) > 4_000_000:
            raise HTTPException(413, "File exceeds 4 MB")
        title = file.filename or "document"
        try:
            if title.lower().endswith(".pdf"):
                pdf = PdfReader(BytesIO(raw))
                if len(pdf.pages) > 100:
                    raise ValueError
                body = "\n".join(p.extract_text() or "" for p in pdf.pages)
            elif title.lower().endswith((".txt", ".md")):
                body = raw.decode("utf-8-sig")
            else:
                raise ValueError
            if not body.strip() or len(body) > 100000:
                raise ValueError
        except Exception as exc:
            raise HTTPException(
                422,
                "Expected readable text, Markdown or a text PDF up to 100 pages and 100k characters",
            ) from exc
        doc = Document(title=title, content=body, source=title)
        chunks = chunk_document(doc, app.state.embedder)
        app.state.store.add_document(doc, chunks)
        return {"id": doc.id, "chunks": [c.id for c in chunks]}

    @app.post("/api/search")
    def search(payload: Search):
        start = time.perf_counter()
        docs = app.state.store.documents
        if not docs:
            raise HTTPException(400, "Index a document first")
        neural = None
        if payload.mode != "bm25":
            passages = [
                c.embedding
                for d in docs
                for c in chunk_document(d, app.state.embedder, payload.size, payload.size // 5)
            ]
            neural = {
                "question": app.state.embedder.embed([payload.question])[0],
                "vectors": passages,
            }
        try:
            result = subprocess.run(
                ["node", str(Path(__file__).resolve().parents[1] / "scripts/search.mjs")],
                input=json.dumps(
                    {
                        "docs": [d.model_dump(mode="json") for d in docs],
                        "cfg": payload.model_dump(),
                        "question": payload.question,
                        "neural": neural,
                    }
                ),
                capture_output=True,
                text=True,
                timeout=30,
                check=True,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            raise HTTPException(503, "Search requires Node 22+ and a bounded corpus") from exc
        response = json.loads(result.stdout)
        response["elapsed_ms"] = (time.perf_counter() - start) * 1000
        with lock:
            events.append(
                {
                    "at": time.time(),
                    "ms": response["elapsed_ms"],
                    "cited": bool(response["citation"]),
                    "tokens": response["tokens"],
                    "cost": response["cost"],
                }
            )
        return response
