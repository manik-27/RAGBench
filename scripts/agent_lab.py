import argparse
import json
from pathlib import Path

from ragbench.agent import Lab


def replay():
    lab = Lab(":memory:")
    result = {}
    for split, cases in json.loads(Path("datasets/agent.json").read_text()).items():
        rows = []
        for q, expected, ref in cases:
            out = lab.ask(split, q)
            actual = "+".join(name for name, _ in out["steps"])
            rows.append(
                dict(
                    out,
                    expected=expected,
                    reference=ref,
                    passed=expected == actual
                    and ref == out["answer"]
                    and bool(out["citations"]) == bool(ref),
                )
            )
        result[split] = rows
        print(split, sum(r["passed"] for r in rows), len(rows))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--session", default="local")
    parser.add_argument("--public-search", action="store_true")
    parser.add_argument("--quotes-csv")
    cmd = parser.add_mutually_exclusive_group(required=True)
    cmd.add_argument("--replay", action="store_true")
    cmd.add_argument("--reset", action="store_true")
    cmd.add_argument("--ask")
    args = parser.parse_args()
    if args.replay:
        Path("static/agent.json").write_text(json.dumps(replay(), indent=2))
    else:
        Path("data").mkdir(exist_ok=True)
        lab = Lab("data/lab.sqlite", args.public_search, args.quotes_csv)
        if args.reset:
            lab.reset(args.session)
        else:
            print(json.dumps(lab.ask(args.session, args.ask), indent=2))
