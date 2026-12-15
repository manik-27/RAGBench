from fastapi.testclient import TestClient

from ragbench.app import create_app
from ragbench.store import Store


def test_full_workflow(tmp_path):
    client = TestClient(create_app(Store(tmp_path)))
    assert client.get("/health").json() == {"status": "ok"}
    ingested = client.post("/api/documents", json={"title": "Policy", "content": "Employees must use multi-factor authentication to access company systems."})
    assert ingested.status_code == 201 and ingested.json()["chunks_created"] == 1
    response = client.post("/api/query", json={"question": "What is required to access company systems?"})
    assert response.status_code == 200 and "multi-factor" in response.json()["answer"].lower()
    dataset = client.post("/api/datasets", json={"name": "Policy checks", "cases": [{"question": "What is required to access company systems?", "reference_answer": "Multi-factor authentication is required.", "expected_document_titles": ["Policy"]}]})
    assert dataset.status_code == 201
    report = client.post(f"/api/evaluations/{dataset.json()['id']}")
    assert report.status_code == 200
    assert set(report.json()["summary"]) == {"retrieval_relevance", "faithfulness", "answer_relevance", "latency_ms", "total_tokens"}
