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


def test_opt_in_aggregates(tmp_path, monkeypatch):
    import secrets

    key = secrets.token_urlsafe(36)
    monkeypatch.setenv("RAGBENCH_METRICS_KEY", key)

    def start():
        return TestClient(create_app(Store(tmp_path), Settings(embedding_backend="deterministic")))

    c = start()
    c.post("/api/upload", files={"file": ("memo.md", b"Ferries run daily.")})
    c.post("/api/search", json={"question": "When do ferries run?"})
    c = start()
    assert c.get("/api/metrics").status_code == 401
    response = c.get("/api/metrics", headers={"Authorization": "Bearer " + key})
    assert response.json()[0]["requests"] == 1 and "ferries" not in response.text.lower()
    for _ in range(28):
        c.get("/api/metrics")
    assert c.get("/api/metrics").status_code == 429


def test_reader_abstention(client, monkeypatch):
    monkeypatch.setenv("RAGBENCH_READER_DIR", "local")
    monkeypatch.setattr("ragbench.reader.predict", lambda *_: ("daily", -1))
    client.post("/api/upload", files={"file": ("guide.txt", b"Ferries run daily.")})
    response = client.post(
        "/api/search", json={"question": "When do ferries run?", "reader": "tinyroberta"}
    )
    assert not response.json()["answer"] and response.json()["citation"] is None


def test_private_date(client):
    content = "the admission fees is 50k , last date to apply is 15th jan"
    client.post("/api/upload", files={"file": ("admissions.txt", content.encode())})
    response = client.post("/api/search", json={"question": "what is last date to apply"}).json()
    assert response["answer"] == "15th jan"
    assert response["evidence"][0]["text"] == content


def test_reader_source_and_ambiguity(monkeypatch):
    from ragbench.reader import multi

    evidence = [{"text": "Paris", "id": "a"}, {"text": "Lyon", "id": "b"}]
    response = {"blocked": False, "conflict": False, "evidence": evidence}
    monkeypatch.setattr("ragbench.reader.predict", lambda _, q, t: (t, 4 if t == "Lyon" else 1))
    assert multi("unused", "Where?", response) == ("Lyon", "b")
    monkeypatch.setattr("ragbench.reader.predict", lambda _, q, t: (t, 4))
    assert multi("unused", "Where?", response) == ("", None)
