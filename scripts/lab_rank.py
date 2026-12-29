import json
import subprocess
from pathlib import Path
from time import perf_counter

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from ragbench.consensus import choose, passed
from ragbench.reader import load, predict


def rank(row):
    hits = row["evidence"]
    batch = tokenizer(
        [row["question"]] * len(hits),
        [h["text"] for h in hits],
        padding=True,
        truncation=True,
        max_length=512,
        return_tensors="pt",
    )
    with torch.inference_mode():
        logits = model(**batch).logits.flatten().tolist()
    return [h for _, h in sorted(zip(logits, hits), key=lambda pair: -pair[0])][:3]


def bench(name):
    pools = json.loads(Path("artifacts/" + name + ".json").read_text())
    rows = pools["pool"]
    predictions = []
    worker = subprocess.Popen(
        ["node", "scripts/lab_search.mjs", name],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    )
    assert worker.stdout.readline().strip() == "ready"
    for i, r in enumerate(rows):
        start = perf_counter()
        print(i, file=worker.stdin, flush=True)
        retrieved = json.loads(worker.stdout.readline())
        ready = perf_counter()
        hits = rank({"question": r["question"], "evidence": retrieved["evidence"]})
        mid = perf_counter()
        p = choose(hits, [predict("data/reader", r["question"], h["text"]) for h in hits])
        end = perf_counter()
        assert retrieved["evidence"] == r["evidence"]
        predictions.append(
            dict(
                p,
                search_ms=retrieved["searchMs"],
                retrieve_ms=(ready - start) * 1000,
                total_ms=(end - start) * 1000,
                ids=[h["id"] for h in hits],
                rerank_ms=(mid - ready) * 1000,
                reader_ms=(end - mid) * 1000,
            )
        )
    worker.stdin.close()
    assert worker.wait() == 0
    val = [i for i, r in enumerate(rows) if r["split"] == "validation"]
    test = [i for i, r in enumerate(rows) if r["split"] == "test"]
    t = max(
        range(-8, 9), key=lambda t: (sum(passed(rows[i], predictions[i], t) for i in val), -abs(t))
    )
    results = []
    for i in test:
        r, p = rows[i], predictions[i]
        if p["margin"] <= t:
            p.update(answer="", citations=[])
        results.append(
            dict(
                p,
                id=r["id"],
                question=r["question"],
                refs=r["refs"],
                baseline=pools["hybrid"][i]["correct"],
                correct=passed(r, p, t),
                source=r["source"],
            )
        )
    eligible = [i for i in test if rows[i]["refs"]]

    def stats(ranks):
        return [sum(bool(x) for x in ranks), round(sum(1 / x for x in ranks if x) / len(ranks), 4)]

    ranks = {m: stats([pools[m][i]["rank"] for i in eligible]) for m in ["bm25", "dense", "hybrid"]}
    ranks["cross"] = stats(
        [
            next(
                (
                    j + 1
                    for j, c in enumerate(predictions[i]["ids"])
                    if c.split("#")[0] == rows[i]["source"]
                ),
                0,
            )
            for i in eligible
        ]
    )
    print(
        name,
        t,
        ranks,
        sum(x["baseline"] for x in results),
        sum(x["correct"] for x in results),
        flush=True,
    )
    return {"threshold": t, "eligible": len(eligible), "ranking": ranks, "cases": results}


torch.set_num_threads(3)
tokenizer = AutoTokenizer.from_pretrained("data/cross", local_files_only=True)
model = AutoModelForSequenceClassification.from_pretrained(
    "data/cross", local_files_only=True, use_safetensors=True
).eval()
load("data/reader")
for name in ("suite", "geo"):
    Path("static/" + name + "-lab.json").write_text(
        json.dumps(bench(name), ensure_ascii=False, indent=1)
    )
