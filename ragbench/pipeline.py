from __future__ import annotations

import math
import time
from collections.abc import Iterable

from .models import Chunk, Document, RetrievedChunk
from .providers import EmbeddingProvider, ExtractiveGenerator, GenerationProvider


def estimate_tokens(text: str) -> int:
    return max(1, math.ceil(len(text) / 4))


def cosine(left: list[float], right: list[float]) -> float:
    if len(left) != len(right):
        raise ValueError("Cannot compare embeddings with different dimensions")
    return sum(a * b for a, b in zip(left, right))


def chunk_document(document: Document, embedder: EmbeddingProvider, size: int = 140, overlap: int = 30) -> list[Chunk]:
    if size < 1 or overlap < 0 or overlap >= size:
        raise ValueError("Chunk size must be positive and overlap must be smaller than size")
    words = document.content.split()
    if not words:
        return []
    draft_chunks: list[tuple[int, str]] = []
    step = size - overlap
    for ordinal, start in enumerate(range(0, len(words), step)):
        segment = " ".join(words[start : start + size])
        if segment:
            draft_chunks.append((ordinal, segment))
        if start + size >= len(words):
            break
    vectors = embedder.embed([content for _, content in draft_chunks])
    return [Chunk(document_id=document.id, document_title=document.title, content=content,
                  ordinal=ordinal, embedding=vector, embedding_model=embedder.name)
            for (ordinal, content), vector in zip(draft_chunks, vectors, strict=True)]


def retrieve(question: str, chunks: Iterable[Chunk], top_k: int, embedder: EmbeddingProvider) -> list[RetrievedChunk]:
    query_embedding = embedder.embed([question])[0]
    chunks = list(chunks)
    if any(chunk.embedding_model != embedder.name for chunk in chunks):
        raise ValueError("Indexed embeddings do not match the configured model; re-index the corpus")
    ranked = sorted(
        ((cosine(query_embedding, chunk.embedding), chunk) for chunk in chunks),
        key=lambda item: item[0], reverse=True,
    )[:top_k]
    return [RetrievedChunk(chunk_id=chunk.id, document_title=chunk.document_title,
                           content=chunk.content, score=round(max(0.0, score), 4))
            for score, chunk in ranked]


def run_query(question: str, chunks: list[Chunk], top_k: int, embedder: EmbeddingProvider,
              generator: GenerationProvider | None = None) -> tuple[str, list[RetrievedChunk], float, dict[str, int]]:
    started = time.perf_counter()
    contexts = retrieve(question, chunks, top_k, embedder)
    answer = (generator or ExtractiveGenerator()).generate(question, contexts)
    sources = ", ".join(dict.fromkeys(context.document_title for context in contexts))
    if sources and "Sources:" not in answer:
        answer = f"{answer} (Sources: {sources})"
    usage = {
        "prompt_tokens": estimate_tokens(question) + sum(estimate_tokens(c.content) for c in contexts),
        "completion_tokens": estimate_tokens(answer),
    }
    usage["total_tokens"] = usage["prompt_tokens"] + usage["completion_tokens"]
    return answer, contexts, round((time.perf_counter() - started) * 1000, 2), usage
