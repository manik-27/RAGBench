import json
from pathlib import Path

import pytest

from ragbench.agent import calculate, plan, tool_call
from ragbench.consensus import choose, passed


@pytest.mark.parametrize("expr", ["5**9", "3//2", "1/0", "a.b", "2e7", "eval('3')", "9" * 90])
def test_rejected(expr):
    with pytest.raises((ValueError, ArithmeticError)):
        calculate(expr)


def test_math():
    assert calculate("-(2+4)/3") == "-2"


def test_router():
    assert plan("quote ABC and multiply by 2") == [("quote", "ABC"), ("calculator", "$*2")]
    assert not plan("web http://localhost")
    assert not plan("trade DEMO")


def test_injection_and_freshness():
    data = json.loads(Path("datasets/tool_sources.json").read_text())
    for name, arg in [("quote", "OLD"), ("web", "poisoned"), ("wikipedia", "poisoned")]:
        with pytest.raises(ValueError):
            tool_call(name, arg, data)


def test_consensus():
    hits = [{"id": x + "#0", "source": x, "text": "Paris Lille"} for x in "abc"]
    p = choose(hits, [("Paris", 2), ("Lille", 2.4), ("Paris", 1)])
    assert p["answer"] == "Paris" and p["citations"] == ["a#0", "c#0"]
    assert passed({"source": "a", "refs": ["Paris"]}, p, 2)
    assert not passed({"source": "a", "refs": ["Paris"]}, p, 3)
    assert not choose(hits, [("absent", 5)] * 3)["answer"]


@pytest.mark.parametrize("name", ["suite", "geo"])
def test_replay(name):
    def read(n):
        return json.loads(Path("static/" + n + ".json").read_text())

    lab = read(name + "-lab")
    test = [c for c in read(name)["cases"] if c["split"] == "test"]
    original = read("measured" if name == "suite" else "geo-report")["cases"]
    for r, c, b in zip(lab["cases"], test, original, strict=True):
        assert r["id"] == c["id"] == b["id"]
        assert r["baseline"] == (b["failure"] == "pass")
        assert r["correct"] == passed(c, r, lab["threshold"])
        assert len(r["ids"]) == 3 and set(r["citations"]) <= set(r["ids"])
        assert r["total_ms"] >= r["reader_ms"] >= 0
    assert read("contexts")[name]["n"] == sum(bool(c["refs"]) for c in test)
