"""Lock an unseen passage split without inspecting the individual questions."""

import hashlib
import json
from pathlib import Path

raw = Path("artifacts/dev.json").read_bytes()
suite = json.loads(Path("static/suite.json").read_text())
old = {d["content"] for d in suite["docs"]}
docs, cases = [], []
for article in json.loads(raw)["data"]:
    for i, p in enumerate(article["paragraphs"]):
        text = p["context"]
        yes = [q for q in p["qas"] if not q["is_impossible"]]
        no = [q for q in p["qas"] if q["is_impossible"]]
        if text in old or not 60 <= len(text.split()) <= 160 or len(yes) < 2 or not no:
            continue
        key = f"{article['title']}-{i}"
        docs.append({"id": key, "title": article["title"].replace("_", " "), "content": text})
        for q in yes[:2] + no[:1]:
            refs = list(dict.fromkeys(a["text"] for a in q["answers"]))
            assert all(ref in text for ref in refs)
            cases.append({"id": q["id"], "question": q["question"], "source": key, "refs": refs})
        break
assert not {q["id"] for q in cases}.intersection(q["id"] for q in suite["cases"])
print(len(docs), len(cases))
Path("datasets/holdout.json").write_text(
    json.dumps({"sha256": hashlib.sha256(raw).hexdigest(), "docs": docs, "cases": cases}, indent=1)
)
