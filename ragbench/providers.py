from __future__ import annotations

import hashlib
import json
import math
import re
import urllib.error
import urllib.request
from collections import Counter
from typing import Protocol

from .config import Settings
from .models import RetrievedChunk

WORD = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]*")


def tokens(text: str) -> list[str]:
    return [word.lower() for word in WORD.findall(text)]


class EmbeddingProvider(Protocol):
    name: str

    def embed(self, texts: list[str]) -> list[list[float]]: ...


class DeterministicEmbedder:
    """Stable test double; it never downloads a model or makes network requests."""

    name = "deterministic-hash-v1"
    dimensions = 192

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for text in texts:
            vector = [0.0] * self.dimensions
            for term, count in Counter(tokens(text)).items():
                digest = hashlib.blake2b(term.encode(), digest_size=8).digest()
                index = int.from_bytes(digest[:4], "big") % self.dimensions
                vector[index] += (1 if digest[4] & 1 else -1) * (1.0 + math.log(count))
            norm = math.sqrt(sum(value * value for value in vector)) or 1.0
            vectors.append([value / norm for value in vector])
        return vectors


class SentenceTransformerEmbedder:
    """CPU-friendly production default, loaded lazily to keep the API process responsive."""

    def __init__(self, model_name: str = "all-MiniLM-L6-v2"):
        self.model_name = model_name
        self.name = f"sentence-transformers:{model_name}"
        self._model = None

    def embed(self, texts: list[str]) -> list[list[float]]:
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError as exc:
            raise RuntimeError(
                "sentence-transformers is not installed; install with pip install -e '.[ml]' "
                "or set RAGBENCH_EMBEDDING_BACKEND=deterministic for tests."
            ) from exc
        if self._model is None:
            self._model = SentenceTransformer(self.model_name)
        return self._model.encode(texts, normalize_embeddings=True, show_progress_bar=False).tolist()


class GenerationProvider(Protocol):
    name: str
    metric_kind: str

    def generate(self, question: str, contexts: list[RetrievedChunk]) -> str: ...


class ExtractiveGenerator:
    name = "extractive-local-v1"
    metric_kind = "heuristic"

    def generate(self, question: str, contexts: list[RetrievedChunk]) -> str:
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
        selected: list[str] = []
        for _, sentence, _ in candidates:
            if sentence not in selected:
                selected.append(sentence)
            if len(selected) == 2:
                break
        return " ".join(selected)


class OpenAICompatibleGenerator:
    name = "openai-compatible"
    metric_kind = "llm-generated"

    def __init__(self, settings: Settings):
        if not settings.openai_api_key:
            raise ValueError("OPENAI_API_KEY is required for the OpenAI-compatible generator")
        self.settings = settings

    def generate(self, question: str, contexts: list[RetrievedChunk]) -> str:
        evidence = "\n\n".join(
            f"[{index + 1}] {item.document_title}: {item.content}" for index, item in enumerate(contexts)
        )
        payload = {"model": self.settings.openai_model, "temperature": 0,
                   "messages": [{"role": "system", "content": "Answer only from supplied evidence. If evidence is insufficient, say so. Do not invent facts or citations."},
                                {"role": "user", "content": f"Question: {question}\n\nEvidence:\n{evidence}"}]}
        request = urllib.request.Request(
            f"{self.settings.openai_base_url}/chat/completions",
            data=json.dumps(payload).encode(),
            headers={"Authorization": f"Bearer {self.settings.openai_api_key}", "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=self.settings.request_timeout_s) as response:
                body = json.loads(response.read())
            return body["choices"][0]["message"]["content"].strip()
        except (urllib.error.URLError, KeyError, IndexError, json.JSONDecodeError) as exc:
            raise RuntimeError("Configured generation provider did not return a valid answer") from exc


def build_embedder(settings: Settings) -> EmbeddingProvider:
    if settings.embedding_backend == "deterministic":
        return DeterministicEmbedder()
    return SentenceTransformerEmbedder(settings.embedding_model)


def build_generator(settings: Settings) -> GenerationProvider:
    return OpenAICompatibleGenerator(settings) if settings.openai_api_key else ExtractiveGenerator()
