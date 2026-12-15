from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    embedding_backend: str = "sentence-transformers"
    embedding_model: str = "all-MiniLM-L6-v2"
    openai_api_key: str | None = None
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4.1-mini"
    request_timeout_s: float = 30.0

    @classmethod
    def from_env(cls) -> Settings:
        timeout = os.getenv("RAGBENCH_REQUEST_TIMEOUT_S", "30")
        try:
            parsed_timeout = float(timeout)
        except ValueError as exc:
            raise ValueError("RAGBENCH_REQUEST_TIMEOUT_S must be a number") from exc
        if parsed_timeout <= 0:
            raise ValueError("RAGBENCH_REQUEST_TIMEOUT_S must be positive")
        backend = os.getenv("RAGBENCH_EMBEDDING_BACKEND", "sentence-transformers")
        if backend not in {"sentence-transformers", "deterministic"}:
            raise ValueError("RAGBENCH_EMBEDDING_BACKEND must be sentence-transformers or deterministic")
        return cls(
            embedding_backend=backend,
            embedding_model=os.getenv("RAGBENCH_EMBEDDING_MODEL", "all-MiniLM-L6-v2"),
            openai_api_key=os.getenv("OPENAI_API_KEY") or None,
            openai_base_url=os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/"),
            openai_model=os.getenv("OPENAI_MODEL", "gpt-4.1-mini"),
            request_timeout_s=parsed_timeout,
        )
