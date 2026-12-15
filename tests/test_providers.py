import pytest

from ragbench.config import Settings
from ragbench.providers import DeterministicEmbedder, OpenAICompatibleGenerator, build_embedder


def test_deterministic_embedder_is_stable_and_normalized():
    vector_a = DeterministicEmbedder().embed(["grounded retrieval"])[0]
    vector_b = DeterministicEmbedder().embed(["grounded retrieval"])[0]
    assert vector_a == vector_b
    assert round(sum(value * value for value in vector_a), 6) == 1.0


def test_configuration_rejects_unknown_embedding_backend(monkeypatch):
    monkeypatch.setenv("RAGBENCH_EMBEDDING_BACKEND", "unknown")
    with pytest.raises(ValueError, match="EMBEDDING_BACKEND"):
        Settings.from_env()


def test_openai_generator_requires_key():
    with pytest.raises(ValueError, match="OPENAI_API_KEY"):
        OpenAICompatibleGenerator(Settings())


def test_deterministic_backend_is_explicitly_selectable():
    assert build_embedder(Settings(embedding_backend="deterministic")).name == "deterministic-hash-v1"
