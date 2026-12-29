import asyncio
import json
import os

from ragbench.agent import Lab
from ragbench.dense import collection, search
from scripts.agent_lab import replay


def test_ordered():
    assert all(row["passed"] for row in replay()["test"])


def test_memory(tmp_path):
    path = tmp_path / "session.sqlite"
    lab = Lab(path)
    assert lab.ask("a", "calculate 6+8")["answer"] == "14"
    lab.db.close()
    lab = Lab(path)
    assert not lab.ask("b", "multiply it by 3")["answer"]
    assert lab.ask("a", "multiply it by 3")["answer"] == "42"
    lab.reset("a")
    assert not lab.ask("a", "multiply it by 3")["answer"]


def test_chroma(tmp_path):
    v = {"x#0": [1.0, 0.0], "y#0": [0.0, 1.0]}
    col = collection(tmp_path, v, "v1")
    assert search(col, [0.0, 1.0], 1) == ["y#0"]
    assert collection(tmp_path, v, "v2").name != col.name


def test_context():
    os.environ["RAGAS_DO_NOT_TRACK"] = "true"
    from ragas import SingleTurnSample
    from ragas.metrics import NonLLMContextRecall

    sample = SingleTurnSample(reference_contexts=["Rome"], retrieved_contexts=["Rome"])
    metric = NonLLMContextRecall()
    assert (
        asyncio.run(metric.single_turn_ascore(sample))
        == asyncio.run(metric.single_turn_ascore(sample))
        == 1
    )


def test_fixed_search(monkeypatch):
    from ragbench import connectors

    class Reply:
        status = 200

        def read(self, n):
            return json.dumps({"query": {"pages": {"2": {"title": "Japan", "pageid": 2}}}}).encode()

        def request(self, method, path, headers):
            assert method == "GET" and "gsrsearch=Japan" in path

        def getresponse(self):
            return self

        def close(self):
            pass

    monkeypatch.setattr(connectors.http.client, "HTTPSConnection", lambda host, timeout: Reply())
    assert Lab(":memory:", live=True).ask("a", "web Japan")["citations"] == [
        "https://en.wikivoyage.org/?curid=2"
    ]


def test_unseen_compositions():
    import random

    rng = random.Random(721)
    lab = Lab(":memory:")
    for _ in range(25):
        a, b, c = rng.sample(range(1, 100), 3)
        out = lab.ask("blind", f"calculate {a}+{b} and multiply by {c}")
        assert out["answer"] == str((a + b) * c)
        assert out["citations"] == ["arithmetic", "arithmetic"]
        assert out["spans"][2]["argument"] == f"{a + b}*{c}"
    assert lab.ask("blind", "document capital of Laos")["answer"] == "Vientiane"
