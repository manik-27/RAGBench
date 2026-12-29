import json
import os
import secrets
import sqlite3
import subprocess
import time
from collections import deque
from io import BytesIO
from pathlib import Path
from statistics import fmean
from threading import Lock
from typing import Literal

from fastapi import Header, HTTPException, UploadFile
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
    reader: Literal["grounded", "short", "sentence", "tinyroberta"] = "grounded"
    rate: float = Field(default=0, ge=0, le=1000)


def mount(app):
    events = deque(maxlen=500)
    lock = Lock()

    bucket = deque()
    stats_path = app.state.store.root / "aggregates.sqlite3"
    access = os.getenv("RAGBENCH_METRICS_KEY")
    if access and len(access) < 32:
        raise ValueError("RAGBENCH_METRICS_KEY must have at least 32 characters")
    if access:
        with sqlite3.connect(stats_path) as conn:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS daily(day TEXT PRIMARY KEY, requests INTEGER, cited INTEGER, elapsed REAL, tokens INTEGER, cost REAL)"
            )

    @app.get("/api/metrics")
    def aggregates(authorization: str = Header(default="")):
        if not access:
            raise HTTPException(404, "Persistent metrics disabled")
        with lock:
            now = time.monotonic()
            while bucket and bucket[0] < now - 60:
                bucket.popleft()
            if len(bucket) >= 30:
                raise HTTPException(429, "Try again later")
            bucket.append(now)
        if not secrets.compare_digest(authorization.encode(), ("Bearer " + access).encode()):
            raise HTTPException(401, "Unauthorized")
        with sqlite3.connect(stats_path) as conn:
            conn.row_factory = sqlite3.Row
            return [
                dict(row) for row in conn.execute("SELECT * FROM daily ORDER BY day DESC LIMIT 90")
            ]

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
                        "cfg": {
                            **payload.model_dump(),
                            "reader": "grounded"
                            if payload.reader == "tinyroberta"
                            else payload.reader,
                        },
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
        if payload.reader == "tinyroberta":
            from .reader import multi

            path = os.getenv("RAGBENCH_READER_DIR")
            if not path:
                raise HTTPException(503, "Configure a local reader directory")
            try:
                answer, citation = multi(path, payload.question, response)
            except (ImportError, OSError, ValueError, RuntimeError) as exc:
                raise HTTPException(503, "Local reader unavailable") from exc
            response.update(answer=answer, citation=citation, reader="tinyroberta")
            response["tokens"] = (
                len(payload.question)
                + sum(len(h["text"]) for h in response["evidence"][:3])
                + len(answer)
                + 3
            ) // 4
            response["cost"] = response["tokens"] * payload.rate / 1e6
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
        if access:
            with sqlite3.connect(stats_path) as conn:
                conn.execute(
                    """INSERT INTO daily VALUES(date('now'),1,?,?,?,?)
                    ON CONFLICT(day) DO UPDATE SET requests=requests+1,cited=cited+excluded.cited,
                    elapsed=elapsed+excluded.elapsed,tokens=tokens+excluded.tokens,cost=cost+excluded.cost""",
                    (
                        bool(response["citation"]),
                        response["elapsed_ms"],
                        response["tokens"],
                        response["cost"],
                    ),
                )
        return response
