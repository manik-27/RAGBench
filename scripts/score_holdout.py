"""Same ranked passages for each reader. Run after scripts/held.mjs."""

import json
import re
from collections import Counter
from pathlib import Path
from statistics import mean

import torch

from ragbench.reader import multi


def tokens(s):
    return re.findall(r"\w+", s.casefold())


def score(answer, ref):
    a, b = tokens(answer), tokens(ref)
    common = sum((Counter(a) & Counter(b)).values())
    return int(a == b), 2 * common / (len(a) + len(b)) if a or b else 1


def read(path):
    return json.loads(Path(path).read_text())


torch.set_num_threads(3)
prior = read("artifacts/prior.json")
current = read("artifacts/retrieved.json")
cases = read("datasets/holdout.json")["cases"]
replay = []
for c, old, r, quant in zip(cases, prior, current, read("artifacts/quantized.json"), strict=True):
    assert c["id"] == old["id"] == r["id"] == quant["id"] and r["evidence"] == old["evidence"]
    span, citation = multi("data/reader", r["question"], r)
    item = {
        "id": c["id"],
        "hit": any(e["source"] == c["source"] for e in r["evidence"]) if c["refs"] else None,
    }
    for name, answer, source in [
        ("prior", old["answer"], old["citation"]),
        ("browser", r["answer"], r["citation"]),
        ("local", span, citation),
        ("quantized", quant["answer"], quant["citation"]),
    ]:
        em, f1 = max(score(answer, ref) for ref in c["refs"] or [""])
        item[name] = {
            "answer": answer,
            "citation": source,
            "exact": em,
            "f1": f1,
            "passed": bool(em and (not c["refs"] or (source or "").split("#")[0] == c["source"])),
        }
    replay.append(item)
hits = [x["hit"] for x in replay if x["hit"] is not None]
summary = {"hits": sum(hits), "answerable": len(hits), "n": len(replay)}
for name in ["prior", "browser", "local", "quantized"]:
    items = [x[name] for x in replay]
    summary[name] = {
        "exact": sum(x["exact"] for x in items),
        "f1": mean(x["f1"] for x in items),
        "failures": sum(not x["passed"] for x in items),
    }
print(summary)
Path("static/held-report.json").write_text(
    json.dumps({"summary": summary, "results": replay}, indent=1)
)
