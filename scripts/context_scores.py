import asyncio
import json
import os
from pathlib import Path
from statistics import mean


async def run():
    import ragas
    from ragas import SingleTurnSample
    from ragas.metrics import NonLLMContextPrecisionWithReference, NonLLMContextRecall

    from ragbench.dense import collection, search

    report = {"ragas": ragas.__version__, "threshold": 0.5}
    for domain in ["suite", "geo"]:
        docs = {
            d["id"]: d["content"]
            for d in json.loads(Path("static/" + domain + ".json").read_text())["docs"]
        }
        vectors = json.loads(
            Path(
                "static/" + ("vectors" if domain == "suite" else "geo-vectors") + ".json"
            ).read_text()
        )
        col = collection("data/lab-chroma", vectors, "MiniLM-L6-v2/120")
        scores = []
        metrics = [NonLLMContextPrecisionWithReference(), NonLLMContextRecall()]
        for r in json.loads(Path("artifacts/" + domain + ".json").read_text())["hybrid"]:
            if not r["refs"] or r["split"] != "test":
                continue
            sample = SingleTurnSample(
                reference_contexts=[docs[r["source"]]],
                retrieved_contexts=[e["text"] for e in r["evidence"]],
            )
            hits = search(col, vectors[r["id"]])
            scores.append(
                [await m.single_turn_ascore(sample) for m in metrics]
                + [int(any(h.split("#")[0] == r["source"] for h in hits))]
            )
        report[domain] = {
            "n": len(scores),
            "precision": mean(x[0] for x in scores),
            "recall": mean(x[1] for x in scores),
            "chroma_hits": sum(x[2] for x in scores),
        }
    print(report)
    Path("static/contexts.json").write_text(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    os.environ.update(
        RAGAS_DO_NOT_TRACK="true",
        ANONYMIZED_TELEMETRY="False",
        LANGSMITH_TRACING="false",
        LANGCHAIN_TRACING_V2="false",
    )
    asyncio.run(run())
