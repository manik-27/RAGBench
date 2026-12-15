from __future__ import annotations

import hashlib
import math
import re
import time
from collections import Counter
from collections.abc import Iterable

from .models import Chunk, Document, RetrievedChunk

WORD = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]*")
DIMENSIONS = 192


def tokens(text: str) -> list[str]:
    return [word.lower() for word in WORD.findall(text)]


def estimate_tokens(text: str) -> int:
    return max(1, math.ceil(len(text) / 4))


def embed(text: str) -> list[float]:
    """Deterministic local feature hashing embedding; no credentials or network needed."""
    vector = [0.0] * DIMENSIONS
    for term, count in Counter(tokens(text)).items():
        digest = hashlib.blake2b(term.encode(), digest_size=8).digest()
        index = int.from_bytes(digest[:4], "big") % DIMENSIONS
        sign = 1 if digest[4] & 1 else -1
        vector[index] += sign * (1.0 + math.log(count))
    norm = math.sqrt(sum(value * value for value in vector)) or 1.0
    return [value / norm for value in vector]


def cosine(left: list[float], right: list[float]) -> float:
    return sum(a * b for a, b in zip(left, right))


def chunk_document(document: Document, size: int = 140, overlap: int = 30) -> list[Chunk]:
    words = document.content.split()
    if not words:
        return []
    chunks: list[Chunk] = []
    step = max(1, size - overlap)
    for ordinal, start in enumerate(range(0, len(words), step)):
        segment = " ".join(words[start : start + size])
        if segment:
            chunks.append(Chunk(document_id=document.id, document_title=document.title,
                                content=segment, ordinal=ordinal, embedding=embed(segment)))
        if start + size >= len(words):
            break
    return chunks


def retrieve(question: str, chunks: Iterable[Chunk], top_k: int) -> list[RetrievedChunk]:
    query_embedding = embed(question)
    ranked = sorted(
        ((cosine(query_embedding, chunk.embedding), chunk) for chunk in chunks),
        key=lambda item: item[0], reverse=True,
    )[:top_k]
    return [RetrievedChunk(chunk_id=chunk.id, document_title=chunk.document_title,
                           content=chunk.content, score=round(max(0.0, score), 4))
            for score, chunk in ranked]


def generate_answer(question: str, contexts: list[RetrievedChunk]) -> str:
    """Grounded extractive synthesizer. Replaceable by a hosted generator in production."""
    if not contexts:
        return "I don’t have enough indexed context to answer that question."
    question_terms = set(tokens(question))
    candidates: list[tuple[int, str, str]] = []
    for context in contexts:
        for sentence in re.split(r"(?<=[.!?])\s+", context.content):
            overlap = len(question_terms & set(tokens(sentence)))
            if overlap:
                candidates.append((overlap, sentence.strip(), context.document_title))
    if not candidates:
        return "The indexed material does not directly answer this question."
    candidates.sort(key=lambda row: row[0], reverse=True)
    chosen: list[tuple[str, str]] = []
    seen: set[str] = set()
    for _, sentence, title in candidates:
        key = sentence.lower()
        if key not in seen:
            chosen.append((sentence, title))
            seen.add(key)
        if len(chosen) == 2:
            break
    prose = " ".join(sentence for sentence, _ in chosen)
    sources = ", ".join(dict.fromkeys(title for _, title in chosen))
    return f"{prose} (Sources: {sources})"


def run_query(question: str, chunks: list[Chunk], top_k: int) -> tuple[str, list[RetrievedChunk], float, dict[str, int]]:
    started = time.perf_counter()
    contexts = retrieve(question, chunks, top_k)
    answer = generate_answer(question, contexts)
    usage = {
        "prompt_tokens": estimate_tokens(question) + sum(estimate_tokens(c.content) for c in contexts),
        "completion_tokens": estimate_tokens(answer),
    }
    usage["total_tokens"] = usage["prompt_tokens"] + usage["completion_tokens"]
    return answer, contexts, round((time.perf_counter() - started) * 1000, 2), usage
