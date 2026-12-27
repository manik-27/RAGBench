import pytest

from ragbench.models import Document
from ragbench.pipeline import chunk_document, run_query
from ragbench.providers import DeterministicEmbedder


def test_model_mismatch_rejected():
    embedder = DeterministicEmbedder()
    chunk = chunk_document(Document(title="Test", content="Evidence."), embedder)[0]
    chunk.embedding_model = "different-model"
    with pytest.raises(ValueError, match="re-index"):
        run_query("Evidence?", [chunk], 1, embedder)


def test_invalid_chunk_overlap_rejected():
    with pytest.raises(ValueError, match="overlap"):
        chunk_document(Document(title="Test", content="Evidence."), DeterministicEmbedder(), size=2, overlap=2)


def test_chunk_retrieve_and_generate_grounded_answer():
    doc = Document(title="Handbook", content="Vacation requests need manager approval before travel is booked. Expenses need receipts.")
    embedder = DeterministicEmbedder()
    chunks = chunk_document(doc, embedder, size=20, overlap=5)
    answer, contexts, _, usage = run_query("What is needed before travel is booked?", chunks, 2, embedder)
    assert contexts[0].document_title == "Handbook"
    assert "manager approval" in answer.lower()
    assert usage["total_tokens"] > 0
