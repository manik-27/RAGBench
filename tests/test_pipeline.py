from ragbench.models import Document
from ragbench.pipeline import chunk_document, run_query
from ragbench.providers import DeterministicEmbedder


def test_chunk_retrieve_and_generate_grounded_answer():
    doc = Document(title="Handbook", content="Vacation requests need manager approval before travel is booked. Expenses need receipts.")
    embedder = DeterministicEmbedder()
    chunks = chunk_document(doc, embedder, size=20)
    answer, contexts, _, usage = run_query("What is needed before travel is booked?", chunks, 2, embedder)
    assert contexts[0].document_title == "Handbook"
    assert "manager approval" in answer.lower()
    assert usage["total_tokens"] > 0
