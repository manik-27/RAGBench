"""Fit the answerability threshold on validation alone, evaluate once on test."""

import json
import re
import sys
import time
from pathlib import Path

from ragbench.reader import load, predict


def norm(s):
    return " " + re.sub(r"[^\w]+", " ", s.lower()).strip() + " "


def run(rows):
    results = []
    for r in rows:
        hit = r["evidence"][0]
        span, margin = predict(sys.argv[1], r["question"], hit["text"])
        results.append(
            {
                "id": r["id"],
                "span": span,
                "margin": margin,
                "source": hit["source"],
                "citation": hit["id"],
            }
        )
    return results


def score(rows, predictions, t):
    return sum(
        (p["source"] == r["source"] and any(norm(ref) in norm(p["span"]) for ref in r["refs"]))
        if p["margin"] > t and p["span"]
        else not r["refs"]
        for p, r in zip(predictions, rows, strict=True)
    )


data = json.loads(Path(sys.argv[2]).read_text())
load(sys.argv[1])
validation = run(data["validation"])
scores = {t: score(data["validation"], validation, t) for t in range(-8, 9)}
threshold = max(scores, key=lambda t: (scores[t], -abs(t)))
start = time.perf_counter()
test = run(data["test"])
elapsed = time.perf_counter() - start
report = {
    "model": "deepset/tinyroberta-squad2",
    "threshold": threshold,
    "validation": scores,
    "correct": score(data["test"], test, threshold),
    "count": len(test),
    "ms": elapsed * 1000 / len(test),
}
print(report)
Path("static/reader.json").write_text(json.dumps({**report, "predictions": test}, indent=2))
