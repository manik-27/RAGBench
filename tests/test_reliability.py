import pytest
from fastapi.testclient import TestClient

from ragbench.app import create_app
from ragbench.config import Settings
from ragbench.store import Store


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app(Store(tmp_path), Settings(embedding_backend="deterministic")))


@pytest.mark.parametrize("mode", ["hybrid", "dense", "bm25"])
def test_document_search(client, mode):
    doc = client.post(
        "/api/upload", files={"file": ("guide.md", b"Holiday approvals require signed letters.")}
    )
    assert doc.status_code == 201
    result = client.post(
        "/api/search", json={"question": "What do holiday approvals require?", "mode": mode}
    ).json()
    assert result["citation"] == doc.json()["id"] + "#0"
    assert result["answer"] in result["evidence"][0]["text"]
    assert (
        client.post("/api/search", json={"question": "Where is the moon?"}).json()["citation"]
        is None
    )


@pytest.mark.parametrize("name", ["bad.pdf", "bad.exe", "bad.txt"])
def test_malformed(client, name):
    assert client.post("/api/upload", files={"file": (name, b" ")}).status_code == 422


def test_pdf(client):
    from pathlib import Path

    raw = Path("tests/guide.pdf").read_bytes()
    assert client.post("/api/upload", files={"file": ("guide.pdf", raw)}).status_code == 201
    assert "Coastal" in client.get("/api/documents").json()[0]["content"]


def test_monitor_excludes_content(client):
    assert not client.get("/api/monitor").json()["events"]
    client.post("/api/upload", files={"file": ("private.txt", b"Private document.")})
    for _ in range(5):
        client.post("/api/search", json={"question": "missing zebra?", "mode": "bm25"})
    response = client.get("/api/monitor")
    assert response.json()["alerts"] == ["low citation coverage"]
    assert "private" not in response.text.lower() and "zebra" not in response.text
