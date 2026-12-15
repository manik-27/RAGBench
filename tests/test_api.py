from fastapi.testclient import TestClient

from ragbench.app import create_app
from ragbench.config import Settings
from ragbench.store import Store


def test_full_workflow(tmp_path):
    client = TestClient(create_app(Store(tmp_path), Settings(embedding_backend="deterministic")))
    assert client.get("/health").json() == {"status": "ok"}
    ingested = client.post("/api/documents", json={"title": "Policy", "content": "Employees must use multi-factor authentication to access company systems."})
    assert ingested.status_code == 201 and ingested.json()["chunks_created"] == 1
    response = client.post("/api/query", json={"question": "What is required to access company systems?"})
    assert response.status_code == 200 and "multi-factor" in response.json()["answer"].lower()
    dataset = client.post("/api/datasets", json={"name": "Policy checks", "cases": [{"question": "What is required to access company systems?", "reference_answer": "Multi-factor authentication is required.", "expected_document_titles": ["Policy"]}]})
    assert dataset.status_code == 201
    report = client.post(f"/api/evaluations/{dataset.json()['id']}")
    assert report.status_code == 200
    assert {"recall@4", "precision@4", "mrr@4", "ndcg@4", "faithfulness_heuristic"} <= set(report.json()["summary"])


def test_benchmark_endpoint(tmp_path):
    client = TestClient(create_app(Store(tmp_path), Settings(embedding_backend="deterministic")))
    client.post("/api/documents", json={"title": "Guide", "content": "A benchmark measures throughput and latency."})
    dataset = client.post("/api/datasets", json={"name": "Guide test", "cases": [{"question": "What does a benchmark measure?", "expected_document_titles": ["Guide"]}]}).json()
    response = client.post("/api/benchmarks", json={"dataset_id": dataset["id"], "configurations": [{"name": "local baseline", "top_k": 2, "embedding_backend": "deterministic"}]})
    assert response.status_code == 200
    assert response.json()["runs"][0]["cases_per_second"] > 0
