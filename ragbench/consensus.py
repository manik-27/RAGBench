"""Aggregate only spans present in ranked passages."""

import re
from collections import defaultdict


def norm(s):
    return " " + re.sub(r"[^\w]+", " ", s.lower()).strip() + " "


def choose(hits, predictions):
    groups = defaultdict(list)
    for hit, (span, margin) in zip(hits, predictions, strict=True):
        if span.strip() and span in hit["text"] and margin > -10:
            groups[norm(span)].append((margin, span, hit["id"], hit["source"]))
    if not groups:
        return {"answer": "", "margin": -100, "citations": []}

    def weight(group):
        return max(row[0] for row in group) + len({row[3] for row in group}) - 1

    best = max(groups.values(), key=weight)
    return {
        "answer": max(best)[1],
        "margin": round(weight(best), 4),
        "citations": [r[2] for r in best],
    }


def passed(r, p, t):
    if not p["answer"] or p["margin"] <= t:
        return not r["refs"]
    return any(norm(x) in norm(p["answer"]) for x in r["refs"]) and any(
        c.split("#")[0] == r["source"] for c in p["citations"]
    )
